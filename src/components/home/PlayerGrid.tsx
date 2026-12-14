import {
  Button,
  Group,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { playerLabel } from "../../lib/labels";
import type { TablePlayer, Tag } from "../../shared/types";
import { TagBadge } from "../TagBadge";

export function PlayerGrid({
  players,
  tags,
  selectedId,
  onSelect,
  onJoin,
}: {
  players: Array<TablePlayer>;
  tags: Array<Tag>;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onJoin: () => void;
}) {
  return (
    <Stack gap={4}>
      <Text size="xs" c="dimmed">
        同卓中 · {players.length}人
      </Text>
      <ScrollArea.Autosize mah={172}>
        <SimpleGrid cols={4} spacing={4}>
          {players.map((player) => (
            <Paper
              key={player.encounterId}
              withBorder
              p={5}
              bg={
                selectedId === player.encounterId ? "var(--mantine-primary-color-light)" : undefined
              }
            >
              <UnstyledButton
                onClick={() => onSelect(player.encounterId)}
                aria-pressed={selectedId === player.encounterId}
                w="100%"
                h={60}
              >
                <Text size="xs" fw={600} lineClamp={2}>
                  {playerLabel(player.name, player.clue)}
                  {!player.name && !player.clue ? ` · ${player.playerId.slice(0, 6)}` : ""}
                </Text>
                <Group gap={2} wrap="nowrap" style={{ overflow: "hidden" }}>
                  {tags
                    .filter((tag) => player.tagIds.includes(tag.id))
                    .slice(0, 2)
                    .map((tag) => (
                      <TagBadge key={tag.id} tag={tag} size="xs" />
                    ))}
                </Group>
              </UnstyledButton>
            </Paper>
          ))}
          <Button variant="light" h={72} px={2} onClick={onJoin}>
            ＋入卓
          </Button>
        </SimpleGrid>
      </ScrollArea.Autosize>
    </Stack>
  );
}
