import { Alert, Select, Stack, Title } from "@mantine/core";
import { action } from "@void/react";
import { useActionState, useState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { formString } from "../../lib/form-data";
import { setTimezoneSchema } from "../../shared/schemas";
import { TIMEZONES } from "../../shared/time";
import { SubmitButton } from "../SubmitButton";

type TimezoneFormState = { error: string | null; timezone: string };

export function TimezoneSettings({ timezone }: { timezone: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [state, submit] = useActionState(
    async (_previous: TimezoneFormState, data: FormData): Promise<TimezoneFormState> => {
      const submitted = formString(data, "timezone");
      const parsed = setTimezoneSchema.safeParse({ timezone: submitted });
      if (!parsed.success) {
        setSelected(null);
        return { error: "タイムゾーンを選択してください。", timezone: submitted };
      }
      const result = await attempt(() => action("/settings?setTimezone", { data: parsed.data }));
      setSelected(null);
      return { error: result.ok ? null : actionErrorMessage(result.error), timezone: submitted };
    },
    { error: null, timezone },
  );

  return (
    <Stack gap="sm">
      <Title order={3}>タイムゾーン</Title>
      <form action={submit}>
        <Stack gap="sm">
          {state.error && <Alert color="red">{state.error}</Alert>}
          <Select
            name="timezone"
            label="日時の表示"
            data={TIMEZONES}
            value={selected ?? state.timezone}
            onChange={(value) => {
              if (value !== null) {
                setSelected(value);
              }
            }}
            allowDeselect={false}
            required
          />
          <SubmitButton>保存</SubmitButton>
        </Stack>
      </form>
    </Stack>
  );
}
