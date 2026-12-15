import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  Input,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { action, useRouter, useShared } from "@void/react";
import { IconDots, IconPlayerStop } from "@tabler/icons-react";
import { startTransition, useEffect, useState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { useKeyboardInset } from "../../lib/keyboard-inset";
import { newId } from "../../shared/ids";
import type { PlayerRef } from "../../shared/schemas";
import { SEAT_COUNT_MAX, SEAT_COUNT_MIN } from "../../shared/schemas";
import { formatDateTime, formatDuration } from "../../shared/time";
import type { HomeData, TablePlayer } from "../../shared/types";
import { ActionButton } from "../ActionButton";
import { PlayerName } from "../PlayerName";
import { SeatNumber } from "../SeatNumber";
import { Sheet } from "../Sheet";
import { FocusedPlayer } from "./FocusedPlayer";
import { JoinDrawer } from "./JoinDrawer";
import { PlayerMenu, SelfMenu } from "./PlayerMenu";
import { PlayerSummary } from "./PlayerSummary";
import { SeatList } from "./SeatList";

type Current = NonNullable<HomeData["current"]>;
type Joining = {
  player: TablePlayer;
  state: "pending" | "checking" | "ready" | "failed";
  checkedAgainst?: Current;
};
type TagChange = { playerId: string; tagId: string; attached: boolean; uncertainAgainst?: Current };
type SeatMove = { encounterId: string; seat: number };
type Seats = { seatCount: number; selfSeat: number | null };

/**
 * 送信中の仮表示を外す。action() は新しい記録を受け取った時点で返り、画面への反映（Transition）はその後になる。
 * await の後の更新は Transition に入らないので、そのまま外すと反映までの一瞬だけ元の表示に戻って、ちらつく。
 * 同じ Transition に入れて、新しい記録の反映と同時に外す。
 */
function settle(update: () => void) {
  startTransition(update);
}

const SEAT_COUNTS = Array.from(
  { length: SEAT_COUNT_MAX - SEAT_COUNT_MIN + 1 },
  (_, index) => SEAT_COUNT_MIN + index,
);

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
  const keyboardInset = useKeyboardInset();
  const [now, setNow] = useState<number | null>(null);
  // シートに出す人（人物ID。席を移ると同卓IDは変わるので、人物で追う）。閉じる動きの間も中身を出し続けるので、開閉とは別に持つ。
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playerOpen, setPlayerOpen] = useState(false);
  // 人物のシートの「…」から開く、その人の操作（名前の変更・退卓）のシート。
  const [playerMenuOpen, setPlayerMenuOpen] = useState(false);
  // 席の一覧で自分の席を押すと開く、自分の席の操作（移動・席を空ける）のシート。
  const [selfOpen, setSelfOpen] = useState(false);
  const [joining, setJoining] = useState<Array<Joining>>([]);
  const [leaving, setLeaving] = useState<Array<string>>([]);
  const [tagChanges, setTagChanges] = useState<Array<TagChange>>([]);
  // 送信中の席の移動と、席数・自分の席。結果が出るまで一覧に先に反映する。
  const [seatMoves, setSeatMoves] = useState<Array<SeatMove>>([]);
  const [seatsPending, setSeatsPending] = useState<Seats | null>(null);
  // 着席者を選んでいる空席。シートを閉じる間も席番号を出し続けるので、開閉とは別に持つ。
  const [seatTarget, setSeatTarget] = useState(1);
  const [joinOpen, setJoinOpen] = useState(false);
  // 右上の「…」から開く、セッションの操作（席数・終了）のシート。
  const [menuOpen, setMenuOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  // まとめの入力欄を開いたままにする人物。選び直すたびに作り直すと、保存前に読み込んだ版へ戻ってしまう。
  const [visited, setVisited] = useState<Array<string>>([]);
  const seats: Seats = seatsPending ?? {
    seatCount: session.seatCount,
    selfSeat: session.selfSeat,
  };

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
    const seat =
      seatMoves.find((move) => move.encounterId === player.encounterId)?.seat ?? player.seat;
    return [{ ...player, tagIds, seat }];
  });
  const selected = players.find((player) => player.playerId === selectedId);
  // 空いている席（席の移動先）。
  const freeSeats = Array.from({ length: seats.seatCount }, (_, index) => index + 1).filter(
    (seat) => seat !== seats.selfSeat && !players.some((player) => player.seat === seat),
  );
  const minSeatCount = Math.max(
    SEAT_COUNT_MIN,
    seats.selfSeat ?? 0,
    ...players.map((player) => player.seat ?? 0),
  );
  const pendingIds = new Set(
    resolvedJoining
      .filter((item) => item.state === "pending" || item.state === "checking")
      .map((item) => item.player.encounterId),
  );
  // 退卓の送信中は一覧から外すが、失敗すれば戻るので入力欄は残しておく。
  const summaryPlayers = [
    ...players,
    ...current.players.filter((player) => leaving.includes(player.encounterId)),
  ].filter(
    (player) =>
      !pendingIds.has(player.encounterId) &&
      (player.encounterId === selected?.encounterId || visited.includes(player.playerId)),
  );

  function select(encounterId: string) {
    const next = players.find((player) => player.encounterId === encounterId);
    setVisited((ids) => [
      ...new Set([
        ...ids,
        ...(selected ? [selected.playerId] : []),
        ...(next ? [next.playerId] : []),
      ]),
    ]);
    setSelectedId(next?.playerId ?? null);
    setPlayerOpen(true);
  }

  async function reconcile() {
    try {
      await router.refresh({ resolveOn: "data" });
      return true;
    } catch {
      onError(
        "Couldn't fetch the latest records. Reopen this screen once you're back online. Your draft stays on this device.",
      );
    }
  }

  function join(player: PlayerRef) {
    const seat = seatTarget;
    const encounterId = newId();
    const candidate = candidates.find((item) => item.id === player.id);
    const timestamp = Date.now();
    const temporary: TablePlayer = {
      playerId: player.id,
      playerVersion: candidate?.version ?? 1,
      name: player.kind === "new" ? player.name : (candidate?.name ?? null),
      encounterId,
      encounterVersion: 1,
      clue: null,
      seat,
      joinedAt: timestamp,
      summary: null,
      tagIds: candidate?.tagIds ?? [],
      totalMs: 0,
      sessionCount: 1,
      asOf: timestamp,
    };
    setJoining((items) => [...items, { player: temporary, state: "pending" }]);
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
            clue: null,
            seat,
          },
        });
        settle(() =>
          setJoining((items) =>
            items.map((item) =>
              item.player.encounterId === encounterId
                ? { ...item, state: result.ok ? "ready" : "failed" }
                : item,
            ),
          ),
        );
        if (!result.ok) {
          onError(actionErrorMessage(result.error));
        }
      } catch {
        onError("Couldn't confirm the join. Reloading the latest records.");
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

  function move(player: TablePlayer, seat: number) {
    const change: SeatMove = { encounterId: player.encounterId, seat };
    setSeatMoves((items) => [...items, change]);
    setJoinOpen(false);
    onError(null);
    startTransition(async () => {
      try {
        const result = await action("/?moveSeat", {
          data: {
            sessionId: session.id,
            encounterId: player.encounterId,
            expectedVersion: player.encounterVersion,
            // 席を移ると、同じ時刻から新しい席の区間が始まる。
            newEncounterId: newId(),
            seat: change.seat,
          },
        });
        if (!result.ok) {
          onError(actionErrorMessage(result.error));
        }
      } catch {
        onError("Couldn't confirm the seat move. Reloading the latest records.");
        await reconcile();
      } finally {
        settle(() => setSeatMoves((items) => items.filter((item) => item !== change)));
      }
    });
  }

  function setSeats(next: Seats) {
    setSeatsPending(next);
    setJoinOpen(false);
    setMenuOpen(false);
    setSelfOpen(false);
    onError(null);
    startTransition(async () => {
      try {
        const result = await action("/?setSeats", {
          data: { sessionId: session.id, expectedVersion: session.version, ...next },
        });
        if (!result.ok) {
          onError(actionErrorMessage(result.error));
        }
      } catch {
        onError("Couldn't confirm the seat change. Reloading the latest records.");
        await reconcile();
      } finally {
        settle(() => setSeatsPending(null));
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
        onError("Couldn't confirm the leave. Reloading the latest records.");
        await reconcile();
      } finally {
        settle(() => setLeaving((items) => items.filter((id) => id !== player.encounterId)));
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
        onError("Couldn't confirm the tag change. Reloading the latest records.");
        resolved = (await reconcile()) === true;
      } finally {
        settle(() =>
          setTagChanges((items) =>
            resolved
              ? items.filter((item) => item !== change)
              : items.map((item) =>
                  item === change ? { ...item, uncertainAgainst: current } : item,
                ),
          ),
        );
      }
    });
  }

  return (
    <>
      <Stack gap="sm">
        <Group component="header" justify="space-between" wrap="nowrap" gap="sm">
          <Box miw={0}>
            <Group gap="xs" wrap="nowrap">
              <Title order={1} size="h4" lineClamp={1}>
                {session.venueName}
              </Title>
              <Badge variant="dot" color="green" size="sm" flex="none">
                In progress
              </Badge>
            </Group>
            <Text size="xs">
              {now === null
                ? `Started ${formatDateTime(session.startedAt, timezone)}`
                : `Started ${formatDuration(Math.max(0, now - session.startedAt))} ago`}
            </Text>
          </Box>
          <ActionIcon
            variant="default"
            size="input-sm"
            flex="none"
            aria-label="Session actions"
            onClick={() => setMenuOpen(true)}
          >
            <IconDots size={18} />
          </ActionIcon>
        </Group>
        <SeatList
          seatCount={seats.seatCount}
          selfSeat={seats.selfSeat}
          players={players}
          tags={tags}
          pendingIds={pendingIds}
          onPlayer={select}
          onEmptySeat={(seat) => {
            setSeatTarget(seat);
            setJoinOpen(true);
          }}
          onSelf={() => setSelfOpen(true)}
        />
      </Stack>
      {/*
        席で選んだ1人のシート。閉じても中身は隠すだけで残す（開いたことのある人のまとめの入力欄を作り直すと、
        保存前に読み込んだ版と本文へ戻ってしまう）。Mantine の既定（Activity）は閉じている間エディターを破棄するので使わない。
      */}
      <Sheet
        keepMounted
        keepMountedMode="display-none"
        flush
        opened={playerOpen && selected !== undefined}
        onClose={() => setPlayerOpen(false)}
        title={
          selected ? (
            <Group component="span" gap="xs" wrap="nowrap" justify="center">
              {selected.seat !== null && <SeatNumber seat={selected.seat} />}
              <Text span inherit lineClamp={1}>
                <PlayerName name={selected.name} playerId={selected.playerId} />
              </Text>
            </Group>
          ) : (
            "Player"
          )
        }
        menu={
          <ActionIcon
            variant="default"
            size="lg"
            aria-label="Player actions"
            // 入卓を確認中の人は、まだ名前の変更も退卓もできない。
            disabled={!selected || pendingIds.has(selected.encounterId)}
            onClick={() => setPlayerMenuOpen(true)}
          >
            <IconDots size={18} />
          </ActionIcon>
        }
      >
        {/*
          まとめの入力欄を広く使えるよう、画面の高さいっぱい近くまで開く。
          下端の装飾ボタンの列がキーボードに隠れないよう、隠れている分だけ下を空ける。
        */}
        <Stack gap={10} h="calc(100dvh - 8rem)" mih="20rem" pb={keyboardInset}>
          <Stack gap={10} px="md">
            {selected && (
              <FocusedPlayer
                player={selected}
                tags={tags}
                now={now}
                pending={pendingIds.has(selected.encounterId)}
                busyTags={tagChanges
                  .filter(
                    (change) =>
                      change.playerId === selected.playerId &&
                      (!change.uncertainAgainst || change.uncertainAgainst === current),
                  )
                  .map((change) => change.tagId)}
                onTag={(tagId, attached) => setTag(selected, tagId, attached)}
                onCreateTag={(fields) =>
                  attempt(() =>
                    action("/?createTag", { data: { ...fields, playerId: selected.playerId } }),
                  )
                }
              />
            )}
            {selected && pendingIds.has(selected.encounterId) && (
              <Text size="sm">Confirming join. You can write notes after it is confirmed.</Text>
            )}
          </Stack>
          <Box flex={1} mih={0}>
            {summaryPlayers.map((player) => (
              <Box
                key={player.playerId}
                h="100%"
                display={player.encounterId === selected?.encounterId ? undefined : "none"}
              >
                <PlayerSummary
                  ownerId={ownerId}
                  player={player}
                  highlights={highlights.highlights}
                  timezone={timezone}
                />
              </Box>
            ))}
          </Box>
        </Stack>
      </Sheet>
      <PlayerMenu
        opened={playerMenuOpen}
        onClose={() => setPlayerMenuOpen(false)}
        player={selected}
        freeSeats={freeSeats}
        onMove={(player, seat) => {
          setPlayerMenuOpen(false);
          move(player, seat);
        }}
        onLeave={(player) => {
          setPlayerMenuOpen(false);
          setPlayerOpen(false);
          leave(player);
        }}
      />
      <SelfMenu
        opened={selfOpen && seats.selfSeat !== null}
        onClose={() => setSelfOpen(false)}
        seat={seats.selfSeat}
        freeSeats={freeSeats}
        onMove={(seat) => setSeats({ ...seats, selfSeat: seat })}
        onLeave={() => setSeats({ ...seats, selfSeat: null })}
      />
      <JoinDrawer
        opened={joinOpen}
        onClose={() => setJoinOpen(false)}
        seat={seatTarget}
        selfSeat={seats.selfSeat}
        candidates={candidates}
        players={players}
        lockedIds={[...players, ...current.players].flatMap((player) =>
          pendingIds.has(player.encounterId) || leaving.includes(player.encounterId)
            ? [player.playerId]
            : [],
        )}
        onJoin={join}
        onMove={(player) => move(player, seatTarget)}
        onSelf={() => setSeats({ ...seats, selfSeat: seatTarget })}
      />
      <Sheet opened={menuOpen} onClose={() => setMenuOpen(false)} title="Session actions">
        <Stack gap="md">
          <Input.Wrapper
            label="Seats at table"
            description={
              minSeatCount > SEAT_COUNT_MIN
                ? "Can't be fewer than the seats with players."
                : undefined
            }
          >
            <SegmentedControl
              fullWidth
              size="md"
              aria-label="Seats at table"
              value={String(seats.seatCount)}
              onChange={(value) => setSeats({ ...seats, seatCount: Number(value) })}
              data={SEAT_COUNTS.map((count) => ({
                value: String(count),
                label: String(count),
                disabled: count < minSeatCount,
              }))}
            />
          </Input.Wrapper>
          <Button
            variant="default"
            c="red"
            fullWidth
            leftSection={<IconPlayerStop size={16} />}
            onClick={() => {
              setMenuOpen(false);
              setFinishOpen(true);
            }}
          >
            End session
          </Button>
        </Stack>
      </Sheet>
      <Modal opened={finishOpen} onClose={() => setFinishOpen(false)} title="End session" centered>
        <Stack gap="md">
          <Text size="sm">
            {session.venueName} · Started {formatDateTime(session.startedAt, timezone)}. Everyone at
            the table will be marked as left.
          </Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setFinishOpen(false)}>
              Cancel
            </Button>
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
              End
            </ActionButton>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
