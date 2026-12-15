import {
  EmptyState,
  Group,
  NativeSelect,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { action, useRouter } from "@void/react";
import { IconBuildingStore, IconPlayerPlay } from "@tabler/icons-react";
import { useActionState } from "react";
import { PageHeader } from "../PageHeader";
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
  const hasVenues = venues.length > 0;
  return (
    <Stack gap="md">
      <PageHeader title="Home" />
      {hasVenues ? (
        <Paper withBorder p="md">
          <form action={start}>
            <Stack gap="md">
              <div>
                <Title order={2} size="h4">
                  Start session
                </Title>
                <Text size="sm">Choose a venue to start recording your table-mates.</Text>
              </div>
              <NativeSelect
                name="venueId"
                label="Venue"
                data={venues.map((venue) => ({ value: venue.id, label: venue.name }))}
                required
              />
              <SubmitButton fullWidth leftSection={<IconPlayerPlay size={18} />}>
                Start session
              </SubmitButton>
            </Stack>
          </form>
        </Paper>
      ) : (
        <EmptyState
          icon={<IconBuildingStore />}
          title="Add a venue first"
          description="Sessions start from a venue."
        />
      )}
      <form action={create}>
        <Group align="flex-end" wrap="nowrap" gap="sm">
          <TextInput
            name="name"
            label={hasVenues ? "Add a new venue" : "Venue name"}
            placeholder="Downtown Room"
            required
            maxLength={100}
            flex={1}
          />
          <SubmitButton variant={hasVenues ? "default" : "filled"}>Add</SubmitButton>
        </Group>
      </form>
    </Stack>
  );
}
