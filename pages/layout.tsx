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
import {
  IconBuildingStore,
  IconHistory,
  IconHome,
  IconSettings,
  IconUsers,
} from "@tabler/icons-react";
import type { ComponentType, ReactNode } from "react";
import type { Href } from "void/routes";
import { theme } from "../src/theme";

const NAV: Array<{ href: Href; label: string; icon: ComponentType<{ size?: number }> }> = [
  { href: "/", label: "Home", icon: IconHome },
  { href: "/players", label: "Players", icon: IconUsers },
  { href: "/venues", label: "Venues", icon: IconBuildingStore },
  { href: "/sessions", label: "History", icon: IconHistory },
  { href: "/settings", label: "Settings", icon: IconSettings },
];

const BOTTOM_NAV_HEIGHT = 56;

export default function RootLayout({ children }: { children: ReactNode }) {
  const { user } = useShared();

  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      {user ? (
        // スマホは下部ナビ、PCはサイドバー。切り替えはCSSに任せる（SSRと一致させるため）。
        // 下部ナビの高さには、Mantine がホームインジケーターの分を足す。
        <AppShell
          navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: true } }}
          footer={{ height: { base: BOTTOM_NAV_HEIGHT, sm: 0 } }}
          padding={0}
        >
          <AppShell.Navbar p="sm">
            <Text fw={700} size="lg" px="sm" py="sm">
              sapphire3
            </Text>
            {NAV.map((item) => (
              <SideNavItem key={item.href} {...item} />
            ))}
          </AppShell.Navbar>
          <AppShell.Main>
            <Container size="sm" px="md" className="page">
              {children}
            </Container>
          </AppShell.Main>
          <AppShell.Footer component="nav" hiddenFrom="sm" className="bottom-nav">
            {NAV.map((item) => (
              <BottomNavItem key={item.href} {...item} />
            ))}
          </AppShell.Footer>
        </AppShell>
      ) : (
        <Container size="xs" px="md" className="page">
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
      size="md"
      variant="rail"
      leftSection={<Icon size={20} />}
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
      data-active={active || undefined}
      aria-current={active ? "page" : undefined}
    >
      <Stack gap={2} align="center">
        <Icon size={22} />
        <Text size="11px" fw={active ? 700 : 500} lh={1.2}>
          {label}
        </Text>
      </Stack>
    </UnstyledButton>
  );
}
