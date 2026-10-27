"""Google Gemini LLM Provider (Optional - Developer Owned Key)"""

from typing import Any, Dict, List, Tuple
import httpx
from src.config import settings
from src.core.errors import ProviderException
from src.services.llm.base import BaseLLMProvider


class GeminiLLMProvider(BaseLLMProvider):
    """
    LLM provider connecting to Google Gemini REST API.
    Disabled by default; activated only when LLM_PROVIDER="gemini" and GEMINI_API_KEY is populated.
    """

    def __init__(self, api_key: str | None = None, model: str | None = None):
        self.api_key = api_key or settings.GEMINI_API_KEY
        self.model = model or settings.GEMINI_LLM_MODEL

    @property
    def provider_name(self) -> str:
        return "gemini"

    async def generate_grounded_answer(
        self,
        query: str,
        context_chunks: List[Dict[str, Any]],
        system_prompt: str | None = None,
    ) -> Tuple[str, bool]:
        if not self.api_key:
            raise ProviderException(
                "Gemini",
                "GEMINI_API_KEY is not configured. Please supply an API key or use LLM_PROVIDER=mock",
            )

        if not context_chunks:
            return (
                "I cannot find specific guidance in your organization's policy documents regarding this question. "
                "Please consult your yard dispatch manager or fleet administrator for clarification.",
                False,
            )

        # Build context prompt
        context_text = "\n\n---\n\n".join(
            f"[Source: {c.get('document_title', 'Unknown')}, Section: {c.get('section_title', 'General')}]\n{c.get('content', '')}"
            for c in context_chunks
        )

        sys_instruction = (
            system_prompt
            or "You are FleetOps AI, an authoritative heavy equipment rental and yard operations assistant. "
            "Answer the user's question accurately and concisely, basing your response ONLY on the provided "
            "document snippets. If the context does not contain the answer, state that you do not have that information. "
            "Always cite the source document name and section."
        )

        user_content = f"CONTEXT:\n{context_text}\n\nUSER QUESTION:\n{query}"

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"
        payload = {
            "contents": [{"parts": [{"text": user_content}]}],
            "systemInstruction": {"parts": [{"text": sys_instruction}]},
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": 800,
            },
        }

        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code != 200:
                raise ProviderException("Gemini", f"HTTP {resp.status_code}: {resp.text}")
            data = resp.json()
            try:
                candidate = data["candidates"][0]
                answer = candidate["content"]["parts"][0]["text"]
                return (answer.strip(), True)
            except (KeyError, IndexError) as e:
                raise ProviderException("Gemini", f"Unexpected response structure: {str(e)}")
