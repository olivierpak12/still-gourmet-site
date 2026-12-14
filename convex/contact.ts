import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdmin, clean } from "./lib";

/** Public: contact form. */
export const sendMessage = mutation({
  args: { name: v.string(), contact: v.string(), message: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.insert("contactMessages", {
      name: clean(args.name, "name", 2, 80),
      contact: clean(args.contact, "phone or email", 5, 120),
      message: clean(args.message, "message", 5, 1500),
      handled: false,
    });
  },
});

/** Public: newsletter sign-up. Signing up twice is harmless. */
export const subscribe = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = clean(args.email, "email", 5, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ConvexError("Please enter a valid email address.");
    const existing = await ctx.db.query("subscribers").withIndex("by_email", (q) => q.eq("email", email)).unique();
    if (!existing) await ctx.db.insert("subscribers", { email });
  },
});

export const adminMessages = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    await requireAdmin(ctx, sessionToken);
    return await ctx.db.query("contactMessages").order("desc").take(200);
  },
});

export const setHandled = mutation({
  args: { sessionToken: v.string(), id: v.id("contactMessages"), handled: v.boolean() },
  handler: async (ctx, { sessionToken, id, handled }) => {
    await requireAdmin(ctx, sessionToken);
    await ctx.db.patch(id, { handled });
  },
});

export const adminSubscribers = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    await requireAdmin(ctx, sessionToken);
    return await ctx.db.query("subscribers").order("desc").collect();
  },
});
