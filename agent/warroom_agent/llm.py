import json
import logging
import re
import time
from typing import Any, Literal

import httpx

from .config import get_settings

logger = logging.getLogger("warroom-agent.llm")

_SECRET_PATTERNS = [
    re.compile(r"(?i)(api[_-]?key|token|password|secret)\s*[:=]\s*['\"]?([^\s,'\";]+)"),
    re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*"),
    re.compile(r"(?:gsk_|lsv2_|sk-|AIza|pcsk_|AQ\.)[A-Za-z0-9\-_.]{8,}"),
    re.compile(r"(postgresql(?:\+\w+)?://[^:\s]+:)([^@\s]+)(@)"),
    re.compile(r"([?&]key=)([^&\s'\"]+)"),
]

_CIRCUIT_OPEN_UNTIL: dict[str, float] = {}
_FAILURE_COUNTS: dict[str, int] = {}
_CIRCUIT_THRESHOLD = 3
_CIRCUIT_COOLDOWN_S = 30.0


def redact_sensitive_text(text: str) -> str:
    """Mask potential API keys, bearer tokens, and passwords before logging or prompting."""
    redacted = text
    for idx, pattern in enumerate(_SECRET_PATTERNS):
        if idx == 0:
            redacted = pattern.sub(r"\1=[REDACTED]", redacted)
        elif idx == 1:
            redacted = pattern.sub("Bearer [REDACTED]", redacted)
        elif idx == 3:
            redacted = pattern.sub(r"\1[REDACTED]\3", redacted)
        elif idx == 4:
            redacted = pattern.sub(r"\1[REDACTED]", redacted)
        else:
            redacted = pattern.sub("[REDACTED]", redacted)
    return redacted


def _circuit_is_open(provider: str) -> bool:
    return time.monotonic() < _CIRCUIT_OPEN_UNTIL.get(provider, 0.0)


def _record_success(provider: str) -> None:
    _FAILURE_COUNTS[provider] = 0
    _CIRCUIT_OPEN_UNTIL.pop(provider, None)


def _record_failure(provider: str, reason: str) -> None:
    count = _FAILURE_COUNTS.get(provider, 0) + 1
    _FAILURE_COUNTS[provider] = count
    if count >= _CIRCUIT_THRESHOLD:
        _CIRCUIT_OPEN_UNTIL[provider] = time.monotonic() + _CIRCUIT_COOLDOWN_S
    logger.warning("LLM provider=%s failed (%d/%d): %s", provider, count, _CIRCUIT_THRESHOLD, redact_sensitive_text(reason))


def get_provider_circuit_status() -> dict[str, dict[str, Any]]:
    """Return current provider circuit-breaker state for observability."""
    now = time.monotonic()
    settings = get_settings()
    configured = {
        "groq": bool(settings.groq_api_key),
        "gemini": bool(settings.google_api_key),
        "openai": bool(settings.openai_api_key),
    }
    return {
        name: {
            "configured": configured[name],
            "state": "OPEN" if now < _CIRCUIT_OPEN_UNTIL.get(name, 0.0) else "CLOSED",
            "failures": _FAILURE_COUNTS.get(name, 0),
        }
        for name in ("groq", "gemini", "openai")
    }


def _parse_json_content(raw_text: str) -> dict[str, Any] | None:
    content = raw_text.strip()
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.DOTALL).strip()
    parsed = json.loads(content)
    return parsed if isinstance(parsed, dict) else None


def _call_groq(system_prompt: str, user_prompt: str, api_key: str, model: str) -> str:
    res = httpx.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={
            "model": model,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        },
        timeout=15.0,
    )
    res.raise_for_status()
    return str(res.json()["choices"][0]["message"]["content"])


def _call_openai(system_prompt: str, user_prompt: str, api_key: str, model: str) -> str:
    try:
        from langchain_core.messages import HumanMessage, SystemMessage
        from langchain_openai import ChatOpenAI

        client = ChatOpenAI(model=model, api_key=api_key, temperature=0.0, timeout=15.0)
        resp = client.invoke([SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)])
        return str(resp.content)
    except ImportError:
        res = httpx.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": model,
                "temperature": 0.0,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout=15.0,
        )
        res.raise_for_status()
        return str(res.json()["choices"][0]["message"]["content"])


def _call_gemini(system_prompt: str, user_prompt: str, api_key: str, model: str) -> str:
    try:
        from langchain_core.messages import HumanMessage, SystemMessage
        from langchain_google_genai import ChatGoogleGenerativeAI

        client = ChatGoogleGenerativeAI(model=model, google_api_key=api_key, temperature=0.0)
        resp = client.invoke([SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)])
        return str(resp.content)
    except ImportError:
        res = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
            json={
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {"temperature": 0.0, "responseMimeType": "application/json"},
            },
            timeout=15.0,
        )
        res.raise_for_status()
        candidates = res.json().get("candidates", [])
        return str(candidates[0]["content"]["parts"][0]["text"])


def _is_transient_error(exc: Exception) -> bool:
    if isinstance(exc, (httpx.TimeoutException, httpx.ConnectError)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in {429, 500, 502, 503, 504}
    msg = str(exc).lower()
    return any(tok in msg for tok in ("429", "rate limit", "timeout", "503", "502"))


def invoke_llm_json(
    system_prompt: str,
    user_prompt: str,
    *,
    tier: Literal["fast", "reasoning"] = "fast",
) -> dict[str, Any] | None:
    """Call configured LLM providers in failover order (groq -> gemini -> openai); return None offline."""
    settings = get_settings()
    safe_user_prompt = redact_sensitive_text(user_prompt)
    order = [p.strip().lower() for p in settings.llm_provider_order.split(",") if p.strip()]

    dispatch = {
        "groq": (
            settings.groq_api_key,
            settings.llm_model_groq_reasoning if tier == "reasoning" else settings.llm_model_groq,
            _call_groq,
        ),
        "gemini": (
            settings.google_api_key,
            settings.llm_model_google_reasoning if tier == "reasoning" else settings.llm_model_google,
            _call_gemini,
        ),
        "openai": (
            settings.openai_api_key,
            settings.llm_model_openai_reasoning if tier == "reasoning" else settings.llm_model_openai,
            _call_openai,
        ),
    }

    for provider in order:
        if provider not in dispatch:
            continue
        api_key, model_name, caller = dispatch[provider]
        if not api_key or _circuit_is_open(provider):
            continue

        for attempt in range(2):
            try:
                raw = caller(system_prompt, safe_user_prompt, api_key, model_name)
                parsed = _parse_json_content(raw)
                if parsed is not None:
                    _record_success(provider)
                    return parsed
                _record_failure(provider, "Non-object JSON returned")
                break
            except Exception as exc:
                if attempt == 0 and _is_transient_error(exc):
                    time.sleep(0.35)
                    continue
                _record_failure(provider, str(exc))
                break

    return None
