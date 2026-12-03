import os
from collections.abc import Iterator
from typing import Any

from langgraph.graph import END, START, StateGraph

from .agents import (
    communicator,
    deploy_inspector,
    hypothesis_generator,
    log_analyst,
    metrics_analyst,
    past_incident_retriever,
    postmortem_writer,
    ranker,
    remediation_planner,
    runbook_retriever,
    safety_checker,
    skeptic,
    trace_analyst,
    triage,
)
from .config import get_settings
from .state import IncidentState

INVESTIGATOR_NODES = (
    "log_analyst",
    "metrics_analyst",
    "trace_analyst",
    "deploy_inspector",
    "past_incident_retriever",
    "runbook_retriever",
)


def _configure_langsmith() -> None:
    settings = get_settings()
    if settings.langsmith_tracing and settings.langsmith_api_key:
        os.environ.setdefault("LANGSMITH_TRACING", "true")
        os.environ.setdefault("LANGSMITH_API_KEY", settings.langsmith_api_key)
        os.environ.setdefault("LANGSMITH_PROJECT", settings.langsmith_project)


def _route_after_triage(state: IncidentState) -> list[str]:
    selected = [
        name for name in state.get("selected_investigators", []) if name in INVESTIGATOR_NODES
    ]
    return selected or list(INVESTIGATOR_NODES)


def build_warroom_graph():
    """Compile the 14-agent LangGraph incident investigation workflow."""
    _configure_langsmith()

    builder = StateGraph(IncidentState)

    builder.add_node("triage", triage.run)
    builder.add_node("log_analyst", log_analyst.run)
    builder.add_node("metrics_analyst", metrics_analyst.run)
    builder.add_node("trace_analyst", trace_analyst.run)
    builder.add_node("deploy_inspector", deploy_inspector.run)
    builder.add_node("past_incident_retriever", past_incident_retriever.run)
    builder.add_node("runbook_retriever", runbook_retriever.run)
    builder.add_node("hypothesis_generator", hypothesis_generator.run)
    builder.add_node("skeptic", skeptic.run)
    builder.add_node("ranker", ranker.run)
    builder.add_node("remediation_planner", remediation_planner.run)
    builder.add_node("safety_checker", safety_checker.run)
    builder.add_node("communicator", communicator.run)
    builder.add_node("postmortem_writer", postmortem_writer.run)

    builder.add_edge(START, "triage")
    builder.add_conditional_edges("triage", _route_after_triage, list(INVESTIGATOR_NODES))

    for investigator in INVESTIGATOR_NODES:
        builder.add_edge(investigator, "hypothesis_generator")

    builder.add_edge("hypothesis_generator", "skeptic")
    builder.add_edge("skeptic", "ranker")
    builder.add_edge("ranker", "remediation_planner")
    builder.add_edge("remediation_planner", "safety_checker")
    builder.add_edge("safety_checker", "communicator")
    builder.add_edge("safety_checker", "postmortem_writer")
    builder.add_edge("communicator", END)
    builder.add_edge("postmortem_writer", END)

    return builder.compile()


def run_investigation(initial_state: IncidentState) -> IncidentState:
    """Execute the full investigation graph synchronously and return final state."""
    graph = build_warroom_graph()
    return graph.invoke(initial_state)


def stream_investigation(initial_state: IncidentState) -> Iterator[dict[str, Any]]:
    """Stream per-node state updates from the compiled investigation graph."""
    graph = build_warroom_graph()
    yield from graph.stream(initial_state, stream_mode="updates")
