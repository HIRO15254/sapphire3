import { Alert, Button, Stack } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useOptimistic, useState, useTransition } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import type { Tag } from "../../shared/types";
import { TagBadge } from "../TagBadge";

export function PlayerTagButton({
  playerId,
  tag,
  attached,
}: {
  playerId: string;
  tag: Tag;
  attached: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimisticAttached, setOptimisticAttached] = useOptimistic(attached);
  const [error, setError] = useState<string | null>(null);

  return (
    <Stack gap={4}>
      <Button
        variant={optimisticAttached ? "light" : "default"}
        color={tag.color}
        disabled={pending}
        aria-pressed={optimisticAttached}
        aria-label={`${tag.name}を${optimisticAttached ? "外す" : "付ける"}`}
        onClick={() =>
          startTransition(async () => {
            setOptimisticAttached(!attached);
            setError(null);
            try {
              const result = await action("/players/[playerId]?setTag", {
                params: { playerId },
                data: { tagId: tag.id, attached: !attached },
              });
              if (!result.ok) {
                setError(actionErrorMessage(result.error));
              }
            } catch {
              setError(
                "結果を確認できませんでした。最新の付与状態を確認してから再操作してください。",
              );
              await attempt(() => router.refresh({ resolveOn: "data" }));
            }
          })
        }
      >
        <TagBadge tag={tag} variant={optimisticAttached ? "filled" : "outline"} />
      </Button>
      {error && <Alert color="red">{error}</Alert>}
    </Stack>
  );
}
