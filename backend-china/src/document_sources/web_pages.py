from langchain_core.documents import Document
from langchain_community.document_loaders import RecursiveUrlLoader
from urllib.parse import urlparse
import requests
from bs4 import BeautifulSoup
from src.shared.common_fn import fetch_public_url, assert_public_http_url
from src.shared.llm_graph_builder_exception import LLMGraphBuilderException

_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Referer": "https://www.google.com/",
}

def get_documents_from_web_page(source_url: str):
    """
    Loads documents from a web page for a given URL.

    Args:
        source_url (str): The URL of the web page.

    Returns:
        list: List of Document objects.

    Raises:
        LLMGraphBuilderException: If loading the web page fails.
    """
    try:
        if not source_url.startswith(('http://', 'https://')):
            source_url = 'https://' + source_url

        session = requests.Session()
        session.headers.update(_BROWSER_HEADERS)

        response, final_url = fetch_public_url(source_url, session=session, timeout=15)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, 'html.parser')
        text = soup.get_text()
        return [Document(page_content=text, metadata={"source": final_url})]
    except Exception as exc:
        raise LLMGraphBuilderException(str(exc)) from exc


def get_pages_from_crawl(source_url: str, max_depth: int = 2, max_pages: int = 50) -> list:
    """
    Crawl a website and return one Document per page.

    Args:
        source_url: The base URL to start crawling from.
        max_depth: Maximum crawl depth (1-3).
        max_pages: Maximum number of pages to crawl.

    Returns:
        list of (file_name, Document) tuples, one per page.
    """
    try:
        if not source_url.startswith(('http://', 'https://')):
            source_url = 'https://' + source_url

        max_depth = min(max_depth, 3)
        max_pages = min(max_pages, 200)

        def _extract_main_content(html: str) -> str:
            soup = BeautifulSoup(html, 'html.parser')
            for tag in soup(['nav', 'header', 'footer', 'aside', 'script', 'style', 'noscript']):
                tag.decompose()
            for selector in ['[role="navigation"]', '.sidebar', '.side-bar', '.menu',
                             '.navbar', '.nav', '.breadcrumb', '.breadcrumb-container',
                             '.footer', '.site-footer', '.page-footer']:
                for el in soup.select(selector):
                    el.decompose()
            main = soup.find('main') or soup.find('article') or soup.find('div', class_=lambda c: c and ('content' in c or 'main' in c or 'doc' in c))
            target = main if main else soup.body if soup.body else soup
            return target.get_text(separator='\n', strip=True)

        loader = RecursiveUrlLoader(
            url=source_url,
            max_depth=max_depth + 1,
            use_async=False,
            prevent_outside=True,
            timeout=15,
            check_response_status=True,
            continue_on_failure=True,
            headers=_BROWSER_HEADERS,
            extractor=_extract_main_content,
        )

        parsed_base = urlparse(source_url)
        domain = parsed_base.netloc.replace('.', '-')

        results = []
        page_count = 0
        seen_urls = set()

        for doc in loader.lazy_load():
            if page_count >= max_pages:
                break
            page_url = doc.metadata.get('source', '')
            if not page_url or page_url in seen_urls:
                continue
            try:
                assert_public_http_url(page_url)
            except Exception:
                continue

            content = doc.page_content.strip()
            if not content:
                continue

            seen_urls.add(page_url)
            path = urlparse(page_url).path.strip('/')
            if not path:
                file_name = f"{domain}-首页"
            else:
                path_slug = path.replace('/', '-').strip('-')
                if len(path_slug) > 60:
                    path_slug = path_slug[:57] + '...'
                file_name = f"{domain}-{path_slug}"

            results.append((file_name, Document(
                page_content=content,
                metadata={"source": page_url, "title": file_name, "language": "N/A"}
            )))
            page_count += 1

        return results
    except Exception as exc:
        raise LLMGraphBuilderException(str(exc)) from exc
