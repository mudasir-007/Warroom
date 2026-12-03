import json
import re
from typing import Any

from .config import get_settings

_SECRET_PATTERNS = [
    re.compile(r"(?i)(api[_-]?key|token|password|secret)\s*[:=]\s*['\"]?([^\s,'\";]+)"),
    re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*"),
]


def redact_sensitive_text(text: str) -> str:
    """Mask potential API keys, bearer tokens, and passwords before logging or prompting."""
    redacted = text
    for pattern in _SECRET_PATTERNS:
        if pattern.groups >= 2:
            redacted = pattern.sub(r"\1=[REDACTED]", redacted)
        else:
            redacted = pattern.sub("Bearer [REDACTED]", redacted)
    return redacted


def invoke_llm_json(system_prompt: str, user_prompt: str) -> dict[str, Any] | None:
    """Optionally call a configured LLM and parse JSON output; return None in offline mode."""
    settings = get_settings()
    model = None

    try:
        if settings.openai_api_key:
            from langchain_openai import ChatOpenAI

            model = ChatOpenAI(
                model=settings.llm_model_openai,
                api_key=settings.openai_api_key,
                temperature=0.0,
                timeout=15.0,
            )
        elif settings.google_api_key:
            from langchain_google_genai import ChatGoogleGenerativeAI

            model = ChatGoogleGenerativeAI(
                model=settings.llm_model_google,
                google_api_key=settings.google_api_key,
                temperature=0.0,
            )
    except Exception:
        return None

    if model is None:
        return None

    try:
        from langchain_core.messages import HumanMessage, SystemMessage

        response = model.invoke(
            [
                SystemMessage(content=system_prompt),
                HumanMessage(content=redact_sensitive_text(user_prompt)),
            ]
        )
        content = str(response.content).strip()
        if content.startswith("```"):
            content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.DOTALL).strip()
        parsed = json.loads(content)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None
