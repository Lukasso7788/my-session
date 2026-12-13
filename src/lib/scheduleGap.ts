export function findScheduleGaps(day: string, entries: { start: string; end: number }[], now: number) {
  const morning = Date.parse(day + "T08:00");
  const evening = Date.parse(day + "T22:00");
  const step = 30 * 60_000;
  const minimum = 100 * 60_000;
  const busy = entries
    .map(entry => ({ start: Date.parse(entry.start), end: entry.end }))
    .filter(slot => slot.start < evening && slot.end > morning)
    .sort((a, b) => a.start - b.start);
  const gaps: { start: number; end: number; local: string }[] = [];
  let availableFrom = Math.max(morning, now + 15 * 60_000);

  function addGap(end: number) {
    const start = morning + Math.ceil((availableFrom - morning) / step) * step;
    if (end - start >= minimum) {
      gaps.push({ start, end, local: day + "T" + new Date(start).toTimeString().slice(0, 5) });
    }
  }

  for (const slot of busy) {
    addGap(slot.start);
    availableFrom = Math.max(availableFrom, slot.end);
  }
  addGap(evening);
  return gaps;
}
