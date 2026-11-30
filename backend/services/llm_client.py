"""
High-Speed Unified LLM Abstraction Layer (`services/llm_client.py`):
- Reuses persistent SDK HTTP clients & TLS connection pools across requests
- Checks `.env` mtime before re-parsing disk files (zero I/O overhead on hot path)
- Applies `thinking_budget=0` on Gemini 2.5 Flash for sub-second grounded RAG & Peer Compare synthesis
- Honors live Admin Control Center runtime overrides (`llm_provider`, `llm_model`)
"""

from __future__ import annotations

import os
import re
import threading
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv

_ROOT_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
_BACKEND_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))

_ENV_MTIMES: Dict[str, float] = {}
_CLIENT_CACHE_LOCK = threading.Lock()
_GEMINI_CLIENTS: Dict[str, Any] = {}
_OPENAI_CLIENTS: Dict[str, Any] = {}


def _reload_env_if_modified() -> None:
    for path in (_BACKEND_ENV_PATH, _ROOT_ENV_PATH):
        if os.path.exists(path):
            mtime = os.path.getmtime(path)
            if _ENV_MTIMES.get(path) != mtime:
                load_dotenv(path, override=True)
                _ENV_MTIMES[path] = mtime


def get_llm_config() -> Dict[str, str]:
    _reload_env_if_modified()

    # Check Admin runtime overrides if active
    override_provider = None
    override_model = None
    try:
        from .admin_control import get_runtime_overrides

        ov = get_runtime_overrides()
        override_provider = ov.get("llm_provider")
        override_model = ov.get("llm_model")
    except Exception:
        pass

    provider = (override_provider or os.getenv("LLM_PROVIDER", "gemini")).strip().lower()
    api_key = (
        os.getenv("LLM_API_KEY", "").strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
        or os.getenv("OPENAI_API_KEY", "").strip()
    )
    default_models = {
        "openai": "gpt-4o-mini",
        "gemini": "gemini-2.5-flash",
        "ollama": "llama3.1",
        "extractive": "deterministic-sec-extractive",
    }
    model = (
        override_model
        or os.getenv("LLM_MODEL", "").strip()
        or default_models.get(provider, "gemini-2.5-flash")
    )
    embedding_model = os.getenv("EMBEDDING_MODEL", "default").strip()
    ollama_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").strip().rstrip("/")
    return {
        "provider": provider,
        "api_key": api_key,
        "model": model,
        "embedding_model": embedding_model,
        "ollama_url": ollama_url,
    }


def _get_gemini_client(api_key: str):
    with _CLIENT_CACHE_LOCK:
        client = _GEMINI_CLIENTS.get(api_key)
        if client is None:
            from google import genai
            from google.genai import types

            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(api_version="v1beta"),
            )
            _GEMINI_CLIENTS[api_key] = client
        return client


def _get_openai_client(api_key: str):
    with _CLIENT_CACHE_LOCK:
        client = _OPENAI_CLIENTS.get(api_key)
        if client is None:
            from openai import OpenAI

            client = OpenAI(api_key=api_key)
            _OPENAI_CLIENTS[api_key] = client
        return client


def generate_grounded_completion(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.1,
    json_mode: bool = False,
    max_output_tokens: int = 900,
) -> Optional[str]:
    """
    Execute a low-latency grounded LLM completion across Gemini, OpenAI, or Ollama.
    Returns None when `provider == 'extractive'` or no live provider is configured.
    """
    cfg = get_llm_config()
    provider = cfg["provider"]
    api_key = cfg["api_key"]
    model = cfg["model"]

    if provider == "extractive":
        return None

    try:
        if provider == "openai":
            if not api_key:
                return None
            client = _get_openai_client(api_key)
            kwargs: Dict[str, Any] = {
                "model": model,
                "temperature": temperature,
                "max_tokens": max_output_tokens,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            if json_mode:
                kwargs["response_format"] = {"type": "json_object"}
            resp = client.chat.completions.create(**kwargs)
            return (resp.choices[0].message.content or "").strip()

        if provider == "gemini":
            if not api_key:
                return None
            from google.genai import types

            client = _get_gemini_client(api_key)
            gen_kwargs: Dict[str, Any] = {
                "system_instruction": system_prompt,
                "temperature": temperature,
                "max_output_tokens": max_output_tokens,
            }
            if json_mode:
                gen_kwargs["response_mime_type"] = "application/json"
            # Disable slow multi-second internal thinking budget on 2.5-flash for crisp sub-second RAG
            if "2.5-flash" in model:
                try:
                    gen_kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0)
                except Exception:
                    pass

            resp = client.models.generate_content(
                model=model,
                contents=user_prompt,
                config=types.GenerateContentConfig(**gen_kwargs),
            )
            return (resp.text or "").strip()

        if provider == "ollama":
            with httpx.Client(timeout=35.0) as client:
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
    Deterministic grounded SEC filing synthesizer when in extractive mode or without an API key.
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
