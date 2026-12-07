import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import type { Browser, BrowserContext, ConsoleMessage, Page } from 'playwright';
import { DEMOS } from '../src/lib/chart/demos.ts';

const ROOT = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};

const OUT = resolve(ROOT, option('out') ?? '.verify-ui');
const PORT = Number(option('port') ?? 4317);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CONCURRENCY = Number(option('jobs') ?? 4);
const NOW = new Date('2026-11-18T10:00:00');

type Variant = { name: string; width: number; height: number; mobile: boolean; dark: boolean; reduced: boolean };
const VARIANTS: Variant[] = [
	{ name: 'desktop-light', width: 1440, height: 900, mobile: false, dark: false, reduced: false },
	{ name: 'desktop-dark', width: 1440, height: 900, mobile: false, dark: true, reduced: false },
	{ name: 'mobile-light', width: 390, height: 844, mobile: true, dark: false, reduced: false },
	{ name: 'mobile-dark', width: 390, height: 844, mobile: true, dark: true, reduced: false },
	{ name: 'desktop-light-reduced', width: 1440, height: 900, mobile: false, dark: false, reduced: true },
	{ name: 'mobile-light-reduced', width: 390, height: 844, mobile: true, dark: false, reduced: true }
];

const ALL_PAGES = ['/', ...DEMOS.map((demo) => demo.id)];
const pages = option('pages')?.split(',').map((page) => (page === 'home' ? '/' : page)) ?? ALL_PAGES;
const variants = option('variants') ? VARIANTS.filter((variant) => option('variants')!.split(',').includes(variant.name)) : VARIANTS;
const urlOf = (page: string) => (page === '/' ? `${ORIGIN}/` : `${ORIGIN}/?demo=${page}`);
const slug = (page: string) => (page === '/' ? 'home' : page);

function loadPlaywright(): typeof import('playwright') {
	const require = createRequire(import.meta.url);
	const candidates = [
		join(ROOT, 'node_modules/playwright'),
		process.env.PLAYWRIGHT_MODULE,
		'C:/Users/Stream/.agents/scripts/node_modules/playwright'
	].filter((path): path is string => !!path);
	for (const path of candidates) {
		try {
			return require(path);
		} catch {
			continue;
		}
	}
	throw new Error(`Playwright was not found. Set PLAYWRIGHT_MODULE to its folder. Tried:\n  ${candidates.join('\n  ')}`);
}

function findChromium(): string | undefined {
	const root = join(process.env.USERPROFILE ?? process.env.HOME ?? '', 'AppData/Local/ms-playwright');
	if (!existsSync(root)) return undefined;
	const dirs = readdirSync(root)
		.filter((dir) => /^chromium-\d+$/.test(dir))
		.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
	for (const dir of dirs) {
		for (const exe of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux/chrome', 'chrome-linux64/chrome']) {
			if (existsSync(join(root, dir, exe))) return join(root, dir, exe);
		}
	}
	return undefined;
}

