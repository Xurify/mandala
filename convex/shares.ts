import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { authComponent } from './auth';

const MAX_BYTES = 256 * 1024;

export const get = query({
	args: { id: v.string() },
	handler: async (ctx, args) => {
		const share = await ctx.db
			.query('shares')
			.withIndex('by_share_id', (q) => q.eq('shareId', args.id))
			.unique();
		if (!share) return null;
		return { data: share.data, updatedAt: share.updatedAt };
	}
});

export const upsert = mutation({
	args: {
		id: v.string(),
		secret: v.string(),
		data: v.string()
	},
	handler: async (ctx, args) => {
		if (args.data.length > MAX_BYTES) {
			throw new Error('This chart is too large to publish.');
		}
		const user = await authComponent.safeGetAuthUser(ctx);
		const existing = await ctx.db
			.query('shares')
			.withIndex('by_share_id', (q) => q.eq('shareId', args.id))
			.unique();

		const updatedAt = Date.now();
		if (existing) {
			if (existing.secret !== args.secret) {
				throw new Error('This browser cannot update that shared page.');
			}
			await ctx.db.patch(existing._id, { data: args.data, updatedAt, ...(user ? { userId: user._id } : {}) });
		} else {
			await ctx.db.insert('shares', {
				shareId: args.id,
				secret: args.secret,
				userId: user?._id,
				data: args.data,
				updatedAt
			});
		}
		return { id: args.id, updatedAt };
	}
});

export const remove = mutation({
	args: {
		id: v.string(),
		secret: v.string()
	},
	handler: async (ctx, args) => {
		const existing = await ctx.db
			.query('shares')
			.withIndex('by_share_id', (q) => q.eq('shareId', args.id))
			.unique();
		if (!existing) return { ok: true as const };
		if (existing.secret !== args.secret) {
			throw new Error('This browser cannot remove that shared page.');
		}
		await ctx.db.delete(existing._id);
		return { ok: true as const };
	}
});
