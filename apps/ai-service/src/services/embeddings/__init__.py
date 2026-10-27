from src.config import settings
from src.services.embeddings.base import BaseEmbeddingProvider
from src.services.embeddings.mock import MockEmbeddingProvider
from src.services.embeddings.gemini import GeminiEmbeddingProvider


def get_embedding_provider() -> BaseEmbeddingProvider:
    """Factory creating configured embedding provider"""
    if settings.EMBEDDING_PROVIDER == "gemini" and settings.GEMINI_API_KEY:
        return GeminiEmbeddingProvider()
    return MockEmbeddingProvider(dimension=settings.EMBEDDING_DIMENSION)


__all__ = [
    "BaseEmbeddingProvider",
    "MockEmbeddingProvider",
    "GeminiEmbeddingProvider",
    "get_embedding_provider",
]
