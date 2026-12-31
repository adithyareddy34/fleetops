"""Base Abstract Interface for Large Language Model Providers"""

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Tuple


class BaseLLMProvider(ABC):
    """Abstract LLM provider enabling grounded synthesis and citations"""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Name of the provider for audit tracking"""
        pass

    @abstractmethod
    async def generate_grounded_answer(
        self,
        query: str,
        context_chunks: List[Dict[str, Any]],
        system_prompt: str | None = None,
    ) -> Tuple[str, bool]:
        """
        Synthesizes an answer grounded strictly in retrieved context chunks.
        Returns: Tuple of (answer_text, is_grounded_flag)
        """
        pass
