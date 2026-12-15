import { Button, Divider, NavLink, Stack, Text } from "@mantine/core";
import { action } from "@void/react";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { attempt } from "../../lib/attempt";
import { groupTags } from "../../lib/tags";
import type { Tag } from "../../shared/types";
import { DeleteButton } from "../DeleteButton";
import { RowList } from "../RowList";
import { Section } from "../Section";
import { Sheet } from "../Sheet";
import { TagForm } from "../TagForm";
import { TagPill } from "../TagPill";

export function TagSettings({ tags }: { tags: Array<Tag> }) {
  // 編集中のタグ（"new" は追加）。閉じる動きの間も中身を残すため、開閉とは別に持つ。
  const [target, setTarget] = useState<string>("new");
  const [opened, setOpened] = useState(false);
  const editing = tags.find((tag) => tag.id === target);
  const close = () => setOpened(false);
  // カテゴリを1つも使っていなければ、見出しを出さない。
  const categorized = tags.some((tag) => tag.category !== null);
  return (
    <Section
      title="Tags"
      action={
        <Button
          variant="default"
          size="sm"
          leftSection={<IconPlus size={16} />}
          onClick={() => {
            setTarget("new");
            setOpened(true);
          }}
        >
          Add
        </Button>
      }
    >
      {tags.length === 0 ? (
        <Text size="sm">
          No tags yet. Create markers like &quot;Aggro&quot; or &quot;Regular&quot; to compare
          players at the table.
        </Text>
      ) : (
        <Stack gap="sm">
          {groupTags(tags).map((group) => (
            <Stack key={group.category ?? ""} gap={6}>
              {categorized && (
                <Text size="sm" fw={600}>
                  {group.category ?? "No category"}
                </Text>
              )}
              <RowList>
                {group.tags.map((tag) => (
                  <NavLink
                    key={tag.id}
                    component="button"
                    type="button"
                    variant="rail"
                    px="md"
                    py="sm"
                    label={<TagPill tag={tag} />}
                    rightSection={<IconPencil size={16} aria-hidden />}
                    aria-label={`Edit ${tag.name}`}
                    onClick={() => {
                      setTarget(tag.id);
                      setOpened(true);
                    }}
                  />
                ))}
              </RowList>
            </Stack>
          ))}
        </Stack>
      )}
      <Sheet
        opened={opened && (target === "new" || editing !== undefined)}
        onClose={close}
        title={target === "new" ? "Add tag" : "Edit tag"}
      >
        {target === "new" ? (
          <TagForm
            save={(fields) => attempt(() => action("/settings?createTag", { data: fields }))}
            onDone={close}
          />
        ) : (
          editing && (
            <Stack gap="md">
              <TagForm
                key={`${editing.id}:${editing.version}`}
                tag={editing}
                save={(fields) =>
                  attempt(() =>
                    action("/settings?updateTag", {
                      data: { ...fields, tagId: editing.id, expectedVersion: editing.version },
                    }),
                  )
                }
                onDone={close}
              />
              <Divider />
              <DeleteButton kind="tag" id={editing.id} version={editing.version} fullWidth>
                Delete this tag
              </DeleteButton>
            </Stack>
          )
        )}
      </Sheet>
    </Section>
  );
}
