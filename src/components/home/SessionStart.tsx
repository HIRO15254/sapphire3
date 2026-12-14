import { Group, NativeSelect, Stack, Text, TextInput, Title } from "@mantine/core";
import { action, useRouter } from "@void/react";
import { useActionState } from "react";
import { SubmitButton } from "../SubmitButton";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { formString } from "../../lib/form-data";
import { newId } from "../../shared/ids";
import type { Venue } from "../../shared/types";

export function SessionStart({
  venues,
  onError,
}: {
  venues: Array<Venue>;
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const [, start] = useActionState(async (_: null, data: FormData) => {
    onError(null);
    const result = await attempt(() =>
      action("/?start", {
        data: { sessionId: newId(), venueId: formString(data, "venueId") },
      }),
    );
    if (!result.ok) {
      onError(actionErrorMessage(result.error));
      await attempt(() => router.refresh({ resolveOn: "data" }));
    }
    return null;
  }, null);
  const [, create] = useActionState(async (_: null, data: FormData) => {
    onError(null);
    const result = await attempt(() =>
      action("/?createVenue", {
        data: { id: newId(), name: formString(data, "name") },
      }),
    );
    if (!result.ok) {
      onError(actionErrorMessage(result.error));
    }
    return null;
  }, null);
  return (
    <Stack>
      <Title order={2}>セッションを開始</Title>
      {venues.length > 0 ? (
        <form action={start}>
          <Stack gap="sm">
            <NativeSelect
              name="venueId"
              label="店舗"
              data={venues.map((venue) => ({ value: venue.id, label: venue.name }))}
              required
            />
            <SubmitButton>セッション開始</SubmitButton>
          </Stack>
        </form>
      ) : (
        <Text c="dimmed">まず店舗を登録してください。</Text>
      )}
      <form action={create}>
        <Group align="flex-end" wrap="nowrap">
          <TextInput
            name="name"
            label="店舗を登録"
            placeholder="店名"
            required
            maxLength={100}
            flex={1}
          />
          <SubmitButton>登録</SubmitButton>
        </Group>
      </form>
    </Stack>
  );
}
