"""
Unified LLM & Embedding Abstraction Layer supporting:
- OpenAI (`LLM_PROVIDER=openai`)
- Google Gemini (`LLM_PROVIDER=gemini`)
- Local Ollama (`LLM_PROVIDER=ollama`)
- Deterministic Grounded Extractive Synthesizer fallback when no API key / Ollama daemon is active,
  ensuring zero-friction local evaluation while preserving strict inline `[chunk_id]` citations.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv

# Load .env from project root or backend folder
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))


_ROOT_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
_BACKEND_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))


def get_llm_config() -> Dict[str, str]:
    # Dynamically reload .env changes so adding/updating API keys works without manual server restarts
    if os.path.exists(_BACKEND_ENV_PATH):
        load_dotenv(_BACKEND_ENV_PATH, override=True)
    if os.path.exists(_ROOT_ENV_PATH):
        load_dotenv(_ROOT_ENV_PATH, override=True)

    provider = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    api_key = (
        os.getenv("LLM_API_KEY", "").strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
        or os.getenv("OPENAI_API_KEY", "").strip()
    )
    default_models = {
        "openai": "gpt-4o-mini",
        "gemini": "gemini-2.5-flash",
        "ollama": "llama3.1",
    }
    model = os.getenv("LLM_MODEL", "").strip() or default_models.get(provider, "gemini-2.5-flash")
    embedding_model = os.getenv("EMBEDDING_MODEL", "default").strip()
    ollama_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").strip().rstrip("/")
    return {
        "provider": provider,
        "api_key": api_key,
        "model": model,
        "embedding_model": embedding_model,
        "ollama_url": ollama_url,
    }


def generate_grounded_completion(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.1,
) -> Optional[str]:
    """
    Execute a grounded LLM completion across OpenAI, Gemini, or local Ollama.
    Returns None if no live provider is configured/reachable so the caller can invoke
    a deterministic grounded excerpt synthesis without crashing.
    """
    cfg = get_llm_config()
    provider = cfg["provider"]
    api_key = cfg["api_key"]
    model = cfg["model"]

    try:
        if provider == "openai":
            if not api_key:
                return None
            from openai import OpenAI

            client = OpenAI(api_key=api_key)
            resp = client.chat.completions.create(
                model=model,
                temperature=temperature,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            )
            return (resp.choices[0].message.content or "").strip()

        if provider == "gemini":
            if not api_key:
                return None
            from google import genai
            from google.genai import types

            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(api_version="v1beta"),
            )
            resp = client.models.generate_content(
                model=model,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=temperature,
                ),
            )
            return (resp.text or "").strip()

        if provider == "ollama":
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(
                    f"{cfg['ollama_url']}/api/chat",
                    json={
                        "model": model,
                        "stream": False,
                        "options": {"temperature": temperature},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return (data.get("message", {}).get("content") or "").strip()
            return None

    except Exception as exc:
        print(f"[LLM Warning] Provider '{provider}' call failed ({exc}); using deterministic grounded synthesis.")
        return None

    return None


def extractive_grounded_answer(ticker: str, question: str, chunks: List[Dict[str, Any]]) -> str:
    """
    Deterministic grounded SEC filing synthesizer when no external LLM API key is configured.
    Strictly extracts verbatim evidence sentences from the retrieved ChromaDB chunks and cites
    each claim inline with `[chunk_id]`, never inventing numbers or external facts.
    """
    if not chunks:
        return f"No relevant excerpts were found in the indexed {ticker.upper()} 10-K filing for this query."

    q_tokens = {
        w.lower()
        for w in re.findall(r"[a-zA-Z0-9%$]{3,}", question)
        if w.lower()
        not in {
            "what",
            "are",
            "the",
            "top",
            "how",
            "much",
            "from",
            "does",
            "summarize",
            "explain",
            "describe",
            "about",
            "their",
            "with",
            "this",
            "that",
            "company",
        }
    }

    bullet_points: List[str] = []
    seen_prefixes: set[str] = set()

    for ch in chunks[:5]:
        chunk_id = ch["chunk_id"]
        section = ch.get("section", "10-K Filing")
        text = re.sub(r"\s+", " ", ch.get("excerpt", "")).strip()
        if not text:
            continue

        # Split chunk into clean sentences and score overlap with question keywords + financial figures
        sentences = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"])", text)
        scored_sentences = []
        for s in sentences:
            s_clean = s.strip()
            if len(s_clean) < 35:
                continue
            words = {w.lower() for w in re.findall(r"[a-zA-Z0-9%$]{3,}", s_clean)}
            overlap = len(words & q_tokens)
            has_number = 1 if re.search(r"(\$|\d+%|\d+\.\d+|\bmillion\b|\bbillion\b)", s_clean, re.I) else 0
            scored_sentences.append((overlap * 3 + has_number, s_clean))

        if scored_sentences:
            scored_sentences.sort(key=lambda x: x[0], reverse=True)
            best_sent = scored_sentences[0][1]
        else:
            best_sent = text[:280].rsplit(" ", 1)[0] + "..."

        prefix_key = best_sent[:60].lower()
        if prefix_key in seen_prefixes:
            continue
        seen_prefixes.add(prefix_key)

        if len(best_sent) > 320:
            best_sent = best_sent[:317].rsplit(" ", 1)[0] + "..."

        bullet_points.append(f"- **{section}**: {best_sent} [{chunk_id}]")

    header = (
        f"## Verifiable SEC Form 10-K Synthesis ({ticker.upper()})\n\n"
        f"{ticker.upper()}'s latest Form 10-K filing discloses the following grounded evidence across its primary sections:\n\n"
    )
    footer = (
        "\n\n*Synthesized directly from indexed SEC EDGAR filing passages. "
        "Set `LLM_API_KEY` in `.env` (OpenAI / Gemini) or local Ollama for generative prose synthesis.*"
    )
    return header + "\n".join(bullet_points[:4]) + footer
