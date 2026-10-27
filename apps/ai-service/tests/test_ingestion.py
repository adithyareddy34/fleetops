"""Integration Tests for Document Ingestion and Vector Storage in PostgreSQL"""

import io
import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from src.models.document import DocumentChunk, KnowledgeDocument


@pytest.mark.asyncio
async def test_ingest_text_document(
    client: AsyncClient,
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    auth_headers,
):
    headers = auth_headers(org_a_id)
    payload = {
        "title": "Yard Dispatch and Equipment Check-in Policy",
        "document_type": "RENTAL_POLICY",
        "content": (
            "All machinery dispatched from yard must undergo a 4-point safety inspection. "
            "Hydraulic fluid levels, track tension, and emergency stop mechanisms must be tested. "
            "A return fuel level deficit is penalized at 75 rupees per percentage point."
        ),
        "metadata": {"version": "2026.1", "department": "Yard Operations"},
    }

    response = await client.post("/api/v1/ai/documents/text", json=payload, headers=headers)
    assert response.status_code == 201
    data = response.json()

    assert data["title"] == payload["title"]
    assert data["document_type"] == "RENTAL_POLICY"
    assert data["chunks_count"] >= 1
    doc_id = uuid.UUID(data["document_id"])

    # Verify database persistence
    doc_in_db = await db_session.get(KnowledgeDocument, doc_id)
    assert doc_in_db is not None
    assert doc_in_db.organization_id == org_a_id

    # Verify vector chunks created with pgvector column
    chunks_res = await db_session.execute(
        select(DocumentChunk).where(DocumentChunk.document_id == doc_id)
    )
    chunks = chunks_res.scalars().all()
    assert len(chunks) == data["chunks_count"]
    for c in chunks:
        assert c.organization_id == org_a_id
        assert len(c.embedding) == 768


@pytest.mark.asyncio
async def test_ingest_file_upload(
    client: AsyncClient,
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    auth_headers,
):
    headers = auth_headers(org_a_id)
    file_content = b"# Komatsu PC210 Operating Guide\nEnsure boom lockout pin is disengaged before ignition."
    files = {"file": ("komatsu_manual.txt", file_content, "text/plain")}
    form_data = {
        "title": "Komatsu PC210 Operating Manual",
        "document_type": "EQUIPMENT_GUIDANCE",
    }

    response = await client.post(
        "/api/v1/ai/documents/upload",
        files=files,
        data=form_data,
        headers=headers,
    )
    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "Komatsu PC210 Operating Manual"
    assert data["document_type"] == "EQUIPMENT_GUIDANCE"


@pytest.mark.asyncio
async def test_list_and_delete_documents(
    client: AsyncClient,
    db_session: AsyncSession,
    org_a_id: uuid.UUID,
    auth_headers,
):
    headers = auth_headers(org_a_id)

    # Ingest document
    payload = {
        "title": "Terms of Heavy Machinery Rental",
        "document_type": "SAFETY_TERMS",
        "content": "Customers must provide licensed operators for all excavators exceeding 15 tonnes.",
    }
    ingest_res = await client.post("/api/v1/ai/documents/text", json=payload, headers=headers)
    doc_id = ingest_res.json()["document_id"]

    # List documents
    list_res = await client.get("/api/v1/ai/documents", headers=headers)
    assert list_res.status_code == 200
    docs = list_res.json()["documents"]
    assert len(docs) == 1
    assert docs[0]["id"] == doc_id

    # Delete document
    del_res = await client.delete(f"/api/v1/ai/documents/{doc_id}", headers=headers)
    assert del_res.status_code == 200

    # Verify cascaded deletion in database
    remaining_docs = await db_session.execute(
        select(func.count(KnowledgeDocument.id)).where(KnowledgeDocument.organization_id == org_a_id)
    )
    assert remaining_docs.scalar() == 0

    remaining_chunks = await db_session.execute(
        select(func.count(DocumentChunk.id)).where(DocumentChunk.organization_id == org_a_id)
    )
    assert remaining_chunks.scalar() == 0
