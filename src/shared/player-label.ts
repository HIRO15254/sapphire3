/**
 * 人物の表示名。Anonymous（名前なし）は、ほかの Anonymous と区別できるよう短い識別表示を添える。
 * 画面でもサーバー（メモの保存先の名前、ごみ箱）でも同じ形にする。ごみ箱の SQL（src/server/trash.ts）も同じ形で組み立てる。
 */
export function playerLabel(name: string | null, playerId: string): string {
  return name ?? `Anonymous · ${playerId.slice(0, 6)}`;
}
