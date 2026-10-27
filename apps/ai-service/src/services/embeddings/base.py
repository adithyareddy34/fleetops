"""Base Abstract Interface for Embedding Providers"""

from abc import ABC, abstractmethod
from typing import List


class BaseEmbeddingProvider(ABC):
    """Abstract embedding provider enabling seamless swap between Mock and Gemini"""

    @property
    @abstractmethod
    def dimension(self) -> int:
        """Vector output dimension (e.g., 768)"""
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Name of the provider for metrics and audit"""
        pass

    @abstractmethod
    async def embed_query(self, text: str) -> List[float]:
        """Generate embedding vector for a search query"""
        pass

    @abstractmethod
    async def embed_documents(self, texts: List[str]) -> List[List[float]]:
        """Generate embedding vectors for a batch of document chunks"""
        pass
