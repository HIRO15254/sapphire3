import { Alert, Stack } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useOptimistic, useState, useTransition } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import type { Tag } from "../../shared/types";
import { TagPicker } from "../TagPicker";

type Change = { tagId: string; attached: boolean };

/** 人物詳細のタグ欄。卓の画面と同じ部品で付け外しし、その場で新しいタグも作れる。 */
export function PlayerTags({
  playerId,
  tags,
  tagIds,
}: {
  playerId: string;
  tags: Array<Tag>;
  tagIds: Array<string>;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [attached, apply] = useOptimistic(tagIds, (current, change: Change) =>
    change.attached
      ? [...current.filter((id) => id !== change.tagId), change.tagId]
      : current.filter((id) => id !== change.tagId),
  );
  // 結果が分かるまで、同じタグを続けて操作させない。
  const [busy, setBusy] = useState<Array<string>>([]);
  const [error, setError] = useState<string | null>(null);

  return (
    <Stack gap="xs">
      <TagPicker
        tags={tags}
        value={attached}
        busy={busy}
        onChange={(tagId, next) => {
          setBusy((ids) => [...ids, tagId]);
          setError(null);
          startTransition(async () => {
            apply({ tagId, attached: next });
            try {
              const result = await action("/players/[playerId]?setTag", {
                params: { playerId },
                data: { tagId, attached: next },
              });
              if (!result.ok) {
                setError(actionErrorMessage(result.error));
              }
            } catch {
              setError("Couldn't confirm the result. Check the latest tags before trying again.");
              await attempt(() => router.refresh({ resolveOn: "data" }));
            } finally {
              setBusy((ids) => ids.filter((id) => id !== tagId));
            }
          });
        }}
        onCreate={(fields) =>
          attempt(() =>
            action("/players/[playerId]?createTag", { params: { playerId }, data: fields }),
          )
        }
      />
      {error && <Alert color="red">{error}</Alert>}
    </Stack>
  );
}
