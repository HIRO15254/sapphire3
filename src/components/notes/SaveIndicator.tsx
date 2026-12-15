import { Center, Loader, Tooltip, VisuallyHidden } from "@mantine/core";
import { IconAlertTriangle, IconCheck, IconCloudOff } from "@tabler/icons-react";

/** checking は、端末の下書きを確かめている間。 */
export type SaveState = "checking" | "local" | "sending" | "saved" | "review";

const labels = {
  checking: "Checking drafts",
  local: "Saved on this device only",
  sending: "Sending",
  saved: "Saved",
  review: "Needs review",
};

/** 装飾ボタン（本文の色）や補足の文字より一段薄い色。操作できるボタンに見えないようにする。 */
const MUTED = "var(--mantine-color-placeholder)";

const icons = { local: IconCloudOff, saved: IconCheck, review: IconAlertTriangle };

/**
 * 保存の状態を示す小さな印。エディターの右下に重ねる。
 * 目立たせないよう薄い灰色の線だけで描き、手当てが要る「要確認」だけ赤にする。
 * 形だけに頼らないよう、押す・重ねると状態の名前を出し、読み上げにも同じ名前を渡す。
 */
export function SaveIndicator({ state }: { state: SaveState }) {
  const label = labels[state];
  const Icon = state === "checking" || state === "sending" ? null : icons[state];
  return (
    <Tooltip label={label} position="top-end" events={{ hover: true, focus: false, touch: true }}>
      <Center
        w={22}
        h={22}
        c={state === "review" ? "red" : MUTED}
        role="status"
        // 押しても入力欄のフォーカス（とキーボード）を奪わない
        onMouseDown={(event) => event.preventDefault()}
      >
        {Icon ? <Icon size={18} /> : <Loader size={16} color={MUTED} />}
        <VisuallyHidden>{label}</VisuallyHidden>
      </Center>
    </Tooltip>
  );
}
