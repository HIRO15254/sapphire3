import { Badge, Button, Group, NavLink, ScrollArea, Stack, Text, TextInput } from "@mantine/core";
import { IconPlus, IconSearch, IconUser, IconUserPlus } from "@tabler/icons-react";
import { useState } from "react";
import { newId } from "../../shared/ids";
import { playerLabel } from "../../shared/player-label";
import type { PlayerRef } from "../../shared/schemas";
import type { PlayerListItem, TablePlayer } from "../../shared/types";
import { PlayerName } from "../PlayerName";
import { RowList } from "../RowList";
import { Sheet } from "../Sheet";

const NAME_MAX_LENGTH = 100;

/**
 * 空席をタップしたときの着席者の選択。検索欄の横に「自分」、その下の1つの一覧に
 * Anonymous（検索欄が空のとき）・新規作成（検索欄に文字があるとき）・登録済みの人物（同卓中の人はこの席へ移る）を並べる。
 * 新規作成は、検索欄に入れた文字をそのまま名前にする。退卓した Anonymous は一覧に出さない。
 */
export function JoinDrawer({
  opened,
  onClose,
  seat,
  selfSeat,
  candidates,
  players,
  lockedIds,
  onJoin,
  onMove,
  onSelf,
}: {
  opened: boolean;
  onClose: () => void;
  /** 選んだ空席 */
  seat: number;
  selfSeat: number | null;
  candidates: Array<PlayerListItem>;
  /** 同卓中の人。選ぶとこの席へ移る */
  players: Array<TablePlayer>;
  /** 入卓・退卓の結果が出るまで選べない人物ID */
  lockedIds: Array<string>;
  onJoin: (player: PlayerRef) => void;
  onMove: (player: TablePlayer) => void;
  onSelf: () => void;
}) {
  const [search, setSearch] = useState("");
  const name = search.trim();
  // 退卓した Anonymous は出さない（見分けがつかないので、戻ってきても新しい Anonymous として入卓させる）。
  // 同卓中の Anonymous は、この席へ移せるように出す。
  const matches = candidates.filter(
    (candidate) =>
      (candidate.name !== null || players.some((player) => player.playerId === candidate.id)) &&
      playerLabel(candidate.name, candidate.id)
        .toLocaleLowerCase()
        .includes(name.toLocaleLowerCase()),
  );
  // 選んだら検索欄を空に戻す（次に別の席を開いたとき、前の文字が残らないように）。
  const choose = (run: () => void) => {
    setSearch("");
    run();
  };
  return (
    <Sheet opened={opened} onClose={() => choose(onClose)} title={`Seat ${seat}`}>
      <Stack gap="md">
        <Group wrap="nowrap" gap="xs">
          <TextInput
            flex={1}
            aria-label="Search or add a player"
            placeholder="Search or create by name"
            leftSection={<IconSearch size={18} />}
            maxLength={NAME_MAX_LENGTH}
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <Button
            variant="default"
            flex="none"
            leftSection={<IconUser size={16} />}
            aria-label={
              selfSeat === null ? "Seat Hero here" : `Seat Hero here (move from seat ${selfSeat})`
            }
            onClick={() => choose(onSelf)}
          >
            Hero
          </Button>
        </Group>
        <ScrollArea.Autosize mah="45dvh">
          <RowList>
            {name === "" && (
              <NavLink
                component="button"
                type="button"
                size="md"
                variant="rail"
                px="md"
                py="sm"
                label={
                  <Text span inherit c="var(--mantine-color-dimmed)">
                    Anonymous
                  </Text>
                }
                rightSection={<IconUserPlus size={18} aria-hidden />}
                aria-label="Join as Anonymous"
                onClick={() => choose(() => onJoin({ kind: "new", id: newId(), name: null }))}
              />
            )}
            {name !== "" && (
              <NavLink
                component="button"
                type="button"
                size="md"
                variant="rail"
                px="md"
                py="sm"
                leftSection={<IconPlus size={18} aria-hidden />}
                label={`Create "${name}"`}
                onClick={() => choose(() => onJoin({ kind: "new", id: newId(), name }))}
              />
            )}
            {matches.map((candidate) => {
              const current = players.find((player) => player.playerId === candidate.id);
              return (
                <NavLink
                  key={candidate.id}
                  component="button"
                  type="button"
                  size="md"
                  variant="rail"
                  px="md"
                  py="sm"
                  disabled={lockedIds.includes(candidate.id)}
                  label={<PlayerName name={candidate.name} playerId={candidate.id} />}
                  rightSection={
                    current ? (
                      <Badge variant="default" size="sm">
                        {current.seat === null ? "At table" : `Move from seat ${current.seat}`}
                      </Badge>
                    ) : (
                      <IconUserPlus size={18} aria-hidden />
                    )
                  }
                  onClick={() =>
                    choose(() =>
                      current ? onMove(current) : onJoin({ kind: "existing", id: candidate.id }),
                    )
                  }
                />
              );
            })}
          </RowList>
        </ScrollArea.Autosize>
      </Stack>
    </Sheet>
  );
}
