from langchain_core.documents import Document
from langchain_community.document_loaders import RecursiveUrlLoader
from urllib.parse import urlparse
from collections import defaultdict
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


def get_grouped_documents_from_crawl(source_url: str, max_depth: int = 2, max_pages: int = 50) -> dict:
    """
    Crawl a website and group pages by first-level URL path directory.

    Args:
        source_url: The base URL to start crawling from.
        max_depth: Maximum crawl depth (1-3).
        max_pages: Maximum number of pages to crawl.

    Returns:
        dict: {group_name: Document} where each Document contains merged text
              from all pages in that directory group.
    """
    try:
        if not source_url.startswith(('http://', 'https://')):
            source_url = 'https://' + source_url

        max_depth = min(max_depth, 3)
        max_pages = min(max_pages, 200)

        loader = RecursiveUrlLoader(
            url=source_url,
            max_depth=max_depth + 1,
            use_async=False,
            prevent_outside=True,
            timeout=15,
            check_response_status=True,
            continue_on_failure=True,
            headers=_BROWSER_HEADERS,
            extractor=lambda html: BeautifulSoup(html, 'html.parser').get_text(),
        )

        parsed_base = urlparse(source_url)
        domain = parsed_base.netloc.replace('.', '-')

        groups = defaultdict(list)
        page_count = 0

        for doc in loader.lazy_load():
            if page_count >= max_pages:
                break
            page_url = doc.metadata.get('source', '')
            if not page_url:
                continue
            try:
                assert_public_http_url(page_url)
            except Exception:
                continue

            path = urlparse(page_url).path.strip('/')
            if not path:
                group_name = f"{domain}-根目录"
            else:
                first_segment = path.split('/')[0]
                group_name = f"{domain}-{first_segment}"

            content = doc.page_content.strip()
            if content:
                groups[group_name].append(content)
                page_count += 1

        result = {}
        for group_name, contents in groups.items():
            merged_text = "\n\n---\n\n".join(contents)
            result[group_name] = Document(
                page_content=merged_text,
                metadata={"source": source_url, "title": group_name, "language": "N/A"}
            )
        return result
    except Exception as exc:
        raise LLMGraphBuilderException(str(exc)) from exc
