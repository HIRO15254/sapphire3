import { Alert, Group, Paper, Select, Stack, Text, TextInput, Title } from "@mantine/core";
import { action } from "@void/react";
import { useActionState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { formString } from "../../lib/form-data";
import { newId } from "../../shared/ids";
import { createTagSchema, TAG_COLORS } from "../../shared/schemas";
import type { Tag } from "../../shared/types";
import { DeleteButton } from "../DeleteButton";
import { SubmitButton } from "../SubmitButton";
import { TagBadge } from "../TagBadge";

function TagForm({ tag }: { tag?: Tag }) {
  const [error, submit] = useActionState(async (_previous: string | null, data: FormData) => {
    const parsed = createTagSchema.safeParse({
      id: tag?.id ?? newId(),
      name: formString(data, "name"),
      category: formString(data, "category") || null,
      color: formString(data, "color"),
    });
    if (!parsed.success) {
      return parsed.error.issues.map((issue) => issue.message).join("、");
    }
    const fields = parsed.data;
    const result = tag
      ? await action("/settings?updateTag", {
          data: { ...fields, tagId: tag.id, expectedVersion: tag.version },
        })
      : await action("/settings?createTag", { data: fields });
    return result.ok ? null : actionErrorMessage(result.error);
  }, null);

  return (
    <form action={submit}>
      <Stack gap="xs">
        {error && <Alert color="red">{error}</Alert>}
        <TextInput
          name="name"
          label="タグ名"
          defaultValue={tag?.name ?? ""}
          maxLength={30}
          required
        />
        <TextInput
          name="category"
          label="カテゴリ（任意）"
          defaultValue={tag?.category ?? ""}
          maxLength={30}
        />
        <Select
          name="color"
          label="色"
          data={TAG_COLORS}
          defaultValue={tag?.color ?? "blue"}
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

export function TagSettings({ tags }: { tags: Array<Tag> }) {
  return (
    <Stack gap="sm">
      <Title order={3}>人物タグ</Title>
      {tags.length === 0 && <Text c="dimmed">まだタグはありません。</Text>}
      {tags.map((tag) => (
        <Paper key={`${tag.id}:${tag.version}`} withBorder p="sm">
          <Stack gap="sm">
            <Group>
              <TagBadge tag={tag} />
              <Text size="sm" c="dimmed">
                {tag.category ?? "カテゴリなし"}
              </Text>
            </Group>
            <TagForm tag={tag} />
          </Stack>
        </Paper>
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
