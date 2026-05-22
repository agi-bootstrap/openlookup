import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { getSessionUser } from "../lib/sessions";
import { getOrgsForUser } from "../lib/credits";

export const SESSION_COOKIE = "openlookup_session";

export const sessionMiddleware: MiddlewareHandler = async (c, next) => {
  const sid = getCookie(c, SESSION_COOKIE) ?? "";
  if (sid) {
    const user = getSessionUser(sid);
    if (user) {
      c.set("user", user);
      const orgs = getOrgsForUser(user.id);
      if (orgs.length > 0) c.set("org", orgs[0]);
    }
  }
  await next();
};

export const requireSession: MiddlewareHandler = async (c, next) => {
  if (!c.get("user")) {
    return c.json(
      {
        success: false,
        error: {
          message: "unauthenticated",
          code: "UNAUTHENTICATED",
          type: "authentication_error",
        },
      },
      401,
    );
  }
  await next();
};
