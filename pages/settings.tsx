import { Divider, Group, Paper, Stack, Text } from "@mantine/core";
import { IconNotebook, IconPlugConnected, IconTrash } from "@tabler/icons-react";
import { routeUrl } from "void/routes";
import { ColorSchemeToggle } from "../src/components/ColorSchemeToggle";
import { PageHeader } from "../src/components/PageHeader";
import { RowLink, RowList } from "../src/components/RowList";
import { Section } from "../src/components/Section";
import { AccountSettings } from "../src/components/settings/AccountSettings";
import { HighlightSettings } from "../src/components/settings/HighlightSettings";
import { PasskeySettings } from "../src/components/settings/PasskeySettings";
import { TagSettings } from "../src/components/settings/TagSettings";
import { TimezoneSettings } from "../src/components/settings/TimezoneSettings";
import type { SettingsData } from "../src/shared/types";

export default function SettingsPage({ timezone, tags, highlights }: SettingsData) {
  return (
    <Stack gap="xl">
      <Stack gap="md">
        <PageHeader title="Settings" />
        <RowList>
          <RowLink
            href={routeUrl("/settings/drafts")}
            label="Drafts on this device"
            description="Notes not yet saved to the server"
            leftSection={<IconNotebook size={20} />}
          />
          <RowLink
            href={routeUrl("/trash")}
            label="Trash"
            description="Restore deleted records"
            leftSection={<IconTrash size={20} />}
          />
          <RowLink
            href={routeUrl("/settings/connected-apps")}
            label="Connected apps"
            description="Apps that use your records, such as Claude"
            leftSection={<IconPlugConnected size={20} />}
          />
        </RowList>
      </Stack>
      <Section title="Display">
        <Paper withBorder p="md">
          <Stack gap="md">
            <Group justify="space-between" wrap="nowrap">
              <div>
                <Text fw={500}>Color scheme</Text>
                <Text size="sm">Switch between light and dark</Text>
              </div>
              <ColorSchemeToggle />
            </Group>
            <Divider />
            <TimezoneSettings key={timezone} timezone={timezone} />
          </Stack>
        </Paper>
      </Section>
      <TagSettings tags={tags} />
      <HighlightSettings key={`${highlights.scope}:${highlights.version}`} settings={highlights} />
      <PasskeySettings />
      <AccountSettings />
    </Stack>
  );
}
