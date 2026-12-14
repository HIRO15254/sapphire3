import "@mantine/core/styles.css";
import "../src/app.css";
import {
  AppShell,
  Container,
  MantineProvider,
  NavLink,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { Link, useLinkStatus, useShared } from "@void/react";
import { History, Home, Settings, Store, Users } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import type { Href } from "void/routes";
import { theme } from "../src/theme";

const NAV: Array<{ href: Href; label: string; icon: ComponentType<{ size?: number }> }> = [
  { href: "/", label: "ホーム", icon: Home },
  { href: "/players", label: "プレイヤー", icon: Users },
  { href: "/venues", label: "店舗", icon: Store },
  { href: "/sessions", label: "履歴", icon: History },
  { href: "/settings", label: "設定", icon: Settings },
];

const BOTTOM_NAV_HEIGHT = 56;

export default function RootLayout({ children }: { children: ReactNode }) {
  const { user } = useShared();

  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      {user ? (
        // スマホは下部ナビ、PCはサイドバー。切り替えはCSSに任せる（SSRと一致させるため）。
        <AppShell
          navbar={{ width: 200, breakpoint: "sm", collapsed: { mobile: true } }}
          footer={{ height: { base: BOTTOM_NAV_HEIGHT, sm: 0 } }}
          padding={0}
        >
          <AppShell.Navbar p="xs">
            <Text fw={700} px="sm" py="xs">
              sapphire3
            </Text>
            {NAV.map((item) => (
              <SideNavItem key={item.href} {...item} />
            ))}
          </AppShell.Navbar>
          <AppShell.Main>
            <Container size="md" px="sm" py="sm">
              {children}
            </Container>
          </AppShell.Main>
          <AppShell.Footer hiddenFrom="sm" className="bottom-nav">
            {NAV.map((item) => (
              <BottomNavItem key={item.href} {...item} />
            ))}
          </AppShell.Footer>
        </AppShell>
      ) : (
        <Container size="xs" px="sm" py="xl">
          {children}
        </Container>
      )}
    </MantineProvider>
  );
}

type NavItemProps = (typeof NAV)[number];

function useActive(href: Href) {
  return useLinkStatus(href, { activeMatch: href === "/" ? "exact" : "prefix" }).active;
}

function SideNavItem({ href, label, icon: Icon }: NavItemProps) {
  return (
    <NavLink
      component={Link}
      href={href}
      label={label}
      leftSection={<Icon size={18} />}
      active={useActive(href)}
    />
  );
}

function BottomNavItem({ href, label, icon: Icon }: NavItemProps) {
  const active = useActive(href);
  return (
    <UnstyledButton
      component={Link}
      href={href}
      className="bottom-nav-item"
      c={active ? "indigo" : "dimmed"}
    >
      <Stack gap={2} align="center">
        <Icon size={20} />
        <Text size="10px" fw={active ? 700 : 400}>
          {label}
        </Text>
      </Stack>
    </UnstyledButton>
  );
}
