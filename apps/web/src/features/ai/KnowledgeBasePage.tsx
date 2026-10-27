import React, { useState, useEffect } from 'react';
import { aiApi, DocumentSummary, RAGQueryResponse } from '@/app/api/ai.api';
import {
  BookOpen,
  Plus,
  Trash2,
  FileText,
  Database,
  Search,
  Sparkles,
  Loader2,
  CheckCircle,
  AlertTriangle,
  Layers,
  ShieldCheck,
} from 'lucide-react';

export function KnowledgeBasePage() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);

  // Ingestion Form State
  const [activeTab, setActiveTab] = useState<'upload' | 'text'>('upload');
  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState('RENTAL_POLICY');
  const [textContent, setTextContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Sandbox State
  const [sandboxQuery, setSandboxQuery] = useState('');
  const [sandboxResult, setSandboxResult] = useState<RAGQueryResponse | null>(null);
  const [isSandboxSearching, setIsSandboxSearching] = useState(false);

  const fetchDocuments = async () => {
    try {
      setIsLoading(true);
      const res = await aiApi.listDocuments();
      setDocuments(res.documents || []);
    } catch (err: any) {
      console.error('Failed to load knowledge documents:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !textContent.trim()) {
      setFormError('Title and document content are required.');
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError(null);
      await aiApi.ingestText({
        title,
        documentType,
        content: textContent,
      });
      setFormSuccess('Document successfully indexed into pgvector.');
      setTitle('');
      setTextContent('');
      await fetchDocuments();
      setTimeout(() => {
        setIsUploadModalOpen(false);
        setFormSuccess(null);
      }, 1200);
    } catch (err: any) {
      setFormError(err.message || 'Ingestion failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setFormError('Please select a file (.pdf, .txt, .md).');
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError(null);
      const docTitle = title.trim() || selectedFile.name.replace(/\.[^/.]+$/, '');
      await aiApi.uploadFile(selectedFile, docTitle, documentType);
      setFormSuccess('File extracted, chunked, and indexed into pgvector.');
      setTitle('');
      setSelectedFile(null);
      await fetchDocuments();
      setTimeout(() => {
        setIsUploadModalOpen(false);
        setFormSuccess(null);
      }, 1200);
    } catch (err: any) {
      setFormError(err.message || 'File upload and indexing failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (docId: string) => {
    if (!confirm('Are you sure you want to delete this document and all its vector chunks?')) {
      return;
    }

    try {
      setIsDeleting(docId);
      await aiApi.deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (err: any) {
      alert(`Deletion failed: ${err.message}`);
    } finally {
      setIsDeleting(null);
    }
  };

  const handleSandboxSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sandboxQuery.trim() || isSandboxSearching) return;

    try {
      setIsSandboxSearching(true);
      const res = await aiApi.query(sandboxQuery);
      setSandboxResult(res);
    } catch (err: any) {
      alert(`Sandbox query failed: ${err.message}`);
    } finally {
      setIsSandboxSearching(false);
    }
  };

  const totalChunks = documents.reduce((acc, d) => acc + (d.chunks_count || 0), 0);

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-600 font-bold">
              <Database className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Knowledge Base & Vector Store
            </h1>
          </div>
          <p className="text-xs text-slate-500">
            Tenant-isolated pgvector index. Documents uploaded here are retrieved by FleetOps AI to answer customer policy & equipment questions.
          </p>
        </div>

        <button
          onClick={() => setIsUploadModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-950 font-bold text-xs shadow-xs transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Ingest Document</span>
        </button>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Indexed Documents
          </p>
          <p className="text-2xl font-black text-slate-900 mt-1">{documents.length}</p>
          <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
            <CheckCircle className="w-3 h-3 text-emerald-500" />
            100% Tenant Scoped
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Vector Chunks (768-D)
          </p>
          <p className="text-2xl font-black text-slate-900 mt-1">{totalChunks}</p>
          <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
            <Layers className="w-3 h-3 text-amber-500" />
            HNSW pgvector Indexed
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            AI Engine Status
          </p>
          <p className="text-2xl font-black text-emerald-600 mt-1">Operational</p>
          <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-500" />
            Fastify Gateway Verified
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Embedding Dimension
          </p>
          <p className="text-2xl font-black text-slate-900 mt-1">768</p>
          <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-500" />
            Mock + Gemini Ready
          </p>
        </div>
      </div>

      {/* Main Content: Document Ledger & Interactive Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols: Document Table */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-500" />
                Company Knowledge Documents
              </h2>
              <span className="text-xs text-slate-500">{documents.length} sources registered</span>
            </div>

            {isLoading ? (
              <div className="p-12 text-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-500" />
                <p className="text-xs">Loading vector store documents...</p>
              </div>
            ) : documents.length === 0 ? (
              <div className="p-12 text-center">
                <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-slate-700">No documents ingested yet</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                  Upload rental agreement terms, yard operating guidelines, or equipment safety manuals to enable AI answering.
                </p>
                <button
                  onClick={() => setIsUploadModalOpen(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Ingest Your First Document</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 text-slate-500 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3">Document Title</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Chunks</th>
                      <th className="px-4 py-3">Source</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {documents.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-slate-900 flex items-center gap-2">
                            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                            <span className="truncate max-w-xs">{doc.title}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">
                            hash: {doc.file_hash.slice(0, 12)}...
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                            {doc.document_type}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-semibold text-slate-800">{doc.chunks_count}</span>
                          <span className="text-[10px] text-slate-400 ml-1">vectors</span>
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-slate-500">
                          {doc.source_filename || 'Text Paste'}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            onClick={() => handleDelete(doc.id)}
                            disabled={isDeleting === doc.id}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors disabled:opacity-40"
                            title="Delete document and vector chunks"
                          >
                            {isDeleting === doc.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Live RAG Semantic Search Sandbox */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-1">
              <Search className="w-4 h-4 text-amber-500" />
              Semantic Search Sandbox
            </h2>
            <p className="text-[11px] text-slate-500 mb-4">
              Test vector similarity search directly against your uploaded documents.
            </p>

            <form onSubmit={handleSandboxSearch} className="space-y-3">
              <div>
                <input
                  type="text"
                  value={sandboxQuery}
                  onChange={(e) => setSandboxQuery(e.target.value)}
                  placeholder="e.g. late return grace period..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={!sandboxQuery.trim() || isSandboxSearching}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors disabled:opacity-50"
              >
                {isSandboxSearching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>Test RAG Retrieval</span>
              </button>
            </form>

            {/* Sandbox Result */}
            {sandboxResult && (
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">Synthesized Answer</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      sandboxResult.is_grounded
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {sandboxResult.is_grounded ? 'Grounded' : 'Ungrounded'}
                  </span>
                </div>
                <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200/60 leading-relaxed">
                  {sandboxResult.answer}
                </p>

                {sandboxResult.citations.length > 0 && (
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                      Retrieved Citations ({sandboxResult.citations.length})
                    </p>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {sandboxResult.citations.map((c, i) => (
                        <div key={i} className="text-[10px] bg-slate-50 p-2 rounded border border-slate-200">
                          <div className="flex justify-between font-semibold text-slate-800">
                            <span className="truncate">{c.document_title}</span>
                            <span className="text-amber-700 font-mono">
                              {Math.round(c.similarity_score * 100)}%
                            </span>
                          </div>
                          <p className="text-slate-500 italic mt-1 line-clamp-2">"{c.snippet}"</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ingest Document Modal */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Ingest Knowledge Document</h3>
                <p className="text-xs text-slate-500">Chunk and index text into pgvector for your organization</p>
              </div>
              <button
                onClick={() => setIsUploadModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                &times;
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-100 bg-slate-50/50">
              <button
                onClick={() => setActiveTab('upload')}
                className={`flex-1 py-2.5 text-xs font-bold border-b-2 transition-colors ${
                  activeTab === 'upload'
                    ? 'border-amber-500 text-amber-900 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                Upload File (.pdf, .txt, .md)
              </button>
              <button
                onClick={() => setActiveTab('text')}
                className={`flex-1 py-2.5 text-xs font-bold border-b-2 transition-colors ${
                  activeTab === 'text'
                    ? 'border-amber-500 text-amber-900 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                Paste Plain Text / Markdown
              </button>
            </div>

            <div className="p-5">
              {formError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              {formSuccess && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>{formSuccess}</span>
                </div>
              )}

              {activeTab === 'upload' ? (
                <form onSubmit={handleFileSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Title (Optional)
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Standard Yard Operating Terms 2026"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Category
                    </label>
                    <select
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    >
                      <option value="RENTAL_POLICY">Rental Policy</option>
                      <option value="EQUIPMENT_GUIDANCE">Equipment Guidance</option>
                      <option value="SAFETY_TERMS">Safety Terms</option>
                      <option value="GENERAL">General Terms</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Choose File (.pdf, .txt, .md, max 10MB)
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-50 file:text-amber-700 hover:file:bg-amber-100"
                    />
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsUploadModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !selectedFile}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs disabled:opacity-40"
                    >
                      {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Index Document</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleTextSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Heavy Excavator Fuel & Maintenance Protocol"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Category
                    </label>
                    <select
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    >
                      <option value="RENTAL_POLICY">Rental Policy</option>
                      <option value="EQUIPMENT_GUIDANCE">Equipment Guidance</option>
                      <option value="SAFETY_TERMS">Safety Terms</option>
                      <option value="GENERAL">General Terms</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Content (Plain Text or Markdown) *
                    </label>
                    <textarea
                      required
                      rows={6}
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value)}
                      placeholder="Paste markdown policies or operating guidelines here..."
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                    />
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsUploadModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !title.trim() || !textContent.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs disabled:opacity-40"
                    >
                      {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Index Document</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
