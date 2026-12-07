<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { chart } from '$lib/chart/chart.svelte';
	import { agentTarget, helper } from '$lib/chart/helper.svelte';
	import {
		blockOfKey,
		countCompletedBlocks,
		getByKey,
		idx,
		labelOfKey,
		parseChart,
		parseText,
		searchHits,
		type ChartData
	} from '$lib/chart/model';
	import type { AppTheme, ChartLayout, ViewScale } from '$lib/chart/chart.svelte';
	import { ACCENTS } from '$lib/chart/accent';
	import { applyAccent, applyTheme } from '$lib/chart/theme';
	import type { Preset } from '$lib/chart/presets';
	import { decodeChartShare, isShareHash } from '$lib/chart/share';
	import { normalizeSyncKey } from '$lib/chart/sync/key';
	import { supportsDirectoryPicker } from '$lib/chart/backup';
	import { fromOutside, isApplePlatform, modifierLabel } from '$lib/chart/shortcuts';
	import Wordmark from './Wordmark.svelte';
	import ChartSwitcher from './ChartSwitcher.svelte';
	import Helper from './Helper.svelte';
	import HelperFace from './HelperFace.svelte';
	import MandalaGrid from './MandalaGrid.svelte';
	import ProgressRing from './ProgressRing.svelte';
	import CalendarScope from './CalendarScope.svelte';
	import type { CommandItem } from './CommandPalette.svelte';
	import { Lazy } from './lazy.svelte';
	import { linkIn, shelfOf } from '$lib/chart/tools';
	import Icon from './Icon.svelte';
	import { cn } from './ui/cn';
	import { fieldInk, iconButton } from './ui/styles';
	import Button from './ui/Button.svelte';
	import Dialog from './ui/Dialog.svelte';
	import IconButton from './ui/IconButton.svelte';
	import Dock from './ui/Dock.svelte';
	import DockTab from './ui/DockTab.svelte';
	import { slipOut } from './ui/motion';
	import { morph } from '$lib/chart/morph';
	import Eyebrow from './ui/Eyebrow.svelte';
	import Menu from './ui/Menu.svelte';
	import MenuDivider from './ui/MenuDivider.svelte';
	import MenuItem from './ui/MenuItem.svelte';
	import SegmentedControl from './ui/SegmentedControl.svelte';

	const themes = [
		{ value: 'system', label: 'Auto', icon: 'monitor' as const },
		{ value: 'light', label: 'Light', icon: 'sun' as const },
		{ value: 'dark', label: 'Dark', icon: 'moon' as const }
	];


	const scales = [
		{ value: 'fit', label: 'Fit', icon: 'minimize' as const, title: 'Fit entire chart on screen without scrolling' },
		{ value: 'large', label: 'Large', icon: 'maximize' as const, title: 'Enlarge chart for maximum text readability' }
	];

	let isDraggingFile = $state(false);
	let dragCounter = 0;
	let isMobile = $state(
		typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches
	);
	let searchInputElement: HTMLInputElement | null = $state(null);
	let presetOpen = $state(false);
	let guideOpen = $state(false);
	let importOpen = $state(false);
	let exportOpen = $state(false);
	let shareOpen = $state(false);
	let incomingShare = $state<ChartData | null>(null);
	let syncOpen = $state(false);
	let syncJoining = $state<string | null>(null);
	let sharesOpen = $state(false);
	let paletteOpen = $state(false);
	let moreOpen = $state(false);
	let paletteQuery = $state('');
	let shortcutsOpen = $state(false);
	let modKey = $state('Ctrl');
	let updateReady = $state(false);

	const shownHits = $derived(chart.hits.slice(0, 10));
	const extraHits = $derived(Math.max(0, chart.hits.length - 10));

	const effectiveViewMode = $derived(
		isMobile && chart.viewMode === 'split' ? 'edit' : chart.viewMode
	);
	const offChart = $derived(effectiveViewMode === 'today' || effectiveViewMode === 'calendar' || effectiveViewMode === 'board');
	const showStartSheet = $derived(effectiveViewMode === 'view' && (!chart.dirty || chart.inStartSheet));
	const completedBlocks = $derived(countCompletedBlocks(chart.data));
	const hasUnfinishedBlocks = $derived(Boolean(chart.data.goal.trim()) && completedBlocks < 8);
	const hideHero = $derived(showStartSheet && chart.chartCount === 1);
	const layouts = $derived([
		{ value: 'view', label: 'View', title: 'The whole 9×9 chart (V)' },
		{ value: 'edit', label: 'Edit', title: 'One block at a time (E)' },
		...(isMobile ? [] : [{ value: 'split', label: 'Split', title: 'Chart and editor side by side (S)' }])
	]);
	const searching = $derived(chart.query.trim() !== '');

	$effect(() => {
		const chartId = chart.activeId;
		untrack(() => helper.follow(chartId));
	});

	async function openDemo(id: string): Promise<void> {
		const { DEMOS, demoSetup, isDemoId } = await import('$lib/chart/demos');
		if (!isDemoId(id)) return;
		const setup = demoSetup(id);
		const demo = DEMOS.find((entry) => entry.id === id);
		replaceState(location.pathname, page.state);
		for (const other of setup.others ?? []) chart.applyDraft(other, true);
		if (setup.data) chart.importChart(setup.data, `Demo ready: ${demo?.title ?? id}.`);
		if (setup.share) chart.adoptShare(setup.share);
		else if (!setup.data && chart.dirty) chart.newChart();
		chart.setViewMode(setup.view, false);
		for (let copy = 0; copy < (setup.copies ?? 0); copy++) chart.duplicateChart();
		if (setup.startSheet) chart.openStartSheet(setup.startSheet.borrowedPreset);
		if (setup.focus) chart.jumpToKey(setup.focus);
		const open = setup.open;
		if (!open) return;
		// After the chart switch has settled, so Bindu does not start over on the new chart's first page.
		setTimeout(() => {
			if ('reflection' in open) chart.reflecting = true;
			else if ('select' in open) chart.selecting = true;
			else if ('shares' in open) sharesOpen = true;
			else if ('agent' in open) void import('$lib/chart/webmcp').then(({ agentTools }) => agentTools(agentTarget).find((tool) => tool.name === open.agent.tool)?.execute(open.agent.input(chart.data)));
			else if (open.bindu === 'home') helper.show();
			else helper.show('write', open.bindu === 'write-fill' ? 'fill' : open.bindu === 'write-review' ? 'review' : 'new');
		}, 500);
	}

	onMount(() => {
		chart.load();
		const params = new URL(location.href).searchParams;
		const demo = params.get('demo');
		if (demo) requestAnimationFrame(() => void openDemo(demo));
		const signInCode = params.get('code');
		if (signInCode) {
			requestAnimationFrame(async () => {
				const { finishOpenRouterSignIn, openRouterSignInPending } = await import('$lib/chart/provider');
				if (!openRouterSignInPending()) return;
				replaceState(location.pathname, page.state);
				const result = await finishOpenRouterSignIn(signInCode);
				if (result.ok) {
					helper.connect({ provider: 'openrouter', key: result.key });
					chart.say('Connected OpenRouter');
				} else chart.say(result.reason);
				helper.show('write');
			});
		}
		const shared = linkIn([params.get('url'), params.get('text'), params.get('title')].filter(Boolean).join(' '));
		// After the router is up, which replaceState needs.
		if (shared) {
			requestAnimationFrame(() => {
				replaceState(location.pathname, page.state);
				chart.offerLink(shared);
			});
		}
		modKey = modifierLabel(isApplePlatform(navigator.userAgent));
		applyTheme(chart.theme);
		applyAccent(chart.accent);
		const themeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
		const handleThemeChange = (): void => chart.bumpTheme();
		themeMediaQuery.addEventListener('change', handleThemeChange);

		const mobileMediaQuery = window.matchMedia('(max-width: 900px)');
		isMobile = mobileMediaQuery.matches;
		const handleMobileChange = (event: MediaQueryListEvent): void => {
			isMobile = event.matches;
		};
		mobileMediaQuery.addEventListener('change', handleMobileChange);

		if (supportsDirectoryPicker()) void chart.restoreBackupHandle();

		if (typeof navigator.serviceWorker !== 'undefined') {
			navigator.serviceWorker.addEventListener('message', (event) => {
				const data = event.data as { type?: string } | null;
				if (data?.type === 'mandala-updated') updateReady = true;
			});
		}

		// Opening a share link loads the app with the chart in the hash. A pasted link
		// in the same tab only fires hashchange, so handle both.
		const handleShareHash = (): void => {
			if (!isShareHash(window.location.hash)) return;
			decodeChartShare(window.location.hash).then((data) => {
				if (!data) return;
				incomingShare = data;
				shareOpen = true;
				window.history.replaceState(null, '', window.location.pathname + window.location.search);
			});
		};
		handleShareHash();
		window.addEventListener('hashchange', handleShareHash);

		const handleSyncHash = (): void => {
			const match = /^#sync=(.+)$/.exec(window.location.hash);
			if (!match) return;
			window.history.replaceState(null, '', window.location.pathname + window.location.search);
			const key = normalizeSyncKey(decodeURIComponent(match[1]!));
			if (!key) {
				chart.say('That sync link is not complete. Copy it again from your other device.');
				return;
			}
			syncJoining = key;
			syncOpen = true;
		};
		handleSyncHash();
		window.addEventListener('hashchange', handleSyncHash);

		const agents = new AbortController();
		const nav = navigator as { modelContext?: unknown };
		const doc = document as { modelContext?: unknown };
		if (nav.modelContext || doc.modelContext) {
			void import('$lib/chart/webmcp').then(({ registerAgentTools }) => {
				if (!agents.signal.aborted) registerAgentTools(agentTarget, agents.signal);
			});
		}

		return () => {
			agents.abort();
			themeMediaQuery.removeEventListener('change', handleThemeChange);
			mobileMediaQuery.removeEventListener('change', handleMobileChange);
			window.removeEventListener('hashchange', handleShareHash);
			window.removeEventListener('hashchange', handleSyncHash);
		};
	});

	function persistHidden(): void {
		if (document.visibilityState === 'hidden') chart.saveNow();
	}

	function selectBlock(blockIndex: number, targetKey?: string): void {
		if (targetKey) {
			chart.jumpToKey(targetKey);
		} else {
			chart.select(blockIndex);
		}
		if (effectiveViewMode === 'edit') {
			requestAnimationFrame(() => {
				const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
				document.querySelector('.panel')?.scrollIntoView({
					block: isMobile ? 'start' : 'nearest',
					behavior: reduceMotion ? 'auto' : 'smooth'
				});
			});
		}
	}

	/**
	 * A search hit travels into the cell it names: the chip and the cell share a view transition name for
	 * the switch. The block is selected first, so the chart's ring is already on it in the before picture.
	 */
	function openHit(chip: HTMLElement, key: string): void {
		chart.select(blockOfKey(key));
		chip.style.viewTransitionName = 'travel';
		// The before picture is taken by now. The name moves to the cell, so the chip lets go of it.
		morph(() => {
			chip.style.viewTransitionName = '';
			selectBlock(blockOfKey(key), key);
			chart.setViewMode('edit');
		});
	}

	let sheetPillar = $state<number | null>(null);
	let sheetFocus = $state<number | null>(null);

	const Presets = new Lazy(() => import('./PresetPicker.svelte'));
	const Guide = new Lazy(() => import('./MethodGuide.svelte'));
	const Import = new Lazy(() => import('./ImportDialog.svelte'));
	const Export = new Lazy(() => import('./ExportDialog.svelte'));
	const Duplicate = new Lazy(() => import('./DuplicateChart.svelte'));
	const Share = new Lazy(() => import('./ShareDialog.svelte'));
	const Sync = new Lazy(() => import('./SyncDialog.svelte'));
	const SharedPages = new Lazy(() => import('./SharedPagesDialog.svelte'));
	const Palette = new Lazy(() => import('./CommandPalette.svelte'));
	const Shortcuts = new Lazy(() => import('./ShortcutsDialog.svelte'));
	const Reflection = new Lazy(() => import('./WeeklyReflection.svelte'));
	const IncomingLink = new Lazy(() => import('./ShelfSheet.svelte'));
	const AllShelves = new Lazy(() => import('./Shelves.svelte'));
	const LogTime = new Lazy(() => import('./LogTimeDialog.svelte'));
	const Block = new Lazy(() => import('./BlockSheet.svelte'));
	const Today = new Lazy(() => import('./TodayView.svelte'));
	const Calendar = new Lazy(() => import('./CalendarView.svelte'));
	const Board = new Lazy(() => import('./BoardView.svelte'));
	const Start = new Lazy(() => import('./CenterOut.svelte'));
	const Editor = new Lazy(() => import('./SidePanel.svelte'));
	const Slip = new Lazy(() => import('./TimerSlip.svelte'));

	const parts: [Lazy<unknown>, () => boolean, () => void][] = [
		[Presets, () => presetOpen, () => (presetOpen = false)],
		[Guide, () => guideOpen, () => (guideOpen = false)],
		[Import, () => importOpen, () => (importOpen = false)],
		[Export, () => exportOpen, () => (exportOpen = false)],
		[Duplicate, () => chart.duplicating, () => (chart.duplicating = false)],
		[Share, () => shareOpen, () => (shareOpen = false)],
		[Sync, () => syncOpen, () => (syncOpen = false)],
		[SharedPages, () => sharesOpen, () => (sharesOpen = false)],
		[Palette, () => paletteOpen, () => (paletteOpen = false)],
		[Shortcuts, () => shortcutsOpen, () => (shortcutsOpen = false)],
		[Reflection, () => chart.reflecting, () => (chart.reflecting = false)],
		[IncomingLink, () => chart.pendingLink !== null, () => (chart.pendingLink = null)],
		[AllShelves, () => chart.browsingShelves, () => (chart.browsingShelves = false)],
		[LogTime, () => chart.loggingTime !== null, () => (chart.loggingTime = null)],
		[Block, () => sheetPillar !== null, () => (sheetPillar = null)],
		[Today, () => effectiveViewMode === 'today', () => {}],
		[Calendar, () => effectiveViewMode === 'calendar', () => {}],
		[Board, () => effectiveViewMode === 'board', () => {}],
		[Start, () => showStartSheet, () => {}],
		[Editor, () => effectiveViewMode === 'edit' || effectiveViewMode === 'split', () => {}],
		[Slip, () => Boolean(chart.timer || chart.timerEnd), () => {}]
	];
	for (const [part, wanted, cancel] of parts) {
		$effect.pre(() => {
			if (!wanted()) return;
			part.load().catch(() => {
				cancel();
				chart.say('That did not load. Check your connection and try again.');
			});
		});
	}

	function openBlock(blockIndex: number, _key?: string, cellIndex?: number): void {
		if (blockIndex !== 4) {
			sheetFocus = cellIndex ?? null;
			sheetPillar = idx(blockIndex);
		} else if (cellIndex !== undefined && cellIndex !== 4) {
			sheetFocus = null;
			sheetPillar = idx(cellIndex);
		} else chart.jumpToKey('g');
	}

	async function keepBuilding(): Promise<void> {
		const { presetWithMostMatchingPillars } = await import('$lib/chart/start');
		morph(() => chart.openStartSheet(presetWithMostMatchingPillars(chart.data)));
	}

	function handleEditBlock(blockIndex: number, targetKey?: string): void {
		selectBlock(blockIndex, targetKey);
		chart.setViewMode('edit');
	}

	function handleWindowPaste(event: ClipboardEvent): void {
		if (fromOutside(event)) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest('input, textarea, [contenteditable], [data-helper], dialog')) return;
		const url = linkIn(event.clipboardData?.getData('text') ?? '');
		if (!url) return;
		event.preventDefault();
		chart.offerLink(url);
	}

	function handlePrintChart() {
		window.print();
	}

	function handleOpenExport(): void {
		exportOpen = true;
	}

	function handleOpenImport(): void {
		importOpen = true;
	}

	function handleApplyImport(data: ChartData): void {
		if (chart.importChart(data, 'Chart imported.')) {
			importOpen = false;
		}
	}

	function handleOpenPresets() {
		presetOpen = true;
	}

	function handleApplyPreset(preset: Preset): void {
		if (chart.applyPreset(preset)) presetOpen = false;
	}

	function handleWindowKeydown(event: KeyboardEvent): void {
		if (fromOutside(event)) return;
		const inDialog =
			(event.target instanceof Element && event.target.closest('dialog') !== null) ||
			document.querySelector('dialog[open]') !== null;
		if (inDialog) return;
		if (event.target instanceof Element && event.target.closest('[data-helper]')) return;

		const target = event.target instanceof HTMLElement ? event.target : null;
		const isTyping =
			target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement ||
			target instanceof HTMLSelectElement ||
			Boolean(target?.isContentEditable);
		// A letter with Ctrl, Cmd, or Alt belongs to the browser: Cmd+V has to reach the paste that opens a shelf.
		const plain = !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey;
		const onControl =
			target !== null &&
			target !== document.body &&
			target.closest('button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"]') !== null;

		if (event.key === 'Escape') {
			if (chart.query.trim()) {
				chart.setQuery('');
			} else if (chart.viewMode === 'edit') {
				chart.setViewMode('view');
			} else if (chart.sel !== 4) {
				chart.selectGoal();
			}
		} else if (plain && (event.key === 'v' || event.key === 'V')) {
			event.preventDefault();
			chart.setViewMode('view');
		} else if (plain && (event.key === 'e' || event.key === 'E')) {
			event.preventDefault();
			chart.setViewMode('edit');
		} else if (plain && !isMobile && (event.key === 's' || event.key === 'S')) {
			event.preventDefault();
			chart.setViewMode('split');
		} else if (plain && !onControl && event.key === 'Enter' && chart.viewMode === 'view') {
			event.preventDefault();
			chart.setViewMode('edit');
		} else if (event.altKey && event.key === 'ArrowRight') {
			event.preventDefault();
			chart.selectNextPillar();
		} else if (event.altKey && event.key === 'ArrowLeft') {
			event.preventDefault();
			chart.selectPreviousPillar();
		} else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			paletteOpen = true;
		} else if (plain && event.key === '?') {
			event.preventDefault();
			shortcutsOpen = true;
		} else if (plain && event.key === '/') {
			event.preventDefault();
			searchInputElement?.focus();
		} else if (plain && (event.key === 't' || event.key === 'T')) {
			event.preventDefault();
			chart.setViewMode('today');
		} else if (plain && (event.key === 'c' || event.key === 'C')) {
			event.preventDefault();
			chart.setViewMode('calendar');
		} else if (plain && (event.key === 'b' || event.key === 'B')) {
			event.preventDefault();
			chart.setViewMode('board');
		}
	}

	function turnOffBindu(): void {
		helper.setEnabled(false);
		chart.say('Turned off Bindu. More actions turns it back on.');
	}

	function turnOnBindu(): void {
		helper.setEnabled(true);
		chart.say('Turned on Bindu');
	}

	function turnOffAi(): void {
		helper.setAiEnabled(false);
		chart.say('Turned off the AI provider. Your key stays on this device until you disconnect it.');
	}

	const binduModes = [
		{ value: 'off', label: 'Off' },
		{ value: 'on', label: 'On' },
		{ value: 'ai', label: 'With AI' }
	];
	const binduMode = $derived(!helper.enabled ? 'off' : helper.aiEnabled ? 'ai' : 'on');

	function setBinduMode(mode: string): void {
		if (mode === 'off') {
			turnOffBindu();
			return;
		}
		if (!helper.enabled) turnOnBindu();
		if (mode === 'on' && helper.aiEnabled) turnOffAi();
		if (mode === 'ai' && !helper.aiEnabled) {
			// Consent is asked inside Bindu, so the menu gets out of its way.
			moreOpen = false;
			helper.offerAi();
		}
	}

	function isTheme(value: string): value is AppTheme {
		return value === 'system' || value === 'light' || value === 'dark';
	}

	function isScale(value: string): value is ViewScale {
		return value === 'fit' || value === 'large';
	}


	function importChartContent(content: string): boolean {
		const parsedChart = parseChart(content) ?? parseText(content);
		if (!parsedChart) {
			chart.say('Invalid chart file. Please choose a valid JSON or text chart.');
			return false;
		}
		return chart.importChart(parsedChart);
	}


	function handleDragEnter(event: DragEvent) {
		event.preventDefault();
		dragCounter++;
		if (event.dataTransfer?.types.includes('Files')) {
			isDraggingFile = true;
		}
	}

	function handleDragOver(event: DragEvent) {
		event.preventDefault();
	}

	function handleDragLeave(event: DragEvent) {
		event.preventDefault();
		dragCounter--;
		if (dragCounter <= 0) {
			dragCounter = 0;
			isDraggingFile = false;
		}
	}

	async function handleDrop(event: DragEvent) {
		event.preventDefault();
		dragCounter = 0;
		isDraggingFile = false;
		const file = event.dataTransfer?.files?.[0];
		if (!file) return;

		const isJson = file.name.endsWith('.json') || file.type === 'application/json';
		const isText = file.name.endsWith('.txt') || file.type === 'text/plain';

		if (!isJson && !isText) {
			chart.say('Please drop a valid .json or .txt file.');
			return;
		}

		try {
			const text = await file.text();
			importChartContent(text);
		} catch {
			chart.say('Failed to read the dropped file.');
		}
	}

	async function copyText() {
		const text = chart.exported();
		const fallback = () => {
			chart.exportFallback = text;
			chart.say('Copy was blocked here. The text is selected below, so you can copy it manually.');
			queueMicrotask(() => {
				const box = document.querySelector<HTMLTextAreaElement>('.export-box');
				box?.focus();
				box?.select();
			});
		};
		if (navigator.clipboard?.writeText) {
			try {
				await navigator.clipboard.writeText(text);
				chart.exportFallback = '';
				chart.say('Copied as text.');
			} catch {
				fallback();
			}
		} else fallback();
	}


	function handleBackupMenu(): void {
		if (chart.backupState === 'needs-permission') void chart.resumeBackups();
		else if (chart.backupState === 'off') void chart.enableBackups();
		else void chart.disableBackups();
	}

	function handleApplyShare(data: ChartData): void {
		if (chart.importChart(data, 'Shared chart added.')) {
			incomingShare = null;
			shareOpen = false;
		}
	}

	const syncBadge = $derived(
		!chart.sync.key ? undefined : chart.sync.status === 'offline' ? 'Offline' : chart.sync.status === 'limited' ? 'Paused' : chart.sync.status === 'error' || chart.sync.status === 'unavailable' ? 'Not syncing' : 'On'
	);

	const backupBadge = $derived(
		chart.backupLastAt
			? new Date(chart.backupLastAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
			: undefined
	);

	const shelvedCount = $derived(Object.values(chart.data.tools ?? {}).reduce((sum, list) => sum + list.length, 0));

	const paletteCommands = $derived.by((): CommandItem[] => {
		const items: CommandItem[] = [
			{ id: 'today', label: 'Go to Today', section: 'Actions', icon: 'sun', run: () => chart.setViewMode('today') },
			{ id: 'board', label: 'Go to Board', section: 'Actions', icon: 'board', run: () => chart.setViewMode('board') },
			{ id: 'calendar', label: 'Go to Calendar', section: 'Actions', icon: 'calendar', run: () => chart.setViewMode('calendar') },
			{ id: 'reflect', label: 'Reflect on this week', section: 'Actions', icon: 'calendar', run: () => (chart.reflecting = true) },
			{ id: 'chart', label: 'Go to Chart', section: 'Actions', icon: 'grid', run: () => chart.setViewMode('view') },
			{ id: 'shelves', label: 'See all shelves', section: 'Actions', icon: 'shelf', hint: shelvedCount ? `${shelvedCount} on the shelves` : undefined, run: () => (chart.browsingShelves = true) },
			{ id: 'edit', label: 'Go to Editor', section: 'Actions', icon: 'edit', run: () => chart.setViewMode('edit') }
		];
		if (!isMobile) {
			items.push({ id: 'split', label: 'Go to Split view', section: 'Actions', icon: 'columns', run: () => chart.setViewMode('split') });
		}
		items.push(
			{ id: 'new-chart', label: 'New chart', section: 'Actions', icon: 'file-text', run: () => chart.newChart() },
			{ id: 'duplicate', label: 'Duplicate chart', section: 'Actions', icon: 'copy', run: () => (chart.duplicating = true) },
			{ id: 'preset', label: 'Start from a preset', section: 'Actions', icon: 'list', run: () => (presetOpen = true) },
			{ id: 'guide', label: 'What is Mandala?', section: 'Actions', icon: 'book', run: () => (guideOpen = true) },
			{ id: 'export', label: 'Export chart', section: 'Actions', icon: 'download', run: () => (exportOpen = true) },
			{ id: 'import', label: 'Import chart', section: 'Actions', icon: 'upload', run: () => (importOpen = true) },
			{ id: 'print', label: 'Print chart', section: 'Actions', icon: 'printer', run: () => window.print() },
			{ id: 'sync', label: 'Sync devices', section: 'Actions', icon: 'devices', run: () => (syncOpen = true) },
			{ id: 'shares', label: 'Shared pages', section: 'Actions', icon: 'eye', run: () => (sharesOpen = true) },
			{
				id: 'shortcuts',
				label: 'Keyboard shortcuts',
				section: 'Actions',
				icon: 'keyboard',
				hint: '?',
				run: () => (shortcutsOpen = true)
			},
			...(helper.enabled
				? [
						{ id: 'helper', label: 'Open Bindu', section: 'Actions' as const, icon: 'bindu' as const, run: () => helper.show() },
						{ id: 'bindu-off', label: 'Turn off Bindu', section: 'Actions' as const, icon: 'bindu' as const, run: turnOffBindu },
						helper.aiEnabled
							? { id: 'ai-off', label: 'Turn off AI provider', section: 'Actions' as const, icon: 'key' as const, run: turnOffAi }
							: { id: 'ai-on', label: 'Turn on AI provider', section: 'Actions' as const, icon: 'key' as const, run: () => helper.offerAi() }
					]
				: [{ id: 'bindu-on', label: 'Turn on Bindu', section: 'Actions' as const, icon: 'bindu' as const, run: turnOnBindu }]),
			{ id: 'theme-light', label: 'Light theme', section: 'Actions', icon: 'sun', run: () => chart.setTheme('light') },
			{ id: 'theme-dark', label: 'Dark theme', section: 'Actions', icon: 'moon', run: () => chart.setTheme('dark') },
			{ id: 'theme-auto', label: 'Match system theme', section: 'Actions', icon: 'monitor', run: () => chart.setTheme('system') }
		);
		if (supportsDirectoryPicker()) {
			items.push({
				id: 'backup',
				label:
					chart.backupState === 'on'
						? 'Turn off backups'
						: chart.backupState === 'needs-permission'
							? 'Resume backups'
							: 'Keep a backup folder',
				section: 'Actions',
				icon: 'folder',
				run: handleBackupMenu
			});
		}
		for (const key of searchHits(chart.data, paletteQuery).slice(0, 6)) {
			items.push({
				id: `hit-${key}`,
				label: getByKey(chart.data, key).trim() || key,
				section: 'Your chart',
				icon: 'file-text',
				hint: labelOfKey(chart.data, key),
				run: () => {
					selectBlock(blockOfKey(key), key);
					chart.setViewMode('edit');
				}
			});
		}
		const needle = paletteQuery.trim().toLowerCase();
		if (needle) {
			for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
				const count = shelfOf(chart.data, pillarIndex).length;
				if (!count) continue;
				const name = chart.data.pillars[pillarIndex]?.trim() || `Pillar ${pillarIndex + 1}`;
				items.push({ id: `shelf-${pillarIndex}`, label: `Open the ${name} shelf`, section: 'Actions', icon: 'shelf', hint: `${count} on the shelf`, run: () => chart.openShelf(pillarIndex) });
			}
			const shelved = Array.from({ length: 8 }, (_, pillarIndex) => shelfOf(chart.data, pillarIndex).map((tool) => ({ pillarIndex, tool }))).flat();
			for (const { pillarIndex, tool } of shelved.filter(({ tool }) => tool.title.toLowerCase().includes(needle)).slice(0, 4)) {
				items.push({
					id: `tool-${tool.id}`,
					label: tool.title,
					section: 'Your chart',
					icon: 'shelf',
					hint: `${chart.data.pillars[pillarIndex]?.trim() || `Pillar ${pillarIndex + 1}`} shelf`,
					run: () => {
						window.open(tool.url, '_blank', 'noopener');
						chart.openTool(pillarIndex, tool.id);
					}
				});
			}
		}
		return items;
	});

	let stage = $state<HTMLElement | null>(null);

	function handleStageClick(event: MouseEvent): void {
		if (effectiveViewMode === 'edit' && event.target === stage) chart.setViewMode('view');
	}

	function handleGoHome(event: MouseEvent): void {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}
		if (chart.query) {
			chart.setQuery('');
		}
		if (chart.viewMode !== 'view') {
			chart.setViewMode('view');
		}
		chart.selectGoal();
		chart.clearFocusedKey();
		window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
	}
