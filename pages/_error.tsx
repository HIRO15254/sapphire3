import { Button, Stack, Text, Title } from "@mantine/core";
import type { ErrorPageProps } from "@void/react";

/** 画面の表示に失敗したとき（通信断を含む）。メモの原稿は端末に残っている。 */
export default function ErrorPage({ error }: ErrorPageProps) {
  return (
    <Stack gap="md" py="xl">
      <Title order={1} size="h3">
        Couldn&apos;t load this page
      </Title>
      <Text size="sm">
        {error.status === 404
          ? "Record not found. It may have been deleted, or the URL is wrong."
          : "The connection failed or the server hit an error. Your unsaved note is still on this device."}
      </Text>
      <Button onClick={() => window.location.reload()}>Reload</Button>
      <Button component="a" href="/" variant="default">
        Go to Home
      </Button>
    </Stack>
  );
}
