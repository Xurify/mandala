<script lang="ts">
	import { chart } from '$lib/chart/chart.svelte';
	import { formatAgo } from '$lib/chart/library';
	import Button from './ui/Button.svelte';
	import Dialog from './ui/Dialog.svelte';
	import Eyebrow from './ui/Eyebrow.svelte';
	import Notice from './ui/Notice.svelte';
	import SegmentedControl from './ui/SegmentedControl.svelte';
	import { textField } from './ui/styles';

	type Props = {
		open?: boolean;
	};

	let { open = $bindable(false) }: Props = $props();

	let mode = $state<'signin' | 'signup'>('signin');
	let name = $state('');
	let email = $state('');
	let password = $state('');
	let error = $state('');
	let clock = $state(Date.now());

	const modeOptions = [
		{ value: 'signin', label: 'Sign in' },
		{ value: 'signup', label: 'Create account' }
	];

	$effect(() => {
		if (!open) return;
		error = '';
		clock = Date.now();
		void chart.sync.refreshProviders();
		const timer = setInterval(() => (clock = Date.now()), 20_000);
		return () => clearInterval(timer);
	});

	const statusLine = $derived.by(() => {
		const status = chart.sync.status;
		if (status === 'syncing') return 'Syncing…';
		if (status === 'offline') return 'Offline — changes stay on this device and sync when you reconnect.';
		if (status === 'error' || status === 'unavailable') return chart.sync.problem || 'Could not reach Convex right now.';
		if (chart.sync.lastAt) return `Synced · ${formatAgo(chart.sync.lastAt, clock)}`;
		return 'Connected';
	});

	const problem = $derived(chart.sync.status === 'error' || chart.sync.status === 'unavailable');

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		error = '';
		if (!email.trim() || !password) {
			error = 'Enter your email and password.';
			return;
		}
		if (mode === 'signup' && password.length < 8) {
			error = 'Use at least 8 characters for your password.';
			return;
		}
		const failure =
			mode === 'signin'
				? await chart.sync.signInEmail(email, password)
				: await chart.sync.signUpEmail(name, email, password);
		if (failure) {
			error = failure;
			return;
		}
		password = '';
		chart.say(mode === 'signin' ? 'Signed in. Syncing your charts.' : 'Account created. Syncing your charts.');
	}

	async function social(provider: 'google' | 'github'): Promise<void> {
		error = '';
		const failure = await chart.sync.signInSocial(provider);
		if (failure) error = failure;
	}

	async function signOut(): Promise<void> {
		await chart.sync.signOut();
		chart.say('Signed out. Your charts stay on this device.');
	}
</script>

<Dialog
	bind:open
	title={chart.sync.user ? 'Account & sync' : 'Sign in to sync'}
	description={chart.sync.user
		? 'Your charts sync across your devices in real time through Convex.'
		: 'Your charts stay on this device either way. Sign in to keep them in sync across devices.'}
	size="sm"
>
	{#if !chart.sync.configured}
		<div class="flex flex-col gap-3">
			<Notice>
				Cloud sync is ready for Convex, but <code>PUBLIC_CONVEX_URL</code> is not set yet.
			</Notice>
			<p class="m-0 text-[0.86rem] leading-relaxed text-pretty text-muted">
				Run <code>bunx convex dev</code> to connect this repo to your Convex team, then set
				<code>BETTER_AUTH_SECRET</code> and <code>SITE_URL</code> on your deployment. Everything works offline in this browser in the meantime.
			</p>
		</div>
	{:else if chart.sync.user}
		<div class="flex flex-col gap-4">
			<div class="flex flex-col gap-1 rounded-[20px] bg-bg px-4 py-3.5 shadow-card">
				<Eyebrow>Signed in as</Eyebrow>
				<p class="m-0 text-[1rem] font-[620] text-text">{chart.sync.user.name}</p>
				<p class="m-0 text-[0.86rem] text-muted">{chart.sync.user.email}</p>
			</div>

			<div class="flex items-center justify-between gap-3 px-1">
				<p class="m-0 text-[0.86rem] {problem ? 'text-danger' : 'text-muted'}" role="status">
					{statusLine}
				</p>
				<Button size="sm" variant="soft" icon="refresh" disabled={chart.sync.status === 'syncing'} onclick={() => void chart.sync.now()}>
					Sync now
				</Button>
			</div>
		</div>
	{:else}
		<div class="flex flex-col gap-4">
			<SegmentedControl
				tabs
				label="Account action"
				class="grid w-full grid-cols-2 [&>button]:justify-center"
				options={modeOptions}
				value={mode}
				onchange={(value) => {
					mode = value === 'signup' ? 'signup' : 'signin';
					error = '';
				}}
			/>

			{#if chart.sync.providers.google || chart.sync.providers.github}
				<div class="flex flex-col gap-2">
					{#if chart.sync.providers.google}
						<Button variant="soft" class="w-full justify-center" disabled={chart.sync.busy} onclick={() => void social('google')}>
							Continue with Google
						</Button>
					{/if}
					{#if chart.sync.providers.github}
						<Button variant="soft" class="w-full justify-center" disabled={chart.sync.busy} onclick={() => void social('github')}>
							Continue with GitHub
						</Button>
					{/if}
				</div>
				<div class="flex items-center gap-3 text-[0.74rem] font-semibold tracking-[0.1em] text-muted uppercase">
					<span class="h-px flex-1 bg-line"></span>
					<span>or email</span>
					<span class="h-px flex-1 bg-line"></span>
				</div>
			{/if}

			<form id="account-auth-form" class="flex flex-col gap-3" onsubmit={submit}>
				{#if mode === 'signup'}
					<label class="flex flex-col gap-1">
						<span class="text-[0.8rem] font-medium text-muted">Name</span>
						<input
							type="text"
							class={textField}
							placeholder="Your name"
							autocomplete="name"
							bind:value={name}
						/>
					</label>
				{/if}
				<label class="flex flex-col gap-1">
					<span class="text-[0.8rem] font-medium text-muted">Email</span>
					<input
						type="email"
						class={textField}
						placeholder="you@example.com"
						autocomplete="email"
						required
						bind:value={email}
					/>
				</label>
				<label class="flex flex-col gap-1">
					<span class="text-[0.8rem] font-medium text-muted">Password</span>
					<input
						type="password"
						class={textField}
						placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
						autocomplete={mode === 'signup' ? 'new-password' : 'current-password'}
						required
						bind:value={password}
					/>
				</label>
				{#if error}
					<p class="m-0 text-[0.84rem] text-danger" role="alert">{error}</p>
				{/if}
			</form>
		</div>
	{/if}

	{#snippet footer()}
		{#if chart.sync.user}
			<Button variant="danger" disabled={chart.sync.busy} onclick={() => void signOut()}>Sign out</Button>
			<Button variant="soft" onclick={() => (open = false)}>Done</Button>
		{:else if chart.sync.configured}
			<Button variant="ghost" onclick={() => (open = false)}>Cancel</Button>
			<Button type="submit" form="account-auth-form" disabled={chart.sync.busy}>
				{mode === 'signin' ? 'Sign in' : 'Create account'}
			</Button>
		{:else}
			<Button variant="soft" onclick={() => (open = false)}>Close</Button>
		{/if}
	{/snippet}
</Dialog>
