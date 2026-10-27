from src.config import settings
from src.services.llm.base import BaseLLMProvider
from src.services.llm.mock import MockLLMProvider
from src.services.llm.gemini import GeminiLLMProvider


def get_llm_provider() -> BaseLLMProvider:
    """Factory creating configured LLM provider"""
    if settings.LLM_PROVIDER == "gemini" and settings.GEMINI_API_KEY:
        return GeminiLLMProvider()
    return MockLLMProvider()


__all__ = [
    "BaseLLMProvider",
    "MockLLMProvider",
    "GeminiLLMProvider",
    "get_llm_provider",
]
