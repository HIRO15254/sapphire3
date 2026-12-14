import { Alert, Paper, Stack, Title } from "@mantine/core";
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
    <Paper withBorder p="xl" mt="xl" maw={420} mx="auto">
      <Title order={2} mb="lg">
        {title}
      </Title>
      <form action={action}>
        <Stack>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          {children}
        </Stack>
      </form>
      {footer}
    </Paper>
  );
}
