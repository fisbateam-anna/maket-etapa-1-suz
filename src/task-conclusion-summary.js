function parseConclusionDate(value) {
  const text = String(value || "").trim();
  if (!text) return null;

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  const ru = text.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!iso && !ru) return null;

  const parts = iso
    ? { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]), hour: iso[4], minute: iso[5], second: iso[6] }
    : { year: Number(ru[3]), month: Number(ru[2]), day: Number(ru[1]), hour: ru[4], minute: ru[5], second: ru[6] };
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (date.getUTCFullYear() !== parts.year || date.getUTCMonth() !== parts.month - 1 || date.getUTCDate() !== parts.day) return null;
  if (parts.hour !== undefined) {
    const hour = Number(parts.hour);
    const minute = Number(parts.minute);
    const second = Number(parts.second || 0);
    if (hour > 23 || minute > 59 || second > 59) return null;
    parts.time = `${parts.hour}:${parts.minute}:${parts.second || "00"}`;
  }
  return parts;
}

export function formatConclusionDate(value) {
  const parts = parseConclusionDate(value);
  if (!parts) return "-";
  const date = `${String(parts.day).padStart(2, "0")}.${String(parts.month).padStart(2, "0")}.${parts.year}`;
  return parts.time ? `${date} ${parts.time}` : date;
}

export function toConclusionDateInputValue(value) {
  const parts = parseConclusionDate(value);
  if (!parts) return "";
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function buildTaskConclusionSummary(task, defaults = {}, attachment = null, outcome = "") {
  const source = task || {};
  const textOrFallback = (value, fallback) => String(value ?? "").trim() || fallback || "-";
  return {
    date: formatConclusionDate(source.expertDocumentDate || attachment?.documentDate || attachment?.date || ""),
    responsible: textOrFallback(source.assignee, "-"),
    outcome: textOrFallback(source.expertOutcome || outcome || defaults.outcome || defaults.result, "-"),
    comments: textOrFallback(source.expertComment, defaults.comment),
    conclusions: textOrFallback(source.expertConclusion, defaults.conclusion),
    attachment: attachment?.name ? attachment : null
  };
}
