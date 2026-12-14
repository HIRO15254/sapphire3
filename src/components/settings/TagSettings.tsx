import {
  Alert,
  Button,
  Collapse,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { action } from "@void/react";
import { useActionState, useState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { formString } from "../../lib/form-data";
import { newId } from "../../shared/ids";
import { createTagSchema, TAG_COLORS } from "../../shared/schemas";
import type { Tag } from "../../shared/types";
import { DeleteButton } from "../DeleteButton";
import { SubmitButton } from "../SubmitButton";
import { TagBadge } from "../TagBadge";

type TagFormState = {
  error: string | null;
  values: { name: string; category: string; color: string };
};

function TagForm({ tag }: { tag?: Tag }) {
  const initial: TagFormState = {
    error: null,
    values: { name: tag?.name ?? "", category: tag?.category ?? "", color: tag?.color ?? "blue" },
  };
  const [color, setColor] = useState<string | null>(null);
  const [state, submit] = useActionState(
    async (_previous: TagFormState, data: FormData): Promise<TagFormState> => {
      const values = {
        name: formString(data, "name"),
        category: formString(data, "category"),
        color: formString(data, "color"),
      };
      const parsed = createTagSchema.safeParse({ id: tag?.id ?? newId(), ...values });
      if (!parsed.success) {
        setColor(null);
        return { error: parsed.error.issues.map((issue) => issue.message).join("、"), values };
      }
      const fields = parsed.data;
      const result = tag
        ? await attempt(() =>
            action("/settings?updateTag", {
              data: { ...fields, tagId: tag.id, expectedVersion: tag.version },
            }),
          )
        : await attempt(() => action("/settings?createTag", { data: fields }));
      setColor(null);
      if (!result.ok) {
        return { error: actionErrorMessage(result.error), values };
      }
      return initial;
    },
    initial,
  );

  return (
    <form action={submit}>
      <Stack gap="xs">
        {state.error && <Alert color="red">{state.error}</Alert>}
        <TextInput
          name="name"
          label="タグ名"
          defaultValue={state.values.name}
          maxLength={30}
          required
        />
        <TextInput
          name="category"
          label="カテゴリ（任意）"
          defaultValue={state.values.category}
          maxLength={30}
        />
        <Select
          name="color"
          label="色"
          data={TAG_COLORS}
          value={color ?? state.values.color}
          onChange={(value) => {
            if (value !== null) {
              setColor(value);
            }
          }}
          allowDeselect={false}
          required
        />
        <Group>
          <SubmitButton>{tag ? "変更を保存" : "追加"}</SubmitButton>
          {tag && <DeleteButton kind="tag" id={tag.id} version={tag.version} />}
        </Group>
      </Stack>
    </form>
  );
}

function TagRow({ tag }: { tag: Tag }) {
  const [opened, setOpened] = useState(false);
  return (
    <Paper withBorder p="sm">
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs">
            <TagBadge tag={tag} />
            <Text size="sm" c="dimmed">
              {tag.category ?? "カテゴリなし"}
            </Text>
          </Group>
          <Button
            variant="subtle"
            size="compact-sm"
            aria-expanded={opened}
            onClick={() => setOpened((current) => !current)}
          >
            {opened ? "閉じる" : "編集"}
          </Button>
        </Group>
        <Collapse expanded={opened}>
          <TagForm tag={tag} />
        </Collapse>
      </Stack>
    </Paper>
  );
}

export function TagSettings({ tags }: { tags: Array<Tag> }) {
  return (
    <Stack gap="sm">
      <Title order={3}>人物タグ</Title>
      {tags.length === 0 && <Text c="dimmed">まだタグはありません。</Text>}
      {tags.map((tag) => (
        <TagRow key={`${tag.id}:${tag.version}`} tag={tag} />
      ))}
      <Paper withBorder p="sm">
        <Stack gap="sm">
          <Title order={4}>タグを追加</Title>
          <TagForm />
        </Stack>
      </Paper>
    </Stack>
  );
}
