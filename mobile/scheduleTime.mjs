export function nextSlot(rule, now) {
  // Schedules use Malaysian wall time and Monday is bit zero.
  const offset = 8 * 3600000;
  if (!rule.enabled || !Number.isInteger(rule.minute) || rule.minute < 0 || rule.minute >= 1440 || !rule.days)
    return Infinity;
  for (let i = 0; i <= 7; i++) {
    const d = new Date(now + offset);
    d.setUTCDate(d.getUTCDate() + i);
    d.setUTCHours(0, rule.minute, 0, 0);
    const at = +d - offset;
    if (at > now && rule.days & (1 << ((d.getUTCDay() + 6) % 7))) return at;
  }
  return Infinity;
}
export function parseRules(rows) {
  return rows
    .flatMap((row) => {
      try {
        const rule = JSON.parse(row.rule);
        return Number.isInteger(rule?.minute) ? [{ ...row, parsed: rule }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.parsed.minute - b.parsed.minute);
}
