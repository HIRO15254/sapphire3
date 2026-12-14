import { Button, Stack, Text, Title } from "@mantine/core";
import type { ErrorPageProps } from "@void/react";

/** 画面の表示に失敗したとき（通信断を含む）。メモの原稿は端末に残っている。 */
export default function ErrorPage({ error }: ErrorPageProps) {
  return (
    <Stack gap="md" py="xl">
      <Title order={2}>表示できませんでした</Title>
      <Text c="dimmed">
        {error.status === 404
          ? "記録が見つかりません。削除されたか、URL が違います。"
          : "通信できなかったか、サーバーでエラーが起きました。書きかけのメモは端末に残っています。"}
      </Text>
      <Button onClick={() => window.location.reload()}>読み込み直す</Button>
      <Button component="a" href="/" variant="default">
        ホームへ
      </Button>
    </Stack>
  );
}
