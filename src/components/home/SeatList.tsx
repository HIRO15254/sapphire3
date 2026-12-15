import { Group, Loader, NavLink, Text } from "@mantine/core";
import { IconUserPlus } from "@tabler/icons-react";
import type { TablePlayer, Tag } from "../../shared/types";
import { PlayerName } from "../PlayerName";
import { RowList } from "../RowList";
import { SeatNumber } from "../SeatNumber";
import { TagPill } from "../TagPill";

/** 1行の高さ。空席でも人がいても変えない（名前1行 + タグ1行が収まる）。 */
const ROW_HEIGHT = 64;
/** 1行に出すタグの数。残りは「+2」のように数だけ出す。 */
const ROW_TAGS = 3;

/** 自分の席の行の背景。主色をごく薄く敷く（Mantine の light は一覧の中では強すぎる）。 */
const SELF_BACKGROUND = "color-mix(in oklab, var(--mantine-primary-color-filled) 7%, transparent)";
/** 空席の行の文字とアイコン。座っている人より目立たせない。 */
const EMPTY_COLOR = "var(--mantine-color-placeholder)";

/**
 * 卓の席の一覧。席番号の順に、座っている人（名前と人物タグ）・自分・空席を1行ずつ出す。
 * 人の行はその人のシートを、自分の行は自分の席の操作を開き、空席は着席者の選択へ進む。
 * 空席は薄く、自分の席は色を付けて、ひと目で見分けられるようにする。
 */
export function SeatList({
  seatCount,
  selfSeat,
  players,
  tags,
  pendingIds,
  onPlayer,
  onEmptySeat,
  onSelf,
}: {
  seatCount: number;
  selfSeat: number | null;
  players: Array<TablePlayer>;
  tags: Array<Tag>;
  /** 入卓を確認中の同卓ID */
  pendingIds: Set<string>;
  onPlayer: (encounterId: string) => void;
  onEmptySeat: (seat: number) => void;
  /** 自分の席の操作（移動・席を空ける）を開く */
  onSelf: () => void;
}) {
  const seats = Array.from({ length: seatCount }, (_, index) => index + 1);
  return (
    <RowList>
      {seats.map((seat) => {
        const number = <SeatNumber seat={seat} />;
        if (seat === selfSeat) {
          return (
            <NavLink
              key={seat}
              component="button"
              type="button"
              size="md"
              variant="rail"
              px="md"
              py={0}
              h={ROW_HEIGHT}
              bg={SELF_BACKGROUND}
              leftSection={number}
              label={
                <Text span fw={600}>
                  Hero
                </Text>
              }
              onClick={onSelf}
            />
          );
        }
        // 同じ席に2人いる記録（後からの訂正で起こりうる）は、先に入卓した人を出す。
        const player = players.find((item) => item.seat === seat);
        if (!player) {
          return (
            <NavLink
              key={seat}
              component="button"
              type="button"
              size="md"
              variant="rail"
              px="md"
              py={0}
              h={ROW_HEIGHT}
              leftSection={number}
              label={
                <Text span inherit c={EMPTY_COLOR}>
                  Empty
                </Text>
              }
              rightSection={<IconUserPlus size={18} color={EMPTY_COLOR} aria-hidden />}
              onClick={() => onEmptySeat(seat)}
            />
          );
        }
        const attached = tags.filter((tag) => player.tagIds.includes(tag.id));
        return (
          <NavLink
            key={seat}
            component="button"
            type="button"
            size="md"
            variant="rail"
            px="md"
            py={0}
            h={ROW_HEIGHT}
            leftSection={number}
            label={
              <Text span fw={600} lh={1.3} lineClamp={1}>
                <PlayerName name={player.name} playerId={player.playerId} />
              </Text>
            }
            description={
              attached.length > 0 && (
                <Group component="span" gap={4} mt={4} wrap="nowrap">
                  {attached.slice(0, ROW_TAGS).map((tag) => (
                    // Pill の既定は flex-basis が 0 で、幅を縮められるようにすると潰れる
                    <TagPill key={tag.id} tag={tag} miw={0} flex="0 1 auto" />
                  ))}
                  {attached.length > ROW_TAGS && (
                    <Text span size="xs" flex="none">
                      +{attached.length - ROW_TAGS}
                    </Text>
                  )}
                </Group>
              )
            }
            rightSection={
              pendingIds.has(player.encounterId) && (
                <Loader size={16} aria-label="Confirming join" />
              )
            }
            onClick={() => onPlayer(player.encounterId)}
          />
        );
      })}
    </RowList>
  );
}
