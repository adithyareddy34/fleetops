"""Pydantic Request and Response Schemas for FleetOps AI Service"""

import uuid
from datetime import datetime
from enum import Enum
from typing import Any, Optional
from pydantic import BaseModel, Field, ConfigDict


class DocumentTypeEnum(str, Enum):
    RENTAL_POLICY = "RENTAL_POLICY"
    EQUIPMENT_GUIDANCE = "EQUIPMENT_GUIDANCE"
    SAFETY_TERMS = "SAFETY_TERMS"
    GENERAL = "GENERAL"


# --- Document Ingestion Schemas ---

class IngestTextRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=255, description="Document title")
    document_type: DocumentTypeEnum = Field(
        default=DocumentTypeEnum.RENTAL_POLICY,
        description="Category of the document",
    )
    content: str = Field(
        ...,
        min_length=10,
        description="Raw plain text or markdown of policy or guidance document",
    )
    metadata: Optional[dict[str, Any]] = Field(
        default_factory=dict,
        description="Custom key-value metadata tags",
    )


class IngestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    document_id: uuid.UUID
    title: str
    document_type: str
    chunks_count: int
    total_characters: int
    file_hash: str
    created_at: datetime


class DocumentSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    title: str
    document_type: str
    source_filename: Optional[str]
    file_hash: str
    chunks_count: int
    created_at: datetime
    updated_at: datetime


class DocumentListResponse(BaseModel):
    documents: list[DocumentSummary]
    total: int


# --- RAG Query & Citation Schemas ---

class RAGQueryRequest(BaseModel):
    query: str = Field(
        ...,
        min_length=2,
        max_length=1000,
        description="Natural language question regarding rental policies or equipment manuals",
    )
    document_type: Optional[DocumentTypeEnum] = Field(
        default=None,
        description="Optional filter to restrict retrieval to a specific document category",
    )
    top_k: int = Field(
        default=4,
        ge=1,
        le=10,
        description="Maximum number of context chunks to retrieve",
    )
    similarity_threshold: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Minimum cosine similarity cutoff (defaults to server config)",
    )


class Citation(BaseModel):
    document_id: uuid.UUID
    document_title: str
    document_type: str
    chunk_index: int
    section_title: Optional[str] = None
    page_number: Optional[int] = None
    similarity_score: float = Field(..., description="Cosine similarity score (0.0 to 1.0)")
    snippet: str = Field(..., description="Excerpt from the source document supporting the answer")


class RAGQueryResponse(BaseModel):
    query: str
    answer: str
    citations: list[Citation]
    confidence_score: float
    retrieved_chunks_count: int
    provider_used: str
    is_grounded: bool = Field(
        ...,
        description="True if the response is directly supported by retrieved tenant policy chunks",
    )
