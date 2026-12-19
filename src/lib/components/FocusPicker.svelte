<script lang="ts" module>
	import type { ActionId, ActionMeta } from '$lib/chart/model';

	export type FocusAction = {
		id: ActionId;
		text: string;
		meta: ActionMeta | undefined;
		pillarIndex: number;
		pillarName: string;
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { chart } from '$lib/chart/chart.svelte';
	import { HUES, pillarActivityLast7 } from '$lib/chart/model';
	import Icon from './Icon.svelte';
	import Button from './ui/Button.svelte';
	import Eyebrow from './ui/Eyebrow.svelte';
	import { cn } from './ui/cn';

	type Props = {
		actions: FocusAction[];
		selected?: ActionId[];
		max?: number;
		inset?: boolean;
		head?: Snippet;
		extra?: Snippet;
		footer?: Snippet;
	};

	let { actions, selected = $bindable([]), max = 3, inset = false, head, extra, footer }: Props = $props();

	let limited = $state(false);
	let limitTimer: ReturnType<typeof setTimeout> | null = null;

	const groups = $derived.by(() => {
		const list = Array.from({ length: 8 }, (_, pillarIndex) => ({
			pillarIndex,
			pillarName: chart.data.pillars[pillarIndex]?.trim() || `Pillar ${pillarIndex + 1}`,
			actions: [] as FocusAction[]
		}));
		for (const entry of actions) list[entry.pillarIndex]?.actions.push(entry);
		return list.filter((group) => group.actions.length > 0);
	});

	const picked = $derived(
		selected
			.map((key) => actions.find((entry) => entry.id === key))
			.filter((entry): entry is FocusAction => entry !== undefined)
	);

	const full = $derived(picked.length >= max);

	function toggle(id: ActionId): void {
		if (selected.includes(id)) {
			selected = selected.filter((entry) => entry !== id);
			limited = false;
			return;
		}
		if (selected.length >= max) {
			limited = true;
			if (limitTimer) clearTimeout(limitTimer);
			limitTimer = setTimeout(() => (limited = false), 2200);
			return;
		}
		limited = false;
		selected = [...selected, id];
	}

	function suggest(): void {
		const activity = pillarActivityLast7(chart.data);
		const ordered = [...groups].sort((left, right) => {
			const gap = (activity[left.pillarIndex] ?? 0) - (activity[right.pillarIndex] ?? 0);
			return gap !== 0 ? gap : left.pillarIndex - right.pillarIndex;
		});
		const picks: ActionId[] = [];
		for (const group of ordered) {
			if (picks.length >= max) break;
			const candidate = group.actions.find((entry) => !picks.includes(entry.id));
			if (candidate) picks.push(candidate.id);
		}
		if (picks.length < max) {
			for (const entry of actions) {
				if (picks.length >= max) break;
				if (!picks.includes(entry.id)) picks.push(entry.id);
			}
		}
		limited = false;
		selected = picks;
	}
</script>

<div class="flex flex-col gap-5">
	<div class={cn('flex flex-col gap-4', !inset && 'rounded-[28px] bg-surface p-5 shadow-card max-[900px]:rounded-3xl max-[900px]:p-4')}>
		{#if head}
			{@render head()}
		{/if}

		{#if extra}
			{@render extra()}
		{/if}

		<div class="flex flex-wrap items-center justify-between gap-3">
			<p class={cn('m-0 text-[0.86rem] tabular-nums', limited ? 'font-medium text-text' : 'text-muted')} role="status">
				{#if limited}
					Up to {max} for today. Unpick one to swap.
				{:else if picked.length === 0}
					Pick up to {max} actions for today.
				{:else}
					<span class="font-semibold text-text">{picked.length}</span> of {max} picked
				{/if}
			</p>
			<div class="flex items-center gap-2">
				{#if picked.length > 0}
					<Button size="sm" variant="ghost" onclick={() => (selected = [])}>Clear</Button>
				{/if}
				<Button size="sm" variant="soft" icon="sparkles" onclick={suggest}>Suggest {Math.min(max, actions.length)}</Button>
				{#if footer}
					{@render footer()}
				{/if}
			</div>
		</div>

		{#if picked.length > 0}
			<ul class="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Picked for today">
				{#each picked as entry (entry.id)}
					<li>
						<button
							type="button"
							class="inline-flex min-h-9 max-w-full cursor-pointer items-center gap-2 rounded-full border-0 bg-sunken px-3 py-1.5 text-left text-[0.84rem] text-text hover:bg-sunken-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
							aria-label="Remove {entry.text}"
							onclick={() => toggle(entry.id)}
						>
							<span class="pip size-2 shrink-0 rounded-full" style:--pip-h={HUES[entry.pillarIndex]} aria-hidden="true"></span>
							<span class="truncate">{entry.text}</span>
							<Icon name="close" size={12} class="shrink-0 text-muted" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<div class="grid gap-3 @min-[700px]:grid-cols-2">
		{#each groups as group (group.pillarIndex)}
			<section class="rounded-[22px] bg-surface p-3 shadow-card" aria-labelledby="picker-p-{group.pillarIndex}">
				<div class="flex items-center gap-2 px-2 pt-1 pb-2">
					<span class="pip size-2 shrink-0 rounded-full" style:--pip-h={HUES[group.pillarIndex]} aria-hidden="true"></span>
					<Eyebrow class="min-w-0 truncate">
						<span id="picker-p-{group.pillarIndex}" class="pillar-ink" style:--h={HUES[group.pillarIndex]}>
							{group.pillarName}
						</span>
					</Eyebrow>
				</div>
				<ul class="m-0 flex list-none flex-col gap-0.5 p-0">
					{#each group.actions as entry (entry.id)}
						{@const isSelected = selected.includes(entry.id)}
						{@const disabled = full && !isSelected}
						<li>
							<button
								type="button"
								class={cn(
									'flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[14px] border-0 bg-transparent px-2 py-2 text-left text-[0.9rem] leading-snug text-text hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink',
									isSelected && 'bg-sunken font-[560]',
									disabled && 'opacity-50'
								)}
								aria-pressed={isSelected}
								onclick={() => toggle(entry.id)}
							>
								<span
									class={cn(
										'flex size-4.5 shrink-0 items-center justify-center rounded-full border-2',
										isSelected ? 'border-accent bg-accent text-on-accent' : 'border-line bg-transparent'
									)}
									aria-hidden="true"
								>
									{#if isSelected}
										<Icon name="check" size={10} strokeWidth={2.8} />
									{/if}
								</span>
								<span class="min-w-0 flex-1 text-pretty">{entry.text}</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</div>
