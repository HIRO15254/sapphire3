import { Alert, Stack } from "@mantine/core";
import { useState } from "react";
import { CurrentTable } from "../src/components/home/CurrentTable";
import { SessionStart } from "../src/components/home/SessionStart";
import type { Props } from "./index.server";

export default function HomePage({
  ownerId,
  current,
  venues,
  tags,
  highlights,
  candidates,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Stack gap="sm">
      {error && (
        <Alert color="red" withCloseButton closeButtonLabel="Close" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {current ? (
        <CurrentTable
          key={current.session.id}
          current={current}
          tags={tags}
          highlights={highlights}
          candidates={candidates}
          ownerId={ownerId}
          onError={setError}
        />
      ) : (
        <SessionStart venues={venues} onError={setError} />
      )}
    </Stack>
  );
}
