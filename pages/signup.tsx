import { Anchor, PasswordInput, Text, TextInput } from "@mantine/core";
import { Link, useRouter } from "@void/react";
import { useActionState } from "react";
import { auth } from "../src/lib/auth-client";
import { AuthCard } from "../src/components/AuthCard";
import { SubmitButton } from "../src/components/SubmitButton";
import { formString } from "../src/lib/form-data";

const MIN_PASSWORD_LENGTH = 8;

type State = { error: string | null; name: string; email: string };

export default function SignupPage() {
  const router = useRouter();

  // 入力欄は非制御（ログイン画面と同じ理由）。
  const [state, submit] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const name = formString(formData, "name");
      const email = formString(formData, "email");
      const { error } = await auth.signUp.email({
        name,
        email,
        password: formString(formData, "password"),
      });
      if (error) {
        return { error: error.message ?? "登録に失敗しました", name, email };
      }
      // Transition の中なので resolveOn: "data" が必要（login.tsx を参照）。
      await router.visit("/", { resolveOn: "data" });
      return { error: null, name, email };
    },
    { error: null, name: "", email: "" },
  );

  return (
    <AuthCard
      title="新規登録"
      action={submit}
      error={state.error}
      footer={
        <Text size="sm" mt="md" ta="center">
          登録済みの場合は{" "}
          <Anchor component={Link} href="/login">
            ログイン
          </Anchor>
        </Text>
      }
    >
      <TextInput name="name" label="名前" autoComplete="name" required defaultValue={state.name} />
      <TextInput
        name="email"
        label="メールアドレス"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
      />
      <PasswordInput
        name="password"
        label="パスワード"
        description={`${MIN_PASSWORD_LENGTH}文字以上`}
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
      />
      <SubmitButton fullWidth>登録する</SubmitButton>
    </AuthCard>
  );
}
