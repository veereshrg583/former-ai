"""Document ingestion, cleaning, chunking, and metadata extraction for RAG."""

from dataclasses import dataclass
from pathlib import Path
import re


@dataclass
class DocumentChunk:
    chunk_id: str
    text: str
    metadata: dict[str, str]


def clean_text(raw: str) -> str:
    text = raw.replace("\r\n", "\n").strip()
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text


def extract_metadata(text: str, file_path: Path) -> dict[str, str]:
    meta: dict[str, str] = {
        "source": file_path.stem.replace("_", " ").title(),
        "dataset_name": file_path.name,
        "data_type": "Illustrative Demo",
        "commodity": "Tomato, Onion",
        "market": "Davanagere, Bengaluru, Mysuru",
        "date": "13 June",
    }
    for line in text.splitlines()[:12]:
        if ":" in line and not line.startswith("#"):
            key, val = line.split(":", 1)
            k = key.strip().lower().replace(" ", "_")
            v = val.strip()
            if k in {"source", "dataset_name", "data_type", "commodity", "market", "date"} and v:
                meta[k] = v
    return meta


def chunk_text(text: str, max_chars: int = 550, overlap: int = 90) -> list[str]:
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks: list[str] = []
    current = ""

    for para in paragraphs:
        if len(current) + len(para) + 2 <= max_chars:
            current = f"{current}\n\n{para}".strip()
        else:
            if current:
                chunks.append(current)
                tail = current[-overlap:] if len(current) > overlap else current
                current = f"{tail}\n\n{para}".strip()
            else:
                chunks.append(para[:max_chars])
                current = para[max_chars - overlap :]

    if current:
        chunks.append(current)
    return chunks


def load_knowledge_directory(knowledge_dir: Path) -> list[DocumentChunk]:
    if not knowledge_dir.exists():
        return []

    all_chunks: list[DocumentChunk] = []
    for path in sorted(knowledge_dir.glob("*.md")):
        raw = path.read_text(encoding="utf-8")
        cleaned = clean_text(raw)
        meta = extract_metadata(cleaned, path)
        for idx, chunk in enumerate(chunk_text(cleaned)):
            chunk_meta = dict(meta)
            chunk_meta["record_id"] = f"{path.stem}#chunk-{idx + 1}"
            all_chunks.append(
                DocumentChunk(
                    chunk_id=chunk_meta["record_id"],
                    text=chunk,
                    metadata=chunk_meta,
                )
            )
    return all_chunks
