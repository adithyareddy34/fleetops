import { api } from './client';

export interface Citation {
  document_id: string;
  document_title: string;
  document_type: string;
  chunk_index: number;
  section_title?: string | null;
  page_number?: number | null;
  similarity_score: number;
  snippet: string;
}

export interface RAGQueryResponse {
  query: string;
  answer: string;
  citations: Citation[];
  confidence_score: number;
  retrieved_chunks_count: number;
  provider_used: string;
  is_grounded: boolean;
}

export interface DocumentSummary {
  id: string;
  organization_id: string;
  title: string;
  document_type: string;
  source_filename?: string | null;
  file_hash: string;
  chunks_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentListResponse {
  documents: DocumentSummary[];
  total: number;
}

export interface IngestResponse {
  document_id: string;
  title: string;
  document_type: string;
  chunks_count: number;
  total_characters: number;
  file_hash: string;
  created_at: string;
}

export interface AgentToolCall {
  tool_name: string;
  arguments: Record<string, any>;
  result: Record<string, any>;
}

export interface AgentChatResponse {
  reply: string;
  tool_calls: AgentToolCall[];
  is_grounded: boolean;
}

export const aiApi = {
  async query(query: string, documentType?: string, topK: number = 4): Promise<RAGQueryResponse> {
    return api.post<RAGQueryResponse>('/ai/query', {
      query,
      documentType: documentType || undefined,
      topK,
    });
  },

  async chat(message: string, conversationHistory: Array<Record<string, string>> = []): Promise<AgentChatResponse> {
    return api.post<AgentChatResponse>('/ai/chat', {
      message,
      conversationHistory,
    });
  },

  async listDocuments(): Promise<DocumentListResponse> {
    return api.get<DocumentListResponse>('/ai/documents');
  },

  async ingestText(data: {
    title: string;
    documentType: string;
    content: string;
  }): Promise<IngestResponse> {
    return api.post<IngestResponse>('/ai/documents/text', data);
  },

  async uploadFile(file: File, title: string, documentType: string): Promise<IngestResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('title', title);
    formData.append('document_type', documentType);
    return api.post<IngestResponse>('/ai/documents/upload', formData);
  },

  async deleteDocument(id: string): Promise<{ success: boolean; message: string }> {
    return api.delete<{ success: boolean; message: string }>(`/ai/documents/${id}`);
  },

  async getHealth(): Promise<{ status: string; service: string }> {
    return api.get<{ status: string; service: string }>('/ai/health');
  },
};

