"""Lightweight local RAG over the FAQ knowledge base.

No embeddings, no external service: token-overlap scoring (a tiny BM25-style
ranker) is enough for 8 short articles and keeps the prototype runnable
offline. Each FAQ gets a stable id the UI uses for clickable source badges.
"""
import json
import math
import re
from . import config

# Very small stopword list; enough to stop "how do I" dominating the score.
_STOPWORDS = {
    "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "is",
    "are", "do", "does", "how", "what", "why", "when", "my", "i", "it",
    "with", "that", "this", "can", "be", "not", "your", "you", "at",
}

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokens(text):
    return [t for t in _TOKEN_RE.findall(text.lower()) if t not in _STOPWORDS]


class FaqIndex:
    """In-memory inverted index over faqs.json."""

    def __init__(self, path=config.FAQ_PATH):
        with open(path, encoding="utf-8") as fh:
            self.articles = json.load(fh)
        self._docs = [
            (article, _tokens(article["title"] + " " + article["content"]))
            for article in self.articles
        ]
        # Document-frequency table for IDF weighting.
        self._df = {}
        for _, tokens in self._docs:
            for term in set(tokens):
                self._df[term] = self._df.get(term, 0) + 1

    def search(self, query, top_k=config.FAQ_TOP_K):
        """Return the top_k articles as citation dicts, best first."""
        query_terms = _tokens(query)
        if not query_terms:
            return []
        n_docs = len(self._docs)
        scored = []
        for article, tokens in self._docs:
            score = 0.0
            for term in query_terms:
                tf = tokens.count(term)
                if tf:
                    idf = math.log(1 + n_docs / self._df[term])
                    score += tf * idf
            if score > 0:
                # Normalise by document length so long articles don't win.
                scored.append((score / (math.sqrt(len(tokens)) or 1), article))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [
            {
                "id": article["id"],
                "title": article["title"],
                "category": article["category"],
                "snippet": article["content"][:220],
                "score": round(score, 3),
            }
            for score, article in scored[:top_k]
        ]


# Singleton: built once at import, shared by all requests.
index = FaqIndex()
