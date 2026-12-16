import { internalMutation, mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdmin, clean } from "./lib";

// Still Gourmet Ltd – launch menu. An empty `image` shows a designed placeholder instead of a photo.
const DEFAULT_MENU = [
  {
    name: "Gnocchi Ragù",
    description: "Handmade potato gnocchi with slow-cooked 100% beef and tomato sauce.",
    price: 12000,
    image: "images/nyoki-pomodoro.jpg",
    imagePosition: "15% 70%",
  },
  {
    name: "Gnocchi Sorrentina",
    description: "Handmade potato gnocchi with tomato sauce, fresh basil, and melted Gouda cheese.",
    price: 12000,
    image: "images/nyoki-pomodoro.jpg",
    imagePosition: "50% 40%",
  },
  {
    name: "Gnocchi Pesto",
    description: "Handmade potato gnocchi with fresh basil pesto.",
    price: 12000,
    image: "images/nyoki-pomodoro.jpg",
    imagePosition: "80% 20%",
  },
  {
    name: "Parmigiana Eggplant",
    description: "Layered fried eggplant baked with cooked tomato passata and cheese.",
    price: 12000,
    image: "",
  },
  {
    name: "Salame Choco",
    description: "Traditional Italian no-bake chocolate and biscuit dessert.",
    price: 12000,
    tag: "Dessert",
    image: "",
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

/**
 * Replaces the whole menu with the launch menu above. Past orders keep their own
 * copy of each dish's name and price, so they are not affected.
 * Run with: npx convex run menu:loadLaunchMenu
 */
export const loadLaunchMenu = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db.query("menuItems").collect();
    for (const item of old) await ctx.db.delete(item._id);
    for (const [i, item] of DEFAULT_MENU.entries()) {
      await ctx.db.insert("menuItems", { ...item, available: true, sortOrder: i + 1 });
    }
    return `Replaced ${old.length} dishes with ${DEFAULT_MENU.length} launch dishes.`;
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
      image: fields.image?.trim() ?? "", // empty = no photo, a placeholder is shown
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