async function startPreview(): Promise<() => void> {
	const child = spawn('bun', ['x', 'vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
		cwd: ROOT,
		stdio: ['ignore', 'pipe', 'pipe'],
		shell: process.platform === 'win32'
	});
	let log = '';
	await new Promise<void>((done, fail) => {
		const read = (chunk: Buffer) => {
			log += chunk.toString().replace(/\u001b\[[0-9;]*m/g, '');
			if (log.includes(`:${PORT}`)) done();
		};
		child.stdout.on('data', read);
		child.stderr.on('data', read);
		child.on('exit', (code) => fail(new Error(`vite preview exited (${code}):\n${log}`)));
	});
	return () => {
		if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
		else child.kill();
	};
}

type Finding = { variant: string; page: string; check: string; detail: string };

function inspect(mobile: boolean) {
	const findings: { check: string; detail: string }[] = [];
	const add = (check: string, detail: string) => findings.push({ check, detail });
	const describe = (el: Element) => {
		const name = el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
		const cls = (el.getAttribute('class') ?? '').split(/\s+/).slice(0, 3).join('.');
		return `<${el.tagName.toLowerCase()}${cls ? ` .${cls}` : ''}> "${name}"`;
	};

	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
	const rgba = (color: string): [number, number, number, number] => {
		ctx.clearRect(0, 0, 1, 1);
		ctx.fillStyle = '#000';
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
		return a ? [r! / (a / 255), g! / (a / 255), b! / (a / 255), a / 255] : [0, 0, 0, 0];
	};
	const over = (top: number[], bottom: number[]) => [0, 1, 2].map((i) => top[i]! * top[3]! + bottom[i]! * (1 - top[3]!)).concat(1);
	const luminance = (c: number[]) => {
		const [r, g, b] = c.slice(0, 3).map((v) => {
			const s = v / 255;
			return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
	};
	const ratio = (a: number[], b: number[]) => {
		const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
		return (hi! + 0.05) / (lo! + 0.05);
	};

	const visible = (el: Element) => {
		const rect = el.getBoundingClientRect();
		if (rect.width < 1 || rect.height < 1) return false;
		const style = getComputedStyle(el);
		if (style.visibility !== 'visible' || style.display === 'none') return false;
		return !el.closest('[inert], [aria-hidden="true"]');
	};

	if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) {
		const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && visible(el));
		add('overflow', `page is ${document.documentElement.scrollWidth}px wide in a ${document.documentElement.clientWidth}px window; ${wide.slice(0, 3).map(describe).join(', ')}`);
	}

	const modal = [...document.querySelectorAll('dialog[open]')].find((dialog) => (dialog as HTMLDialogElement).matches(':modal'));
	const scope = modal ?? document.body;
	const interactive = [
		...scope.querySelectorAll<HTMLElement>(
			'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="option"], [tabindex]:not([tabindex="-1"])'
		)
	].filter((el) => visible(el) && !(el as HTMLButtonElement).disabled);

	const fixedAncestor = (el: Element | null) => {
		for (let node = el; node; node = node.parentElement) if (getComputedStyle(node).position === 'fixed') return node;
		return null;
	};
	for (const el of interactive) {
		if (fixedAncestor(el)) continue;
		const rect = el.getBoundingClientRect();
		if (rect.top < 0 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth) continue;
		const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
		if (!hit || el.contains(hit) || hit.contains(el) || hit.closest('[role="status"], [role="alert"], [aria-live]')) continue;
		const cover = fixedAncestor(hit);
		if (cover && !cover.contains(el) && cover.getBoundingClientRect().height <= 160) add('dock-cover', `${describe(el)} sits under ${describe(hit.closest('[role], button, a, section, aside, div[class]') ?? hit)} at the end of the page`);
	}

	if (mobile) {
		const rects = interactive.map((el) => ({ el, rect: el.getBoundingClientRect() }));
		const nested = (a: Element, b: Element) => a.contains(b) || b.contains(a);
		for (const { el, rect } of rects) {
			if (rect.width >= 44 && rect.height >= 44) continue;
			const style = getComputedStyle(el);
			const inText = style.display === 'inline' && (el.parentElement?.textContent ?? '').trim().length > (el.textContent ?? '').trim().length;
			if (inText) continue;
			const cx = rect.left + rect.width / 2;
			const cy = rect.top + rect.height / 2;
			const crowded = rects.find(({ el: other, rect: o }) => {
				if (other === el || nested(other, el)) return false;
				const dx = Math.max(o.left - cx, 0, cx - o.right);
				const dy = Math.max(o.top - cy, 0, cy - o.bottom);
				return dx * dx + dy * dy < 22 * 22;
			});
			if (crowded) add('target-size', `${describe(el)} is ${Math.round(rect.width)}×${Math.round(rect.height)}px and crowds ${describe(crowded.el)}`);
		}
	}

	for (const el of interactive) {
		if (!(el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.tagName === 'A')) continue;
		if ((el.textContent ?? '').trim()) continue;
		if (el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby')) continue;
		add('icon-name', `${describe(el)} shows no text and has no aria-label`);
	}

	const host = document.createElement('div');
	host.style.cssText = 'position:fixed;left:-9999px;top:0';
	document.body.append(host);
	const shadow = host.attachShadow({ mode: 'open' });
	shadow.innerHTML = '<button>x</button><input>';
	const probeButton = getComputedStyle(shadow.querySelector('button')!);
	const probeInput = getComputedStyle(shadow.querySelector('input')!);
	const nativeButton = { bg: probeButton.backgroundColor, border: `${probeButton.borderTopStyle} ${probeButton.borderTopWidth}` };
	const nativeInput = { bg: probeInput.backgroundColor, border: `${probeInput.borderTopStyle} ${probeInput.borderTopWidth}` };
	host.remove();
	const textInputs = 'input:not([type]), input[type="text"], input[type="search"], input[type="url"], input[type="email"], input[type="password"], input[type="number"], input[type="date"], input[type="time"], textarea, select';
	for (const el of scope.querySelectorAll<HTMLElement>(`button, ${textInputs}`)) {
		if (!visible(el)) continue;
		const style = getComputedStyle(el);
		const border = `${style.borderTopStyle} ${style.borderTopWidth}`;
		const native = el.tagName === 'BUTTON' ? nativeButton : nativeInput;
		if (style.backgroundColor === native.bg && native.bg !== 'rgba(0, 0, 0, 0)') add('native-chrome', `${describe(el)} keeps the browser's ${el.tagName === 'BUTTON' ? 'button' : 'field'} background`);
		else if (border === native.border && (style.borderTopStyle === 'outset' || style.borderTopStyle === 'inset')) add('native-chrome', `${describe(el)} keeps the browser's ${style.borderTopStyle} border`);
	}

	const background = (el: Element): number[] | null => {
		const layers: number[][] = [];
		for (let node: Element | null = el; node; node = node.parentElement) {
			const style = getComputedStyle(node);
			if (style.backgroundImage !== 'none') return null;
			const color = rgba(style.backgroundColor);
			if (color[3] > 0) layers.push(color);
			if (color[3] >= 1) break;
		}
		let result = [255, 255, 255, 1];
		for (const layer of layers.reverse()) result = over(layer, result);
		return result;
	};
	const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
	const seen = new Set<Element>();
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const el = node.parentElement;
		if (!el || seen.has(el) || !(node.textContent ?? '').trim()) continue;
		seen.add(el);
		if (!visible(el) || el.closest('svg, [aria-disabled="true"], :disabled, script, style, noscript')) continue;
		const rect = el.getBoundingClientRect();
		if (rect.bottom < 0 || rect.top > innerHeight) continue;
		const style = getComputedStyle(el);
		let opacity = 1;
		for (let up: Element | null = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
		if (opacity === 0) continue;
		const bg = background(el);
		if (!bg) continue;
		const fg = rgba(style.color);
		fg[3] *= opacity;
		if (fg[3] === 0) continue;
		const size = parseFloat(style.fontSize);
		const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
		const need = large ? 3 : 4.5;
		const got = ratio(over(fg, bg), bg);
		if (got < need) add('contrast', `${describe(el)} is ${got.toFixed(2)}:1, needs ${need}:1 (${style.color} on ${bg.slice(0, 3).map(Math.round).join(',')})`);
	}

	return findings;
}

function focusRings() {
	const findings: { check: string; detail: string }[] = [];
	const ring = (el: Element) => {
		const s = getComputedStyle(el);
		const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 && !/rgba\(.*, 0\)$/.test(s.outlineColor) ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : '';
		const look = [el, ...el.querySelectorAll('*')].slice(0, 20).map((part) => {
			const p = getComputedStyle(part);
			return `${p.boxShadow}|${p.borderColor}|${p.backgroundColor}|${p.color}|${p.outlineStyle}`;
		});
		return { outline, look: look.join(';') };
	};
	const modal = [...document.querySelectorAll('dialog[open]')].find((dialog) => (dialog as HTMLDialogElement).matches(':modal'));
	const scope = modal ?? document.body;
	const focusable = [...scope.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
		.filter((el) => {
			const rect = el.getBoundingClientRect();
			return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight && !(el as HTMLButtonElement).disabled && !el.closest('[inert]');
		})
		.slice(0, 40);
	for (const el of focusable) {
		(document.activeElement as HTMLElement | null)?.blur();
		const before = ring(el);
		el.focus();
		if (document.activeElement !== el || !el.matches(':focus-visible')) continue;
		const after = ring(el);
		if (after.outline || after.look !== before.look) continue;
		const name = el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 40);
		findings.push({ check: 'focus-ring', detail: `<${el.tagName.toLowerCase()}> "${name}" looks the same focused as not` });
	}
	(document.activeElement as HTMLElement | null)?.blur();
	return findings;
}

async function settle(page: Page): Promise<void> {
	await page.waitForLoadState('networkidle');
	await page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
		const finite = document.getAnimations().filter((animation) => animation.playState === 'running' && animation.effect?.getComputedTiming().iterations !== Infinity);
		await Promise.allSettled(finite.map((animation) => animation.finished));
	});
	await page.waitForLoadState('networkidle');
}

