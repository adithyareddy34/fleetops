"""Unit Tests for Embedding and LLM Providers (Mock and Optional Gemini)"""

import math
import pytest
from pydantic import ValidationError
from src.config import Settings
from src.core.errors import ProviderException
from src.services.embeddings.gemini import GeminiEmbeddingProvider
from src.services.embeddings.mock import MockEmbeddingProvider
from src.services.llm.gemini import GeminiLLMProvider
from src.services.llm.mock import MockLLMProvider


def cosine_similarity(v1: list[float], v2: list[float]) -> float:
    return sum(a * b for a, b in zip(v1, v2))


@pytest.mark.asyncio
async def test_mock_embedding_provider_properties():
    provider = MockEmbeddingProvider(dimension=768)
    assert provider.dimension == 768
    assert provider.provider_name == "mock"

    vec = await provider.embed_query("Excavator hydraulic fluid policy")
    assert len(vec) == 768

    # Verify unit vector length (L2 norm == 1.0)
    norm = math.sqrt(sum(x * x for x in vec))
    assert abs(norm - 1.0) < 1e-5


@pytest.mark.asyncio
async def test_mock_embedding_semantic_correlation():
    provider = MockEmbeddingProvider(dimension=768)

    # Two queries regarding equipment fuel penalty
    v_fuel_1 = await provider.embed_query("Fuel deficit penalty for return machinery")
    v_fuel_2 = await provider.embed_query("What happens if fuel is not full on return?")

    # Unrelated query
    v_unrelated = await provider.embed_query("Corporate payroll and bonus compensation strategy")

    sim_related = cosine_similarity(v_fuel_1, v_fuel_2)
    sim_unrelated = cosine_similarity(v_fuel_1, v_unrelated)

    # Related texts sharing terminology should have significantly higher similarity
    assert sim_related > sim_unrelated
    assert sim_related > 0.25


@pytest.mark.asyncio
async def test_mock_llm_provider_grounded_synthesis():
    llm = MockLLMProvider()
    assert llm.provider_name == "mock"

    context = [
        {
            "content": "The late return grace period is 60 minutes. Overdue equipment incurs a 1.5x hourly rate penalty.",
            "document_title": "Apex Rental Policy 2026",
            "section_title": "Late Returns",
        }
    ]

    answer, is_grounded = await llm.generate_grounded_answer(
        query="What is the late return penalty?",
        context_chunks=context,
    )

    assert is_grounded is True
    assert "Apex Rental Policy 2026" in answer
    assert "1.5x" in answer
    assert "grace period" in answer.lower()


@pytest.mark.asyncio
async def test_mock_llm_provider_empty_context():
    llm = MockLLMProvider()

    answer, is_grounded = await llm.generate_grounded_answer(
        query="Can I take the bulldozer to another country?",
        context_chunks=[],
    )

    assert is_grounded is False
    assert "cannot find specific guidance" in answer


@pytest.mark.asyncio
async def test_gemini_providers_require_api_key():
    emb = GeminiEmbeddingProvider(api_key="")
    with pytest.raises(ProviderException) as exc_emb:
        await emb.embed_query("test")
    assert "GEMINI_API_KEY is not configured" in str(exc_emb.value)

    llm = GeminiLLMProvider(api_key="")
    with pytest.raises(ProviderException) as exc_llm:
        await llm.generate_grounded_answer("test", [{"content": "sample"}])
    assert "GEMINI_API_KEY is not configured" in str(exc_llm.value)


@pytest.mark.parametrize("provider", ["EMBEDDING_PROVIDER", "LLM_PROVIDER"])
@pytest.mark.parametrize("key", [None, "", "   "])
def test_production_gemini_requires_key(monkeypatch, provider, key):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    if key is not None:
        monkeypatch.setenv("GEMINI_API_KEY", key)
    with pytest.raises(ValidationError, match="Set GEMINI_API_KEY"):
        Settings(_env_file=None, ENVIRONMENT="production", **{provider: "gemini"})


def test_production_mock_needs_no_gemini_key():
    Settings(
        _env_file=None,
        ENVIRONMENT="production",
        EMBEDDING_PROVIDER="mock",
        LLM_PROVIDER="mock",
        GEMINI_API_KEY="",
    )


def test_production_gemini_accepts_configured_key():
    Settings(_env_file=None, ENVIRONMENT="production", LLM_PROVIDER="gemini", GEMINI_API_KEY="test-only")
