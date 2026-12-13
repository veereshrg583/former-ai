"""Lightweight local cosine-similarity vector store."""

from dataclasses import dataclass
import math
from ai.document_loader import DocumentChunk


@dataclass
class IndexedEntry:
    chunk: DocumentChunk
    vector: list[float]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


class LocalVectorStore:
    def __init__(self) -> None:
        self._entries: dict[str, IndexedEntry] = {}

    def upsert(self, chunks: list[DocumentChunk], vectors: list[list[float]]) -> None:
        for chunk, vec in zip(chunks, vectors):
            self._entries[chunk.chunk_id] = IndexedEntry(chunk=chunk, vector=vec)

    def count(self) -> int:
        return len(self._entries)

    def search(self, query_vector: list[float], top_k: int = 3) -> list[tuple[DocumentChunk, float]]:
        scored = [
            (entry.chunk, cosine_similarity(query_vector, entry.vector))
            for entry in self._entries.values()
        ]
        scored.sort(key=lambda item: item[1], reverse=True)
        return scored[:top_k]