async function newContext(browser: Browser, variant: Variant): Promise<BrowserContext> {
	const context = await browser.newContext({
		viewport: { width: variant.width, height: variant.height },
		deviceScaleFactor: variant.mobile ? 2 : 1,
		isMobile: variant.mobile,
		hasTouch: variant.mobile,
		colorScheme: variant.dark ? 'dark' : 'light',
		reducedMotion: variant.reduced ? 'reduce' : 'no-preference',
		serviceWorkers: 'block'
	});
	await context.clock.setFixedTime(NOW);
	return context;
}

async function checkPage(browser: Browser, variant: Variant, path: string): Promise<{ findings: Finding[]; shot: string }> {
	const context = await newContext(browser, variant);
	const page = await context.newPage();
	const findings: Finding[] = [];
	const add = (check: string, detail: string) => findings.push({ variant: variant.name, page: path, check, detail });
	page.on('pageerror', (error) => add('page-error', error.message));
	page.on('console', (message: ConsoleMessage) => {
		if (message.type() !== 'error') return;
		const source = message.location().url;
		if (source && !source.startsWith(ORIGIN)) return;
		add('console-error', message.text());
	});
	page.on('requestfailed', (request) => {
		if (request.url().startsWith(ORIGIN)) add('request-failed', `${request.url()} ${request.failure()?.errorText ?? ''}`);
	});

	await page.goto(urlOf(path));
	await settle(page);
	const shotDir = join(OUT, 'shots', variant.name);
	mkdirSync(shotDir, { recursive: true });
	const shot = join(shotDir, `${slug(path)}.png`);
	await page.screenshot({ path: shot });

	for (const finding of await page.evaluate(inspect, variant.mobile)) if (finding.check !== 'dock-cover') add(finding.check, finding.detail);
	await page.evaluate(() => {
		for (const el of document.querySelectorAll<HTMLElement>('*')) {
			const overflow = getComputedStyle(el).overflowY;
			if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
		}
		window.scrollTo(0, document.documentElement.scrollHeight);
	});
	await page.waitForFunction(() => Math.abs(window.scrollY + innerHeight - document.documentElement.scrollHeight) < 2 || document.documentElement.scrollHeight <= innerHeight);
	for (const finding of await page.evaluate(inspect, variant.mobile)) if (finding.check === 'dock-cover') add(finding.check, finding.detail);
	await page.evaluate(() => window.scrollTo(0, 0));
	if (!variant.mobile && !variant.reduced) {
		await page.keyboard.press('Tab');
		for (const finding of await page.evaluate(focusRings)) add(finding.check, finding.detail);
	}
	await context.close();
	return { findings, shot };
}

