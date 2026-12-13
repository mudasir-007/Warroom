import type { Severity, TriggerIncidentPayload } from "../types/incident";

export const SERVICE_NAME_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export interface IncidentFormErrors {
  title?: string;
  service?: string;
  severity?: string;
  alertPayload?: string;
}

export function validateIncidentForm(input: {
  title: string;
  service: string;
  severity: string;
  alertPayloadText: string;
}): { valid: boolean; errors: IncidentFormErrors; parsedPayload?: Record<string, unknown> } {
  const errors: IncidentFormErrors = {};
  const title = input.title.trim();
  const service = input.service.trim();

  if (title.length < 3 || title.length > 200) {
    errors.title = "Title must be between 3 and 200 characters.";
  }

  if (!SERVICE_NAME_REGEX.test(service)) {
    errors.service = "Service must be 1–64 chars matching [a-zA-Z0-9_-].";
  }

  if (!["critical", "high", "medium", "low"].includes(input.severity)) {
    errors.severity = "Severity must be critical, high, medium, or low.";
  }

  let parsedPayload: Record<string, unknown> = {};
  const trimmedJson = input.alertPayloadText.trim();
  if (trimmedJson.length > 0) {
    try {
      const parsed: unknown = JSON.parse(trimmedJson);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        errors.alertPayload = "Alert payload must be a valid JSON object.";
      } else {
        parsedPayload = parsed as Record<string, unknown>;
      }
    } catch (err) {
      errors.alertPayload = `Invalid JSON: ${err instanceof Error ? err.message : "parse error"}`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    parsedPayload,
  };
}

export function buildTriggerPayload(input: {
  title: string;
  service: string;
  severity: Severity;
  alertPayload?: Record<string, unknown>;
}): TriggerIncidentPayload {
  return {
    title: input.title.trim(),
    service: input.service.trim(),
    severity: input.severity,
    alert_payload: input.alertPayload ?? {},
  };
}
