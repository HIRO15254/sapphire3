import { routeUrl } from "void/routes";
import type { RouteUrl } from "void/routes";
import type { NoteTarget } from "../shared/types";

/** メモの対象（人物・店舗・セッション）の画面。メモの画面の「戻る」の行き先に使う。 */
export function noteTargetUrl(target: Pick<NoteTarget, "kind" | "targetId">): RouteUrl {
  switch (target.kind) {
    case "venue":
      return routeUrl("/venues/[venueId]", { params: { venueId: target.targetId } });
    case "session":
      return routeUrl("/sessions/[sessionId]", { params: { sessionId: target.targetId } });
    default:
      return routeUrl("/players/[playerId]", { params: { playerId: target.targetId } });
  }
}
