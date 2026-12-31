import { env } from '../../config/env';
import { AppError, NotFoundError, UnauthorizedError } from '../../common/errors';
import { db } from '../../db/client';
import { auditLogs } from '../../db/schema';

export interface RAGQueryInput {
  query: string;
  documentType?: 'RENTAL_POLICY' | 'EQUIPMENT_GUIDANCE' | 'SAFETY_TERMS' | 'GENERAL';
  topK?: number;
  similarityThreshold?: number;
}

export interface IngestTextInput {
  title: string;
  documentType?: 'RENTAL_POLICY' | 'EQUIPMENT_GUIDANCE' | 'SAFETY_TERMS' | 'GENERAL';
  content: string;
  metadata?: Record<string, unknown>;
}

export class AIService {
  private getHeaders(organizationId: string): Record<string, string> {
    return {
      'X-Internal-Service-Key': env.AI_INTERNAL_SERVICE_KEY,
      'X-Organization-Id': organizationId,
    };
  }

  async checkHealth(): Promise<{ status: string; service: string; details?: unknown }> {
    try {
      const res = await fetch(`${env.AI_SERVICE_URL}/health`, {
        method: 'GET',
        headers: { 'X-Internal-Service-Key': env.AI_INTERNAL_SERVICE_KEY },
      });
      if (!res.ok) {
        return { status: 'degraded', service: 'ai-microservice' };
      }
      const data = await res.json();
      return { status: 'healthy', service: 'ai-microservice', details: data };
    } catch {
      return { status: 'unavailable', service: 'ai-microservice' };
    }
  }

  async chat(
    organizationId: string,
    userId: string,
    userRole: string,
    message: string,
    conversationHistory: Array<Record<string, string>> = []
  ): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/agent/chat`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          ...this.getHeaders(organizationId),
          'X-User-Id': userId,
          'X-User-Role': userRole,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message,
          conversation_history: conversationHistory,
        }),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as any;
        throw new AppError(
          errorData?.error?.message || 'Operational agent request failed',
          res.status,
          errorData?.error?.code || 'AI_AGENT_ERROR'
        );
      }

      const responseData = (await res.json()) as any;

      await db.insert(auditLogs).values({
        organizationId,
        actorId: userId,
        action: 'AI_AGENT_TOOL_CALL',
        targetEntity: 'AI_OPERATIONAL_AGENT',
        changes: {
          messageLength: message.length,
          toolCallsCount: responseData.tool_calls?.length || 0,
        },
      });

      return responseData;
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to reach AI agent service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }

  async query(
    organizationId: string,
    userId: string,
    input: RAGQueryInput
  ): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/query`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          ...this.getHeaders(organizationId),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as any;
        if (res.status === 401) {
          throw new UnauthorizedError('AI service rejected internal credentials');
        }
        throw new AppError(
          errorData?.error?.message || 'AI service query failed',
          res.status,
          errorData?.error?.code || 'AI_SERVICE_ERROR'
        );
      }

      const responseData = (await res.json()) as any;

      // Log AI Query for security & audit trail
      await db.insert(auditLogs).values({
        organizationId,
        actorId: userId,
        action: 'AI_RAG_QUERY',
        targetEntity: 'AI_ASSISTANT',
        changes: {
          queryLength: input.query.length,
          isGrounded: responseData.is_grounded,
          citationsCount: responseData.citations?.length || 0,
        },
      });

      return responseData;
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to reach AI service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }

  async ingestText(
    organizationId: string,
    userId: string,
    input: IngestTextInput
  ): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/documents/text`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          ...this.getHeaders(organizationId),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as any;
        throw new AppError(
          errorData?.error?.message || 'Document ingestion failed',
          res.status,
          errorData?.error?.code || 'INGESTION_ERROR'
        );
      }

      const data = (await res.json()) as any;

      await db.insert(auditLogs).values({
        organizationId,
        actorId: userId,
        action: 'AI_DOCUMENT_INGEST',
        targetEntity: 'KNOWLEDGE_DOCUMENT',
        targetId: data.document_id,
        changes: {
          title: data.title,
          chunksCount: data.chunks_count,
        },
      });

      return data;
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to ingest document into AI service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }

  async ingestFile(
    organizationId: string,
    userId: string,
    fileBuffer: Buffer,
    filename: string,
    title: string,
    documentType: string
  ): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/documents/upload`;
    try {
      const formData = new FormData();
      const blob = new Blob([fileBuffer], { type: 'application/octet-stream' });
      formData.append('file', blob, filename);
      formData.append('title', title);
      formData.append('document_type', documentType);

      const res = await fetch(url, {
        method: 'POST',
        headers: this.getHeaders(organizationId),
        body: formData,
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as any;
        throw new AppError(
          errorData?.error?.message || 'File ingestion failed',
          res.status,
          errorData?.error?.code || 'INGESTION_ERROR'
        );
      }

      const data = (await res.json()) as any;

      await db.insert(auditLogs).values({
        organizationId,
        actorId: userId,
        action: 'AI_FILE_UPLOAD_INGEST',
        targetEntity: 'KNOWLEDGE_DOCUMENT',
        targetId: data.document_id,
        changes: {
          filename,
          title: data.title,
          chunksCount: data.chunks_count,
        },
      });

      return data;
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to upload file to AI service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }

  async listDocuments(organizationId: string): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/documents`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: this.getHeaders(organizationId),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as any;
        throw new AppError(
          errorData?.error?.message || 'Failed to list documents',
          res.status,
          errorData?.error?.code || 'AI_SERVICE_ERROR'
        );
      }

      return await res.json();
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to reach AI service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }

  async deleteDocument(
    organizationId: string,
    userId: string,
    documentId: string
  ): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/documents/${documentId}`;
    try {
      const res = await fetch(url, {
        method: 'DELETE',
        headers: this.getHeaders(organizationId),
      });

      if (!res.ok) {
        if (res.status === 404) {
          throw new NotFoundError('Knowledge document not found or access denied');
        }
        const errorData = (await res.json().catch(() => ({}))) as any;
        throw new AppError(
          errorData?.error?.message || 'Failed to delete document',
          res.status,
          errorData?.error?.code || 'AI_SERVICE_ERROR'
        );
      }

      await db.insert(auditLogs).values({
        organizationId,
        actorId: userId,
        action: 'AI_DOCUMENT_DELETE',
        targetEntity: 'KNOWLEDGE_DOCUMENT',
        targetId: documentId,
      });

      return { success: true, message: 'Document and associated vector chunks deleted' };
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to reach AI service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }

  async regenerateDocument(
    organizationId: string,
    userId: string,
    documentId: string
  ): Promise<any> {
    const url = `${env.AI_SERVICE_URL}/api/v1/ai/documents/${documentId}/regenerate`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: this.getHeaders(organizationId),
      });

      if (!res.ok) {
        if (res.status === 404) {
          throw new NotFoundError('Knowledge document not found or access denied');
        }
        const errorData = (await res.json().catch(() => ({}))) as any;
        throw new AppError(
          errorData?.error?.message || 'Failed to regenerate document embeddings',
          res.status,
          errorData?.error?.code || 'AI_SERVICE_ERROR'
        );
      }

      const data = (await res.json()) as any;

      await db.insert(auditLogs).values({
        organizationId,
        actorId: userId,
        action: 'AI_DOCUMENT_REGENERATE',
        targetEntity: 'KNOWLEDGE_DOCUMENT',
        targetId: documentId,
      });

      return { success: true, ...data };
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        `Failed to reach AI service: ${err.message}`,
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  }
}

export const aiService = new AIService();
