"""Document Ingestion and Management Routes"""

import json
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession
from src.core.database import get_db
from src.core.errors import InvalidFileTypeException
from src.core.security import TenantContext, get_tenant_context
from src.models.schemas import (
    DocumentListResponse,
    DocumentTypeEnum,
    IngestResponse,
    IngestTextRequest,
)
from src.services.ingestion_service import ingestion_service

router = APIRouter(prefix="/api/v1/ai/documents", tags=["Knowledge Documents"])


@router.post("/text", response_model=IngestResponse, status_code=status.HTTP_201_CREATED)
async def ingest_document_text(
    data: IngestTextRequest,
    tenant: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """
    Ingest raw text or markdown rental policy/manual into the tenant's vector store.
    Authenticated via Fastify's authoritative inter-service proxy.
    """
    return await ingestion_service.ingest_text(db=db, tenant=tenant, data=data)


@router.post("/upload", response_model=IngestResponse, status_code=status.HTTP_201_CREATED)
async def ingest_document_file(
    file: UploadFile = File(..., description="PDF, TXT, or Markdown document"),
    title: str = Form(..., min_length=3, max_length=255, description="Document title"),
    document_type: DocumentTypeEnum = Form(
        default=DocumentTypeEnum.RENTAL_POLICY,
        description="Category: RENTAL_POLICY, EQUIPMENT_GUIDANCE, SAFETY_TERMS",
    ),
    metadata: Optional[str] = Form(
        default=None,
        description="Optional JSON-encoded metadata tags string",
    ),
    tenant: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """
    Upload and ingest a PDF, TXT, or MD document into the tenant's vector store.
    Extracts text, calculates SHA-256 hash, chunks text, and stores vector embeddings.
    """
    if not file.filename:
        raise InvalidFileTypeException("Uploaded file must have a filename")

    file_bytes = await file.read()
    if len(file_bytes) == 0:
        raise InvalidFileTypeException("Uploaded file is empty (0 bytes)")

    parsed_metadata = {}
    if metadata:
        try:
            parsed_metadata = json.loads(metadata)
        except Exception:
            pass

    return await ingestion_service.ingest_file(
        db=db,
        tenant=tenant,
        file_bytes=file_bytes,
        filename=file.filename,
        title=title,
        document_type=document_type.value,
        metadata=parsed_metadata,
    )


@router.get("", response_model=DocumentListResponse, status_code=status.HTTP_200_OK)
async def list_documents(
    tenant: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """List all knowledge documents ingested for this tenant organization"""
    return await ingestion_service.list_documents(db=db, tenant=tenant)


@router.delete("/{document_id}", status_code=status.HTTP_200_OK)
async def delete_document(
    document_id: uuid.UUID,
    tenant: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """Delete a document and all associated vector chunks for this organization"""
    await ingestion_service.delete_document(db=db, tenant=tenant, document_id=document_id)
    return {"success": True, "message": f"Document {document_id} and all vector chunks deleted"}


@router.post("/{document_id}/regenerate", status_code=status.HTTP_200_OK)
async def regenerate_document_embeddings(
    document_id: uuid.UUID,
    tenant: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """Regenerate vector embeddings for an existing document to migrate into the active vector space"""
    count = await ingestion_service.regenerate_document_embeddings(
        db=db, tenant=tenant, document_id=document_id
    )
    return {
        "success": True,
        "document_id": str(document_id),
        "chunks_regenerated": count,
        "vector_space": ingestion_service.embedding_provider.vector_space_id,
    }
