"""Deterministic Local Mock Embedding Provider for Offline Testing and Development"""

import hashlib
import math
import random
import re
from typing import List
from src.services.embeddings.base import BaseEmbeddingProvider

STOP_WORDS = {
    "a", "an", "the", "in", "on", "at", "for", "to", "of", "and", "or",
    "is", "are", "was", "were", "be", "been", "being", "have", "has", "had",
    "do", "does", "did", "what", "which", "who", "whom", "this", "that",
    "these", "those", "am", "it", "its", "by", "as", "if", "where", "when",
    "how", "why", "can", "could", "would", "should", "will"
}


class MockEmbeddingProvider(BaseEmbeddingProvider):
    """
    Generates deterministic, unit-normalized dense vectors of length dimension.
    Uses Johnson-Lindenstrauss random projection of token hashes so semantically
    related texts sharing significant terms yield high cosine similarity (>0.4),
    while unrelated texts yield near-zero similarity.
    Requires zero network calls and operates 100% offline.
    """

    def __init__(self, dimension: int = 768):
        self._dim = dimension

    @property
    def dimension(self) -> int:
        return self._dim

    @property
    def provider_name(self) -> str:
        return "mock"

    @property
    def model_name(self) -> str:
        return "subword-768-v1"

    def _generate_vector(self, text: str) -> List[float]:
        raw_tokens = re.findall(r"\b[a-zA-Z0-9_\-]+\b", text.lower())
        tokens = [t for t in raw_tokens if t not in STOP_WORDS and len(t) > 1]
        if not tokens:
            tokens = raw_tokens or ["empty"]

        vec = [0.0] * self._dim
        for t in tokens:
            seed = int.from_bytes(hashlib.sha256(t.encode("utf-8")).digest()[:8], "big")
            rng = random.Random(seed)
            for i in range(self._dim):
                vec[i] += rng.gauss(0.0, 1.0)

            # Stemming projection for common English inflections (e.g., returns -> return, machinery -> machine)
            for sfx in ["ing", "ery", "ers", "ed", "es", "s"]:
                if t.endswith(sfx) and len(t) - len(sfx) >= 3:
                    stem = t[:-len(sfx)]
                    s_seed = int.from_bytes(hashlib.sha256(f"stem_{stem}".encode("utf-8")).digest()[:8], "big")
                    s_rng = random.Random(s_seed)
                    for i in range(self._dim):
                        vec[i] += s_rng.gauss(0.0, 0.85)
                    break

            # Character 3-gram shingles for morphological and spelling variations
            if len(t) >= 4:
                for k in range(len(t) - 2):
                    gram = t[k : k + 3]
                    g_seed = int.from_bytes(hashlib.sha256(f"gram_{gram}".encode("utf-8")).digest()[:8], "big")
                    g_rng = random.Random(g_seed)
                    for i in range(self._dim):
                        vec[i] += g_rng.gauss(0.0, 0.35)

        # Bigrams for phrase preservation
        for i in range(len(tokens) - 1):
            bg = f"{tokens[i]}_{tokens[i+1]}"
            seed = int.from_bytes(hashlib.sha256(bg.encode("utf-8")).digest()[:8], "big")
            rng = random.Random(seed)
            for j in range(self._dim):
                vec[j] += rng.gauss(0.0, 0.5)

        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 0:
            return [x / norm for x in vec]
        val = 1.0 / math.sqrt(self._dim)
        return [val] * self._dim

    async def embed_query(self, text: str) -> List[float]:
        return self._generate_vector(text)

    async def embed_documents(self, texts: List[str]) -> List[List[float]]:
        return [self._generate_vector(t) for t in texts]
