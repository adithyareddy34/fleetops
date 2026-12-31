"""Retrieval-Augmented Generation (RAG) Service with pgvector & Tenant Isolation"""

from typing import List
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from src.config import settings
from src.core.security import TenantContext
from src.models.document import DocumentChunk, KnowledgeDocument
from src.models.schemas import Citation, RAGQueryRequest, RAGQueryResponse
from src.services.embeddings import get_embedding_provider
from src.services.llm import get_llm_provider


class RAGService:
    def __init__(self):
        self.embedding_provider = get_embedding_provider()
        self.llm_provider = get_llm_provider()

    async def query(
        self,
        db: AsyncSession,
        tenant: TenantContext,
        request: RAGQueryRequest,
    ) -> RAGQueryResponse:
        """
        Executes semantic search strictly filtered to tenant's organization_id,
        assembles retrieved citations, and synthesizes grounded answer.
        """
        # 1. Embed user query
        query_vector = await self.embedding_provider.embed_query(request.query)

        # 2. Similarity search using pgvector cosine distance (<=>)
        # Cosine similarity = 1 - cosine_distance
        cosine_distance = DocumentChunk.embedding.cosine_distance(query_vector)
        cosine_similarity = (1.0 - cosine_distance).label("similarity_score")

        cutoff = (
            request.similarity_threshold
            if request.similarity_threshold is not None
            else settings.SIMILARITY_THRESHOLD
        )

        stmt = (
            select(
                DocumentChunk,
                KnowledgeDocument.title.label("doc_title"),
                KnowledgeDocument.document_type.label("doc_type"),
                cosine_similarity,
            )
            .join(KnowledgeDocument, KnowledgeDocument.id == DocumentChunk.document_id)
            .where(
                # MANDATORY TENANT ISOLATION: Guaranteed filter on organization_id
                DocumentChunk.organization_id == tenant.organization_id,
                KnowledgeDocument.organization_id == tenant.organization_id,
            )
        )

        if request.document_type:
            stmt = stmt.where(KnowledgeDocument.document_type == request.document_type.value)

        # Apply similarity threshold cutoff
        stmt = stmt.where(cosine_similarity >= cutoff)
        stmt = stmt.order_by(cosine_distance.asc()).limit(request.top_k)

        result = await db.execute(stmt)
        rows = result.all()

        # 3. Assemble citations and context
        citations: List[Citation] = []
        context_chunks = []

        for chunk, doc_title, doc_type, score in rows:
            meta = chunk.metadata_json or {}
            score_float = float(score)

            citation = Citation(
                document_id=chunk.document_id,
                document_title=doc_title,
                document_type=doc_type,
                chunk_index=chunk.chunk_index,
                section_title=meta.get("section_title"),
                page_number=meta.get("page_number"),
                similarity_score=round(score_float, 4),
                snippet=chunk.content[:250] + ("..." if len(chunk.content) > 250 else ""),
            )
            citations.append(citation)

            context_chunks.append(
                {
                    "content": chunk.content,
                    "document_title": doc_title,
                    "section_title": meta.get("section_title"),
                    "page_number": meta.get("page_number"),
                    "similarity": score_float,
                }
            )

        # 4. Generate answer through LLM provider
        answer, is_grounded = await self.llm_provider.generate_grounded_answer(
            query=request.query,
            context_chunks=context_chunks,
        )

        # 5. Compute aggregate confidence score
        confidence = 0.0
        if citations:
            confidence = round(sum(c.similarity_score for c in citations) / len(citations), 4)

        return RAGQueryResponse(
            query=request.query,
            answer=answer,
            citations=citations,
            confidence_score=confidence,
            retrieved_chunks_count=len(citations),
            provider_used=f"{self.embedding_provider.provider_name}+{self.llm_provider.provider_name}",
            is_grounded=is_grounded,
        )


rag_service = RAGService()
