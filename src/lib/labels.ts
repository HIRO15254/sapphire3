import type { NoteKind } from "../shared/types";

/** メモの種類の表示名。 */
export const noteKindLabels: Record<NoteKind, string> = {
  summary: "Summary",
  observation: "Observation",
  venue: "Venue note",
  session: "Session note",
};
