import { describe, expect, it } from "vite-plus/test";
import { formString } from "../src/lib/form-data";

describe("formString", () => {
  it("文字列の値を返し、ない値やファイルは空文字にする", () => {
    const formData = new FormData();
    formData.set("email", "a@example.com");
    formData.set("avatar", new Blob(["x"]), "a.png");

    expect(formString(formData, "email")).toBe("a@example.com");
    expect(formString(formData, "missing")).toBe("");
    expect(formString(formData, "avatar")).toBe("");
  });
});
