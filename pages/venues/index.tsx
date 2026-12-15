import { Alert, Button, EmptyState, Stack, TextInput } from "@mantine/core";
import { action } from "@void/react";
import { IconBuildingStore, IconPlus } from "@tabler/icons-react";
import { useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { PageHeader } from "../../src/components/PageHeader";
import { RowLink, RowList } from "../../src/components/RowList";
import { Sheet } from "../../src/components/Sheet";
import { SubmitButton } from "../../src/components/SubmitButton";
import { actionErrorMessage } from "../../src/lib/action-error";
import { attempt } from "../../src/lib/attempt";
import { formString } from "../../src/lib/form-data";
import { newId } from "../../src/shared/ids";
import type { Props } from "./index.server";

export default function VenuesPage({ venues }: Props) {
  const [adding, setAdding] = useState(false);
  // サーバーで確定してから一覧に反映する（成功すると loader が再実行される）。
  const [state, submit] = useActionState(
    async (_previous: { error: string | null; name: string }, formData: FormData) => {
      const name = formString(formData, "name");
      const result = await attempt(() =>
        action("/venues?create", {
          data: { id: newId(), name },
        }),
      );
      if (!result.ok) {
        return { error: actionErrorMessage(result.error), name };
      }
      setAdding(false);
      return { error: null, name: "" };
    },
    { error: null, name: "" },
  );

  return (
    <Stack gap="md">
      <PageHeader title="Venues">
        <Button size="sm" leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
          Add
        </Button>
      </PageHeader>

      {venues.length === 0 ? (
        <EmptyState
          icon={<IconBuildingStore />}
          title="No venues yet"
          description={'Add a venue with "Add" to start a session.'}
        />
      ) : (
        <RowList>
          {venues.map((venue) => (
            <RowLink
              key={venue.id}
              href={routeUrl("/venues/[venueId]", { params: { venueId: venue.id } })}
              label={venue.name}
            />
          ))}
        </RowList>
      )}

      <Sheet opened={adding} onClose={() => setAdding(false)} title="Add venue">
        <form action={submit}>
          <Stack gap="md">
            {state.error && <Alert color="red">{state.error}</Alert>}
            <TextInput
              name="name"
              label="Venue name"
              placeholder="Venue name"
              defaultValue={state.name}
              required
              maxLength={100}
              data-autofocus
            />
            <SubmitButton fullWidth>Add</SubmitButton>
          </Stack>
        </form>
      </Sheet>
    </Stack>
  );
}
