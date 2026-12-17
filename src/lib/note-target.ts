import { routeUrl } from "void/routes";
import type { RouteUrl } from "void/routes";
import type { NoteTarget, TrashKind } from "../shared/types";

/** メモの持ち主（人物・店舗・セッション）の画面。メモの画面の「戻る」の行き先に使う。 */
export function noteTargetUrl(target: NoteTarget): RouteUrl {
  switch (target.kind) {
    case "venue":
      return routeUrl("/venues/[venueId]", { params: { venueId: target.targetId } });
    case "session":
      return routeUrl("/sessions/[sessionId]", { params: { sessionId: target.targetId } });
    default:
      return routeUrl("/players/[playerId]", { params: { playerId: target.targetId } });
  }
}

/** 保存済みのメモの画面。メモは持ち主の下に置く。 */
export function noteUrl(target: NoteTarget, noteId: string): RouteUrl {
  switch (target.kind) {
    case "venue":
      return routeUrl("/venues/[venueId]/notes/[noteId]", {
        params: { venueId: target.targetId, noteId },
      });
    case "session":
      return routeUrl("/sessions/[sessionId]/notes/[noteId]", {
        params: { sessionId: target.targetId, noteId },
      });
    default:
      return routeUrl("/players/[playerId]/notes/[noteId]", {
        params: { playerId: target.targetId, noteId },
      });
  }
}

/** 新しいメモを書く画面。 */
export function newNoteUrl(target: NoteTarget): RouteUrl {
  switch (target.kind) {
    case "venue":
      return routeUrl("/venues/[venueId]/notes/new", { params: { venueId: target.targetId } });
    case "session":
      return routeUrl("/sessions/[sessionId]/notes/new", {
        params: { sessionId: target.targetId },
      });
    default:
      return routeUrl("/players/[playerId]/notes/new", {
        params: { playerId: target.targetId },
        query: { kind: target.kind },
      });
  }
}

/** 削除・復元で使うメモの種類（持ち主ごとにテーブルが分かれる）。 */
export function noteTrashKind(target: NoteTarget): TrashKind {
  switch (target.kind) {
    case "venue":
      return "venueNote";
    case "session":
      return "sessionNote";
    default:
      return "playerNote";
  }
}
