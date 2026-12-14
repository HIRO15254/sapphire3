import { getValidationErrors } from "@void/react";

/**
 * action() が返した失敗を、画面に出す1つの文にする。
 * 入力誤り（フィールドエラー）は最初の1件、それ以外（404・409 など）はサーバーの message。
 */
export function actionErrorMessage(error: { message: string; body?: unknown }): string {
  const fields = getValidationErrors(error.body);
  return (fields && Object.values(fields)[0]) || error.message;
}
