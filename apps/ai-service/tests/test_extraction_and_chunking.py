"""Unit Tests for Text Extraction and Validated Document Chunking"""

import io
import pytest
from pypdf import PdfWriter
from src.core.errors import InvalidFileTypeException
from src.services.chunker import TextChunker
from src.services.text_extractor import ExtractedContent, TextExtractor


def create_sample_pdf(text: str) -> bytes:
    """Helper creating a minimal valid PDF in memory"""
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    # Using pypdf's annotation or minimal stream text
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_text_extractor_clean_text():
    raw = "  FleetOps   Equipment\r\nRental\n\n\nPolicy   "
    cleaned = TextExtractor.clean_text(raw)
    assert cleaned == "FleetOps Equipment\nRental\n\nPolicy"


def test_text_extractor_plain_text():
    content = "Company Rental Policy 2026\n\nAll machinery must be returned before 6 PM."
    extracted = TextExtractor.extract_from_text(content.encode("utf-8"))
    assert extracted.page_count == 1
    assert "All machinery must be returned" in extracted.full_text
    assert len(extracted.pages) == 1
    assert extracted.pages[0][0] == 1


def test_text_extractor_unsupported_file_format():
    with pytest.raises(InvalidFileTypeException) as exc_info:
        TextExtractor.extract_from_bytes(b"dummy image", "diagram.png")
    assert "Unsupported file extension" in str(exc_info.value)


def test_chunker_basic_splitting():
    chunker = TextChunker(chunk_size=100, chunk_overlap=20)
    text = (
        "This is paragraph one with important safety information regarding high-voltage machinery. "
        "All operators must wear safety helmets. "
        "\n\n"
        "This is paragraph two detailing fuel return penalties. "
        "A penalty of 75 rupees per percent deficit is charged at yard check-in."
    )
    chunks = chunker.chunk_text(text)
    assert len(chunks) >= 2
    # Check that chunks have index, char offsets, and token counts
    for i, c in enumerate(chunks):
        assert c.chunk_index == i
        assert len(c.content) > 0
        assert c.token_count > 0
        assert c.char_end > c.char_start


def test_chunker_heading_extraction():
    chunker = TextChunker(chunk_size=300, chunk_overlap=50)
    markdown_doc = (
        "# General Safety Requirements\n"
        "Operators must hold a valid Tier-1 heavy equipment certification.\n\n"
        "## Fuel Return Protocol\n"
        "Diesel fuel level must be 100% full upon return to yard bay.\n"
    )
    chunks = chunker.chunk_text(markdown_doc)
    assert len(chunks) >= 1
    # Check that section title is captured
    section_titles = [c.section_title for c in chunks if c.section_title]
    assert len(section_titles) > 0
    assert any("Safety" in s or "Fuel" in s for s in section_titles)


def test_chunker_multi_page_extraction():
    chunker = TextChunker(chunk_size=200, chunk_overlap=40)
    extracted = ExtractedContent(
        full_text="Page 1 content here.\n\nPage 2 content here.",
        page_count=2,
        pages=[
            (1, "Page 1: Machinery inspection checklist before dispatch."),
            (2, "Page 2: Maintenance interval schedule and hydraulic fluid replacement."),
        ],
    )
    chunks = chunker.chunk_extracted_content(extracted)
    assert len(chunks) >= 2
    # Verify page numbers were tracked
    page_nums = {c.page_number for c in chunks}
    assert 1 in page_nums
    assert 2 in page_nums
