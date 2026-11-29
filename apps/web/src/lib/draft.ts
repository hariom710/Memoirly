interface DraftFacts {
  /** Date the editor's current draft belongs to. */
  draftDate: string;
  /** Date the incoming server data is for. */
  date: string;
  draftJson: string;
  lastSavedJson: string;
  /** True when the outbox holds a local write for this date. */
  hasOutboxRow: boolean;
}

/**
 * Server content may only replace the editor when this date has no outbox row and
 * no unsaved local change. A refetch (e.g. react-query refetchOnReconnect) must
 * never wipe what the user typed offline.
 */
export const canApplyServerContent = (facts: DraftFacts): boolean =>
  !facts.hasOutboxRow &&
  !(facts.draftDate === facts.date && facts.draftJson !== facts.lastSavedJson);
