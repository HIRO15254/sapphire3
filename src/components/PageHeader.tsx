import { ActionIcon, Group, Title } from "@mantine/core";
import { Link } from "@void/react";
import { IconChevronLeft } from "@tabler/icons-react";
import type { ReactNode } from "react";
import type { RouteUrl } from "void/routes";

type PageHeaderProps = {
  title: ReactNode;
  /** 1つ上の画面。指定すると戻るボタンを出し、見出しを上端に固定する。下部ナビの各画面では省略する。 */
  back?: RouteUrl;
  /** 見出しの右に置く操作（追加・編集など） */
  children?: ReactNode;
};

/** 画面の見出し。どの画面も最初にこれを置く。 */
export function PageHeader({ title, back, children }: PageHeaderProps) {
  if (!back) {
    return (
      <Group component="header" justify="space-between" wrap="nowrap" mih={42}>
        <Title order={1} size="h2" lineClamp={1}>
          {title}
        </Title>
        {children}
      </Group>
    );
  }
  return (
    <Group component="header" className="page-header-sticky" gap="sm" wrap="nowrap">
      <ActionIcon component={Link} href={back} variant="default" size="input-md" aria-label="Back">
        <IconChevronLeft size={20} />
      </ActionIcon>
      <Title order={1} size="h4" lineClamp={1} flex={1} miw={0}>
        {title}
      </Title>
      {children}
    </Group>
  );
}
