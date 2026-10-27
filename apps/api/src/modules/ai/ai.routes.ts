import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { aiService } from './ai.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import { z } from 'zod';
import { BadRequestError } from '../../common/errors';

const querySchema = z.object({
  query: z.string().min(2, 'Query must be at least 2 characters').max(1000),
  documentType: z.enum(['RENTAL_POLICY', 'EQUIPMENT_GUIDANCE', 'SAFETY_TERMS', 'GENERAL']).optional(),
  topK: z.number().int().min(1).max(10).default(4),
  similarityThreshold: z.number().min(0).max(1).optional(),
});

const ingestTextSchema = z.object({
  title: z.string().min(3).max(255),
  documentType: z.enum(['RENTAL_POLICY', 'EQUIPMENT_GUIDANCE', 'SAFETY_TERMS', 'GENERAL']).default('RENTAL_POLICY'),
  content: z.string().min(10, 'Content must be at least 10 characters'),
  metadata: z.record(z.unknown()).optional(),
});

export async function aiRoutes(app: FastifyInstance) {
  // Check AI Service Health
  app.get(
    '/health',
    { preHandler: [authenticate] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const health = await aiService.checkHealth();
      return reply.send({ success: true, data: health });
    }
  );

  // Operational Agent Chat with Tool Calling (CUSTOMER, STAFF, ADMIN)
  app.post(
    '/chat',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const chatSchema = z.object({
        message: z.string().min(1).max(1000),
        conversationHistory: z.array(z.record(z.string())).optional().default([]),
      });
      const parsed = chatSchema.parse(request.body);
      const result = await aiService.chat(
        request.organization.id,
        request.user.id,
        request.user.role,
        parsed.message,
        parsed.conversationHistory
      );
      return reply.send({ success: true, data: result });
    }
  );

  // Ask RAG Question (Accessible to CUSTOMER, STAFF, ADMIN)
  app.post(
    '/query',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = querySchema.parse(request.body);
      const result = await aiService.query(
        request.organization.id,
        request.user.id,
        parsed
      );
      return reply.send({ success: true, data: result });
    }
  );

  // Ingest Plain Text or Markdown Policy (ADMIN & STAFF)
  app.post(
    '/documents/text',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = ingestTextSchema.parse(request.body);
      const result = await aiService.ingestText(
        request.organization.id,
        request.user.id,
        parsed
      );
      return reply.status(201).send({ success: true, data: result });
    }
  );

  // Ingest Uploaded File (PDF, TXT, MD) (ADMIN & STAFF)
  app.post(
    '/documents/upload',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = await request.file();
      if (!data) {
        throw new BadRequestError('No file provided in multipart request');
      }

      const filename = data.filename;
      const ext = filename.split('.').pop()?.toLowerCase();
      if (!['pdf', 'txt', 'md'].includes(ext || '')) {
        throw new BadRequestError('Only PDF, TXT, and Markdown files are supported');
      }

      const fileBuffer = await data.toBuffer();
      const fields = data.fields as Record<string, any>;
      const title = fields.title?.value || filename.replace(/\.[^/.]+$/, '');
      const documentType = fields.document_type?.value || 'RENTAL_POLICY';

      const result = await aiService.ingestFile(
        request.organization.id,
        request.user.id,
        fileBuffer,
        filename,
        title,
        documentType
      );

      return reply.status(201).send({ success: true, data: result });
    }
  );

  // List Organization Knowledge Documents (ADMIN & STAFF)
  app.get(
    '/documents',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const docs = await aiService.listDocuments(request.organization.id);
      return reply.send({ success: true, data: docs });
    }
  );

  // Delete Knowledge Document (ADMIN only)
  app.delete(
    '/documents/:id',
    { preHandler: [authenticate, requireRole('ADMIN'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const result = await aiService.deleteDocument(
        request.organization.id,
        request.user.id,
        id
      );
      return reply.send(result);
    }
  );

  // Regenerate Document Embeddings into Active Vector Space (ADMIN only)
  app.post(
    '/documents/:id/regenerate',
    { preHandler: [authenticate, requireRole('ADMIN'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const result = await aiService.regenerateDocument(
        request.organization.id,
        request.user.id,
        id
      );
      return reply.send(result);
    }
  );
}
