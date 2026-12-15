import { redo, undo } from "@codemirror/commands";
import { Divider, Group, ScrollArea, UnstyledButton } from "@mantine/core";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBlockquote,
  IconBold,
  IconCode,
  IconHeading,
  IconItalic,
  IconLink,
  IconList,
  IconListNumbers,
  IconMinus,
  IconStrikethrough,
  IconTable,
} from "@tabler/icons-react";
import type { Icon } from "@tabler/icons-react";
import { formatCommands } from "./format-commands";
import type { FormatCommand } from "./format-commands";

type Tool = { label: string; icon: Icon; command: FormatCommand };

const formats: Array<Tool> = [
  { label: "Bold", icon: IconBold, command: formatCommands.bold },
  { label: "Italic", icon: IconItalic, command: formatCommands.italic },
  { label: "Strikethrough", icon: IconStrikethrough, command: formatCommands.strike },
  { label: "Heading", icon: IconHeading, command: formatCommands.heading },
  { label: "Bulleted list", icon: IconList, command: formatCommands.bullet },
  { label: "Numbered list", icon: IconListNumbers, command: formatCommands.ordered },
  { label: "Quote", icon: IconBlockquote, command: formatCommands.quote },
  { label: "Code", icon: IconCode, command: formatCommands.code },
  { label: "Link", icon: IconLink, command: formatCommands.link },
  { label: "Divider", icon: IconMinus, command: formatCommands.rule },
  { label: "Table", icon: IconTable, command: formatCommands.table },
];

const histories: Array<Tool> = [
  { label: "Undo", icon: IconArrowBackUp, command: undo },
  { label: "Redo", icon: IconArrowForwardUp, command: redo },
];

function ToolButton({
  tool,
  disabled,
  onCommand,
}: {
  tool: Tool;
  disabled: boolean;
  onCommand: (command: FormatCommand) => void;
}) {
  return (
    <UnstyledButton
      className="note-editor-tool"
      aria-label={tool.label}
      title={tool.label}
      disabled={disabled}
      // 入力欄のフォーカス（とキーボード）を保ったまま実行する
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onCommand(tool.command)}
    >
      <tool.icon size={18} />
    </UnstyledButton>
  );
}

/**
 * エディターの装飾ボタンの列。枠つきのエディターでは上端、枠なしで広げるエディターでは下端に付く。
 * 装飾は狭い画面で横にスクロールし、元に戻す・やり直すは右端に残す。
 */
export function EditorToolbar({
  disabled = false,
  onCommand,
}: {
  disabled?: boolean;
  onCommand: (command: FormatCommand) => void;
}) {
  return (
    <Group gap={0} wrap="nowrap" flex="none" role="toolbar" aria-label="Formatting and history">
      <ScrollArea flex={1} miw={0} type="never" scrollbars="x">
        <Group gap={2} wrap="nowrap" p={4}>
          {formats.map((tool) => (
            <ToolButton key={tool.label} tool={tool} disabled={disabled} onCommand={onCommand} />
          ))}
        </Group>
      </ScrollArea>
      <Divider orientation="vertical" />
      <Group gap={2} wrap="nowrap" p={4} flex="none">
        {histories.map((tool) => (
          <ToolButton key={tool.label} tool={tool} disabled={disabled} onCommand={onCommand} />
        ))}
      </Group>
    </Group>
  );
}
