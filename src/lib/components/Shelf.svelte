<script lang="ts">
	import { chart } from '$lib/chart/chart.svelte';
	import { clipboardPicture, pastedPicture, readIcon } from '$lib/chart/site-icon';
	import { isApplePlatform, modifierLabel } from '$lib/chart/shortcuts';
	import { tick } from 'svelte';
	import { fetchTitle, hostOf, iconOf, linkIn, sameLink, shelfOf, thumbnailOf } from '$lib/chart/tools';
	import type { Tool } from '$lib/chart/model';
	import Icon from './Icon.svelte';
	import ToolRow from './ToolRow.svelte';
	import Button from './ui/Button.svelte';
	import Menu from './ui/Menu.svelte';
	import MenuDivider from './ui/MenuDivider.svelte';
	import MenuItem from './ui/MenuItem.svelte';
	import { cn } from './ui/cn';
	import { foldOut } from './ui/motion';
	import { fieldInk } from './ui/styles';

	let { pillarIndex }: { pillarIndex: number } = $props();

	const tools = $derived(shelfOf(chart.data, pillarIndex));
	const elsewhere = $derived(Object.entries(chart.data.tools ?? {}).reduce((sum, [key, list]) => (key === `p${pillarIndex}` ? sum : sum + list.length), 0));

	let draft = $state('');
	let field = $state<HTMLInputElement | null>(null);
	let section = $state<HTMLElement | null>(null);
	let picker = $state<HTMLInputElement | null>(null);
	let iconFor = '';
	let editing = $state<string | null>(null);
	let added = $state<string | null>(null);

	$effect(() => {
		void pillarIndex;
		editing = null;
	});

	$effect(() => {
		const id = chart.shelfTool;
		const tool = id ? tools.find((each) => each.id === id) : undefined;
		if (!tool) return;
		chart.shelfTool = null;
		editing = tool.id;
		void tick().then(() => section?.querySelector<HTMLElement>(`[data-tool="${tool.id}"]`)?.scrollIntoView({ block: 'nearest' }));
	});

	async function closeSettings(tool: Tool): Promise<void> {
		editing = null;
		await tick();
		section?.querySelector<HTMLElement>(`[data-tool="${tool.id}"] [aria-haspopup="menu"]`)?.focus();
	}

	function chooseIcon(host: string): void {
		iconFor = host;
		picker?.click();
	}

	async function setIcon(host: string, file: File): Promise<void> {
		const icon = await readIcon(file);
		if (!icon) {
			chart.say("Couldn't read that image. Try an SVG, PNG or JPEG.");
			return;
		}
		chart.setIcon(host, icon);
		chart.say(`Icon set for ${host}.`);
	}

	function onpick(event: Event & { currentTarget: HTMLInputElement }): void {
		const input = event.currentTarget;
		const file = input.files?.[0];
		input.value = '';
		if (file && iconFor) void setIcon(iconFor, file);
	}

	let iconMenu = $state<string | null>(null);
	const mod = typeof navigator === 'undefined' ? 'Ctrl' : modifierLabel(isApplePlatform(navigator.userAgent));

	async function pasteIcon(host: string): Promise<void> {
		const file = await clipboardPicture();
		if (file) await setIcon(host, file);
		else chart.say(`Nothing to paste. Copy an image or SVG code, then press ${mod} V on the link.`);
	}

	function onRowPaste(event: ClipboardEvent & { currentTarget: HTMLElement }, toolId: string, host: string): void {
		if ((event.target as HTMLElement | null)?.closest('input, textarea')) return;
		const file = pastedPicture(event.clipboardData);
		if (!file) return;
		event.preventDefault();
		event.stopPropagation();
		const row = event.currentTarget;
		if (iconMenu === toolId) {
			iconMenu = null;
			void tick().then(() => row.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus());
		}
		void setIcon(host, file);
	}
	let rejected = $state(false);
	let picture = $state(false);

	function add(text: string): void {
		const url = linkIn(text);
		if (!url) {
			rejected = text.trim() !== '';
			return;
		}
		rejected = false;
		draft = '';
		const twin = tools.find((each) => sameLink(each.url, url));
		if (twin) {
			chart.say('Already on this shelf.');
			added = null;
			void tick().then(() => {
				added = twin.id;
				section?.querySelector<HTMLElement>(`[data-tool="${twin.id}"]`)?.scrollIntoView({ block: 'nearest' });
			});
			return;
		}
		const tool = chart.addTool(pillarIndex, url);
		added = tool.id;
		void fetchTitle(url).then((title) => {
			if (title) chart.updateTool(pillarIndex, tool.id, { title });
		});
	}

	function onpaste(event: ClipboardEvent): void {
		picture = false;
		if (pastedPicture(event.clipboardData)) {
			event.preventDefault();
			rejected = false;
			picture = true;
			return;
		}
		const text = event.clipboardData?.getData('text') ?? '';
		if (!linkIn(text)) return;
		event.preventDefault();
		add(text);
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key === 'Enter') {
			event.preventDefault();
			add(draft);
		}
	}
