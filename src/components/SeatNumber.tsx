import { Badge, VisuallyHidden } from "@mantine/core";

/** 席番号の丸い印。席の一覧の行頭と、人物のシートの見出しで名前の前に置く。 */
export function SeatNumber({ seat }: { seat: number }) {
  return (
    <Badge circle variant="default" size="lg" flex="none">
      <VisuallyHidden>Seat </VisuallyHidden>
      {seat}
    </Badge>
  );
}
