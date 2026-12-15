import type { Tag } from "../shared/types";

export type TagGroup<T> = { category: string | null; tags: Array<T> };

/**
 * タグをカテゴリごとにまとめる。カテゴリもその中のタグも、渡された順のまま
 * （サーバーはカテゴリなしを先頭に、あとはカテゴリ名・タグ名の順で返す）。
 */
export function groupTags<T extends Pick<Tag, "category">>(tags: Array<T>): Array<TagGroup<T>> {
  const groups = new Map<string | null, Array<T>>();
  for (const tag of tags) {
    const group = groups.get(tag.category);
    if (group) {
      group.push(tag);
    } else {
      groups.set(tag.category, [tag]);
    }
  }
  return [...groups].map(([category, grouped]) => ({ category, tags: grouped }));
}
