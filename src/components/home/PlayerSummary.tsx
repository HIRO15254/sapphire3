import { Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { drafts } from "../../lib/drafts";
import { playerLabel } from "../../shared/player-label";
import { newId } from "../../shared/ids";
import type { HighlightRule, TablePlayer } from "../../shared/types";
import { NoteComposer } from "../notes/NoteComposer";

/** 卓の画面で、選んだ人物のまとめをその場で書き直す入力欄。まだなければ最初の保存で作る。 */
export function PlayerSummary({
  ownerId,
  player,
  highlights,
  timezone,
}: {
  ownerId: string;
  player: Pick<TablePlayer, "playerId" | "name" | "clue" | "summary">;
  highlights: Array<HighlightRule>;
  timezone: string;
}) {
  // まだまとめがない人物の新しいメモID。送れていない下書きが端末にあれば、そのIDで続きを書く
  // （別のIDで書き始めると、まとめが2件になって競合する）。
  const [draftId, setDraftId] = useState<string | null>(null);
  const missing = player.summary === null;
  useEffect(() => {
    if (!missing) {
      return;
    }
    let active = true;
    void drafts
      .list(ownerId)
      .catch(() => [])
      .then((items) => {
        if (!active) {
          return;
        }
        const unsent = items.find(
          (draft) =>
            draft.baseVersion === null &&
            draft.target.kind === "summary" &&
            draft.target.targetId === player.playerId,
        );
        setDraftId((current) => current ?? unsent?.noteId ?? newId());
      });
    return () => {
      active = false;
    };
  }, [ownerId, player.playerId, missing]);

  const noteId = player.summary?.id ?? draftId;
  if (noteId === null) {
    return (
      <Text size="sm" px="md">
        Preparing summary…
      </Text>
    );
  }
  return (
    <NoteComposer
      key={noteId}
      compact
      placeholder="Write a summary of this player"
      ownerId={ownerId}
      noteId={noteId}
      note={
        player.summary
          ? { version: player.summary.version, markdown: player.summary.markdown, observedAt: null }
          : null
      }
      target={{ kind: "summary", targetId: player.playerId }}
      targetLabel={playerLabel(player.name, player.playerId)}
      highlights={highlights}
      timezone={timezone}
    />
  );
}
