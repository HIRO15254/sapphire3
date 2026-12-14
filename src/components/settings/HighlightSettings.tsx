import {
  Alert,
  Button,
  Checkbox,
  ColorInput,
  Fieldset,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { action, Link } from "@void/react";
import { useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { highlightRuleError } from "../../shared/highlights";
import { newId } from "../../shared/ids";
import { HIGHLIGHT_RULES_MAX, saveHighlightsSchema } from "../../shared/schemas";
import type { HighlightRule, HighlightSettings as Settings } from "../../shared/types";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { NoteEditor } from "../editor/NoteEditor";
import { SubmitButton } from "../SubmitButton";

const scopes = [
  { value: "player", label: "人物" },
  { value: "venue", label: "店舗" },
  { value: "session", label: "セッション" },
];

function colorError(value: string | null) {
  return value && !/^#[0-9a-fA-F]{6}$/.test(value) ? "色は #rrggbb で指定してください" : null;
}

export function HighlightSettings({ settings }: { settings: Settings }) {
  const [rules, setRules] = useState(settings.highlights);
  const [sample, setSample] = useState(
    "## Preflop\n- Open 2: BTN A2o\n- Open 2.5: CO JJ\n- Open 3: BTN AA\n\n## Postflop\npotoverとdonk未観測\nx/rにbluff未観測",
  );
  const dirty = JSON.stringify(rules) !== JSON.stringify(settings.highlights);
  const invalid = rules.some(
    (rule) => highlightRuleError(rule) || colorError(rule.color) || colorError(rule.background),
  );
  const [error, submit, pending] = useActionState(async (_previous: string | null) => {
    const parsed = saveHighlightsSchema.safeParse({
      scope: settings.scope,
      expectedVersion: settings.version,
      highlights: rules,
    });
    if (!parsed.success) {
      return parsed.error.issues.map((issue) => issue.message).join("、");
    }
    const result = await attempt(() => action("/settings?saveHighlights", { data: parsed.data }));
    return result.ok ? null : actionErrorMessage(result.error);
  }, null);

  function update(id: string, patch: Partial<HighlightRule>) {
    setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  }

  function move(index: number, direction: number) {
    setRules((current) => {
      const next = [...current];
      const rule = next[index];
      const other = next[index + direction];
      if (rule && other) {
        next[index] = other;
        next[index + direction] = rule;
      }
      return next;
    });
  }

  return (
    <Stack gap="sm">
      <Title order={3}>独自ハイライト</Title>
      <Group>
        {scopes.map((scope) => (
          <Button
            key={scope.value}
            component={Link}
            href={routeUrl("/settings", { query: { scope: scope.value } })}
            variant={settings.scope === scope.value ? "filled" : "default"}
          >
            {scope.label}
          </Button>
        ))}
      </Group>
      <Text size="sm" c="dimmed">
        上から順に適用します。対象を切り替えると未保存の変更は失われます。
      </Text>
      <form action={submit}>
        <Stack gap="sm">
          {error && <Alert color="red">{error} 編集内容は残っています。</Alert>}
          <Text role="status" c={dirty ? "orange" : "dimmed"}>
            {dirty ? "未保存の変更があります" : "保存済みの設定です"}
          </Text>
          {rules.length === 0 && <Text c="dimmed">規則はありません。</Text>}
          <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <Stack gap="sm">
              {rules.map((rule, index) => (
                <Fieldset key={rule.id} legend={`規則 ${index + 1}`}>
                  <Stack gap="sm">
                    <TextInput
                      label="パターン"
                      value={rule.pattern}
                      maxLength={200}
                      error={highlightRuleError(rule)}
                      onChange={(event) => update(rule.id, { pattern: event.currentTarget.value })}
                    />
                    <Select
                      label="種類"
                      value={rule.mode}
                      data={[
                        { value: "literal", label: "文字列" },
                        { value: "regex", label: "正規表現" },
                      ]}
                      allowDeselect={false}
                      onChange={(value) => {
                        if (value === "literal" || value === "regex") {
                          update(rule.id, { mode: value });
                        }
                      }}
                    />
                    <Group>
                      <Checkbox
                        label="大文字小文字を区別"
                        checked={rule.caseSensitive}
                        onChange={(event) =>
                          update(rule.id, { caseSensitive: event.currentTarget.checked })
                        }
                      />
                      <Checkbox
                        label="有効"
                        checked={rule.enabled}
                        onChange={(event) =>
                          update(rule.id, { enabled: event.currentTarget.checked })
                        }
                      />
                    </Group>
                    <ColorInput
                      label="文字色（任意）"
                      placeholder="#rrggbb"
                      format="hex"
                      value={rule.color ?? ""}
                      error={colorError(rule.color)}
                      onChange={(value) => update(rule.id, { color: value || null })}
                    />
                    <ColorInput
                      label="背景色（任意）"
                      placeholder="#rrggbb"
                      format="hex"
                      value={rule.background ?? ""}
                      error={colorError(rule.background)}
                      onChange={(value) => update(rule.id, { background: value || null })}
                    />
                    <Group>
                      <Checkbox
                        label="太字"
                        checked={rule.bold}
                        onChange={(event) => update(rule.id, { bold: event.currentTarget.checked })}
                      />
                      <Checkbox
                        label="斜体"
                        checked={rule.italic}
                        onChange={(event) =>
                          update(rule.id, { italic: event.currentTarget.checked })
                        }
                      />
                      <Checkbox
                        label="下線"
                        checked={rule.underline}
                        onChange={(event) =>
                          update(rule.id, { underline: event.currentTarget.checked })
                        }
                      />
                    </Group>
                    <Group>
                      <Button
                        type="button"
                        variant="default"
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        上へ
                      </Button>
                      <Button
                        type="button"
                        variant="default"
                        disabled={index === rules.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        下へ
                      </Button>
                      <Button
                        type="button"
                        color="red"
                        variant="subtle"
                        onClick={() =>
                          setRules((current) => current.filter((item) => item.id !== rule.id))
                        }
                      >
                        削除
                      </Button>
                    </Group>
                  </Stack>
                </Fieldset>
              ))}
              <Button
                type="button"
                variant="default"
                disabled={rules.length >= HIGHLIGHT_RULES_MAX}
                onClick={() =>
                  setRules((current) => [
                    ...current,
                    {
                      id: newId(),
                      pattern: "",
                      mode: "literal",
                      caseSensitive: false,
                      enabled: true,
                      color: null,
                      background: null,
                      bold: false,
                      italic: false,
                      underline: false,
                    },
                  ])
                }
              >
                規則を追加
              </Button>
            </Stack>
          </fieldset>
          <SubmitButton disabled={!dirty || invalid}>保存</SubmitButton>
        </Stack>
      </form>
      <Title order={4}>プレビュー（文章を編集できます）</Title>
      <NoteEditor value={sample} onChange={setSample} highlights={rules} minHeight="12rem" />
    </Stack>
  );
}
