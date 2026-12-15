import type { NavLinkProps } from "@mantine/core";
import { NavLink, Paper } from "@mantine/core";
import { Link } from "@void/react";
import { IconChevronRight } from "@tabler/icons-react";
import type { ReactNode } from "react";
import type { RouteUrl } from "void/routes";

/** 行の一覧の枠。行の間の区切り線は CSS（.row-list）で引く。中身は RowLink か、同じ余白の行を並べる。 */
export function RowList({ children }: { children: ReactNode }) {
  return (
    <Paper withBorder className="row-list">
      {children}
    </Paper>
  );
}

type RowLinkProps = Omit<NavLinkProps, "rightSection"> & {
  href: RouteUrl;
  /** 行の右端に出す値（時間・件数など）。その右に「開く」の矢印が付く。 */
  value?: ReactNode;
};

/** 一覧の1行。行全体が次の画面へのリンクになる。 */
export function RowLink({ href, value, ...props }: RowLinkProps) {
  return (
    <NavLink
      component={Link}
      href={href}
      size="md"
      variant="rail"
      px="md"
      py="sm"
      rightSection={
        <>
          {value}
          <IconChevronRight size={18} aria-hidden />
        </>
      }
      {...props}
    />
  );
}
