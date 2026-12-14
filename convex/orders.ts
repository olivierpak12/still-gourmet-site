import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { orderStatus } from "./schema";
import { requireAdmin, clean } from "./lib";

/** Public: place an order. Prices are always taken from the database, never from the browser. */
export const create = mutation({
  args: {
    customerName: v.string(),
    phone: v.string(),
    sector: v.string(),
    address: v.string(),
    notes: v.optional(v.string()),
    items: v.array(v.object({ menuItemId: v.id("menuItems"), quantity: v.number() })),
  },
  handler: async (ctx, args) => {
    const customerName = clean(args.customerName, "name", 2, 80);
    const phone = clean(args.phone, "phone number", 9, 20);
    if (!/^[+\d][\d\s-]{8,}$/.test(phone)) throw new ConvexError("Please enter a valid phone number.");
    const sector = clean(args.sector, "sector", 2, 60);
    const address = clean(args.address, "delivery address", 3, 200);
    const notes = args.notes?.trim().slice(0, 300) || undefined;

    if (args.items.length === 0) throw new ConvexError("Please add at least one dish.");
    if (args.items.length > 20) throw new ConvexError("Too many different dishes in one order.");

    const items = [];
    let subtotal = 0;
    for (const { menuItemId, quantity } of args.items) {
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
        throw new ConvexError("Quantity must be between 1 and 20.");
      }
      const dish = await ctx.db.get(menuItemId);
      if (!dish) throw new ConvexError("One of the dishes is no longer on the menu.");
      if (!dish.available) throw new ConvexError(`${dish.name} is sold out right now.`);
      items.push({ menuItemId, name: dish.name, price: dish.price, quantity });
      subtotal += dish.price * quantity;
    }

    // Sequential, human-friendly order number: SG-1001, SG-1002, …
    const counter = await ctx.db.query("counters").withIndex("by_name", (q) => q.eq("name", "order")).unique();
    const next = (counter?.value ?? 1000) + 1;
    if (counter) await ctx.db.patch(counter._id, { value: next });
    else await ctx.db.insert("counters", { name: "order", value: next });
    const orderNumber = `SG-${next}`;

    await ctx.db.insert("orders", { orderNumber, customerName, phone, sector, address, notes, items, subtotal, status: "new" });
    return { orderNumber, subtotal, items: items.map(({ name, price, quantity }) => ({ name, price, quantity })) };
  },
});

/** Admin: orders, newest first, optionally filtered by status. */
export const adminList = query({
  args: { sessionToken: v.string(), status: v.optional(orderStatus) },
  handler: async (ctx, { sessionToken, status }) => {
    await requireAdmin(ctx, sessionToken);
    const q = status
      ? ctx.db.query("orders").withIndex("by_status", (q) => q.eq("status", status))
      : ctx.db.query("orders");
    return await q.order("desc").take(200);
  },
});

/** Admin: count of orders in each status (for the dashboard tabs). */
export const adminCounts = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    await requireAdmin(ctx, sessionToken);
    const counts: Record<string, number> = {};
    for (const o of await ctx.db.query("orders").collect()) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return counts;
  },
});

export const updateStatus = mutation({
  args: { sessionToken: v.string(), id: v.id("orders"), status: orderStatus },
  handler: async (ctx, { sessionToken, id, status }) => {
    await requireAdmin(ctx, sessionToken);
    await ctx.db.patch(id, { status });
  },
});

export const setDeliveryFee = mutation({
  args: { sessionToken: v.string(), id: v.id("orders"), deliveryFee: v.number() },
  handler: async (ctx, { sessionToken, id, deliveryFee }) => {
    await requireAdmin(ctx, sessionToken);
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) throw new ConvexError("Delivery fee must be 0 or more.");
    await ctx.db.patch(id, { deliveryFee: Math.round(deliveryFee) });
  },
});
