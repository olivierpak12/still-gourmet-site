import { internalMutation, mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdmin, clean } from "./lib";

const DEFAULT_MENU = [
  {
    name: "Nyoki al Pomodoro",
    description: "Soft Italian-style Nyoki with a rich tomato sauce and fresh basil.",
    price: 12000,
    tag: "Signature",
    image: "images/nyoki-pomodoro.jpg",
    imagePosition: "50% 40%",
  },
  {
    name: "Nyoki ai Funghi",
    description: "Creamy mushroom-style Nyoki — a comforting, Italian-inspired plate.",
    price: 12000,
    image: "images/nyoki-pomodoro.jpg",
    imagePosition: "15% 70%",
  },
  {
    name: "Nyoki al Pesto",
    description: "Basil-inspired Nyoki with a fresh, herb-forward Italian character.",
    price: 12000,
    image: "images/nyoki-pomodoro.jpg",
    imagePosition: "80% 20%",
  },
];

/** Public menu, in display order. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("menuItems").withIndex("by_sortOrder").collect();
  },
});

/** Fills the menu with the launch dishes if it is empty. Safe to run more than once. */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("menuItems").first();
    if (existing) return "Menu already has items — nothing to do.";
    for (const [i, item] of DEFAULT_MENU.entries()) {
      await ctx.db.insert("menuItems", { ...item, available: true, sortOrder: i + 1 });
    }
    return `Added ${DEFAULT_MENU.length} dishes.`;
  },
});

/** Admin: create a dish, or update it when `id` is given. */
export const save = mutation({
  args: {
    sessionToken: v.string(),
    id: v.optional(v.id("menuItems")),
    name: v.string(),
    description: v.string(),
    price: v.number(),
    tag: v.optional(v.string()),
    image: v.optional(v.string()),
    imagePosition: v.optional(v.string()),
    available: v.boolean(),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, { sessionToken, id, ...fields }) => {
    await requireAdmin(ctx, sessionToken);
    if (!Number.isFinite(fields.price) || fields.price < 0) throw new ConvexError("Price must be a positive number.");
    const data = {
      name: clean(fields.name, "dish name", 1, 80),
      description: clean(fields.description, "description", 0, 300),
      price: Math.round(fields.price),
      tag: fields.tag?.trim() || undefined,
      image: fields.image?.trim() || "images/nyoki-pomodoro.jpg",
      imagePosition: fields.imagePosition?.trim() || undefined,
      available: fields.available,
    };
    if (id) {
      await ctx.db.patch(id, { ...data, ...(fields.sortOrder !== undefined ? { sortOrder: fields.sortOrder } : {}) });
      return id;
    }
    const last = await ctx.db.query("menuItems").withIndex("by_sortOrder").order("desc").first();
    return await ctx.db.insert("menuItems", { ...data, sortOrder: fields.sortOrder ?? (last?.sortOrder ?? 0) + 1 });
  },
});

/** Admin: mark a dish available / sold out. */
export const setAvailable = mutation({
  args: { sessionToken: v.string(), id: v.id("menuItems"), available: v.boolean() },
  handler: async (ctx, { sessionToken, id, available }) => {
    await requireAdmin(ctx, sessionToken);
    await ctx.db.patch(id, { available });
  },
});

/** Admin: delete a dish. Past orders keep their own copy of name and price. */
export const remove = mutation({
  args: { sessionToken: v.string(), id: v.id("menuItems") },
  handler: async (ctx, { sessionToken, id }) => {
    await requireAdmin(ctx, sessionToken);
    await ctx.db.delete(id);
  },
});