async function offlineLaunch(browser: Browser): Promise<Finding[]> {
	const findings: Finding[] = [];
	const add = (page: string, check: string, detail: string) => findings.push({ variant: 'offline', page, check, detail });
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	await context.clock.setFixedTime(NOW);
	const first = await context.newPage();
	await first.goto(`${ORIGIN}/`);
	const installed = await first.evaluate(async () => {
		const registration = await navigator.serviceWorker.ready;
		const worker = registration.active;
		if (!worker) return false;
		if (worker.state !== 'activated') await new Promise<void>((done) => worker.addEventListener('statechange', () => worker.state === 'activated' && done()));
		return true;
	});
	if (!installed) add('/', 'offline', 'the service worker never activated');
	await first.close();
	await context.setOffline(true);

	for (const path of ['/', 'today', 'board', 'calendar', '/s/share_demo']) {
		const page = await context.newPage();
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		page.on('requestfailed', (request) => {
			const { pathname } = new URL(request.url());
			if (request.url().startsWith(ORIGIN) && !pathname.startsWith('/api/')) errors.push(`${pathname} failed offline`);
		});
		const url = path.startsWith('/') ? `${ORIGIN}${path}` : urlOf(path);
		const response = await page.goto(url).catch((error: Error) => error);
		if (response instanceof Error) add(path, 'offline', `did not open: ${response.message}`);
		else {
			await page.waitForLoadState('load');
			await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
			await page.waitForFunction(() => document.body.innerText.trim() !== '').catch(() => add(path, 'offline', 'the page is blank'));
		}
		for (const error of errors) add(path, 'offline', error);
		await page.close();
	}
	await context.close();
	return findings;
}

