import { ActionIcon, Box, useMantineColorScheme } from "@mantine/core";
import { IconMoon, IconSun } from "@tabler/icons-react";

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
      size="input-md"
      aria-label="Toggle color scheme"
      onClick={toggleColorScheme}
    >
      <Box component="span" lh={0} darkHidden aria-hidden>
        <IconMoon size={20} />
      </Box>
      <Box component="span" lh={0} lightHidden aria-hidden>
        <IconSun size={20} />
      </Box>
    </ActionIcon>
  );
}
