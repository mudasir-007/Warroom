from pydantic import BaseModel, Field
from datetime import datetime

class EvidenceCard(BaseModel):
    id: str
    source: str
    service: str
    timestamp: datetime
    summary: str
    raw_ref: str
    reliability: float = Field(ge=0.0, le=1.0, default=1.0)

class Hypothesis(BaseModel):
    id: str
    root_cause: str
    evidence_ids: list[str] = []
    confidence: float = Field(ge=0.0, le=1.0, default=0.0)
    skeptic_objections: list[str] = []
    status: str = "pending"

class Remediation(BaseModel):
    action: str
    risk: str
    blast_radius: str
    rollback_plan: str
    requires_human_approval: bool = True