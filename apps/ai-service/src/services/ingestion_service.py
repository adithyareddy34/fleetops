"""Document Ingestion Service with SHA-256 Deduplication & Batch Vector Storage"""

import hashlib
import uuid
from typing import Any, Dict, List, Optional
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from src.core.errors import DocumentNotFoundException
from src.core.security import TenantContext
from src.models.document import DocumentChunk, KnowledgeDocument
from src.models.schemas import (
    DocumentListResponse,
    DocumentSummary,
    DocumentTypeEnum,
    IngestResponse,
    IngestTextRequest,
)
from src.services.chunker import TextChunker
from src.services.embeddings import get_embedding_provider
from src.services.text_extractor import TextExtractor


class IngestionService:
    def __init__(self):
        self.chunker = TextChunker(chunk_size=600, chunk_overlap=100)
        self.embedding_provider = get_embedding_provider()

    @staticmethod
    def compute_sha256(content: str | bytes) -> str:
        if isinstance(content, str):
            content = content.encode("utf-8")
        return hashlib.sha256(content).hexdigest()

    async def ingest_text(
        self,
        db: AsyncSession,
        tenant: TenantContext,
        data: IngestTextRequest,
    ) -> IngestResponse:
        """Ingests raw text or markdown policy document into PostgreSQL"""
        file_hash = self.compute_sha256(data.content)

        # 1. Check for existing document with same hash in this organization
        existing_doc_res = await db.execute(
            select(KnowledgeDocument).where(
                KnowledgeDocument.organization_id == tenant.organization_id,
                KnowledgeDocument.file_hash == file_hash,
            )
        )
        existing_doc = existing_doc_res.scalar_one_or_none()

        if existing_doc:
            # Delete old chunks and re-chunk
            await db.execute(
                delete(DocumentChunk).where(DocumentChunk.document_id == existing_doc.id)
            )
            doc_id = existing_doc.id
            existing_doc.title = data.title
            existing_doc.document_type = data.document_type.value
            existing_doc.raw_content = data.content
            existing_doc.embedding_model = self.embedding_provider.vector_space_id
            existing_doc.metadata_json = data.metadata or {}
            document = existing_doc
        else:
            doc_id = uuid.uuid4()
            document = KnowledgeDocument(
                id=doc_id,
                organization_id=tenant.organization_id,
                title=data.title,
                document_type=data.document_type.value,
                source_filename=None,
                file_hash=file_hash,
                raw_content=data.content,
                embedding_model=self.embedding_provider.vector_space_id,
                metadata_json=data.metadata or {},
            )
            db.add(document)

        # 2. Chunk text
        chunks = self.chunker.chunk_text(data.content)
        if not chunks:
            # Fallback for short texts
            from src.services.chunker import Chunk
            chunks = [
                Chunk(
                    chunk_index=0,
                    content=data.content.strip(),
                    char_start=0,
                    char_end=len(data.content),
                    page_number=1,
                    section_title=data.title,
                    token_count=max(1, len(data.content) // 4),
                )
            ]

        # 3. Batch generate vector embeddings
        chunk_texts = [c.content for c in chunks]
        embeddings = await self.embedding_provider.embed_documents(chunk_texts)
        active_space = self.embedding_provider.vector_space_id

        # 4. Create DocumentChunk records
        for c, emb in zip(chunks, embeddings):
            chunk_rec = DocumentChunk(
                id=uuid.uuid4(),
                document_id=doc_id,
                organization_id=tenant.organization_id,
                chunk_index=c.chunk_index,
                content=c.content,
                token_count=c.token_count,
                embedding=emb,
                embedding_model=active_space,
                metadata_json={
                    "section_title": c.section_title,
                    "char_start": c.char_start,
                    "char_end": c.char_end,
                    "page_number": c.page_number,
                },
            )
            db.add(chunk_rec)

        await db.commit()
        await db.refresh(document)

        return IngestResponse(
            document_id=document.id,
            title=document.title,
            document_type=document.document_type,
            chunks_count=len(chunks),
            total_characters=len(data.content),
            file_hash=file_hash,
            created_at=document.created_at,
        )

    async def ingest_file(
        self,
        db: AsyncSession,
        tenant: TenantContext,
        file_bytes: bytes,
        filename: str,
        title: str,
        document_type: str = "RENTAL_POLICY",
        metadata: Optional[Dict[str, Any]] = None,
    ) -> IngestResponse:
        """Extracts text from PDF/TXT, chunks, embeds, and stores in database"""
        extracted = TextExtractor.extract_from_bytes(file_bytes, filename)
        file_hash = self.compute_sha256(file_bytes)

        # 1. Deduplication check
        existing_doc_res = await db.execute(
            select(KnowledgeDocument).where(
                KnowledgeDocument.organization_id == tenant.organization_id,
                KnowledgeDocument.file_hash == file_hash,
            )
        )
        existing_doc = existing_doc_res.scalar_one_or_none()

        merged_metadata = {
            **(metadata or {}),
            "page_count": extracted.page_count,
            "filename": filename,
        }

        if existing_doc:
            await db.execute(
                delete(DocumentChunk).where(DocumentChunk.document_id == existing_doc.id)
            )
            doc_id = existing_doc.id
            existing_doc.title = title
            existing_doc.document_type = document_type
            existing_doc.source_filename = filename
            existing_doc.raw_content = extracted.full_text
            existing_doc.embedding_model = self.embedding_provider.vector_space_id
            existing_doc.metadata_json = merged_metadata
            document = existing_doc
        else:
            doc_id = uuid.uuid4()
            document = KnowledgeDocument(
                id=doc_id,
                organization_id=tenant.organization_id,
                title=title,
                document_type=document_type,
                source_filename=filename,
                file_hash=file_hash,
                raw_content=extracted.full_text,
                embedding_model=self.embedding_provider.vector_space_id,
                metadata_json=merged_metadata,
            )
            db.add(document)

        # 2. Chunk extracted content
        chunks = self.chunker.chunk_extracted_content(extracted)
        if not chunks:
            from src.services.chunker import Chunk
            chunks = [
                Chunk(
                    chunk_index=0,
                    content=extracted.full_text.strip(),
                    char_start=0,
                    char_end=len(extracted.full_text),
                    page_number=1,
                    section_title=title,
                    token_count=max(1, len(extracted.full_text) // 4),
                )
            ]

        # 3. Batch compute embeddings
        chunk_texts = [c.content for c in chunks]
        embeddings = await self.embedding_provider.embed_documents(chunk_texts)
        active_space = self.embedding_provider.vector_space_id

        # 4. Insert chunks
        for c, emb in zip(chunks, embeddings):
            chunk_rec = DocumentChunk(
                id=uuid.uuid4(),
                document_id=doc_id,
                organization_id=tenant.organization_id,
                chunk_index=c.chunk_index,
                content=c.content,
                token_count=c.token_count,
                embedding=emb,
                embedding_model=active_space,
                metadata_json={
                    "section_title": c.section_title,
                    "char_start": c.char_start,
                    "char_end": c.char_end,
                    "page_number": c.page_number,
                },
            )
            db.add(chunk_rec)

        await db.commit()
        await db.refresh(document)

        return IngestResponse(
            document_id=document.id,
            title=document.title,
            document_type=document.document_type,
            chunks_count=len(chunks),
            total_characters=len(extracted.full_text),
            file_hash=file_hash,
            created_at=document.created_at,
        )

    async def list_documents(
        self,
        db: AsyncSession,
        tenant: TenantContext,
    ) -> DocumentListResponse:
        """Returns all knowledge documents strictly belonging to this organization"""
        query = (
            select(
                KnowledgeDocument,
                func.count(DocumentChunk.id).label("chunks_count"),
            )
            .outerjoin(DocumentChunk, DocumentChunk.document_id == KnowledgeDocument.id)
            .where(KnowledgeDocument.organization_id == tenant.organization_id)
            .group_by(KnowledgeDocument.id)
            .order_by(KnowledgeDocument.created_at.desc())
        )
        res = await db.execute(query)
        rows = res.all()

        summaries = [
            DocumentSummary(
                id=doc.id,
                organization_id=doc.organization_id,
                title=doc.title,
                document_type=doc.document_type,
                source_filename=doc.source_filename,
                file_hash=doc.file_hash,
                chunks_count=count or 0,
                created_at=doc.created_at,
                updated_at=doc.updated_at,
            )
            for doc, count in rows
        ]
        return DocumentListResponse(documents=summaries, total=len(summaries))

    async def delete_document(
        self,
        db: AsyncSession,
        tenant: TenantContext,
        document_id: uuid.UUID,
    ) -> bool:
        """Deletes document and cascades all vector chunks for tenant"""
        doc_res = await db.execute(
            select(KnowledgeDocument).where(
                KnowledgeDocument.id == document_id,
                KnowledgeDocument.organization_id == tenant.organization_id,
            )
        )
        doc = doc_res.scalar_one_or_none()
        if not doc:
            raise DocumentNotFoundException(str(document_id))

        await db.delete(doc)
        await db.commit()
        return True

    async def regenerate_document_embeddings(
        self,
        db: AsyncSession,
        tenant: TenantContext,
        document_id: uuid.UUID,
    ) -> int:
        """
        Safely regenerates chunks and vector embeddings for an existing document,
        migrating it into the active embedding provider's vector space.
        """
        doc_res = await db.execute(
            select(KnowledgeDocument).where(
                KnowledgeDocument.id == document_id,
                KnowledgeDocument.organization_id == tenant.organization_id,
            )
        )
        doc = doc_res.scalar_one_or_none()
        if not doc:
            raise DocumentNotFoundException(str(document_id))

        # 1. Remove previous chunks
        await db.execute(
            delete(DocumentChunk).where(DocumentChunk.document_id == document_id)
        )

        # 2. Re-chunk raw content
        chunks = self.chunker.chunk_text(doc.raw_content)
        if not chunks:
            from src.services.chunker import Chunk

            chunks = [
                Chunk(
                    chunk_index=0,
                    content=doc.raw_content.strip(),
                    char_start=0,
                    char_end=len(doc.raw_content),
                    page_number=1,
                    section_title=doc.title,
                    token_count=max(1, len(doc.raw_content) // 4),
                )
            ]

        # 3. Batch re-embed
        chunk_texts = [c.content for c in chunks]
        embeddings = await self.embedding_provider.embed_documents(chunk_texts)
        active_space = self.embedding_provider.vector_space_id

        # 4. Insert updated chunks
        for c, emb in zip(chunks, embeddings):
            chunk_rec = DocumentChunk(
                id=uuid.uuid4(),
                document_id=document_id,
                organization_id=tenant.organization_id,
                chunk_index=c.chunk_index,
                content=c.content,
                token_count=c.token_count,
                embedding=emb,
                embedding_model=active_space,
                metadata_json={
                    "section_title": c.section_title,
                    "char_start": c.char_start,
                    "char_end": c.char_end,
                    "page_number": c.page_number,
                },
            )
            db.add(chunk_rec)

        doc.embedding_model = active_space
        await db.commit()
        return len(chunks)


ingestion_service = IngestionService()
