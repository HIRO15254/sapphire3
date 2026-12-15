import { Alert, Paper, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";

type AuthCardProps = {
  title: string;
  /** React のフォームアクション。送信中は SubmitButton が自動で loading になる。 */
  action: (formData: FormData) => void;
  error: string | null;
  children: ReactNode;
  footer?: ReactNode;
};

/** ログイン・新規登録画面の共通の枠。 */
export function AuthCard({ title, action, error, children, footer }: AuthCardProps) {
  return (
    <Stack gap="lg" maw={420} mx="auto" pt="xl">
      <div>
        <Text fw={700} size="xl" ta="center">
          sapphire3
        </Text>
        <Text size="sm" ta="center">
          Table-mates notes
        </Text>
      </div>
      <Paper withBorder p="lg">
        <Title order={1} size="h3" mb="md">
          {title}
        </Title>
        <form action={action}>
          <Stack gap="md">
            {error && <Alert color="red">{error}</Alert>}
            {children}
          </Stack>
        </form>
      </Paper>
      {footer}
    </Stack>
  );
}
