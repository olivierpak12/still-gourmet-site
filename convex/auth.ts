import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdmin } from "./lib";

const SESSION_HOURS = 12;
const MAX_FAILURES = 5; // wrong logins allowed…
const LOCK_MINUTES = 15; // …within this window before login is paused

/** Compares two strings in constant time so the password can't be guessed by timing. */
function safeEqual(a: string, b: string) {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Sign in with ADMIN_USERNAME / ADMIN_PASSWORD. Returns a session token. */
export const login = mutation({
  args: { username: v.string(), password: v.string() },
  handler: async (ctx, { username, password }) => {
    const expectedUser = process.env.ADMIN_USERNAME;
    const expectedPass = process.env.ADMIN_PASSWORD;
    if (!expectedUser || !expectedPass) {
      throw new ConvexError("Admin login is not set up yet: add ADMIN_USERNAME and ADMIN_PASSWORD in the Convex environment variables.");
    }

    const now = Date.now();
    const since = now - LOCK_MINUTES * 60_000;
    const recentFailures = await ctx.db
      .query("loginFailures")
      .withIndex("by_at", (q) => q.gt("at", since))
      .take(MAX_FAILURES);
    if (recentFailures.length >= MAX_FAILURES) {
      throw new ConvexError(`Too many wrong attempts. Please wait ${LOCK_MINUTES} minutes and try again.`);
    }

    const userOk = safeEqual(username.trim().toLowerCase(), expectedUser.trim().toLowerCase());
    const passOk = safeEqual(password, expectedPass);
    if (!userOk || !passOk) {
      // Recorded failures must survive the thrown error, so return an error result instead of throwing.
      await ctx.db.insert("loginFailures", { at: now });
      return { ok: false as const, error: "Wrong username or password." };
    }

    // Tidy up: expired sessions and old failures.
    for (const s of await ctx.db.query("adminSessions").withIndex("by_expiresAt", (q) => q.lt("expiresAt", now)).take(50)) {
      await ctx.db.delete(s._id);
    }
    for (const f of await ctx.db.query("loginFailures").withIndex("by_at", (q) => q.lt("at", since)).take(50)) {
      await ctx.db.delete(f._id);
    }

    const token = newToken();
    const expiresAt = now + SESSION_HOURS * 3_600_000;
    await ctx.db.insert("adminSessions", { token, expiresAt });
    return { ok: true as const, token, expiresAt };
  },
});

/** Sign out: ends this session. */
export const logout = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    const session = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", sessionToken))
      .unique();
    if (session) await ctx.db.delete(session._id);
  },
});

/** Checks a saved session is still valid (used when the admin page reloads). */
export const check = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    const session = await requireAdmin(ctx, sessionToken);
    return { expiresAt: session.expiresAt };
  },
});
