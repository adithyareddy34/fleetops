"""Validated Document Chunking with Boundary Alignment and Section Tracking"""

import re
from dataclasses import dataclass
from typing import List, Optional
from src.services.text_extractor import ExtractedContent


@dataclass
class Chunk:
    chunk_index: int
    content: str
    char_start: int
    char_end: int
    page_number: Optional[int]
    section_title: Optional[str]
    token_count: int


class TextChunker:
    """
    Splits document text into overlapping chunks, respecting paragraph,
    sentence, and section boundaries to preserve semantic coherence.
    """

    def __init__(self, chunk_size: int = 600, chunk_overlap: int = 100):
        if chunk_overlap >= chunk_size:
            raise ValueError("chunk_overlap must be strictly less than chunk_size")
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def chunk_extracted_content(self, extracted: ExtractedContent) -> List[Chunk]:
        """Chunks multi-page or single-page extracted document"""
        all_chunks: List[Chunk] = []
        global_char_offset = 0
        current_chunk_idx = 0

        for page_num, page_text in extracted.pages:
            page_chunks = self.chunk_text(
                text=page_text,
                page_number=page_num,
                base_index=current_chunk_idx,
                start_offset=global_char_offset,
            )
            all_chunks.extend(page_chunks)
            current_chunk_idx += len(page_chunks)
            global_char_offset += len(page_text) + 2  # account for join separator

        return all_chunks

    def chunk_text(
        self,
        text: str,
        page_number: Optional[int] = None,
        base_index: int = 0,
        start_offset: int = 0,
    ) -> List[Chunk]:
        """Splits a single block of text into structured Chunks"""
        text = text.strip()
        if not text:
            return []

        chunks: List[Chunk] = []
        current_pos = 0
        text_length = len(text)
        current_section: Optional[str] = None

        # Regex for markdown headings
        heading_pattern = re.compile(r"^(?:#{1,4}\s+|[A-Z0-9\.\-\s]{3,40}:)(.+)$", re.MULTILINE)

        while current_pos < text_length:
            target_end = min(current_pos + self.chunk_size, text_length)

            if target_end == text_length:
                chunk_text = text[current_pos:].strip()
                split_end = text_length
            else:
                # 1. Try to find a paragraph break within the last 20% of the chunk
                search_window_start = max(current_pos + int(self.chunk_size * 0.7), current_pos)
                window = text[search_window_start:target_end]

                para_break = window.rfind("\n\n")
                if para_break != -1:
                    split_end = search_window_start + para_break + 2
                else:
                    # 2. Try sentence ending (., !, ?)
                    sentence_match = list(re.finditer(r"[\.!?]\s+", window))
                    if sentence_match:
                        last_sentence = sentence_match[-1]
                        split_end = search_window_start + last_sentence.end()
                    else:
                        # 3. Try space boundary
                        space_break = window.rfind(" ")
                        if space_break != -1:
                            split_end = search_window_start + space_break + 1
                        else:
                            # Hard split
                            split_end = target_end

                chunk_text = text[current_pos:split_end].strip()

            # Look for section header inside this chunk or preceding it
            matches = list(heading_pattern.finditer(chunk_text))
            if matches:
                current_section = matches[0].group(1).strip()

            # Approximate token count (roughly 4 characters per token for English text)
            token_count = max(1, len(chunk_text) // 4)

            if len(chunk_text) >= 15:  # Filter out trivial residual fragments
                chunks.append(
                    Chunk(
                        chunk_index=base_index + len(chunks),
                        content=chunk_text,
                        char_start=start_offset + current_pos,
                        char_end=start_offset + split_end,
                        page_number=page_number,
                        section_title=current_section,
                        token_count=token_count,
                    )
                )

            if split_end >= text_length:
                break

            # Advance by step (chunk_size - chunk_overlap)
            step = max(1, (split_end - current_pos) - self.chunk_overlap)
            current_pos += step

        return chunks