async function contactSheet(browser: Browser, variant: string, shots: { page: string; path: string }[]): Promise<void> {
	const tiles = shots
		.map(({ page, path }) => `<figure><img src="data:image/png;base64,${readFileSync(path).toString('base64')}"><figcaption>${page}</figcaption></figure>`)
		.join('');
	const columns = variant.startsWith('mobile') ? 8 : 4;
	const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#222;color:#eee;font:13px system-ui}h1{font-size:16px;margin:0 0 12px}main{display:grid;grid-template-columns:repeat(${columns},1fr);gap:12px}figure{margin:0}img{width:100%;display:block;border:1px solid #444}figcaption{padding:4px 0}</style><h1>${variant}</h1><main>${tiles}</main>`;
	const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
	await page.setContent(html, { waitUntil: 'load' });
	await page.screenshot({ path: join(OUT, `${variant}.jpg`), type: 'jpeg', quality: 70, fullPage: true });
	await page.close();
}

async function compare(browser: Browser, otherDir: string): Promise<string[]> {
	const lines: string[] = [];
	const page = await browser.newPage();
	for (const variant of variants) {
		for (const path of pages) {
			const mine = join(OUT, 'shots', variant.name, `${slug(path)}.png`);
			const theirs = join(otherDir, 'shots', variant.name, `${slug(path)}.png`);
			if (!existsSync(mine) || !existsSync(theirs)) continue;
			const changed = await page.evaluate(
				async ([a, b]) => {
					const load = (src: string) => new Promise<HTMLImageElement>((done) => Object.assign(new Image(), { onload: function (this: HTMLImageElement) { done(this); }, src }));
					const [x, y] = await Promise.all([load(a!), load(b!)]);
					if (x.width !== y.width || x.height !== y.height) return 1;
					const read = (img: HTMLImageElement) => {
						const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
						const ctx = canvas.getContext('2d')!;
						ctx.drawImage(img, 0, 0);
						return ctx.getImageData(0, 0, img.width, img.height).data;
					};
					const [p, q] = [read(x), read(y)];
					let differ = 0;
					for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i]! - q[i]!) + Math.abs(p[i + 1]! - q[i + 1]!) + Math.abs(p[i + 2]! - q[i + 2]!) > 24) differ++;
					return differ / (p.length / 4);
				},
				[`data:image/png;base64,${readFileSync(mine).toString('base64')}`, `data:image/png;base64,${readFileSync(theirs).toString('base64')}`]
			);
			lines.push(`${variant.name.padEnd(22)} ${slug(path).padEnd(16)} ${(changed * 100).toFixed(2)}% of pixels differ`);
		}
	}
	await page.close();
	return lines;
}

