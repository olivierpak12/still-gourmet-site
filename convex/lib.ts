import { ConvexError } from "convex/values";
import type { QueryCtx } from "./_generated/server";

/**
 * Throws unless `sessionToken` belongs to a signed-in, unexpired admin session.
 * Sessions are created by `auth:login` with the ADMIN_USERNAME / ADMIN_PASSWORD
 * environment variables.
 */
export async function requireAdmin(ctx: QueryCtx, sessionToken: string) {
  if (!sessionToken) throw new ConvexError("Please sign in.");
  const session = await ctx.db
    .query("adminSessions")
    .withIndex("by_token", (q) => q.eq("token", sessionToken))
    .unique();
  if (!session || session.expiresAt < Date.now()) {
    throw new ConvexError("Your session has expired. Please sign in again.");
  }
  return session;
}

/** Trims a string and enforces length limits, throwing a friendly error. */
export function clean(value: string, field: string, min: number, max: number) {
  const s = value.trim();
  if (s.length < min) throw new ConvexError(`Please enter your ${field}.`);
  if (s.length > max) throw new ConvexError(`${field} is too long (max ${max} characters).`);
  return s;
}
