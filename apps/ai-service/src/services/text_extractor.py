"""Document Content Extractor (PDF, Markdown, Plain Text)"""

import io
import re
from dataclasses import dataclass
from typing import List, Tuple
from pypdf import PdfReader
from src.core.errors import InvalidFileTypeException


@dataclass
class ExtractedContent:
    full_text: str
    page_count: int
    pages: List[Tuple[int, str]]  # List of (page_number, text)


class TextExtractor:
    """Extracts and normalizes text from PDF or raw text streams"""

    @staticmethod
    def clean_text(text: str) -> str:
        """Normalize line breaks and whitespace"""
        text = re.sub(r"\r\n|\r", "\n", text)
        text = re.sub(r"[ \t]+", " ", text)
        text = re.sub(r"\n{3,}", "\n\n", text)
        return text.strip()

    @classmethod
    def extract_from_bytes(cls, file_bytes: bytes, filename: str) -> ExtractedContent:
        """Inspects file extension and extracts structured content"""
        lower_name = filename.lower()
        if lower_name.endswith(".pdf"):
            return cls.extract_from_pdf(file_bytes)
        elif lower_name.endswith((".txt", ".md", ".markdown")):
            return cls.extract_from_text(file_bytes)
        else:
            raise InvalidFileTypeException(
                f"Unsupported file extension in '{filename}'. Only .pdf, .txt, .md are supported."
            )

    @classmethod
    def extract_from_pdf(cls, pdf_bytes: bytes) -> ExtractedContent:
        """Extracts text page-by-page from PDF stream"""
        try:
            reader = PdfReader(io.BytesIO(pdf_bytes))
            pages: List[Tuple[int, str]] = []
            full_text_parts = []

            for i, page in enumerate(reader.pages):
                page_text = page.extract_text() or ""
                cleaned = cls.clean_text(page_text)
                if cleaned:
                    pages.append((i + 1, cleaned))
                    full_text_parts.append(cleaned)

            full_text = "\n\n".join(full_text_parts)
            if not full_text.strip():
                raise InvalidFileTypeException("PDF contains no extractable text. Scanned images are not supported in this stage.")

            return ExtractedContent(
                full_text=full_text,
                page_count=len(reader.pages),
                pages=pages,
            )
        except InvalidFileTypeException:
            raise
        except Exception as e:
            raise InvalidFileTypeException(f"Failed to parse PDF document: {str(e)}")

    @classmethod
    def extract_from_text(cls, text_bytes: bytes) -> ExtractedContent:
        """Decodes UTF-8 plain text or markdown"""
        try:
            text = text_bytes.decode("utf-8")
        except UnicodeDecodeError:
            try:
                text = text_bytes.decode("latin-1")
            except Exception as e:
                raise InvalidFileTypeException(f"Failed to decode text file: {str(e)}")

        cleaned = cls.clean_text(text)
        if not cleaned:
            raise InvalidFileTypeException("Text document is empty.")

        return ExtractedContent(
            full_text=cleaned,
            page_count=1,
            pages=[(1, cleaned)],
        )
