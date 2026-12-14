import { Button, Drawer, NativeSelect, ScrollArea, Stack, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { playerLabel } from "../../lib/labels";
import { formString } from "../../lib/form-data";
import { newId } from "../../shared/ids";
import type { PlayerRef } from "../../shared/schemas";
import type { PlayerListItem } from "../../shared/types";

export function JoinDrawer({
  opened,
  onClose,
  candidates,
  activeIds,
  onJoin,
}: {
  opened: boolean;
  onClose: () => void;
  candidates: Array<PlayerListItem>;
  activeIds: Array<string>;
  onJoin: (player: PlayerRef, clue: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const [temporary, setTemporary] = useState(false);
  return (
    <Drawer opened={opened} onClose={onClose} title="入卓" position="bottom" size="85dvh">
      <Stack gap="sm">
        <TextInput
          label="登録済みの人物を探す"
          placeholder="名前・手掛かり"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        <ScrollArea.Autosize mah="30dvh">
          <Stack gap="xs">
            {candidates
              .filter((candidate) =>
                playerLabel(candidate.name, candidate.last?.clue)
                  .toLocaleLowerCase()
                  .includes(search.toLocaleLowerCase()),
              )
              .map((candidate) => (
                <Button
                  key={candidate.id}
                  variant="light"
                  disabled={activeIds.includes(candidate.id)}
                  onClick={() => onJoin({ kind: "existing", id: candidate.id }, null)}
                >
                  {playerLabel(candidate.name, candidate.last?.clue)}
                  {!candidate.name && !candidate.last?.clue ? ` · ${candidate.id.slice(0, 6)}` : ""}
                  {activeIds.includes(candidate.id) ? "（同卓中）" : ""}
                </Button>
              ))}
          </Stack>
        </ScrollArea.Autosize>
        <Text fw={600}>新しく登録して入卓</Text>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const name = formString(data, "name").trim();
            onJoin(
              {
                kind: "new",
                id: newId(),
                name: formString(data, "kind") === "temporary" ? null : name,
              },
              formString(data, "clue").trim() || null,
            );
          }}
        >
          <Stack gap="sm">
            <NativeSelect
              name="kind"
              label="登録方法"
              data={[
                { value: "named", label: "名前あり" },
                { value: "temporary", label: "仮登録（名前なし）" },
              ]}
              onChange={(event) => setTemporary(event.currentTarget.value === "temporary")}
            />
            <TextInput
              name="name"
              label="名前"
              required={!temporary}
              disabled={temporary}
              maxLength={100}
            />
            <TextInput
              name="clue"
              label="手掛かり（任意）"
              placeholder="奥の卓、3番席"
              maxLength={200}
            />
            <Button type="submit">入卓</Button>
          </Stack>
        </form>
      </Stack>
    </Drawer>
  );
}