</script>

<svelte:window
	onpagehide={() => chart.saveNow()}
	ondragenter={handleDragEnter}
	ondragover={handleDragOver}
	ondragleave={handleDragLeave}
	ondrop={handleDrop}
	onkeydown={handleWindowKeydown}
	onpaste={handleWindowPaste}
	onclick={handleStageClick}
/>
<svelte:document onvisibilitychange={persistHidden} />

<!-- A timer rides on the dock, and the page makes room for it: the slip is about 68px, plus the dock's 10px gap. -->
<div
	class={cn(
		'page-gutter mx-auto max-w-295 pb-[calc(128px+env(safe-area-inset-bottom,0px))] max-[900px]:pb-[calc(92px+env(safe-area-inset-bottom,0px))] print:!m-0 print:!w-full print:!max-w-full print:!p-0',
		(chart.timer || chart.timerEnd) && 'pb-[calc(206px+env(safe-area-inset-bottom,0px))] max-[900px]:pb-[calc(170px+env(safe-area-inset-bottom,0px))]'
	)}
>
	<header class="relative z-30 print:hidden">
		<div class="flex items-center gap-x-4 gap-y-3 max-[900px]:flex-wrap max-[900px]:gap-x-2 max-[900px]:gap-y-2.5">
			<Wordmark class="max-[900px]:flex-auto" onclick={handleGoHome} />

			{#if !showStartSheet}
			<div class="relative ms-auto w-full max-w-[340px] flex-[0_1_340px] max-[900px]:hidden">
				<span class="pointer-events-none absolute start-[15px] top-1/2 flex -translate-y-1/2 text-muted" aria-hidden="true">
					<Icon name="search" size={16} />
				</span>
				<input
					bind:this={searchInputElement}
					class={cn(fieldInk, 'peer ps-[42px] pe-10 [&::-webkit-search-cancel-button]:hidden')}
					type="search"
					placeholder="Search your chart"
					aria-label="Search the chart"
					autocomplete="off"
					spellcheck="false"
					value={chart.query}
					oninput={(event) => chart.setQuery(event.currentTarget.value)}
				/>
					{#if searching}
						<button
							type="button"
							class="absolute end-[9px] top-1/2 flex size-[26px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-0 p-0 text-text bg-sunken-hover after:absolute after:-inset-2.5 after:content-[''] focus-visible:bg-ink focus-visible:text-on-ink focus-visible:outline-none"
							aria-label="Clear search"
							onclick={() => chart.setQuery('')}
						>
							<Icon name="close" size={12} strokeWidth={2.2} />
						</button>
					{:else}
						<kbd class="pointer-events-none absolute end-3 top-1/2 min-w-[22px] -translate-y-1/2 rounded-md bg-surface px-1.5 py-px text-center font-sans text-[0.72rem] font-semibold text-muted shadow-card peer-focus:hidden max-[900px]:hidden" aria-hidden="true">/</kbd>
					{/if}
				</div>
			{/if}

			{#if !showStartSheet && helper.enabled}
				<button
					type="button"
					data-bindu-launcher
					class={cn(iconButton(), 'hidden max-[900px]:inline-flex')}
					aria-label={helper.open ? 'Close Bindu' : 'Open Bindu'}
					aria-expanded={helper.open}
					title="Bindu"
					onclick={() => (helper.open ? helper.hide() : helper.show())}
				>
					<HelperFace mood={helper.mood} size={32} />
				</button>
				<IconButton
					icon="search"
					label="Search your chart and commands"
					class="hidden max-[900px]:flex"
					aria-keyshortcuts="Control+K Meta+K"
					onclick={() => (paletteOpen = true)}
				/>
			{/if}

			<Menu label="More actions" class={showStartSheet ? 'ms-auto' : undefined} bind:open={moreOpen}>
				<div class="flex gap-px">
					<MenuItem icon="download" class="flex-1" onclick={handleOpenExport}>Export</MenuItem>
					<MenuItem icon="upload" class="flex-1" onclick={handleOpenImport}>Import</MenuItem>
				</div>
				<MenuItem icon="printer" shortcut="{modKey}+P" onclick={handlePrintChart}>Print chart</MenuItem>
				{#if supportsDirectoryPicker()}
					{#if chart.backupState === 'on'}
						<MenuItem icon="folder" badge={backupBadge} onclick={handleBackupMenu}>Turn off backups</MenuItem>
					{:else}
						<MenuItem icon="folder" onclick={handleBackupMenu}>
							{chart.backupState === 'needs-permission' ? 'Resume backups' : 'Keep a backup folder'}
						</MenuItem>
					{/if}
				{/if}
				<MenuItem icon="devices" badge={syncBadge} onclick={() => (syncOpen = true)}>Sync devices</MenuItem>
				{#if chart.shares.length}
					<MenuItem icon="eye" count={chart.shares.length} onclick={() => (sharesOpen = true)}>Shared pages</MenuItem>
				{/if}
				{#if shelvedCount}
					<MenuItem icon="shelf" count={shelvedCount} onclick={() => (chart.browsingShelves = true)}>See all shelves</MenuItem>
				{/if}
				<MenuItem icon="keyboard" shortcut="?" class="coarse:hidden" onclick={() => (shortcutsOpen = true)}>Keyboard shortcuts</MenuItem>
				<MenuDivider />
				<div class="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 px-3 py-1.5 text-[0.9rem]">
					<span class="text-muted">Theme</span>
					<SegmentedControl
						label="Color theme"
						size="sm"
						class="grid w-full grid-cols-3 [&>button]:justify-center"
						options={themes}
						value={chart.theme}
						onchange={(value) => {
							if (isTheme(value)) chart.setTheme(value);
						}}
					/>
					<span class="text-muted">Accent</span>
					<div class="flex justify-between px-[3px] coarse:col-span-2" role="group" aria-label="Accent color">
						{#each ACCENTS as item (item.id)}
							<button
								type="button"
								class="relative size-7 shrink-0 cursor-pointer appearance-none rounded-full border-0 p-0 after:absolute after:-inset-[3px] coarse:after:-inset-1 after:content-[''] motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:ease-ui active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--text)] coarse:size-9"
								style:background={item.id === 'ink' ? 'var(--ink)' : `var(--swatch-${item.id})`}
								aria-pressed={chart.accent === item.id}
								aria-label={item.label}
								title={item.title}
								onclick={() => chart.setAccent(item.id)}
							></button>
						{/each}
					</div>
					<span class="text-muted">Bindu</span>
					<SegmentedControl label="Bindu" size="sm" class="grid w-full grid-cols-3 [&>button]:justify-center" options={binduModes} value={binduMode} onchange={setBinduMode} />
				</div>
			</Menu>
		</div>

		{#if !hideHero}
		<div class="mt-8 mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-12 gap-y-5 max-[900px]:mt-5 max-[900px]:mb-4 max-[900px]:grid-cols-1">
			<div class="min-w-0">
				{#if effectiveViewMode === 'calendar'}
					<CalendarScope />
				{:else}
					<Eyebrow class="mb-2">Your chart</Eyebrow>
					<ChartSwitcher />
				{/if}
				{#if !offChart}
					<div class="mt-3.5 flex flex-wrap items-center gap-2 max-[900px]:mt-3">
						<SegmentedControl
							tabs
							label="Look at the chart"
							options={layouts}
							value={effectiveViewMode}
							onchange={(value) => chart.setViewMode(value as ChartLayout)}
						/>
						{#if isMobile && !showStartSheet}
							<div class="order-last ms-auto flex items-center gap-0.5">
								<ProgressRing size={40} />
								<IconButton icon="info" label="How the method works" class="-me-2 text-muted hover:text-text" aria-haspopup="dialog" onclick={() => (guideOpen = true)} />
							</div>
						{/if}
						{#if !chart.dirty && effectiveViewMode !== 'view'}
							<div class="flex flex-wrap items-center gap-2" out:slipOut>
								<Button icon="list" onclick={handleOpenPresets}>Start from a preset</Button>
								{#if helper.enabled}
									<Button variant="soft" icon="sparkles" onclick={() => helper.show('write', 'new')}>Start a chart</Button>
								{/if}
							</div>
						{/if}
					</div>
				{/if}
			</div>

			{#if !offChart && !showStartSheet && !isMobile}
			<div class="flex items-center gap-5 rounded-[28px] bg-surface py-3.5 ps-3.5 pe-6 shadow-card">
				<ProgressRing size={76} />
				<dl class="m-0 grid min-w-[132px] gap-[3px]">
					<div class="flex items-baseline justify-between gap-[18px] text-[0.86rem]">
						<dt class="text-muted">Goal</dt>
						<dd class="m-0 font-[620] tabular-nums {chart.milestones.goalSet ? 'text-success' : ''}">{chart.milestones.goalSet ? 'Set' : 'Not yet'}</dd>
					</div>
					<div class="flex items-baseline justify-between gap-[18px] text-[0.86rem]">
						<dt class="text-muted">Pillars</dt>
						<dd class="m-0 font-[620] tabular-nums {chart.milestones.pillarsCount === 8 ? 'text-success' : ''}">
							{chart.milestones.pillarsCount}<span class="font-medium {chart.milestones.pillarsCount === 8 ? 'text-success' : 'text-muted'}">/8</span>
						</dd>
					</div>
					<div class="flex items-baseline justify-between gap-[18px] text-[0.86rem]">
						<dt class="text-muted">Actions</dt>
						<dd class="m-0 font-[620] tabular-nums {chart.milestones.actionsCount === 64 ? 'text-success' : ''}">
							{chart.milestones.actionsCount}<span class="font-medium {chart.milestones.actionsCount === 64 ? 'text-success' : 'text-muted'}">/64</span>
						</dd>
					</div>
				</dl>
				<IconButton icon="info" label="How the method works" class="-me-3.5 size-9 self-start text-muted hover:text-text" aria-haspopup="dialog" onclick={() => (guideOpen = true)} />
			</div>
			{/if}
		</div>
		{/if}

		{#if Presets.current}<Presets.current bind:open={presetOpen} onapply={handleApplyPreset} />{/if}
		{#if Guide.current}<Guide.current bind:open={guideOpen} />{/if}
		{#if Import.current}<Import.current bind:open={importOpen} onapply={handleApplyImport} />{/if}
		{#if Export.current}<Export.current bind:open={exportOpen} oncopytext={copyText} />{/if}
		{#if Duplicate.current}<Duplicate.current bind:open={chart.duplicating} />{/if}
		{#if Share.current}<Share.current bind:open={shareOpen} data={incomingShare} onapply={handleApplyShare} />{/if}
		{#if Sync.current}<Sync.current bind:open={syncOpen} bind:joining={syncJoining} />{/if}
		{#if SharedPages.current}<SharedPages.current bind:open={sharesOpen} />{/if}
		{#if Palette.current}<Palette.current bind:open={paletteOpen} bind:query={paletteQuery} commands={paletteCommands} />{/if}
		{#if Shortcuts.current}<Shortcuts.current bind:open={shortcutsOpen} mod={modKey} desktop={!isMobile} />{/if}
		{#if Reflection.current}<Reflection.current bind:open={chart.reflecting} />{/if}
		{#if IncomingLink.current}<IncomingLink.current />{/if}
		{#if AllShelves.current}<AllShelves.current />{/if}
		{#if LogTime.current}<LogTime.current />{/if}
	</header>

	{#if effectiveViewMode !== 'board'}
		<div class={cn('flex max-w-[900px] flex-wrap gap-1.5 print:hidden', searching && 'mb-5')} aria-live="polite">
			{#if searching && !shownHits.length}
				<div class="px-0.5 py-1.5 text-[0.86rem] text-muted">No matches.</div>
			{/if}
			{#each shownHits as key (key)}
				<button
					type="button"
					class="max-w-full min-h-[34px] cursor-pointer truncate rounded-full border-0 px-3.5 text-start font-sans text-[0.86rem] text-text shadow-card bg-surface hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink coarse:min-h-11"
					onclick={(event) => openHit(event.currentTarget, key)}
				>
					<b class="me-1.5 font-[620]">{labelOfKey(chart.data, key)}</b>
					{getByKey(chart.data, key).trim()}
				</button>
			{/each}
			{#if extraHits}
				<div class="px-0.5 py-1.5 text-[0.86rem] text-muted">+{extraHits} more</div>
			{/if}
		</div>
	{/if}

	{#if effectiveViewMode === 'view' && !showStartSheet && (hasUnfinishedBlocks || !isMobile)}
		<div class="chart-frame mx-auto mb-3.5 flex w-full items-center justify-between gap-3 print:hidden max-[900px]:mb-2.5">
			{#if hasUnfinishedBlocks}
				<div class="flex min-w-0 items-center gap-2.5">
					<Button size="sm" variant="soft" onclick={keepBuilding}>Keep building</Button>
					<span class="text-[0.84rem] text-muted tabular-nums">{completedBlocks} of 8 blocks written</span>
				</div>
			{:else}
				<span class="text-[0.84rem] text-muted">Double-click a cell to edit its block</span>
			{/if}
			{#if !isMobile}
				<SegmentedControl
					label="Chart scale"
					size="sm"
					options={scales}
					value={chart.viewScale}
					onchange={(value) => {
						if (isScale(value)) chart.setViewScale(value);
					}}
				/>
			{/if}
		</div>
	{/if}

	<main
		bind:this={stage}
		class={cn(
			'flex w-full flex-wrap items-start gap-7 [view-transition-name:stage] print:!m-0 print:!block print:!gap-0 max-[900px]:block',
			(effectiveViewMode === 'view' || effectiveViewMode === 'edit' || offChart) && 'flex-col items-center'
		)}
	>
		<div class="print-sheet contents">
			<header class="print-mast hidden">
				<div class="min-w-0">
					<p class="print-kicker">Mandala</p>
					<h1 class="print-title">{chart.data.goal.trim() || 'Untitled'}</h1>
				</div>
				<p class="print-meta">
					{chart.milestones.pillarsCount} of 8 pillars · {chart.milestones.actionsCount} of 64 actions
				</p>
			</header>
			<div
				class={cn(
					'chart min-w-0 @container',
					(effectiveViewMode === 'edit' || offChart) && 'hidden',
					effectiveViewMode === 'view' && 'chart-frame mx-auto w-full flex-none',
					effectiveViewMode === 'split' && 'max-w-[660px] flex-[1_1_520px]'
				)}
			>
				{#if showStartSheet}
					{#if Start.current}
						{#key chart.activeId}
							<Start.current
								showGuideLink={hideHero}
								class={hideHero ? 'mt-8 max-[900px]:mt-5' : undefined}
								onopenguide={() => (guideOpen = true)}
								ondraftinchat={helper.enabled ? () => helper.show('write', 'new') : undefined}
							/>
						{/key}
					{/if}
				{:else if effectiveViewMode === 'view'}
					<MandalaGrid mode="view" onSelect={isMobile ? openBlock : selectBlock} onEdit={handleEditBlock} />
					{#if Block.current}<Block.current bind:pillar={sheetPillar} focus={sheetFocus} />{/if}
				{:else}
					<MandalaGrid mode={effectiveViewMode === 'split' ? 'split' : 'view'} onSelect={selectBlock} onEdit={handleEditBlock} />
				{/if}
			</div>
		</div>
		{#if effectiveViewMode === 'edit' || effectiveViewMode === 'split'}
			<div
				class={cn(
					'side @container print:hidden max-[900px]:w-full max-[900px]:max-w-none max-[900px]:min-w-0',
					effectiveViewMode === 'edit' && 'mx-auto w-full max-w-[700px] flex-none',
					effectiveViewMode === 'split' && 'min-w-[320px] max-w-[520px] flex-[1_1_380px]'
				)}
			>
				{#key chart.activeId}
					{#if Editor.current}<Editor.current alone={effectiveViewMode === 'edit'} />{/if}
				{/key}
				<textarea
					class={cn(
						'mt-3.5 hidden min-h-40 w-full rounded-[20px] border-0 bg-surface p-3.5 font-sans text-[0.85rem] text-text shadow-card',
						chart.exportFallback && 'block'
					)}
					readonly
					aria-label="Chart as text"
					value={chart.exportFallback}
				></textarea>
			</div>
		{/if}
		{#if effectiveViewMode === 'today'}
			<!-- Picks live in the view until "Start my day". Remount per chart, and per day, so they don't follow the switch. -->
			{#key `${chart.activeId}:${chart.today}`}
				{#if Today.current}<Today.current />{/if}
			{/key}
		{/if}
		{#if effectiveViewMode === 'calendar'}
			{#key chart.today}
				{#if Calendar.current}<Calendar.current />{/if}
			{/key}
		{/if}
		{#if effectiveViewMode === 'board'}
			{#key `${chart.activeId}:${chart.today}`}
				{#if Board.current}<Board.current narrow={isMobile} />{/if}
			{/key}
		{/if}
	</main>

	{#if updateReady}
		<div class="fixed inset-x-0 bottom-[calc(max(18px,env(safe-area-inset-bottom,18px))+74px)] z-40 flex justify-center px-4 print:hidden">
			<div class="pointer-events-auto flex items-center gap-3 rounded-full bg-ink py-2 ps-5 pe-2 text-[0.86rem] font-medium text-on-ink shadow-float" role="status">
				<span>Mandala was updated.</span>
				<button
					type="button"
					class="shadow-press inline-flex min-h-[34px] cursor-pointer appearance-none items-center rounded-full border-0 px-3.5 font-sans text-[0.82rem] font-[560] text-ink bg-on-ink hover:bg-[color-mix(in_oklch,var(--ink)_14%,var(--on-ink))] motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:ease-ui active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ink coarse:min-h-11"
					onclick={() => location.reload()}
				>
					Refresh
				</button>
				<button
					type="button"
					class="inline-flex size-[34px] cursor-pointer appearance-none items-center justify-center rounded-full border-0 p-0 text-on-ink hover:bg-[color-mix(in_oklch,var(--on-ink)_14%,transparent)] motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:ease-ui active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ink coarse:size-11"
					aria-label="Dismiss update notice"
					onclick={() => (updateReady = false)}
				>
					<Icon name="close" size={13} />
				</button>
			</div>
		</div>
	{/if}

	{#if helper.enabled}
		<Helper {helper} hideLauncher={showStartSheet} />
	{/if}

	<Dock label="Layout view mode" hideTabs={showStartSheet}>
		{#snippet above()}
			{#if Slip.current}<Slip.current />{/if}
		{/snippet}
		<DockTab
			icon="sun"
			selected={effectiveViewMode === 'today'}
			title="Today's focus (T)"
			onclick={() => chart.setViewMode('today')}
		>
			Today
		</DockTab>
		<DockTab
			icon="board"
			selected={effectiveViewMode === 'board'}
			title="Open, to do, doing, done (B)"
			onclick={() => chart.setViewMode('board')}
		>
			Board
		</DockTab>
		<DockTab
			icon="calendar"
			selected={effectiveViewMode === 'calendar'}
			title="What was finished, day by day (C)"
			onclick={() => chart.setViewMode('calendar')}
		>
			Calendar
		</DockTab>
		<DockTab
			icon="grid"
			selected={!offChart}
			title="Your chart: view, edit, or split (V, E, S)"
			onclick={() => {
				chart.setViewMode(chart.chartLayout);
				if (isMobile && chart.chartLayout === 'view') window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
			}}
		>
			Chart
		</DockTab>
	</Dock>

	{#if isDraggingFile}
		<div class="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center bg-[oklch(0.2_0.02_60/0.4)] backdrop-blur-[4px] print:hidden" aria-hidden="true">
			<div class="rounded-[28px] border-2 border-dashed border-ink bg-surface px-12 py-8 text-center font-serif text-[1.2rem] font-medium text-text shadow-float">Drop your Mandala JSON file here to import</div>
		</div>
	{/if}
</div>
