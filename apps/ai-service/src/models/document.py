"""SQLAlchemy Models for Tenant-Scoped Knowledge Documents and Vector Chunks"""

import uuid
from datetime import datetime
from typing import Any, Optional
from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from src.config import settings
from src.core.database import Base


class KnowledgeDocument(Base):
    """
    Parent document containing policy text or equipment manual.
    Strictly scoped to organization_id for multi-tenant isolation.
    """
    __tablename__ = "knowledge_documents"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    document_type = Column(String(50), nullable=False, default="RENTAL_POLICY")
    source_filename = Column(String(255), nullable=True)
    file_hash = Column(String(64), nullable=False, index=True)
    raw_content = Column(Text, nullable=False)
    embedding_model = Column(String(100), nullable=False, default="mock:subword-768-v1")
    metadata_json = Column(JSON, nullable=True, default=dict)

    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    chunks = relationship(
        "DocumentChunk",
        back_populates="document",
        cascade="all, delete-orphan",
        order_by="DocumentChunk.chunk_index",
    )

    __table_args__ = (
        Index("ix_knowledge_docs_org_type", "organization_id", "document_type"),
        Index("ix_knowledge_docs_org_hash", "organization_id", "file_hash"),
    )


class DocumentChunk(Base):
    """
    Individual chunk with pgvector embedding and source attribution metadata.
    Redundantly stores organization_id to enforce multi-tenant filtering directly in vector searches.
    """
    __tablename__ = "document_chunks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    document_id = Column(
        UUID(as_uuid=True),
        ForeignKey("knowledge_documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    organization_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    chunk_index = Column(Integer, nullable=False)
    content = Column(Text, nullable=False)
    token_count = Column(Integer, nullable=False, default=0)
    embedding = Column(Vector(settings.EMBEDDING_DIMENSION), nullable=False)
    embedding_model = Column(String(100), nullable=False, default="mock:subword-768-v1")
    metadata_json = Column(JSON, nullable=True, default=dict)

    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    document = relationship("KnowledgeDocument", back_populates="chunks")

    __table_args__ = (
        Index("ix_document_chunks_org_id", "organization_id"),
        Index("ix_document_chunks_doc_chunk", "document_id", "chunk_index"),
    )
