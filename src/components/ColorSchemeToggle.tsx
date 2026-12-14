import { ActionIcon, Box, useMantineColorScheme } from "@mantine/core";

/**
 * ライト / ダークの切り替えボタン。選択は localStorage に保存される。
 *
 * サーバーは保存された配色を知らないため、配色によって描画内容を変えると
 * ハイドレーションの不一致が起きる。アイコンは両方描画し、表示の切り替えは
 * CSS（lightHidden / darkHidden）に任せている。
 */
export function ColorSchemeToggle() {
  const { toggleColorScheme } = useMantineColorScheme();

  return (
    <ActionIcon
      variant="default"
      size="lg"
      aria-label="配色を切り替える"
      onClick={toggleColorScheme}
    >
      <Box component="span" darkHidden aria-hidden>
        ☾
      </Box>
      <Box component="span" lightHidden aria-hidden>
        ☀
      </Box>
    </ActionIcon>
  );
}
