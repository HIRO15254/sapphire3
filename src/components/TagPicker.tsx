import { ActionIcon, Button, NavLink, ScrollArea, Stack, Text, TextInput } from "@mantine/core";
import { IconCheck, IconPlus, IconSearch } from "@tabler/icons-react";
import { useState } from "react";
import { groupTags } from "../lib/tags";
import type { Tag } from "../shared/types";
import { RowList } from "./RowList";
import { Sheet } from "./Sheet";
import type { TagFields, TagSaveResult } from "./TagForm";
import { TagForm, unusedTagColor } from "./TagForm";
import { TagGroups } from "./TagGroups";
import { TagPill } from "./TagPill";

const NAME_MAX_LENGTH = 30;

/**
 * 人物に付いているタグの並びと、その横の「タグ」ボタン。押すとシートが開き、一覧から付け外しする。
 * シートでは名前で絞り込め、同じ名前のタグがなければその場で作って付けられる。
 * 並びは入力欄にしない（タグを見る場所で、文字を打つのは絞り込み・作成のときだけ）。
 * 並びも一覧もカテゴリごとにまとめる。並びはカテゴリごとに枠で囲み（TagGroups）、一覧はカテゴリ名の見出しで区切る。
 */
export function TagPicker({
  tags,
  value,
  busy = [],
  disabled = false,
  onChange,
  onCreate,
}: {
  /** 選べるタグ */
  tags: Array<Tag>;
  /** 付いているタグのID */
  value: Array<string>;
  /** 結果が分かるまで再操作させないタグのID */
  busy?: Array<string>;
  disabled?: boolean;
  onChange: (tagId: string, attached: boolean) => void;
  /** シートで決めた内容でタグを作り、そのまま付ける。送り先は画面ごとに違う */
  onCreate: (fields: TagFields) => Promise<TagSaveResult>;
}) {
  const [opened, setOpened] = useState(false);
  // 一覧と作成フォームを同じシートの中で切り替える。
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const name = search.trim();
  const query = name.toLowerCase();
  const attached = tags.filter((tag) => value.includes(tag.id));
  const matches = tags.filter(
    (tag) =>
      tag.name.toLowerCase().includes(query) ||
      (tag.category?.toLowerCase().includes(query) ?? false),
  );
  // カテゴリを1つも使っていなければ、見出しを出さない（「カテゴリなし」だけの見出しは意味がない）。
  const categorized = tags.some((tag) => tag.category !== null);
  const creatable = name !== "" && !tags.some((tag) => tag.name.trim().toLowerCase() === query);
  const first = matches.find((tag) => !busy.includes(tag.id));

  const open = () => {
    setSearch("");
    setCreating(false);
    setOpened(true);
  };

  return (
    <>
      <TagGroups tags={attached} size="md">
        {/* タグ（md は高さ 25px）と同じ高さにして、同じ行に並べる */}
        <ActionIcon
          variant="default"
          size={25}
          radius="sm"
          aria-label="Edit tags"
          disabled={disabled}
          onClick={open}
        >
          <IconPlus size={14} />
        </ActionIcon>
      </TagGroups>
      <Sheet
        opened={opened}
        onClose={() => setOpened(false)}
        title={creating ? "Create tag" : "Tags"}
        // 卓の人物のシートの上に重ねて開くことがある。
        stacked
      >
        {creating ? (
          <Stack gap="sm">
            <TagForm
              defaults={{ name, color: unusedTagColor(tags) }}
              submitLabel="Create and add"
              save={onCreate}
              onDone={() => {
                setSearch("");
                setCreating(false);
              }}
            />
            <Button variant="default" fullWidth onClick={() => setCreating(false)}>
              Back to list
            </Button>
          </Stack>
        ) : (
          <Stack gap="md">
            <TextInput
              aria-label="Search tags"
              placeholder="Search or create tags"
              leftSection={<IconSearch size={18} />}
              maxLength={NAME_MAX_LENGTH}
              enterKeyHint="done"
              autoCapitalize="none"
              autoCorrect="off"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              onKeyDown={(event) => {
                // Enter で先頭の候補を付け外しする。候補がなければ作成へ進む。
                if (event.key !== "Enter" || event.nativeEvent.isComposing || name === "") {
                  return;
                }
                event.preventDefault();
                if (first) {
                  onChange(first.id, !value.includes(first.id));
                  setSearch("");
                } else if (creatable) {
                  setCreating(true);
                }
              }}
            />
            {matches.length === 0 && !creatable ? (
              <Text size="sm">No tags yet. Enter a name to create one.</Text>
            ) : (
              <ScrollArea.Autosize mah="30dvh">
                <Stack gap="sm">
                  {groupTags(matches).map((group) => (
                    <Stack key={group.category ?? ""} gap={6}>
                      {categorized && (
                        <Text size="sm" fw={600}>
                          {group.category ?? "No category"}
                        </Text>
                      )}
                      <RowList>
                        {group.tags.map((tag) => (
                          <NavLink
                            key={tag.id}
                            component="button"
                            type="button"
                            size="md"
                            variant="rail"
                            px="md"
                            py="sm"
                            // 結果が出るまでの再操作は受け付けないが、見た目は変えない（一瞬だけ薄くなって、ちらついて見える）。
                            aria-busy={busy.includes(tag.id)}
                            aria-pressed={value.includes(tag.id)}
                            label={<TagPill tag={tag} size="md" />}
                            rightSection={
                              value.includes(tag.id) && <IconCheck size={18} aria-hidden />
                            }
                            onClick={() => {
                              if (!busy.includes(tag.id)) {
                                onChange(tag.id, !value.includes(tag.id));
                              }
                            }}
                          />
                        ))}
                      </RowList>
                    </Stack>
                  ))}
                  {creatable && (
                    <RowList>
                      <NavLink
                        component="button"
                        type="button"
                        size="md"
                        variant="rail"
                        px="md"
                        py="sm"
                        leftSection={<IconPlus size={18} aria-hidden />}
                        label={`Create "${name}"…`}
                        onClick={() => setCreating(true)}
                      />
                    </RowList>
                  )}
                </Stack>
              </ScrollArea.Autosize>
            )}
          </Stack>
        )}
      </Sheet>
    </>
  );
}
