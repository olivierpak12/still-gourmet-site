import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const orderStatus = v.union(
  v.literal("new"),
  v.literal("confirmed"),
  v.literal("preparing"),
  v.literal("out_for_delivery"),
  v.literal("delivered"),
  v.literal("cancelled"),
);

export default defineSchema({
  menuItems: defineTable({
    name: v.string(),
    description: v.string(),
    price: v.number(), // RWF
    tag: v.optional(v.string()),
    image: v.string(),
    imagePosition: v.optional(v.string()),
    available: v.boolean(),
    sortOrder: v.number(),
  }).index("by_sortOrder", ["sortOrder"]),

  orders: defineTable({
    orderNumber: v.string(),
    customerName: v.string(),
    phone: v.string(),
    sector: v.string(),
    address: v.string(),
    notes: v.optional(v.string()),
    items: v.array(
      v.object({
        menuItemId: v.id("menuItems"),
        name: v.string(),
        price: v.number(),
        quantity: v.number(),
      }),
    ),
    subtotal: v.number(),
    deliveryFee: v.optional(v.number()),
    status: orderStatus,
  }).index("by_status", ["status"]),

  contactMessages: defineTable({
    name: v.string(),
    contact: v.string(),
    message: v.string(),
    handled: v.boolean(),
  }),

  subscribers: defineTable({
    email: v.string(),
  }).index("by_email", ["email"]),

  adminSessions: defineTable({
    token: v.string(),
    expiresAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_expiresAt", ["expiresAt"]),

  loginFailures: defineTable({
    at: v.number(),
  }).index("by_at", ["at"]),

  counters: defineTable({
    name: v.string(),
    value: v.number(),
  }).index("by_name", ["name"]),
});
