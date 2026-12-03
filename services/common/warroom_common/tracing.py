import os

from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor


def setup_tracing(service_name: str) -> trace.Tracer:
    """Configure OpenTelemetry tracing with OTLP HTTP export when enabled."""
    resource = Resource.create({"service.name": service_name})
    provider = TracerProvider(resource=resource)

    endpoint = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
    if endpoint:
        trace_url = endpoint.rstrip("/")
        if not trace_url.endswith("/v1/traces"):
            trace_url = f"{trace_url}/v1/traces"
        exporter = OTLPSpanExporter(endpoint=trace_url)
        provider.add_span_processor(BatchSpanProcessor(exporter))

    trace.set_tracer_provider(provider)
    return trace.get_tracer(service_name)


def instrument_app(app) -> None:
    """Instrument FastAPI and outbound HTTPX calls for distributed tracing."""
    FastAPIInstrumentor.instrument_app(app)
    HTTPXClientInstrumentor().instrument()