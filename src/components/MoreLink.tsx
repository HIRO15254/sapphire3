import { Button } from "@mantine/core";
import { Link } from "@void/react";
import type { RouteUrl } from "void/routes";

/**
 * 一覧の続き（次の50件）へのリンク。末尾なら何も出さない。
 * href は同じ画面に cursor を付けたもの：`routeUrl("/players", { query: { cursor: nextCursor } })`。
 */
export function MoreLink({ href }: { href: RouteUrl | null }) {
  if (!href) {
    return null;
  }
  return (
    <Button component={Link} href={href} variant="default" fullWidth>
      Next 50
    </Button>
  );
}
