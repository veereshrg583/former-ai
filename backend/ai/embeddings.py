"""Embedding generation using Google Gen AI SDK with deterministic local fallback."""

import hashlib
import math
import os
import re

DIM = 128


def _local_hashed_embedding(text: str, dim: int = DIM) -> list[float]:
    """Deterministic character-trigram + word hashed embedding for offline/test indexing."""
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9\u0c80-\u0cff\u0900-\u097f]+", text.lower())
    for tok in tokens:
        h = int(hashlib.sha256(tok.encode("utf-8")).hexdigest(), 16)
        vec[h % dim] += 1.0
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                tri = tok[i : i + 3]
                ht = int(hashlib.sha256(tri.encode("utf-8")).hexdigest(), 16)
                vec[ht % dim] += 0.4
    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [v / norm for v in vec]
    return vec


def embed_texts(texts: list[str]) -> tuple[list[list[float]], str]:
    """Return embeddings and provider name ('gemini' or 'local-hashed')."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    embed_model = os.getenv("GEMINI_EMBEDDING_MODEL", "text-embedding-004").strip()

    if api_key:
        try:
            from google import genai  # type: ignore

            client = genai.Client(api_key=api_key)
            vectors: list[list[float]] = []
            for t in texts:
                resp = client.models.embed_content(model=embed_model, contents=t)
                vals = list(resp.embeddings[0].values)
                vectors.append(vals)
            return vectors, f"gemini:{embed_model}"
        except Exception:
            pass

    return [_local_hashed_embedding(t) for t in texts], "local-hashed"
