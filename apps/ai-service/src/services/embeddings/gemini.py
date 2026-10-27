"""Google Gemini Embedding Provider (Optional - Developer Owned Key)"""

from typing import List
import httpx
from src.config import settings
from src.core.errors import ProviderException
from src.services.embeddings.base import BaseEmbeddingProvider


class GeminiEmbeddingProvider(BaseEmbeddingProvider):
    """
    Embedding provider connecting to Google Gemini REST API.
    Disabled by default; activated only if EMBEDDING_PROVIDER="gemini" and GEMINI_API_KEY is present.
    """

    def __init__(self, api_key: str | None = None, model: str | None = None):
        self.api_key = api_key or settings.GEMINI_API_KEY
        self.model = model or settings.GEMINI_EMBEDDING_MODEL
        self._dim = settings.EMBEDDING_DIMENSION

    @property
    def dimension(self) -> int:
        return self._dim

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def model_name(self) -> str:
        return self.model

    async def _embed_single(self, text: str, title: str | None = None) -> List[float]:
        if not self.api_key:
            raise ProviderException(
                "Gemini",
                "GEMINI_API_KEY is not configured. Please supply an API key or use EMBEDDING_PROVIDER=mock",
            )

        # 1. Attempt official google-genai SDK if available
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=self.api_key)
            cfg = types.EmbedContentConfig(output_dimensionality=self._dim) if self._dim else None
            resp = client.models.embed_content(
                model=self.model,
                contents=text,
                config=cfg,
            )
            if hasattr(resp, "embeddings") and resp.embeddings:
                vec = list(resp.embeddings[0].values)
                return vec[: self._dim]
            if hasattr(resp, "embedding") and resp.embedding:
                vec = list(resp.embedding.values)
                return vec[: self._dim]
        except (ImportError, Exception):
            # Fallback to direct Generative Language HTTP REST protocol
            pass

        # 2. Direct HTTP REST protocol fallback with explicit output dimensionality
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:embedContent?key={self.api_key}"
        payload = {
            "model": f"models/{self.model}",
            "content": {"parts": [{"text": text}]},
            "outputDimensionality": self._dim,
        }
        if title:
            payload["title"] = title

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code != 200:
                raise ProviderException("Gemini", f"HTTP {resp.status_code}: {resp.text}")
            data = resp.json()
            vec = data["embedding"]["values"]
            return vec[: self._dim]

    async def embed_query(self, text: str) -> List[float]:
        return await self._embed_single(text)

    async def embed_documents(self, texts: List[str]) -> List[List[float]]:
        # Process sequentially or in small concurrency pool
        results = []
        for text in texts:
            vec = await self._embed_single(text)
            results.append(vec)
        return results
