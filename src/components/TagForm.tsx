import { Alert, ColorSwatch, Group, Input, Stack, TextInput } from "@mantine/core";
import { useActionState, useRef, useState } from "react";
import type { z } from "zod";
import { actionErrorMessage } from "../lib/action-error";
import { formString } from "../lib/form-data";
import { newId } from "../shared/ids";
import { createTagSchema, TAG_COLORS } from "../shared/schemas";
import type { Tag } from "../shared/types";
import { SubmitButton } from "./SubmitButton";

export type TagFields = z.infer<typeof createTagSchema>;
export type TagSaveResult =
  | { ok: true }
  | { ok: false; error: { message: string; body?: unknown } };

type TagFormState = {
  error: string | null;
  values: { name: string; category: string; color: string };
};

/** まだどのタグにも使っていない色。全部使っていれば順に回す。 */
export function unusedTagColor(tags: Array<Tag>): string {
  return (
    TAG_COLORS.find((color) => !tags.some((tag) => tag.color === color)) ??
    TAG_COLORS[tags.length % TAG_COLORS.length] ??
    "blue"
  );
}

/**
 * 人物タグの名前・カテゴリ・色のフォーム。設定（追加・編集）と、卓のタグ入力欄からの作成で使う。
 * 送り先は画面ごとに違うので `save` で受け取る（別の画面の action を呼ぶと、その画面へ移動してしまう）。
 */
export function TagForm({
  tag,
  defaults,
  submitLabel,
  save,
  onDone,
}: {
  /** 編集するタグ。なければ追加 */
  tag?: Tag;
  /** 追加するときの最初の値 */
  defaults?: { name?: string; color?: string };
  submitLabel?: string;
  save: (fields: TagFields) => Promise<TagSaveResult>;
  onDone: () => void;
}) {
  const initial: TagFormState = {
    error: null,
    values: {
      name: tag?.name ?? defaults?.name ?? "",
      category: tag?.category ?? "",
      color: tag?.color ?? defaults?.color ?? "blue",
    },
  };
  // 追加するタグのID。応答が分からないまま送り直しても、同じタグを二重に作らない。
  const newTagId = useRef<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [state, submit] = useActionState(
    async (_previous: TagFormState, data: FormData): Promise<TagFormState> => {
      const values = {
        name: formString(data, "name"),
        category: formString(data, "category"),
        color: formString(data, "color"),
      };
      newTagId.current ??= newId();
      const parsed = createTagSchema.safeParse({ id: tag?.id ?? newTagId.current, ...values });
      if (!parsed.success) {
        setColor(null);
        return { error: parsed.error.issues.map((issue) => issue.message).join("、"), values };
      }
      const result = await save(parsed.data);
      setColor(null);
      if (!result.ok) {
        return { error: actionErrorMessage(result.error), values };
      }
      newTagId.current = null;
      onDone();
      return initial;
    },
    initial,
  );
  const selectedColor = color ?? state.values.color;

  return (
    <form action={submit}>
      <Stack gap="md">
        {state.error && <Alert color="red">{state.error}</Alert>}
        <TextInput
          name="name"
          label="Tag name"
          placeholder="Aggro"
          defaultValue={state.values.name}
          maxLength={30}
          required
        />
        <TextInput
          name="category"
          label="Category"
          placeholder="Style"
          defaultValue={state.values.category}
          maxLength={30}
        />
        <Input.Wrapper label="Color" labelElement="div" size="md" required>
          <input type="hidden" name="color" value={selectedColor} />
          <Group gap="sm" mt={4} role="radiogroup" aria-label="Color">
            {TAG_COLORS.map((name) => (
              <ColorSwatch
                key={name}
                component="button"
                type="button"
                role="radio"
                aria-checked={selectedColor === name}
                aria-label={name}
                color={`var(--mantine-color-${name}-filled)`}
                size={36}
                onClick={() => setColor(name)}
                className="color-choice"
              />
            ))}
          </Group>
        </Input.Wrapper>
        <SubmitButton fullWidth>{submitLabel ?? (tag ? "Save changes" : "Add")}</SubmitButton>
      </Stack>
    </form>
  );
}
