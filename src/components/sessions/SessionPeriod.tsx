import { Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { formatDateTime, formatDuration } from "../../shared/time";
import type { SessionSummary } from "../../shared/types";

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
      <Text size="sm">
        {formatDateTime(session.startedAt, timezone)} 〜{" "}
        {session.endedAt === null ? "進行中" : formatDateTime(session.endedAt, timezone)}
      </Text>
      <Text size="sm" c="dimmed">
        所要時間：
        {end === undefined ? "計算中" : formatDuration(Math.max(0, end - session.startedAt))}
      </Text>
    </>
  );
}
