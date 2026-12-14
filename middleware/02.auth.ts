import { profiles } from "@schema";
import { defineMiddleware } from "void";
import { getUser } from "void/auth";
import { db, eq } from "void/db";
import { DEFAULT_TIMEZONE } from "../src/shared/time";

// ログイン中の本人と表示用タイムゾーンを、全ページで useShared() から読めるようにする。
declare module "void" {
  interface CloudContextVariables {
    shared: {
      user: { id: string; name: string; email: string } | null;
      timezone: string;
    };
  }
}

export default defineMiddleware(async (c, next) => {
  const user = getUser();
  let timezone = DEFAULT_TIMEZONE;
  if (user) {
    const [profile] = await db
      .select({ timezone: profiles.timezone })
      .from(profiles)
      .where(eq(profiles.ownerId, user.id));
    if (profile) {
      timezone = profile.timezone;
    } else {
      // 初回ログイン時に本人の行を作る。業務データはこの行を参照する。
      await db.insert(profiles).values({ ownerId: user.id }).onConflictDoNothing();
    }
  }
  c.set("shared", {
    user: user ? { id: user.id, name: user.name, email: user.email } : null,
    timezone,
  });
  await next();
});
