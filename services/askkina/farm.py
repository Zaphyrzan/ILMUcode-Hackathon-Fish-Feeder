"""Route A — local farm query answering.

The mobile app runs all deterministic work (filtering, totals, timestamps)
on the phone and sends a minimal structured context snapshot. This module
turns that snapshot into a user-facing bilingual reply WITHOUT any provider
call — farm status questions cost zero credits and work offline.

The engine only formats verified numbers from the context; it never
invents values. Missing data is stated as missing.
"""

# Language packs for the deterministic reply templates.
_PACKS = {
    "en": {
        "simulated": "Simulator data — not real hardware.",
        "feeders_total": "Feeders: {total} ({online} online, {offline} offline)",
        "no_feeders": "No feeders are recorded on this phone yet.",
        "fed_yes": "Yes — {names} have fed today.",
        "fed_partial": "Partially — {fed} fed today, {notfed} have not.",
        "fed_no": "No feeding recorded yet today.",
        "cycles_today": "Completed feeding cycles today: {cycles} ({amount} {unit} requested across completed cycles)",
        "cycles_none": "No completed feeding cycles today.",
        "last_feed": "Last feeding request: {name} ({pond}), {amount} {unit} at {time} — {state}",
        "last_feed_none": "No feeding requests recorded yet.",
        "offline_list": "Feeders reported unreachable: {names}",
        "offline_none": "All recorded feeders are reachable.",
        "unresolved_list": "Unresolved feeding attempts: {count}",
        "unresolved_none": "No unresolved feeding attempts.",
        "unresolved_item": "• {name} ({pond}): {amount} {unit} requested at {time} — result {state}",
        "unresolved_advice": "Reconnect the hub and check the Activity tab; the entries update when device evidence arrives. Verify at the pond before feeding again.",
        "schedules_next": "Next confirmed schedule: {name} ({pond}) at {clock} on {days}",
        "schedules_none": "No confirmed schedules recorded.",
        "readings_show": "{metric} on {name}: {value} {unit} (observed {time})",
        "readings_none": "No sensor readings recorded for that feeder.",
        "states": {
            "completed": "completed",
            "failed": "failed",
            "unknown": "result unknown",
            "accepted": "accepted by hub, not yet completed",
            "requested": "still being sent",
        },
        "summary_title": "Today's farm summary",
        "summary_issues": "Outstanding issues saved on this phone: {count}",
    },
    "ms": {
        "simulated": "Data simulator — bukan perkakasan sebenar.",
        "feeders_total": "Penabur: {total} ({online} dalam talian, {offline} luar talian)",
        "no_feeders": "Tiada penabur direkodkan dalam telefon ini lagi.",
        "fed_yes": "Ya — {names} telah memberi makan hari ini.",
        "fed_partial": "Sebahagian — {fed} telah memberi makan hari ini, {notfed} belum.",
        "fed_no": "Tiada rekod pemberian makan hari ini.",
        "cycles_today": "Kitaran pemberian makan selesai hari ini: {cycles} ({amount} {unit} diminta merentas kitaran selesai)",
        "cycles_none": "Tiada kitaran pemberian makan selesai hari ini.",
        "last_feed": "Permintaan makan terakhir: {name} ({pond}), {amount} {unit} pada {time} — {state}",
        "last_feed_none": "Tiada permintaan pemberian makan direkodkan.",
        "offline_list": "Penabur dilaporkan tidak dapat dihubungi: {names}",
        "offline_none": "Semua penabur yang direkodkan boleh dihubungi.",
        "unresolved_list": "Cubaan pemberian makan belum selesai: {count}",
        "unresolved_none": "Tiada cubaan pemberian makan yang belum selesai.",
        "unresolved_item": "• {name} ({pond}): {amount} {unit} diminta pada {time} — keputusan {state}",
        "unresolved_advice": "Sambung semula hub dan semak tab Activity; rekod dikemas kini apabila bukti peranti tiba. Semak di kolam dahulu sebelum memberi makan lagi.",
        "schedules_next": "Jadual disahkan berikutnya: {name} ({pond}) pada {clock} hari {days}",
        "schedules_none": "Tiada jadual disahkan direkodkan.",
        "readings_show": "{metric} pada {name}: {value} {unit} (diperhatikan {time})",
        "readings_none": "Tiada bacaan sensor direkodkan untuk penabur itu.",
        "states": {
            "completed": "selesai",
            "failed": "gagal",
            "unknown": "keputusan tidak diketahui",
            "accepted": "diterima hub, belum selesai",
            "requested": "sedang dihantar",
        },
        "summary_title": "Ringkasan ladang hari ini",
        "summary_issues": "Isu tertunggak disimpan dalam telefon: {count}",
    },
}


def _format_time(ts, lang):
    """Render an epoch-ms timestamp the way the phone does (local time)."""
    import datetime

    if not ts:
        return "—"
    d = datetime.datetime.fromtimestamp(ts / 1000)
    return d.strftime("%d %b %H:%M") + (" (masa telefon)" if lang == "ms" else " (phone time)")


def _state_name(state, lang):
    return _PACKS[lang]["states"].get(state, state or "—")


