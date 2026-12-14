import { Alert, Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState, useState } from "react";
import { auth } from "../src/lib/auth-client";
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
        return { error: error.message ?? "ログインに失敗しました", email };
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
      title="ログイン"
      action={submit}
      error={state.error}
      footer={
        <Text size="sm" mt="md" ta="center">
          アカウントがない場合は{" "}
          <Anchor component={Link} href="/signup">
            新規登録
          </Anchor>
        </Text>
      }
    >
      {/* 送信後にフォームはリセットされるので、メールアドレスは defaultValue で戻す */}
      <TextInput
        name="email"
        label="メールアドレス"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
      />
      <PasswordInput name="password" label="パスワード" autoComplete="current-password" required />
      <SubmitButton fullWidth>ログイン</SubmitButton>
      {passkeyError && (
        <Alert color="red" variant="light">
          {passkeyError}
        </Alert>
      )}
      <ActionButton
        fullWidth
        variant="default"
        action={async () => {
          const result = await auth.signIn.passkey();
          if (result?.error) {
            setPasskeyError(result.error.message ?? "パスキーでログインできませんでした");
            return;
          }
          await router.visit("/", { resolveOn: "data" });
        }}
      >
        パスキーでログイン
      </ActionButton>
    </AuthCard>
  );
}
