import { Alert, Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState, useState } from "react";
import { auth, isOAuthContinuation } from "../src/lib/auth-client";
import { ActionButton } from "../src/components/ActionButton";
import { AuthCard } from "../src/components/AuthCard";
import { SubmitButton } from "../src/components/SubmitButton";
import { formString } from "../src/lib/form-data";

type State = { error: string | null; email: string };

export default function LoginPage() {
  const router = useRouter();
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  // React のフォームアクション。送信中の表示は SubmitButton が useFormStatus で受け取る。
  // 入力欄は value を持たない（非制御）。ハイドレーション前に入力された値も消えない。
  const [state, submit] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const email = formString(formData, "email");
      const { error } = await auth.signIn.email({
        email,
        password: formString(formData, "password"),
      });
      if (error) {
        return { error: error.message ?? "Couldn't sign in", email };
      }
      // MCP の承認の途中なら、認証クライアントが承認の続きへ移る。
      if (isOAuthContinuation()) {
        return { error: null, email };
      }
      // Transition（フォームアクション）の中なので resolveOn: "data" が必要。
      // 省略すると、画面の反映がこの処理の終了を待ち、お互いに待ち合って止まる。
      await router.visit("/", { resolveOn: "data" });
      return { error: null, email };
    },
    { error: null, email: "" },
  );

  return (
    <AuthCard
      title="Sign in"
      action={submit}
      error={state.error}
      footer={
        <Text size="sm" ta="center">
          Don&apos;t have an account?{" "}
          <Anchor component={Link} href="/signup">
            Sign up
          </Anchor>
        </Text>
      }
    >
      {/* 送信後にフォームはリセットされるので、メールアドレスは defaultValue で戻す */}
      <TextInput
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        required
        defaultValue={state.email}
      />
      <PasswordInput
        name="password"
        label="Password"
        placeholder="Password"
        autoComplete="current-password"
        required
      />
      <SubmitButton fullWidth>Sign in</SubmitButton>
      {passkeyError && <Alert color="red">{passkeyError}</Alert>}
      <ActionButton
        fullWidth
        variant="default"
        action={async () => {
          const result = await auth.signIn.passkey();
          if (result?.error) {
            setPasskeyError(result.error.message ?? "Couldn't sign in with a passkey");
            return;
          }
          if (isOAuthContinuation()) {
            return;
          }
          await router.visit("/", { resolveOn: "data" });
        }}
      >
        Sign in with a passkey
      </ActionButton>
    </AuthCard>
  );
}
