import logging
import re
import subprocess
import tempfile
from pathlib import Path
import chardet
from langchain_community.document_loaders import UnstructuredFileLoader, BSHTMLLoader
from langchain_core.documents import Document
from langchain_core.document_loaders import BaseLoader
import pymupdf


def _ocr_image_to_markdown(img_path: str) -> str:
    """Run tesseract OCR on an image file and return cleaned-up text."""
    try:
        result = subprocess.run(
            ["tesseract", img_path, "stdout", "-l", "chi_sim+eng", "--psm", "3"],
            capture_output=True, text=True, timeout=60,
        )
        text = result.stdout.strip()
        if not text:
            return ""
        # Clean up OCR artifacts
        text = re.sub(r'\n{3,}', '\n\n', text)
        text = re.sub(r'[ \t]+', ' ', text)
        return text
    except FileNotFoundError:
        logging.warning("tesseract not found, skipping OCR. Install with: brew install tesseract tesseract-lang")
        return ""
    except subprocess.TimeoutExpired:
        logging.warning("OCR timeout for %s", img_path)
        return ""
    except Exception as e:
        logging.warning("OCR failed for %s: %s", img_path, e)
        return ""


def _ocr_pdf_to_markdown(pdf_path: str) -> str:
    """Convert an image-based PDF to markdown via pymupdf render + tesseract OCR."""
    doc = pymupdf.open(pdf_path)
    all_text = []
    for page_num in range(len(doc)):
        page = doc[page_num]
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            pix = page.get_pixmap(dpi=200)
            pix.save(tmp.name)
            tmp_path = tmp.name
        try:
            text = _ocr_image_to_markdown(tmp_path)
            if text:
                all_text.append(text)
                logging.info("OCR page %d/%d: extracted %d chars", page_num + 1, len(doc), len(text))
            else:
                logging.warning("OCR page %d/%d: no text extracted", page_num + 1, len(doc))
        finally:
            Path(tmp_path).unlink(missing_ok=True)
    doc.close()
    return "\n\n".join(all_text)


def _is_pdf_text_based(pdf_path: str) -> bool:
    """Check if a PDF has extractable text (not image-based)."""
    try:
        doc = pymupdf.open(pdf_path)
        sample_pages = min(5, len(doc))
        text_chars = 0
        for i in range(sample_pages):
            text_chars += len(doc[i].get_text("text").strip())
        doc.close()
        # If average > 50 chars per sampled page, consider it text-based
        return text_chars / sample_pages > 50
    except Exception:
        return False


class ListLoader(BaseLoader):
    def __init__(self, documents):
        self.documents = documents

    def load(self):
        return self.documents


class PyMuPDFLoader(BaseLoader):
    """PDF loader: text-based PDFs use pymupdf extraction; image-based PDFs use tesseract OCR."""

    def __init__(self, file_path):
        self.file_path = str(file_path)

    def load(self):
        if _is_pdf_text_based(self.file_path):
            return self._load_text_based()
        else:
            logging.info("PDF %s appears image-based, using OCR pipeline", self.file_path)
            return self._load_ocr_based()

    def _load_text_based(self):
        doc = pymupdf.open(self.file_path)
        documents = []
        for page_num in range(len(doc)):
            text = doc[page_num].get_text("text").strip()
            if text:
                documents.append(Document(
                    page_content=text,
                    metadata={"source": self.file_path, "page": page_num}
                ))
        doc.close()
        logging.info("PDF %s: text-based, extracted %d pages", self.file_path, len(documents))
        return documents

    def _load_ocr_based(self):
        md_text = _ocr_pdf_to_markdown(self.file_path)
        if not md_text:
            logging.warning("PDF %s: OCR produced no content", self.file_path)
            return []
        return [Document(
            page_content=md_text,
            metadata={"source": self.file_path, "title": Path(self.file_path).stem, "language": "N/A"}
        )]

def detect_encoding(file_path):
    """
    Detects the file encoding to avoid UnicodeDecodeError.

    Args:
        file_path (str or Path): Path to the file.

    Returns:
        str: Detected encoding (default "utf-8" if not found).
    """
    with open(file_path, 'rb') as f:
        raw_data = f.read(4096)
        result = chardet.detect(raw_data)
        return result['encoding'] or "utf-8"

