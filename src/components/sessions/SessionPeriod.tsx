import { Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { formatDateTime, formatDuration } from "../../shared/time";
import type { SessionSummary } from "../../shared/types";

/** セッションの期間と所要時間。一覧の行の説明にも置けるよう、span の2行で出す。 */
export function SessionPeriod({
  session,
  timezone,
  asOf,
}: {
  session: SessionSummary;
  timezone: string;
  asOf?: number;
}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (session.endedAt !== null) {
      return;
    }
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [session.endedAt]);
  const end = session.endedAt ?? now ?? asOf;
  return (
    <>
      <Text component="span" display="block" size="sm">
        {formatDateTime(session.startedAt, timezone)} –{" "}
        {session.endedAt === null ? "In progress" : formatDateTime(session.endedAt, timezone)}
      </Text>
      <Text component="span" display="block" size="xs">
        Duration{" "}
        {end === undefined ? "Calculating" : formatDuration(Math.max(0, end - session.startedAt))}
      </Text>
    </>
  );
}
