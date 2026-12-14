/** レコードのID。新規作成時に端末で一度だけ生成する。 */
export const newId = (): string => crypto.randomUUID();
