import { Button, Divider, Group, Stack, Title } from "@mantine/core";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { ColorSchemeToggle } from "../src/components/ColorSchemeToggle";
import { AccountSettings } from "../src/components/settings/AccountSettings";
import { HighlightSettings } from "../src/components/settings/HighlightSettings";
import { PasskeySettings } from "../src/components/settings/PasskeySettings";
import { TagSettings } from "../src/components/settings/TagSettings";
import { TimezoneSettings } from "../src/components/settings/TimezoneSettings";
import type { SettingsData } from "../src/shared/types";

export default function SettingsPage({ timezone, tags, highlights }: SettingsData) {
  return (
    <Stack gap="lg">
      <Title order={2}>設定</Title>
      <Group>
        <Button component={Link} href={routeUrl("/notes")} variant="default">
          メモ一覧
        </Button>
        <Button component={Link} href={routeUrl("/trash")} variant="default">
          ごみ箱
        </Button>
        <ColorSchemeToggle />
      </Group>
      <TimezoneSettings key={timezone} timezone={timezone} />
      <Divider />
      <TagSettings tags={tags} />
      <Divider />
      <HighlightSettings key={`${highlights.scope}:${highlights.version}`} settings={highlights} />
      <Divider />
      <PasskeySettings />
      <Divider />
      <AccountSettings />
    </Stack>
  );
}
