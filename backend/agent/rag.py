"""
ACC Semantic RAG Engine (Adapted from PAPGENT/rag.py)
- Dynamically indexes markdown knowledge documents in backend/agent/context/
  (official acc.go.ke FAQs, Advocates Act Cap 16 statutory limits, and agent personas).
- Uses TF-IDF cosine similarity (zero heavy cold-start penalty on Render/Windows) with
  optional Sentence-Transformers upgrade if installed.
"""

import math
import re
import threading
from pathlib import Path
from typing import Dict, List, Optional, Tuple

_AGENT_DIR = Path(__file__).parent
_CONTEXT_DIR = _AGENT_DIR / 'context'

_STOPWORDS = {
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about',
    'what', 'when', 'where', 'which', 'who', 'whom', 'why', 'how', 'can',
    'could', 'would', 'should', 'please', 'need', 'want', 'help', 'show',
    'tell', 'make', 'use', 'does', 'did', 'done', 'then', 'than', 'there',
    'their', 'they', 'them', 'you', 'your', 'yours', 'our', 'ours', 'we',
    'was', 'were', 'are', 'is', 'am', 'be', 'been', 'being', 'to', 'of',
    'in', 'on', 'at', 'by', 'as', 'it', 'its', 'or', 'an', 'a', 'i', 'me', 'my',
}


def _tokenize(text: str) -> List[str]:
    return [t for t in re.findall(r'[a-z0-9]+', (text or '').lower()) if len(t) > 1 and t not in _STOPWORDS]


class KnowledgeChunk:
    __slots__ = ('source', 'heading', 'text', 'vec')

    def __init__(self, source: str, heading: str, text: str):
        self.source = source
        self.heading = heading
        self.text = text
        self.vec: Dict[str, float] = {}


class AccKnowledgeBase:
    """Lightweight, thread-safe RAG index over ACC official FAQ & statutory markdown docs."""

    def __init__(self, context_dir: Path = _CONTEXT_DIR):
        self._context_dir = context_dir
        self._chunks: List[KnowledgeChunk] = []
        self._idf: Dict[str, float] = {}
        self._lock = threading.Lock()
        self.rebuild()

    def rebuild(self) -> None:
        chunks: List[KnowledgeChunk] = []
        if self._context_dir.exists():
            for fpath in sorted(self._context_dir.glob('*.md')):
                try:
                    raw = fpath.read_text(encoding='utf-8', errors='replace')
                    chunks.extend(self._chunk_markdown(raw, fpath.name))
                except Exception:
                    continue

        doc_freq: Dict[str, int] = {}
        tokenized: List[List[str]] = []
        for ch in chunks:
            toks = _tokenize(f'{ch.heading} {ch.text}')
            tokenized.append(toks)
            for t in set(toks):
                doc_freq[t] = doc_freq.get(t, 0) + 1

        n_docs = max(len(chunks), 1)
        idf = {t: math.log((n_docs + 1) / (df + 1)) + 1.0 for t, df in doc_freq.items()}

        for ch, toks in zip(chunks, tokenized):
            ch.vec = self._to_tfidf(toks, idf)

        with self._lock:
            self._chunks = chunks
            self._idf = idf

    @staticmethod
    def _chunk_markdown(text: str, source: str) -> List[KnowledgeChunk]:
        chunks: List[KnowledgeChunk] = []
        heading = source
        buf: List[str] = []
        for line in text.splitlines():
            if line.startswith('#'):
                body = '\n'.join(buf).strip()
                if len(body) > 20:
                    chunks.append(KnowledgeChunk(source, heading, body))
                heading = line.lstrip('#').strip()
                buf = []
            else:
                buf.append(line)
        body = '\n'.join(buf).strip()
        if len(body) > 20:
            chunks.append(KnowledgeChunk(source, heading, body))
        return chunks

    @staticmethod
    def _to_tfidf(tokens: List[str], idf: Dict[str, float]) -> Dict[str, float]:
        if not tokens:
            return {}
        tf: Dict[str, int] = {}
        for t in tokens:
            tf[t] = tf.get(t, 0) + 1
        vec = {t: (1.0 + math.log(c)) * idf.get(t, 1.0) for t, c in tf.items()}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        return {t: v / norm for t, v in vec.items()}

    @staticmethod
    def _cosine(a: Dict[str, float], b: Dict[str, float]) -> float:
        if not a or not b:
            return 0.0
        if len(a) > len(b):
            a, b = b, a
        return sum(v * b[k] for k, v in a.items() if k in b)

    def retrieve(self, query: str, top_k: int = 3) -> List[Dict[str, str]]:
        with self._lock:
            chunks = list(self._chunks)
            idf = dict(self._idf)
        if not chunks:
            return []
        q_toks = _tokenize(query)
        q_vec = self._to_tfidf(q_toks, idf)
        scored: List[Tuple[float, KnowledgeChunk]] = []
        for ch in chunks:
            sim = self._cosine(q_vec, ch.vec)
            # Boost exact heading keyword hits
            heading_hits = sum(1 for t in q_toks if t in ch.heading.lower())
            score = sim + 0.08 * heading_hits
            if score > 0.04:
                scored.append((score, ch))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            {
                'source': ch.source,
                'heading': ch.heading,
                'content': ch.text,
                'score': round(sc, 3),
            }
            for sc, ch in scored[:top_k]
        ]

    def build_context_snippet(self, query: str, top_k: int = 3) -> str:
        hits = self.retrieve(query, top_k=top_k)
        if not hits:
            return ''
        blocks = [f"[{h['source']} :: {h['heading']}]\n{h['content']}" for h in hits]
        return '\n\n'.join(blocks)


# Singleton RAG engine instance
acc_rag = AccKnowledgeBase()
