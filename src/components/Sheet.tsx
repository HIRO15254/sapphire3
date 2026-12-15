import type { DrawerProps } from "@mantine/core";
import { ActionIcon, Box, Drawer, Group, Title } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useId } from "react";

/**
 * 画面の下から出る入力シート（追加・編集・確認）。高さは中身に合わせ、下へスワイプしても閉じられる。
 * 閉じると中身は破棄されるので、フォームは開くたびに最初の状態から始まる。
 */
export function Sheet({
  children,
  flush = false,
  stacked = false,
  menu,
  title,
  ...props
}: DrawerProps & {
  /** 中身を左右と下の端まで広げる（余白は中身が自分で持つ）。端から端まで使う入力欄や操作の列を置くとき */
  flush?: boolean;
  /**
   * 別のシートの上に重ねて開くシート。Mantine は開いているシートを Esc で全部閉じるので、
   * この中の Esc はほかのシートに無視させ（data-mantine-stop-propagation）、このシートだけを自分で閉じる。
   */
  stacked?: boolean;
  /**
   * 見出しの右端に置く操作（「…」のボタン。閉じるボタンと同じ `ActionIcon variant="default" size="lg"` にする）。
   * 指定すると、閉じるボタンを左端に、見出しを中央に置く。
   */
  menu?: ReactNode;
}) {
  const titleId = useId();
  const centered = menu !== undefined;
  return (
    <Drawer
      position="bottom"
      size="auto"
      radius="lg"
      withHandle
      classNames={flush ? { body: "sheet-flush" } : undefined}
      // 中央寄せの見出しは中身の先頭に自分で組む（Mantine の見出しは左、閉じるボタンは右に固定）。
      title={centered ? undefined : title}
      withCloseButton={!centered}
      aria-labelledby={centered ? titleId : undefined}
      {...(stacked
        ? {
            "data-mantine-stop-propagation": "true",
            closeOnEscape: false,
            onKeyDown: (event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                props.onClose();
              }
            },
          }
        : {})}
      {...props}
    >
      <Box maw={520} mx="auto" pb="env(safe-area-inset-bottom)">
        {centered && (
          <Group component="header" wrap="nowrap" gap="sm" h={60} px={flush ? "md" : undefined}>
            <ActionIcon variant="default" size="lg" aria-label="Close" onClick={props.onClose}>
              <IconX size={18} />
            </ActionIcon>
            <Title id={titleId} order={2} size="md" flex={1} miw={0} ta="center">
              {title}
            </Title>
            {menu}
          </Group>
        )}
        {children}
      </Box>
    </Drawer>
  );
}