</script>

{#snippet row(tool: Tool)}
	{@const host = hostOf(tool.url)}
	{@const iconable = !thumbnailOf(tool.url)}
	{@const icon = iconable ? iconOf(chart.data, tool.url) : null}
	{@const open = editing === tool.id}
	<li
		data-tool={tool.id}
		class={cn(
			'relative flex flex-col rounded-[16px] focus:outline-none has-[[role=menu]]:z-10',
			// A filled animation in the settings leaves a stacking context, so without a z-index a list opened there paints under later rows.
			open && 'z-[1] bg-surface shadow-card',
			added === tool.id && 'motion-safe:animate-pop-in'
		)}
		tabindex="-1"
		onpaste={iconable ? (event) => onRowPaste(event, tool.id, host) : undefined}
		out:foldOut
	>
		<ToolRow
			{pillarIndex}
			{tool}
			settingsOpen={open}
			onsettings={iconable ? () => (editing = open ? null : tool.id) : undefined}
			onempty={() => field?.focus()}
		/>
		{#if open}
			<div id="tool-{tool.id}" class="flex flex-col gap-2.5 px-2.5 pt-1 pb-2.5 motion-safe:animate-pop-in" out:foldOut>
				<div class="flex flex-wrap items-center gap-1.5">
					<Menu
						label="Icon for {host}"
						bind:open={() => iconMenu === tool.id, (value) => (iconMenu = value ? tool.id : iconMenu === tool.id ? null : iconMenu)}
					>
						{#snippet trigger({ expanded, toggle })}
							<Button size="sm" variant="ghost" icon="image" aria-haspopup="menu" aria-expanded={expanded} onclick={toggle}>
								{icon ? 'Site icon' : 'Add an icon'}
							</Button>
						{/snippet}
						<MenuItem icon="upload" onclick={() => chooseIcon(host)}>{icon ? 'Choose another image' : 'Choose an image'}</MenuItem>
						<MenuItem icon="clipboard" shortcut="{mod} V" onclick={() => pasteIcon(host)}>Paste an image</MenuItem>
						{#if icon}
							<MenuDivider />
							<MenuItem
								icon="trash"
								tone="danger"
								onclick={() => {
									chart.setIcon(host, null);
									chart.say(`Icon removed from ${host}.`);
								}}
							>
								Remove icon
							</MenuItem>
						{/if}
					</Menu>
					<Button size="sm" variant="ghost" class="ms-auto" onclick={() => closeSettings(tool)}>Done</Button>
				</div>
			</div>
		{/if}
	</li>
{/snippet}

<section bind:this={section} class="flex flex-col gap-2.5" aria-label="Shelf">
	{#if tools.length === 0}
		<p class="m-0 max-w-[48ch] text-[0.86rem] leading-snug text-pretty text-muted">
			The material this pillar's actions use: videos, texts, sites. Today lists them under this pillar's actions.
		</p>
	{/if}

	<div class={cn('flex flex-col gap-1', tools.length > 0 && 'rounded-[22px] bg-bg p-1.5')}>
		{#if tools.length}
			<ul class="m-0 flex list-none flex-col gap-0.5 p-0" aria-label="Links">
				{#each tools as tool (tool.id)}
					{@render row(tool)}
				{/each}
			</ul>
		{/if}
		<div class="relative">
			<span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"><Icon name="plus" size={16} /></span>
			<input
				bind:this={field}
				type="url"
				class={cn(fieldInk, 'pr-4 pl-10')}
				placeholder="Paste a video, a text, a site"
				aria-label="Add a link to this shelf"
				aria-invalid={rejected || picture || undefined}
				bind:value={draft}
				{onpaste}
				{onkeydown}
				oninput={() => {
					rejected = false;
					picture = false;
				}}
			/>
		</div>
		{#if rejected}
			<p class="m-0 px-2 pb-1 text-[0.8rem] text-muted">That is not a link. Paste one that starts with https.</p>
		{:else if picture}
			<p class="m-0 px-2 pb-1 text-[0.8rem] text-pretty text-muted">That is a picture. To make it a site's icon, paste it on that link's row above.</p>
		{/if}
	</div>
	<input bind:this={picker} type="file" accept="image/*,.svg,.ico" class="hidden" tabindex="-1" aria-hidden="true" onchange={onpick} />

	{#if elsewhere > 0}
		<Button size="sm" variant="ghost" icon="shelf" class="self-start" onclick={() => (chart.browsingShelves = true)}>
			See all shelves · {elsewhere} more
		</Button>
	{/if}
</section>
