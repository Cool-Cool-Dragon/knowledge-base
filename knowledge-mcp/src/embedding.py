import logging
from abc import ABC, abstractmethod

logger = logging.getLogger("knowledge_mcp.embedding")


class BaseEmbedder(ABC):
    @abstractmethod
    def embed(self, text: str) -> list[float]:
        ...


class SentenceTransformerEmbedder(BaseEmbedder):
    def __init__(self, model_name: str):
        self._model_name = model_name
        self._model = None

    def _load(self):
        if self._model is None:
            from sentence_transformers import SentenceTransformer
            logger.info(f"Loading sentence-transformer model: {self._model_name}")
            self._model = SentenceTransformer(self._model_name)
            logger.info("Model loaded")

    def embed(self, text: str) -> list[float]:
        self._load()
        return self._model.encode(text).tolist()


class OpenAIEmbedder(BaseEmbedder):
    def __init__(self, model_name: str, api_base: str = None, api_key: str = None):
        self._model_name = model_name
        self._api_base = api_base
        self._api_key = api_key
        self._client = None

    def _load(self):
        if self._client is None:
            from openai import OpenAI
            kwargs = {}
            if self._api_base:
                kwargs["base_url"] = self._api_base
            if self._api_key:
                kwargs["api_key"] = self._api_key
            self._client = OpenAI(**kwargs)

    def embed(self, text: str) -> list[float]:
        self._load()
        response = self._client.embeddings.create(input=[text], model=self._model_name)
        return response.data[0].embedding


def create_embedder(provider: str, model: str, api_base: str = None, api_key: str = None) -> BaseEmbedder:
    if provider == "openai":
        return OpenAIEmbedder(model, api_base, api_key)
    return SentenceTransformerEmbedder(model)