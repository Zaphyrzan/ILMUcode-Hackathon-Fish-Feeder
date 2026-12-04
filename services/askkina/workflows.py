"""Lane 1 — Deterministic Workflow Engine.

Inline form submissions never touch the LLM: the backend validates fields,
executes the action and returns a confirmation card. Zero AI cost,
deterministic behaviour, easy to test.

Workflow definitions are data, not code: adding a new workflow is one
dict entry. The report_issue workflow returns a record the phone saves
locally — no external delivery is claimed because none exists.
"""

# A monotonically increasing report id makes records easy to reference.
_next_report_number = 0
_next_report_id = "FR-1000"

WORKFLOWS = {
    "report_issue": {
        "title": "Report a feeder issue",
        "fields": [
            {"name": "pond", "label": "Pond", "type": "text", "required": True,
             "placeholder": "e.g. Pond 1"},
            {"name": "feeder", "label": "Feeder", "type": "text", "required": True,
             "placeholder": "e.g. Feeder A"},
            {"name": "category", "label": "What is wrong?", "type": "dropdown",
             "options": ["Not dispensing", "Dispensing too much",
                         "Offline / unreachable", "Schedule not running",
                         "Physical damage", "Other"],
             "required": True},
            {"name": "description", "label": "Describe what you saw", "type": "textarea",
             "required": True, "placeholder": "What happened, when, anything unusual"},
        ],
    },
}


def start_workflow(name):
    """Return the widget payload for a workflow form, or None if unknown."""
    workflow = WORKFLOWS.get(name)
    if not workflow:
        return None
    return {
        "type": "form",
        "workflow": name,
        "title": workflow["title"],
        "fields": workflow["fields"],
    }


def _validate(fields, submission):
    """Required-field validation; returns a list of human-readable errors."""
    errors = []
    for field in fields:
        value = submission.get(field["name"])
        if field.get("required") and (value is None or str(value).strip() == ""):
            errors.append(f"{field['label']} is required")
        if field["type"] == "dropdown" and value and value not in field["options"]:
            errors.append(f"{field['label']}: choose one of the listed options")
    return errors


def submit_workflow(name, submission):
    """Validate a form submission and run the mock action.

    Returns (widget, reply, metadata) — no LLM involved anywhere.
    """
    workflow = WORKFLOWS.get(name)
    if not workflow:
        return None, "Sorry, that workflow is not available.", {"route": "workflow", "model": None}

    errors = _validate(workflow["fields"], submission)
    if errors:
        return (
            {"type": "form", "workflow": name, "title": workflow["title"],
             "fields": workflow["fields"], "errors": errors,
             "values": submission},
            "Please fix the highlighted fields and submit again.",
            {"route": "workflow", "model": None},
        )

    # --- actions ------------------------------------------------------------
    if name == "report_issue":
        global _next_report_number
        _next_report_number += 1
        report_id = f"FR-{1000 + _next_report_number}"
        # The phone saves this record locally; we deliberately do NOT claim
        # the technician received it (no delivery integration exists).
        return (
            {
                "type": "issue_record",
                "title": "Feeder issue recorded",
                "report_id": report_id,
                "items": [
                    ("Pond", submission["pond"]),
                    ("Feeder", submission["feeder"]),
                    ("Issue", submission["category"]),
                    ("Description", submission["description"]),
                ],
                "footer": "Saved on this phone. Show this record to your farm "
                          "technician — the app cannot send it to them by itself.",
            },
            f"Recorded issue {report_id} for {submission['feeder']} "
            f"({submission['pond']}). It is saved on this phone for handover.",
            {"route": "workflow", "model": None, "report_id": report_id},
        )

    return None, "Unknown workflow.", {"route": "workflow", "model": None}
