import { Alert, Group, NavLink, Stack, Text, TextInput, Title } from "@mantine/core";
import { action, Link } from "@void/react";
import { useActionState } from "react";
import { routeUrl } from "void/routes";
import { SubmitButton } from "../../src/components/SubmitButton";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { formString } from "../../src/lib/form-data";
import { newId } from "../../src/shared/ids";
import type { Props } from "./index.server";

export default function VenuesPage({ venues }: Props) {
  // サーバーで確定してから一覧に反映する（成功すると loader が再実行される）。
  const [state, submit] = useActionState(
    async (_previous: { error: string | null; name: string }, formData: FormData) => {
      const name = formString(formData, "name");
      const result = await attempt(() =>
        action("/venues?create", {
          data: { id: newId(), name },
        }),
      );
      return result.ok
        ? { error: null, name: "" }
        : { error: actionErrorMessage(result.error), name };
    },
    { error: null, name: "" },
  );

  return (
    <Stack gap="md">
      <Title order={2}>店舗</Title>

      <form action={submit}>
        <Stack gap="xs">
          {state.error && (
            <Alert color="red" variant="light">
              {state.error}
            </Alert>
          )}
          <Group align="flex-end" wrap="nowrap">
            <TextInput
              name="name"
              label="店舗を登録"
              placeholder="店名"
              defaultValue={state.name}
              required
              flex={1}
            />
            <SubmitButton>登録</SubmitButton>
          </Group>
        </Stack>
      </form>

      {venues.length === 0 ? (
        <Text c="dimmed">まだ店舗はありません。</Text>
      ) : (
        <Stack gap={0}>
          {venues.map((venue) => (
            <NavLink
              key={venue.id}
              component={Link}
              href={routeUrl("/venues/[venueId]", { params: { venueId: venue.id } })}
              label={venue.name}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
