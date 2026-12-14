/** 人物の表示名。仮登録（名前なし）は、その場の手掛かりがあればそれを出す。 */
export function playerLabel(name: string | null, clue?: string | null): string {
  if (name) {
    return name;
  }
  return clue ? `仮: ${clue}` : "仮登録";
}
