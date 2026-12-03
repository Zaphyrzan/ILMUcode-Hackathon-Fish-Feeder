"""Lane 1 — Deterministic Workflow Engine.

Inline form submissions never touch the LLM: the backend validates fields,
executes a mock action and returns a confirmation card. Zero AI cost,
deterministic behaviour, easy to test.

Workflow definitions are data, not code: adding a new workflow (leave
request, room booking) is one dict entry.
"""

# A monotonically increasing ticket id makes demos feel real.
_next_ticket_number = 1042

WORKFLOWS = {
    "it_ticket": {
        "title": "IT Support Ticket",
        "fields": [
            {"name": "category", "label": "Issue type", "type": "dropdown",
             "options": ["Hardware", "Software", "Account access", "Network/VPN"],
             "required": True},
            {"name": "title", "label": "Short summary", "type": "text",
             "required": True, "placeholder": "e.g. Laptop won't boot"},
            {"name": "description", "label": "What happened?", "type": "textarea",
             "required": True, "placeholder": "Device, what you were doing, any error text"},
            {"name": "urgency", "label": "Urgency", "type": "dropdown",
             "options": ["Low", "Normal", "High", "Urgent"], "required": True},
        ],
    },
    "leave_request": {
        "title": "Annual Leave Request",
        "fields": [
            {"name": "leave_type", "label": "Leave type", "type": "dropdown",
             "options": ["Annual", "Medical", "Unpaid"], "required": True},
            {"name": "start_date", "label": "First day", "type": "date",
             "required": True},
            {"name": "end_date", "label": "Last day", "type": "date",
             "required": True},
            {"name": "notes", "label": "Notes for manager", "type": "textarea",
             "required": False, "placeholder": "Optional"},
        ],
    },
    "room_booking": {
        "title": "Meeting Room Booking",
        "fields": [
            {"name": "room", "label": "Room", "type": "dropdown",
             "options": ["Ampang (4 seats)", "Puchong (6 seats)", "Damansara (10 seats)"],
             "required": True},
            {"name": "date", "label": "Date", "type": "date", "required": True},
            {"name": "half_day", "label": "Time slot", "type": "dropdown",
             "options": ["Morning (9-13)", "Afternoon (13-17)"], "required": True},
            {"name": "purpose", "label": "Purpose", "type": "text",
             "required": True, "placeholder": "e.g. Sprint review"},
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


def _new_ticket_number():
    global _next_ticket_number
    _next_ticket_number += 1
    return _next_ticket_number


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

    # --- mock actions ------------------------------------------------------
    if name == "it_ticket":
        ticket = f"IT-{_new_ticket_number()}"
        return (
            {
                "type": "confirmation_card",
                "title": "Ticket created",
                "items": [
                    ("Ticket ID", ticket),
                    ("Issue type", submission["category"]),
                    ("Urgency", submission["urgency"]),
                    ("Summary", submission["title"]),
                ],
                "footer": "You'll receive email updates. Reply here to add details.",
            },
            f"Done — I created IT ticket {ticket}.",
            {"route": "workflow", "model": None, "ticket_id": ticket},
        )

    if name == "leave_request":
        days = f"{submission['start_date']} to {submission['end_date']}"
        return (
            {
                "type": "confirmation_card",
                "title": "Leave request submitted",
                "items": [
                    ("Leave type", submission["leave_type"]),
                    ("Dates", days),
                    ("Notes", submission.get("notes") or "—"),
                ],
                "footer": "Your manager responds within 2 working days.",
            },
            f"Your leave request for {days} has been submitted for approval.",
            {"route": "workflow", "model": None},
        )

    if name == "room_booking":
        return (
            {
                "type": "confirmation_card",
                "title": "Room booked",
                "items": [
                    ("Room", submission["room"]),
                    ("Date", submission["date"]),
                    ("Slot", submission["half_day"]),
                    ("Purpose", submission["purpose"]),
                ],
                "footer": "Facilities will confirm same-day bookings by phone.",
            },
            f"{submission['room']} is booked for {submission['date']}.",
            {"route": "workflow", "model": None},
        )

    return None, "Unknown workflow.", {"route": "workflow", "model": None}
