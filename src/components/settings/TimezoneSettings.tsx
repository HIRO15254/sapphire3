import { Alert, Select, Stack, Title } from "@mantine/core";
import { action } from "@void/react";
import { useActionState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { formString } from "../../lib/form-data";
import { setTimezoneSchema } from "../../shared/schemas";
import { TIMEZONES } from "../../shared/time";
import { SubmitButton } from "../SubmitButton";

export function TimezoneSettings({ timezone }: { timezone: string }) {
  const [error, submit] = useActionState(async (_previous: string | null, data: FormData) => {
    const parsed = setTimezoneSchema.safeParse({ timezone: formString(data, "timezone") });
    if (!parsed.success) {
      return "タイムゾーンを選択してください。";
    }
    const result = await action("/settings?setTimezone", { data: parsed.data });
    return result.ok ? null : actionErrorMessage(result.error);
  }, null);

  return (
    <Stack gap="sm">
      <Title order={3}>タイムゾーン</Title>
      <form action={submit}>
        <Stack gap="sm">
          {error && <Alert color="red">{error}</Alert>}
          <Select
            name="timezone"
            label="日時の表示"
            data={TIMEZONES}
            defaultValue={timezone}
            allowDeselect={false}
            required
          />
          <SubmitButton>保存</SubmitButton>
        </Stack>
      </form>
    </Stack>
  );
}
