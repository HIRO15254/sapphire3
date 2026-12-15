import { defineHandler, defineHead } from "void";
import { redirectIfSignedIn } from "../src/lib/redirect-if-signed-in";

export const loader = defineHandler((c) => {
  redirectIfSignedIn(c);
  return {};
});

export const head = defineHead(() => ({ title: "Sign up" }));
