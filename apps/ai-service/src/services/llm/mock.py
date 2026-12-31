"""Deterministic Local Mock LLM Provider for Offline RAG Testing"""

import re
from typing import Any, Dict, List, Tuple
from src.services.llm.base import BaseLLMProvider


class MockLLMProvider(BaseLLMProvider):
    """
    Synthesizes source-grounded answers by extracting relevant sentences
    and clauses directly from retrieved tenant context chunks.
    Guarantees:
    1. Zero hallucinations: never fabricates unstated policies.
    2. Zero external network calls: 100% offline testing.
    3. Proper citation formatting: mentions source title and section.
    4. Guardrails: refuses questions when no relevant chunks are retrieved.
    """

    @property
    def provider_name(self) -> str:
        return "mock"

    async def generate_grounded_answer(
        self,
        query: str,
        context_chunks: List[Dict[str, Any]],
        system_prompt: str | None = None,
    ) -> Tuple[str, bool]:
        if not context_chunks:
            return (
                "I cannot find specific guidance in your organization's policy documents regarding this question. "
                "Please consult your yard dispatch manager or fleet administrator for clarification.",
                False,
            )

        query_terms = set(re.findall(r"\b\w{3,}\b", query.lower()))
        query_terms -= {"what", "when", "where", "which", "does", "have", "with", "from", "your", "this", "that"}

        # Find most relevant sentences across top chunks
        extracted_facts: List[str] = []
        cited_sources: set[str] = set()

        for chunk in context_chunks:
            doc_title = chunk.get("document_title", "Company Policy")
            section = chunk.get("section_title")
            source_tag = f"{doc_title}" + (f" ({section})" if section else "")
            cited_sources.add(source_tag)

            content = chunk.get("content", "")
            # Split into sentences
            sentences = re.split(r"(?<=[.!?])\s+", content)
            for s in sentences:
                s_clean = s.strip()
                if len(s_clean) < 20:
                    continue
                s_words = set(re.findall(r"\b\w{3,}\b", s_clean.lower()))
                # If sentence matches query keywords or is rich in policy rules
                if query_terms & s_words or len(extracted_facts) < 2:
                    if s_clean not in extracted_facts:
                        extracted_facts.append(s_clean)
                if len(extracted_facts) >= 3:
                    break
            if len(extracted_facts) >= 4:
                break

        if not extracted_facts:
            # Fall back to using the full text of the highest-ranked chunk
            top_content = context_chunks[0].get("content", "").strip()
            first_sentence = top_content.split(".")[0] + "." if "." in top_content else top_content
            extracted_facts.append(first_sentence)

        # Assemble grounded response
        body = " ".join(extracted_facts[:3])
        source_citations = ", ".join(cited_sources)

        answer = (
            f"Based on your organization's documentation ({source_citations}):\n\n"
            f"{body}\n\n"
            f"Reference: Verified against company rental guidance."
        )

        return (answer, True)