def answer(context):
    """Produce (reply, widget, citations, metadata) from a farm context.

    Route A: deterministic, zero provider calls. `context` is the structured
    snapshot built by the phone (see mobile/farmContext.js).
    """
    lang = "ms" if str(context.get("lang", "en")).startswith("ms") else "en"
    pack = _PACKS[lang]
    query = context.get("query")
    feeders = context.get("feeders", [])
    lines = []
    widget = None

    if context.get("simulated"):
        lines.append(pack["simulated"])

    def feeder_name(node):
        for f in feeders:
            if f["node"] == node:
                return f"{f['name']} ({f['pond']})"
        return node

    if query == "summary":
        online = sum(1 for f in feeders if f["reachable"])
        lines.append(pack["summary_title"])
        lines.append(pack["feeders_total"].format(
            total=len(feeders), online=online, offline=len(feeders) - online))
        today = context.get("today")
        if today and today.get("totalCycles"):
            lines.append(pack["cycles_today"].format(
                cycles=today["totalCycles"], amount=today["totalAmount"], unit=today["unit"]))
        else:
            lines.append(pack["cycles_none"])
        unresolved = context.get("unresolved", [])
        lines.append(
            (pack["unresolved_list"] + " — " + pack["unresolved_advice"]).format(count=len(unresolved))
            if unresolved else pack["unresolved_none"])
        schedules = [s for s in context.get("schedules", []) if s.get("state") == "confirmed"]
        if schedules:
            nxt = _next_schedule(schedules)
            lines.append(pack["schedules_next"].format(
                name=nxt["name"], pond=nxt["pond"], clock=_clock(nxt["minute"]), days=_days(nxt.get("days"), lang)))
        else:
            lines.append(pack["schedules_none"])
        widget = {"type": "summary_card", "title": pack["summary_title"], "lines": list(lines)}

    elif query == "fedToday":
        today = context.get("today") or {}
        fed = [feeder_name(s["node"]) for s in today.get("perFeeder", []) if s["cycles"]]
        if feeders and len(fed) == len(feeders):
            lines.append(pack["fed_yes"].format(names=", ".join(fed)))
        elif fed:
            notfed = [f"{f['name']} ({f['pond']})" for f in feeders
                      if f["node"] not in {s["node"] for s in today.get("perFeeder", []) if s["cycles"]}]
            lines.append(pack["fed_partial"].format(fed=", ".join(fed), notfed=", ".join(notfed)))
        else:
            lines.append(pack["fed_no"])

    elif query == "offlineFeeders":
        offline = [f"{f['name']} ({f['pond']})" for f in feeders if not f["reachable"]]
        lines.append(pack["offline_list"].format(names=", ".join(offline)) if offline
                     else pack["offline_none"])

    elif query == "cyclesToday":
        today = context.get("today") or {}
        if today.get("totalCycles"):
            lines.append(pack["cycles_today"].format(
                cycles=today["totalCycles"], amount=today["totalAmount"], unit=today["unit"]))
        else:
            lines.append(pack["cycles_none"])

    elif query == "lastFeed":
        last = context.get("lastFeed")
        if last:
            lines.append(pack["last_feed"].format(
                name=feeder_name(last["node"]), pond=last.get("pond") or "",
                amount=last["amount"], unit=last["unit"],
                time=_format_time(last["requested"], lang),
                state=_state_name(last["state"], lang)))
        else:
            lines.append(pack["last_feed_none"])

    elif query == "unresolved":
        items = context.get("unresolved", [])
        if items:
            lines.append(pack["unresolved_list"].format(count=len(items)))
            for u in items:
                lines.append(pack["unresolved_item"].format(
                    name=feeder_name(u["node"]), pond="",
                    amount=u["amount"], unit=u["unit"],
                    time=_format_time(u["requested"], lang),
                    state=_state_name(u["state"], lang)))
            lines.append(pack["unresolved_advice"])
        else:
            lines.append(pack["unresolved_none"])

    elif query == "nextSchedule":
        confirmed = [s for s in context.get("schedules", []) if s.get("state") == "confirmed"]
        if confirmed:
            nxt = _next_schedule(confirmed)
            lines.append(pack["schedules_next"].format(
                name=nxt["name"], pond=nxt["pond"], clock=_clock(nxt["minute"]),
                days=_days(nxt.get("days"), lang)))
        else:
            lines.append(pack["schedules_none"])

    elif query == "readings":
        rows = context.get("readings", [])
        if rows:
            for r in rows:
                lines.append(pack["readings_show"].format(
                    metric=r["metric"], name=feeder_name(r["node"]),
                    value=r["value"], unit=r["unit"],
                    time=_format_time(r["observed"], lang)))
        else:
            lines.append(pack["readings_none"])

    else:
        return (
            "I don't recognise that farm question yet. Try asking about today's summary, "
            "offline feeders, the last feed or schedules.",
            None, [], {"model": None, "route": "unknown_query", "latency_ms": 0},
        )

    return "\n".join(lines), widget, [], {
        "model": None, "route": "local_farm", "latency_ms": 0, "provider_calls": 0,
    }


def _clock(minute):
    return f"{minute // 60:02d}:{minute % 60:02d}"


_DAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
_DAYS_MS = ["Isn", "Sel", "Rab", "Kha", "Jum", "Sab", "Ahd"]


def _days(bits, lang):
    if not isinstance(bits, int) or bits in (0, 127):
        return "every day" if lang != "ms" else "setiap hari"
    names = _DAYS_MS if lang == "ms" else _DAYS_EN
    return ", ".join(names[i] for i in range(7) if bits & (1 << i))


def _next_schedule(schedules):
    """Earliest-enabled confirmed rule by minute-of-day."""
    enabled = [s for s in schedules if s.get("enabled", True)]
    return min(enabled or schedules, key=lambda s: s.get("minute", 0))
