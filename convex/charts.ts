import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { authComponent } from './auth';

const MAX_BYTES = 512 * 1024;
const MAX_CHARTS = 200;

export const list = query({
	args: {},
	handler: async (ctx) => {
		const user = await authComponent.safeGetAuthUser(ctx);
		if (!user) return [];
		const rows = await ctx.db
			.query('charts')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		return rows.map((row) => ({
			id: row.chartId,
			at: row.serverAt,
			updatedAt: row.updatedAt,
			deletedAt: row.deletedAt,
			data: row.data ?? null
		}));
	}
});

export const upsert = mutation({
	args: {
		id: v.string(),
		updatedAt: v.number(),
		deletedAt: v.optional(v.number()),
		data: v.union(v.string(), v.null()),
		expected: v.union(v.number(), v.null())
	},
	handler: async (ctx, args) => {
		const user = await authComponent.getAuthUser(ctx);
		if (args.data !== null && args.data.length > MAX_BYTES) {
			throw new Error('This chart is too large to sync.');
		}
		const existing = await ctx.db
			.query('charts')
			.withIndex('by_user_chart', (q) => q.eq('userId', user._id).eq('chartId', args.id))
			.unique();

		const currentAt = existing?.serverAt ?? null;
		if (currentAt !== args.expected) {
			return {
				ok: false as const,
				row: existing
					? {
							id: existing.chartId,
							at: existing.serverAt,
							updatedAt: existing.updatedAt,
							deletedAt: existing.deletedAt,
							data: existing.data ?? null
						}
					: null
			};
		}

		if (!existing) {
			const count = (
				await ctx.db
					.query('charts')
					.withIndex('by_user', (q) => q.eq('userId', user._id))
					.collect()
			).length;
			if (count >= MAX_CHARTS) {
				throw new Error('Account chart limit reached.');
			}
		}

		const serverAt = Math.max(Date.now(), (existing?.serverAt ?? 0) + 1);
		const record = {
			userId: user._id,
			chartId: args.id,
			updatedAt: args.updatedAt,
			deletedAt: args.deletedAt,
			data: args.data === null ? undefined : args.data,
			serverAt
		};

		if (existing) await ctx.db.patch(existing._id, record);
		else await ctx.db.insert('charts', record);

		return { ok: true as const, at: serverAt };
	}
});
