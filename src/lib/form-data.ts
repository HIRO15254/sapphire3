/** FormData から文字列の値を取り出す。ファイルや未入力は空文字にする。 */
export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}
