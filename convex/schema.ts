import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
	charts: defineTable({
		userId: v.string(),
		chartId: v.string(),
		updatedAt: v.number(),
		deletedAt: v.optional(v.number()),
		/** JSON string of ChartData, omitted when deleted for good. */
		data: v.optional(v.string()),
		serverAt: v.number()
	})
		.index('by_user', ['userId'])
		.index('by_user_chart', ['userId', 'chartId']),

	shares: defineTable({
		shareId: v.string(),
		secret: v.string(),
		userId: v.optional(v.string()),
		data: v.string(),
		updatedAt: v.number()
	}).index('by_share_id', ['shareId'])
});
