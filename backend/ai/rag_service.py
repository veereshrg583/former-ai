"""Retrieval-Augmented Generation service for AgriPulse AI."""

from pathlib import Path
import re
from ai.document_loader import DocumentChunk, load_knowledge_directory
from ai.embeddings import embed_texts
from ai.vector_store import LocalVectorStore

INJECTION_PATTERN = re.compile(
    r"(ignore previous instructions|system prompt|you are now|execute javascript)",
    re.IGNORECASE,
)


def sanitize_untrusted_chunk(text: str) -> str:
    return INJECTION_PATTERN.sub("[redacted-instruction]", text)


class RagService:
    def __init__(self, knowledge_dir: Path) -> None:
        self.knowledge_dir = knowledge_dir
        self.store = LocalVectorStore()
        self.embedding_provider = "uninitialized"
        self.reindex()

    def reindex(self) -> int:
        chunks = load_knowledge_directory(self.knowledge_dir)
        if not chunks:
            return 0
        vectors, provider = embed_texts([c.text for c in chunks])
        self.store.upsert(chunks, vectors)
        self.embedding_provider = provider
        return self.store.count()

    def retrieve(
        self, query: str, commodity: str = "", market: str = "", top_k: int = 3
    ) -> list[dict[str, str]]:
        enriched_query = f"{query} {commodity} {market}".strip()
        q_vecs, _ = embed_texts([enriched_query])
        results: list[tuple[DocumentChunk, float]] = self.store.search(
            q_vecs[0], top_k=top_k
        )

        citations: list[dict[str, str]] = []
        for chunk, score in results:
            citations.append(
                {
                    "title": chunk.metadata.get("source", "AgriPulse Knowledge"),
                    "commodity": commodity or chunk.metadata.get("commodity", ""),
                    "market": market or chunk.metadata.get("market", ""),
                    "date": chunk.metadata.get("date", "13 June"),
                    "dataType": chunk.metadata.get("data_type", "Illustrative Demo"),
                    "snippet": sanitize_untrusted_chunk(chunk.text)[:360],
                    "score": f"{score:.3f}",
                }
            )
        return citations