async function pool<T, R>(items: T[], jobs: number, run: (item: T) => Promise<R>): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(jobs, items.length) }, async () => {
			while (next < items.length) {
				const at = next++;
				results[at] = await run(items[at]!);
			}
		})
	);
	return results;
}

if (!flag('skip-build')) {
	const built = spawnSync('bun', ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
	if (built.status !== 0) process.exit(built.status ?? 1);
}
if (!existsSync(join(ROOT, '.svelte-kit/output/client'))) {
	console.error('No build in .svelte-kit/output. Run without --skip-build.');
	process.exit(1);
}

rmSync(join(OUT, 'shots'), { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const stop = await startPreview();
const { chromium } = loadPlaywright();
const browser = await chromium.launch({ executablePath: findChromium() });
const findings: Finding[] = [];
try {
	const jobs = variants.flatMap((variant) => pages.map((path) => ({ variant, path })));
	const results = await pool(jobs, CONCURRENCY, ({ variant, path }) =>
		checkPage(browser, variant, path).catch((error: Error) => ({ findings: [{ variant: variant.name, page: path, check: 'crash', detail: error.message.split('\n')[0]! }], shot: '' }))
	);
	results.forEach((result) => findings.push(...result.findings));
	for (const variant of variants) {
		const shots = jobs.map((job, at) => ({ job, shot: results[at]!.shot })).filter(({ job, shot }) => job.variant === variant && shot);
		await contactSheet(browser, variant.name, shots.map(({ job, shot }) => ({ page: job.path, path: shot })));
	}
	if (!option('pages') && !option('variants')) findings.push(...(await offlineLaunch(browser)));
	const other = option('compare');
	if (other) {
		const lines = await compare(browser, resolve(other));
		writeFileSync(join(OUT, 'compare.txt'), `${lines.join('\n')}\n`);
		const moved = lines.filter((line) => !line.endsWith(' 0.00% of pixels differ'));
		console.log(`\nCompared ${lines.length} screenshots with ${other}: ${moved.length} differ.`);
		for (const line of moved) console.log(`  ${line}`);
	}
} finally {
	await browser.close();
	stop();
}

writeFileSync(join(OUT, 'findings.json'), `${JSON.stringify(findings, null, 2)}\n`);
const byCheck = Map.groupBy(findings, (finding) => finding.check);
console.log(`\nChecked ${pages.length} page(s) × ${variants.length} variant(s). Contact sheets in ${OUT}`);
if (!findings.length) {
	console.log('No problems found.');
	process.exit(0);
}
for (const [check, list] of byCheck) {
	const unique = [...new Map(list.map((finding) => [`${finding.page} ${finding.detail}`, finding])).values()];
	console.log(`\n${check}: ${list.length} (${unique.length} distinct)`);
	for (const finding of unique.slice(0, 8)) console.log(`  [${finding.variant}] ${finding.page}: ${finding.detail}`);
	if (unique.length > 8) console.log(`  … ${unique.length - 8} more in findings.json`);
}
process.exit(1);
