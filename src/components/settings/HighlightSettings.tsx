import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  ColorInput,
  Fieldset,
  Group,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { action, useRouter } from "@void/react";
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from "@tabler/icons-react";
import { startTransition, useActionState, useState } from "react";
import { routeUrl } from "void/routes";
import { highlightRuleError } from "../../shared/highlights";
import { newId } from "../../shared/ids";
import { HIGHLIGHT_RULES_MAX, saveHighlightsSchema } from "../../shared/schemas";
import type { HighlightRule, HighlightSettings as Settings } from "../../shared/types";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { NoteEditor } from "../editor/NoteEditor";
import { Section } from "../Section";
import { SubmitButton } from "../SubmitButton";

const scopes = [
  { value: "player", label: "Player" },
  { value: "venue", label: "Venue" },
  { value: "session", label: "Session" },
];

function colorError(value: string | null) {
  return value && !/^#[0-9a-fA-F]{6}$/.test(value) ? "Enter a color as #rrggbb" : null;
}

export function HighlightSettings({ settings }: { settings: Settings }) {
  const router = useRouter();
  const [rules, setRules] = useState(settings.highlights);
  const [sample, setSample] = useState(
    "## Preflop\n- Open 2: BTN A2o\n- Open 2.5: CO JJ\n- Open 3: BTN AA\n\n## Postflop\nNo potover or donk observed\nNo bluff observed on x/r",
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
    <Section title="Custom highlights">
      <SegmentedControl
        fullWidth
        aria-label="Target"
        data={scopes}
        value={settings.scope}
        onChange={(scope) => {
          if (scope !== "player" && scope !== "venue" && scope !== "session") {
            return;
          }
          startTransition(async () => {
            await attempt(() =>
              router.visit(routeUrl("/settings", { query: { scope } }), { resolveOn: "data" }),
            );
          });
        }}
      />
      <Text size="sm">
        Rules apply from top to bottom. Switching the target discards unsaved changes.
      </Text>
      <form action={submit}>
        <Stack gap="sm">
          {error && <Alert color="red">{error} Your edits are still here.</Alert>}
          {rules.length === 0 && <Text size="sm">No rules yet.</Text>}
          <Fieldset variant="unstyled" disabled={pending}>
            <Stack gap="sm">
              {rules.map((rule, index) => (
                <Paper key={rule.id} withBorder p="md">
                  <Stack gap="md">
                    <Group justify="space-between" wrap="nowrap">
                      <Text fw={600}>Rule {index + 1}</Text>
                      <Group gap={6} wrap="nowrap">
                        <ActionIcon
                          variant="default"
                          size="lg"
                          aria-label={`Move rule ${index + 1} up`}
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                        >
                          <IconArrowUp size={18} />
                        </ActionIcon>
                        <ActionIcon
                          variant="default"
                          size="lg"
                          aria-label={`Move rule ${index + 1} down`}
                          disabled={index === rules.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          <IconArrowDown size={18} />
                        </ActionIcon>
                        <ActionIcon
                          variant="default"
                          size="lg"
                          aria-label={`Delete rule ${index + 1}`}
                          onClick={() =>
                            setRules((current) => current.filter((item) => item.id !== rule.id))
                          }
                        >
                          <IconTrash size={18} color="var(--mantine-color-red-text)" />
                        </ActionIcon>
                      </Group>
                    </Group>
                    <TextInput
                      label="Pattern"
                      placeholder="3bet"
                      value={rule.pattern}
                      maxLength={200}
                      error={highlightRuleError(rule)}
                      onChange={(event) => update(rule.id, { pattern: event.currentTarget.value })}
                    />
                    <SegmentedControl
                      fullWidth
                      aria-label="Type"
                      value={rule.mode}
                      data={[
                        { value: "literal", label: "Text" },
                        { value: "regex", label: "Regex" },
                      ]}
                      onChange={(value) => {
                        if (value === "literal" || value === "regex") {
                          update(rule.id, { mode: value });
                        }
                      }}
                    />
                    <SimpleGrid cols={2} spacing="sm">
                      <ColorInput
                        label="Text color"
                        placeholder="#rrggbb"
                        format="hex"
                        value={rule.color ?? ""}
                        error={colorError(rule.color)}
                        onChange={(value) => update(rule.id, { color: value || null })}
                      />
                      <ColorInput
                        label="Background color"
                        placeholder="#rrggbb"
                        format="hex"
                        value={rule.background ?? ""}
                        error={colorError(rule.background)}
                        onChange={(value) => update(rule.id, { background: value || null })}
                      />
                    </SimpleGrid>
                    <Group gap="md">
                      <Checkbox
                        label="Bold"
                        checked={rule.bold}
                        onChange={(event) => update(rule.id, { bold: event.currentTarget.checked })}
                      />
                      <Checkbox
                        label="Italic"
                        checked={rule.italic}
                        onChange={(event) =>
                          update(rule.id, { italic: event.currentTarget.checked })
                        }
                      />
                      <Checkbox
                        label="Underline"
                        checked={rule.underline}
                        onChange={(event) =>
                          update(rule.id, { underline: event.currentTarget.checked })
                        }
                      />
                    </Group>
                    <Group gap="md">
                      <Checkbox
                        label="Match case"
                        checked={rule.caseSensitive}
                        onChange={(event) =>
                          update(rule.id, { caseSensitive: event.currentTarget.checked })
                        }
                      />
                      <Checkbox
                        label="Enabled"
                        checked={rule.enabled}
                        onChange={(event) =>
                          update(rule.id, { enabled: event.currentTarget.checked })
                        }
                      />
                    </Group>
                  </Stack>
                </Paper>
              ))}
              <Group>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  leftSection={<IconPlus size={16} />}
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
                  Add rule
                </Button>
              </Group>
            </Stack>
          </Fieldset>
          <Group justify="space-between" wrap="nowrap" gap="sm">
            <Badge variant="dot" color={dirty ? "yellow" : "green"} size="sm" role="status">
              {dirty ? "You have unsaved changes" : "Saved"}
            </Badge>
            <SubmitButton disabled={!dirty || invalid}>Save</SubmitButton>
          </Group>
        </Stack>
      </form>
      <Title order={3} size="h5">
        Preview (you can edit the text)
      </Title>
      <NoteEditor value={sample} onChange={setSample} highlights={rules} minHeight="12rem" />
    </Section>
  );
}
