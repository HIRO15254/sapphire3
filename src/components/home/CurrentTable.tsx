import { Alert, Button, Drawer, Group, Modal, Stack, Text } from "@mantine/core";
import { action, useRouter, useShared } from "@void/react";
import { startTransition, useEffect, useState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { playerLabel } from "../../lib/labels";
import { newId } from "../../shared/ids";
import type { PlayerRef } from "../../shared/schemas";
import { formatDateTime, formatDuration } from "../../shared/time";
import type { HomeData, TablePlayer } from "../../shared/types";
import { ActionButton } from "../ActionButton";
import { NoteComposer } from "../notes/NoteComposer";
import { FocusedPlayer } from "./FocusedPlayer";
import { JoinDrawer } from "./JoinDrawer";
import { PlayerGrid } from "./PlayerGrid";

type Current = NonNullable<HomeData["current"]>;
type Joining = {
  player: TablePlayer;
  state: "pending" | "checking" | "ready" | "failed";
  checkedAgainst?: Current;
};
type TagChange = { playerId: string; tagId: string; attached: boolean; uncertainAgainst?: Current };
type Observation = { noteId: string; player: TablePlayer };

export function CurrentTable({
  current,
  tags,
  candidates,
  highlights,
  ownerId,
  onError,
}: Omit<HomeData, "current" | "venues"> & {
  current: Current;
  ownerId: string;
  onError: (message: string | null) => void;
}) {
  const { session } = current;
  const { timezone } = useShared();
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [joining, setJoining] = useState<Array<Joining>>([]);
  const [leaving, setLeaving] = useState<Array<string>>([]);
  const [tagChanges, setTagChanges] = useState<Array<TagChange>>([]);
  const [joinOpen, setJoinOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [observation, setObservation] = useState<Observation | null>(null);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, []);
  // 応答不明の入卓は、再取得後の人物ID・同卓IDの組で確定する。
  const resolvedJoining = joining.map((item): Joining => {
    if (item.state !== "checking" || item.checkedAgainst === current) {
      return item;
    }
    return {
      ...item,
      state: current.players.some(
        (player) =>
          player.encounterId === item.player.encounterId &&
          player.playerId === item.player.playerId,
      )
        ? "ready"
        : "failed",
    };
  });
  const players = [
    ...current.players,
    ...resolvedJoining.flatMap((item) =>
      (item.state === "pending" || item.state === "checking") &&
      !current.players.some((player) => player.encounterId === item.player.encounterId)
        ? [item.player]
        : [],
    ),
  ].flatMap((player) => {
    if (leaving.includes(player.encounterId)) {
      return [];
    }
    let tagIds = player.tagIds;
    for (const change of tagChanges) {
      if (change.playerId === player.playerId && !change.uncertainAgainst) {
        tagIds = change.attached
          ? [...tagIds.filter((id) => id !== change.tagId), change.tagId]
          : tagIds.filter((id) => id !== change.tagId);
      }
    }
    return [{ ...player, tagIds }];
  });
  const selected = players.find((player) => player.encounterId === selectedId) ?? players[0];

  async function reconcile() {
    try {
      await router.refresh({ resolveOn: "data" });
      return true;
    } catch {
      onError(
        "最新の記録を取得できません。接続復帰後に画面を開き直して確認してください。原稿は端末に残ります。",
      );
    }
  }

  function join(player: PlayerRef, clue: string | null) {
    const encounterId = newId();
    const candidate = candidates.find((item) => item.id === player.id);
    const timestamp = Date.now();
    const temporary: TablePlayer = {
      playerId: player.id,
      playerVersion: candidate?.version ?? 1,
      name: player.kind === "new" ? player.name : (candidate?.name ?? null),
      encounterId,
      encounterVersion: 1,
      clue,
      joinedAt: timestamp,
      summary: null,
      tagIds: candidate?.tagIds ?? [],
      totalMs: 0,
      sessionCount: 1,
      asOf: timestamp,
    };
    setJoining((items) => [...items, { player: temporary, state: "pending" }]);
    setSelectedId(encounterId);
    setJoinOpen(false);
    onError(null);
    startTransition(async () => {
      try {
        const result = await action("/?join", {
          data: {
            sessionId: session.id,
            sessionVersion: session.version,
            encounterId,
            player,
            clue,
          },
        });
        setJoining((items) =>
          items.map((item) =>
            item.player.encounterId === encounterId
              ? { ...item, state: result.ok ? "ready" : "failed" }
              : item,
          ),
        );
        if (!result.ok) {
          onError(actionErrorMessage(result.error));
        }
      } catch {
        onError(
          "入卓の応答を確認できません。最新の記録を再取得します。観測の原稿は端末に残ります。",
        );
        setJoining((items) =>
          items.map((item) =>
            item.player.encounterId === encounterId
              ? { ...item, state: "checking", checkedAgainst: current }
              : item,
          ),
        );
        await reconcile();
      }
    });
  }

  function leave(player: TablePlayer) {
    setLeaving((items) => [...items, player.encounterId]);
    onError(null);
    startTransition(async () => {
      try {
        const result = await action("/?leave", {
          data: {
            sessionId: session.id,
            encounterId: player.encounterId,
            expectedVersion: player.encounterVersion,
          },
        });
        if (!result.ok) {
          onError(actionErrorMessage(result.error));
        }
      } catch {
        onError("退卓の応答を確認できません。最新の記録を再取得します。");
        await reconcile();
      } finally {
        setLeaving((items) => items.filter((id) => id !== player.encounterId));
      }
    });
  }

  function setTag(player: TablePlayer, tagId: string, attached: boolean) {
    const change: TagChange = { playerId: player.playerId, tagId, attached };
    setTagChanges((items) => [...items, change]);
    onError(null);
    startTransition(async () => {
      let resolved = true;
      try {
        const result = await action("/?setTag", {
          data: { playerId: player.playerId, tagId, attached },
        });
        if (!result.ok) {
          onError(actionErrorMessage(result.error));
        }
      } catch {
        onError("タグ変更の応答を確認できません。最新の記録を再取得します。");
        resolved = (await reconcile()) === true;
      } finally {
        setTagChanges((items) =>
          resolved
            ? items.filter((item) => item !== change)
            : items.map((item) =>
                item === change ? { ...item, uncertainAgainst: current } : item,
              ),
        );
      }
    });
  }

  const observationJoin =
    observation &&
    resolvedJoining.find((item) => item.player.encounterId === observation.player.encounterId);
  const targetState =
    observationJoin?.state === "failed"
      ? "failed"
      : observationJoin?.state === "pending" || observationJoin?.state === "checking"
        ? "pending"
        : "ready";
  return (
    <>
      <Stack gap="xs" h="calc(100dvh - 150px)" mih={350}>
        <Group justify="space-between" wrap="nowrap">
          <div>
            <Text fw={700}>{session.venueName}</Text>
            <Text size="xs" c="dimmed">
              {now === null
                ? `${formatDateTime(session.startedAt, timezone)} 開始`
                : `開始から ${formatDuration(Math.max(0, now - session.startedAt))}`}
            </Text>
          </div>
          <Button color="gray" variant="light" size="xs" onClick={() => setFinishOpen(true)}>
            終了
          </Button>
        </Group>
        {selected ? (
          <FocusedPlayer
            player={selected}
            tags={tags}
            highlights={highlights.highlights}
            now={now}
            pending={resolvedJoining.some(
              (item) =>
                item.player.encounterId === selected.encounterId &&
                (item.state === "pending" || item.state === "checking"),
            )}
            busyTags={tagChanges
              .filter(
                (change) =>
                  change.playerId === selected.playerId &&
                  (!change.uncertainAgainst || change.uncertainAgainst === current),
              )
              .map((change) => change.tagId)}
            onTag={(tagId, attached) => setTag(selected, tagId, attached)}
            onLeave={() => leave(selected)}
            onObserve={() => setObservation({ noteId: newId(), player: selected })}
          />
        ) : (
          <Text c="dimmed" style={{ flex: 1 }}>
            同卓者を追加してください。
          </Text>
        )}
        <PlayerGrid
          players={players}
          tags={tags}
          selectedId={selected?.encounterId}
          onSelect={setSelectedId}
          onJoin={() => setJoinOpen(true)}
        />
      </Stack>
      <JoinDrawer
        opened={joinOpen}
        onClose={() => setJoinOpen(false)}
        candidates={candidates}
        activeIds={[
          ...players.map((player) => player.playerId),
          ...current.players
            .filter((player) => leaving.includes(player.encounterId))
            .map((player) => player.playerId),
        ]}
        onJoin={join}
      />
      <Modal
        opened={finishOpen}
        onClose={() => setFinishOpen(false)}
        title="セッションを終了しますか？"
        centered
      >
        <Stack>
          <Text size="sm">
            {session.venueName} · {formatDateTime(session.startedAt, timezone)}{" "}
            開始。同卓中の全員が退卓扱いになります。
          </Text>
          <ActionButton
            color="red"
            action={async () => {
              onError(null);
              const result = await attempt(() =>
                action("/?finish", {
                  data: { sessionId: session.id, expectedVersion: session.version },
                }),
              );
              if (!result.ok) {
                onError(actionErrorMessage(result.error));
              }
              setFinishOpen(false);
            }}
          >
            終了する
          </ActionButton>
          <Button variant="default" onClick={() => setFinishOpen(false)}>
            取り消す
          </Button>
        </Stack>
      </Modal>
      <Drawer
        opened={observation !== null}
        onClose={() => setObservation(null)}
        title="観測を書く"
        position="bottom"
        size="92dvh"
        keepMounted
      >
        {observation && (
          <Stack gap="xs">
            {targetState === "failed" && (
              <Alert color="red">
                入卓できませんでした。原稿は残ります。メモ一覧から保存先を再選択してください。
              </Alert>
            )}
            <NoteComposer
              key={observation.noteId}
              ownerId={ownerId}
              noteId={observation.noteId}
              note={null}
              target={{
                kind: "observation",
                targetId: observation.player.playerId,
                encounterId: observation.player.encounterId,
              }}
              targetLabel={playerLabel(observation.player.name, observation.player.clue)}
              sessionId={session.id}
              highlights={highlights.highlights}
              timezone={timezone}
              targetState={targetState}
              autoFocus
            />
          </Stack>
        )}
      </Drawer>
    </>
  );
}
