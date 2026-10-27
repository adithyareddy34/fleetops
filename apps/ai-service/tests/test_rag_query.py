"""Integration Tests for RAG Semantic Search and Grounded Citations"""

import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession


@pytest.fixture
async def seeded_policy(
    client: AsyncClient,
    org_a_id: uuid.UUID,
    auth_headers,
):
    headers = auth_headers(org_a_id)
    doc = {
        "title": "Standard Commercial Rental Terms & Yard Policy 2026",
        "document_type": "RENTAL_POLICY",
        "content": (
            "# Section 1: Equipment Return and Grace Period\n"
            "A standard 60-minute grace period applies to all machinery returns. "
            "Returns exceeding the 60-minute grace period incur an overdue late fee calculated at 1.5x the standard hourly tariff.\n\n"
            "# Section 2: Fuel Deficit Surcharges\n"
            "All equipment is dispatched from the yard with a 100% full fuel tank. "
            "Machines returned with deficient fuel levels are assessed a refueling penalty of 75 rupees per 1% deficit.\n\n"
            "# Section 3: Operator Licensing & Certification\n"
            "Operation of hydraulic excavators, mobile cranes, and motor graders requires a certified operator holding a valid Tier-1 Heavy Machinery License."
        ),
        "metadata": {"author": "Fleet Operations Legal", "year": 2026},
    }
    res = await client.post("/api/v1/ai/documents/text", json=doc, headers=headers)
    assert res.status_code == 201
    return res.json()


@pytest.mark.asyncio
async def test_rag_query_late_fee_policy(
    client: AsyncClient,
    org_a_id: uuid.UUID,
    auth_headers,
    seeded_policy,
):
    headers = auth_headers(org_a_id)
    query_payload = {
        "query": "What is the penalty for returning machinery late?",
        "top_k": 3,
        "similarity_threshold": 0.20,
    }

    res = await client.post("/api/v1/ai/query", json=query_payload, headers=headers)
    assert res.status_code == 200
    data = res.json()

    assert data["is_grounded"] is True
    assert len(data["citations"]) >= 1
    # Verify citations attribute to the correct document
    citation = data["citations"][0]
    assert "Standard Commercial Rental Terms" in citation["document_title"]
    assert citation["similarity_score"] > 0.20

    # Verify grounded answer content
    answer = data["answer"].lower()
    assert "1.5x" in answer or "grace period" in answer or "60" in answer


@pytest.mark.asyncio
async def test_rag_query_fuel_policy(
    client: AsyncClient,
    org_a_id: uuid.UUID,
    auth_headers,
    seeded_policy,
):
    headers = auth_headers(org_a_id)
    query_payload = {
        "query": "How is the fuel deficit charge calculated upon return?",
        "top_k": 3,
        "similarity_threshold": 0.15,
    }

    res = await client.post("/api/v1/ai/query", json=query_payload, headers=headers)
    assert res.status_code == 200
    data = res.json()

    assert data["is_grounded"] is True
    assert len(data["citations"]) >= 1
    answer = data["answer"].lower()
    assert "fuel" in answer
    assert "75" in answer or "100%" in answer


@pytest.mark.asyncio
async def test_rag_query_off_topic_refusal(
    client: AsyncClient,
    org_a_id: uuid.UUID,
    auth_headers,
    seeded_policy,
):
    headers = auth_headers(org_a_id)
    query_payload = {
        "query": "What is the capital of France and how do I bake sourdough bread?",
        "top_k": 3,
        "similarity_threshold": 0.55,  # High cutoff for unrelated query
    }

    res = await client.post("/api/v1/ai/query", json=query_payload, headers=headers)
    assert res.status_code == 200
    data = res.json()

    # Off-topic question should not match policy documents
    assert data["is_grounded"] is False
    assert "cannot find specific guidance" in data["answer"].lower()