def load_document_content(file_path):
    """
    Loads document content from a file, handling PDFs, HTML, and text encoding.

    Args:
        file_path (str or Path): Path to the file.

    Returns:
        tuple: (loader, encoding_flag)
            loader: Document loader instance.
            encoding_flag (bool): True if non-UTF-8 encoding was used for .txt files.
    """
    file_extension = Path(file_path).suffix.lower()
    encoding_flag = False
    if file_extension == '.pdf':
        loader = PyMuPDFLoader(file_path)
        return loader, encoding_flag
    if file_extension in ('.html', '.htm'):
        encoding = detect_encoding(file_path)
        logging.info("Detected encoding for HTML file: %s", encoding)
        try:
            from bs4 import BeautifulSoup
            with open(file_path, 'r', encoding=encoding, errors='replace') as f:
                soup = BeautifulSoup(f.read(), 'html.parser')
            for tag in soup(['script', 'style', 'nav', 'footer', 'header', 'noscript']):
                tag.decompose()
            text = soup.get_text(separator='\n', strip=True)
            text = re.sub(r'\n{3,}', '\n\n', text).strip()
            if not text:
                raise ValueError("No text content found in HTML file")
            logging.info("Extracted %d characters from HTML file", len(text))
            loader = ListLoader([Document(page_content=text, metadata={"source": str(file_path)})])
        except ImportError:
            loader = BSHTMLLoader(file_path, open_encoding=encoding)
        return loader, encoding_flag
    if file_extension == ".txt":
        encoding = detect_encoding(file_path)
        logging.info("Detected encoding for text file: %s", encoding)
        if encoding.lower() == "utf-8":
            loader = UnstructuredFileLoader(file_path, mode="elements", autodetect_encoding=True)
            return loader, encoding_flag
        with open(file_path, encoding=encoding, errors="replace") as f:
            content = f.read()
        loader = ListLoader([Document(page_content=content, metadata={"source": file_path})])
        encoding_flag = True
        return loader, encoding_flag
    loader = UnstructuredFileLoader(file_path, mode="elements", autodetect_encoding=True)
    return loader, encoding_flag

def get_documents_from_file_by_path(file_path, file_name):
    """
    Loads documents from a file by its path and returns file name, pages, and extension.

    Args:
        file_path (str or Path): Path to the file.
        file_name (str): Name of the file.

    Returns:
        tuple: (file_name, pages, file_extension)

    Raises:
        Exception: If file does not exist or reading fails.
    """
    file_path = Path(file_path)
    if not file_path.exists():
        logging.info('File %s does not exist', file_name)
        raise Exception(f'File {file_name} does not exist')
    logging.info('file %s processing', file_name)
    try:
        loader, encoding_flag = load_document_content(file_path)
        file_extension = file_path.suffix.lower()
        if file_extension in (".pdf", ".html", ".htm") or (file_extension == ".txt" and encoding_flag):
            pages = loader.load()
        else:
            unstructured_pages = loader.load()
            pages = get_pages_with_page_numbers(unstructured_pages)
    except Exception as exc:
        raise Exception(f'Error while reading the file content or metadata, {exc}')
    return file_name, pages, file_extension

def get_pages_with_page_numbers(unstructured_pages):
    """
    Groups unstructured pages into logical pages with page numbers and metadata.

    Args:
        unstructured_pages (list): List of Document objects.

    Returns:
        list: List of Document objects with page numbers and metadata.
    """
    pages = []
    page_number = 1
    page_content = ''
    metadata = {}
    for idx, page in enumerate(unstructured_pages):
        if 'page_number' in page.metadata:
            if page.metadata['page_number'] == page_number:
                page_content += page.page_content
                metadata = {
                    'source': page.metadata['source'],
                    'page_number': page_number,
                    'filename': page.metadata['filename'],
                    'filetype': page.metadata['filetype']
                }
            if page.metadata['page_number'] > page_number:
                page_number += 1
                pages.append(Document(page_content=page_content))
                page_content = ''
            if page == unstructured_pages[-1]:
                pages.append(Document(page_content=page_content))
        elif page.metadata.get('category') == 'PageBreak' and page != unstructured_pages[0]:
            page_number += 1
            pages.append(Document(page_content=page_content, metadata=metadata))
            page_content = ''
            metadata = {}
        else:
            page_content += page.page_content
            metadata_with_custom_page_number = {
                'source': page.metadata['source'],
                'page_number': 1,
                'filename': page.metadata['filename'],
                'filetype': page.metadata['filetype']
            }
            if page == unstructured_pages[-1]:
                pages.append(Document(page_content=page_content, metadata=metadata_with_custom_page_number))
    return pages
