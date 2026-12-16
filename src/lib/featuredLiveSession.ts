export type LiveSessionCandidate = {
  sessionId: string;
  startsAt: number;
  endsAt: number;
  online: number;
};

/** Only occupied, currently running sessions can lead the schedule. */
export function pickFeaturedLiveSession<T extends LiveSessionCandidate>(entries: T[], now: number): T | undefined {
  return entries.filter((entry) =>
    entry.startsAt <= now && now < entry.endsAt && Number.isFinite(entry.online) && entry.online > 0,
  ).sort((a, b) => b.online - a.online || a.sessionId.localeCompare(b.sessionId))[0];
}
