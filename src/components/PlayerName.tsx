import { Text } from "@mantine/core";
import { playerLabel } from "../shared/player-label";

/**
 * 人物の表示名。Anonymous（名前なし）は一段薄い色にして、名前のある人と見分ける。
 * 大きさや太さは置いた場所のものを引き継ぐ。
 */
export function PlayerName({ name, playerId }: { name: string | null; playerId: string }) {
  if (name !== null) {
    return name;
  }
  return (
    <Text span inherit c="var(--mantine-color-dimmed)">
      {playerLabel(null, playerId)}
    </Text>
  );
}
