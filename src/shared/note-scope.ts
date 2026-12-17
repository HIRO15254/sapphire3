import type { NoteKind, NoteScope } from "./types";

/** メモの種類から持ち主の種類（テーブル・URL・ハイライト設定の単位）を決める。 */
export function noteScopeOf(kind: NoteKind): NoteScope {
  return kind === "summary" || kind === "observation" ? "player" : kind;
}
