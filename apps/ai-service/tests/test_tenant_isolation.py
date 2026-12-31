"""Cross-Tenant Boundary Isolation and Negative Security Tests"""

import uuid
import pytest
from httpx import AsyncClient
from src.config import settings


@pytest.mark.asyncio
async def test_cross_tenant_document_isolation(
    client: AsyncClient,
    org_a_id: uuid.UUID,
    org_b_id: uuid.UUID,
    auth_headers,
):
    headers_a = auth_headers(org_a_id)
    headers_b = auth_headers(org_b_id)

    # 1. Ingest distinct territorial policies for Org A and Org B
    doc_a = {
        "title": "Apex Rentals Regional Operating Boundaries",
        "document_type": "RENTAL_POLICY",
        "content": "All Apex machinery operates strictly within Bangalore Industrial Hub. Cross-state transit is prohibited.",
    }
    res_a = await client.post("/api/v1/ai/documents/text", json=doc_a, headers=headers_a)
    assert res_a.status_code == 201
    doc_a_id = res_a.json()["document_id"]

    doc_b = {
        "title": "Titan Fleet Mumbai Operating Protocol",
        "document_type": "RENTAL_POLICY",
        "content": "Titan fleet machines are licensed exclusively for the Mumbai Metropolitan Region and JNPT Port zone.",
    }
    res_b = await client.post("/api/v1/ai/documents/text", json=doc_b, headers=headers_b)
    assert res_b.status_code == 201
    doc_b_id = res_b.json()["document_id"]

    # 2. Org A queries operating zone -> Must ONLY receive Org A's Bangalore policy
    query_a = await client.post(
        "/api/v1/ai/query",
        json={"query": "Where does machinery operate?", "similarity_threshold": 0.10},
        headers=headers_a,
    )
    assert query_a.status_code == 200
    data_a = query_a.json()
    assert data_a["is_grounded"] is True
    assert "Bangalore" in data_a["answer"]
    assert "Mumbai" not in data_a["answer"]
    # Check citation IDs
    assert all(c["document_id"] == doc_a_id for c in data_a["citations"])

    # 3. Org B queries operating zone -> Must ONLY receive Org B's Mumbai policy
    query_b = await client.post(
        "/api/v1/ai/query",
        json={"query": "Where does machinery operate?", "similarity_threshold": 0.10},
        headers=headers_b,
    )
    assert query_b.status_code == 200
    data_b = query_b.json()
    assert data_b["is_grounded"] is True
    assert "Mumbai" in data_b["answer"]
    assert "Bangalore" not in data_b["answer"]
    assert all(c["document_id"] == doc_b_id for c in data_b["citations"])

    # 4. Cross-tenant listing: Org A cannot see Org B's documents
    list_a = await client.get("/api/v1/ai/documents", headers=headers_a)
    assert list_a.status_code == 200
    docs_a = list_a.json()["documents"]
    assert len(docs_a) == 1
    assert docs_a[0]["id"] == doc_a_id

    # 5. Cross-tenant deletion attempt: Org B attempts to delete Org A's document -> 404
    del_attempt = await client.delete(f"/api/v1/ai/documents/{doc_a_id}", headers=headers_b)
    assert del_attempt.status_code == 404
    assert del_attempt.json()["error"]["code"] == "DOCUMENT_NOT_FOUND"


@pytest.mark.asyncio
async def test_inter_service_authentication_enforcement(
    client: AsyncClient,
    org_a_id: uuid.UUID,
):
    # 1. Missing X-Internal-Service-Key
    res_no_key = await client.post(
        "/api/v1/ai/query",
        json={"query": "test query"},
        headers={"X-Organization-Id": str(org_a_id)},
    )
    assert res_no_key.status_code == 401
    assert res_no_key.json()["error"]["code"] == "UNAUTHORIZED"

    # 2. Invalid X-Internal-Service-Key
    res_bad_key = await client.post(
        "/api/v1/ai/query",
        json={"query": "test query"},
        headers={
            "X-Internal-Service-Key": "tampered_fake_key_999",
            "X-Organization-Id": str(org_a_id),
        },
    )
    assert res_bad_key.status_code == 401
    assert res_bad_key.json()["error"]["code"] == "UNAUTHORIZED"

    # 3. Missing X-Organization-Id
    res_no_org = await client.post(
        "/api/v1/ai/query",
        json={"query": "test query"},
        headers={"X-Internal-Service-Key": settings.INTERNAL_SERVICE_KEY},
    )
    assert res_no_org.status_code == 400
    assert res_no_org.json()["error"]["code"] == "ORGANIZATION_CONTEXT_REQUIRED"

    # 4. Malformed UUID in X-Organization-Id
    res_bad_uuid = await client.post(
        "/api/v1/ai/query",
        json={"query": "test query"},
        headers={
            "X-Internal-Service-Key": settings.INTERNAL_SERVICE_KEY,
            "X-Organization-Id": "not-a-valid-uuid",
        },
    )
    assert res_bad_uuid.status_code == 400
    assert res_bad_uuid.json()["error"]["code"] == "ORGANIZATION_CONTEXT_REQUIRED"
