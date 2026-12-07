import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import vm from 'node:vm';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const ROOT = process.cwd();
const CLIENT = join(ROOT, '.svelte-kit/output/client');
const PRERENDERED = join(ROOT, '.svelte-kit/output/prerendered/pages');
const NODES = join(ROOT, '.svelte-kit/generated/client-optimized/nodes');
const json = process.argv.includes('--json');

type Chunk = { file: string; imports?: string[]; dynamicImports?: string[]; css?: string[]; assets?: string[]; isEntry?: boolean };
type Size = { raw: number; gzip: number; brotli: number };

if (!existsSync(join(CLIENT, '.vite/manifest.json'))) {
	console.error('No build found. Run `bun run build` first.');
	process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(CLIENT, '.vite/manifest.json'), 'utf8')) as Record<string, Chunk>;
const sizes = new Map<string, Size>();

function sizeOf(path: string): Size {
	let size = sizes.get(path);
	if (!size) {
		const bytes = readFileSync(path);
		size = {
			raw: bytes.length,
			gzip: gzipSync(bytes, { level: 9 }).length,
			brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length
		};
		sizes.set(path, size);
	}
	return size;
}

function total(files: Iterable<string>, base = CLIENT): Size {
	const sum = { raw: 0, gzip: 0, brotli: 0 };
	for (const file of files) {
		const size = sizeOf(join(base, file));
		sum.raw += size.raw;
		sum.gzip += size.gzip;
		sum.brotli += size.brotli;
	}
	return sum;
}

function routeOfNode(file: string): string | null {
	const source = readFileSync(join(NODES, file), 'utf8');
	const match = /src\/routes(\/.*?)?\/\+(page|layout)\.svelte/.exec(source);
	if (!match) return null;
	return `${match[1] ?? '/'}${match[2] === 'layout' ? ' (layout)' : ''}`;
}

const nodeKeys = new Map<string, string>();
for (const file of readdirSync(NODES)) {
	const key = `.svelte-kit/generated/client-optimized/nodes/${file}`;
	const route = routeOfNode(file);
	if (manifest[key] && route) nodeKeys.set(route, key);
}

function closure(keys: string[], follow: 'static' | 'all' = 'static'): Set<string> {
	const seen = new Set<string>();
	const files = new Set<string>();
	const visit = (key: string) => {
		if (seen.has(key)) return;
		seen.add(key);
		const chunk = manifest[key];
		if (!chunk) return;
		files.add(chunk.file);
		for (const css of chunk.css ?? []) files.add(css);
		for (const next of chunk.imports ?? []) visit(next);
		if (follow === 'all') for (const next of chunk.dynamicImports ?? []) visit(next);
	};
	keys.forEach(visit);
	return files;
}

const entries = Object.keys(manifest).filter((key) => manifest[key]!.isEntry && /entry\/(start|app)/.test(key));
const layout = nodeKeys.get('/ (layout)')!;
const home = nodeKeys.get('/')!;

const layoutSource = readFileSync(join(ROOT, 'src/routes/+layout.svelte'), 'utf8');
const preloadedFonts = [...layoutSource.matchAll(/([\w-]+\.woff2)\?url/g)].map((match) => match[1]!);
const allFiles = (dir: string, base = dir): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? allFiles(path, base) : [relative(base, path).replaceAll('\\', '/')];
	});
const clientFiles = allFiles(CLIENT).filter((file) => !file.startsWith('.vite/'));
const fontFiles = clientFiles.filter((file) => file.endsWith('.woff2'));
const eagerFonts = fontFiles.filter((file) => preloadedFonts.some((font) => file.includes(font.replace('.woff2', ''))));

const eager = closure([...entries, layout, home]);
const eagerJs = [...eager].filter((file) => file.endsWith('.js'));
const eagerCss = [...eager].filter((file) => file.endsWith('.css'));

const devRoutes = [...nodeKeys.keys()].filter((route) => route.startsWith('/dev'));
const appRoutes = [...nodeKeys.keys()].filter((route) => !route.startsWith('/dev'));
const appReach = closure(appRoutes.map((route) => nodeKeys.get(route)!).concat(entries), 'all');
const devOnly = new Set([...closure(devRoutes.map((route) => nodeKeys.get(route)!), 'all')].filter((file) => !appReach.has(file)));

async function installList(): Promise<string[]> {
	const listeners = new Map<string, (event: unknown) => void>();
	const urls: string[] = [];
	const cache = {
		addAll: async (list: (string | Request)[]) => void urls.push(...list.map(String)),
		add: async (url: string) => void urls.push(String(url)),
		put: async (url: string) => void urls.push(String(url))
	};
	const self = {
		addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
		skipWaiting: async () => {},
		clients: { claim: async () => {}, matchAll: async () => [] },
		location: { pathname: '/service-worker.js', origin: 'https://mandala.test', href: 'https://mandala.test/service-worker.js' }
	};
	const sandbox = {
		self,
		location: self.location,
		caches: { open: async () => cache, keys: async () => [], delete: async () => true, match: async () => undefined },
		fetch: async (url: string) => (urls.push(String(url)), new Response('')),
		Response,
		Request,
		URL,
		console
	};
	const context = vm.createContext({ ...sandbox, globalThis: sandbox });
	const source = readFileSync(join(CLIENT, 'service-worker.js'), 'utf8').replace(/^export\s*\{[^}]*\};?\s*$/m, '');
	vm.runInContext(source, context);
	const waits: Promise<unknown>[] = [];
	listeners.get('install')?.({ waitUntil: (promise: Promise<unknown>) => waits.push(promise) });
	await Promise.all(waits);
	return urls.map((url) => new URL(url, self.location.href).pathname);
}

const precached = new Set<string>();
let precacheShell = false;
for (const path of await installList()) {
	if (path === '/' || path === '/index.html') precacheShell = true;
	else precached.add(path.replace(/^\//, ''));
}
const precacheSize = total(precached);
const shellSize = precacheShell ? sizeOf(join(PRERENDERED, 'index.html')) : { raw: 0, gzip: 0, brotli: 0 };

const leaks = [...precached].filter((file) => devOnly.has(file));

const routes = Object.fromEntries(
	[...nodeKeys].map(([route, key]) => [route, total([...closure([key])].filter((file) => file.endsWith('.js')))])
);

const report = {
	eagerJs: { files: eagerJs.length, ...total(eagerJs) },
	eagerCss: { files: eagerCss.length, ...total(eagerCss) },
	eagerFonts: { files: eagerFonts.length, ...total(eagerFonts) },
	allFonts: { files: fontFiles.length, ...total(fontFiles) },
	allJs: { files: clientFiles.filter((f) => f.endsWith('.js')).length, ...total(clientFiles.filter((f) => f.endsWith('.js') && f !== 'service-worker.js')) },
	precache: {
		files: precached.size + (precacheShell ? 1 : 0),
		raw: precacheSize.raw + shellSize.raw,
		gzip: precacheSize.gzip + shellSize.gzip,
		brotli: precacheSize.brotli + shellSize.brotli,
		shell: precacheShell
	},
	devOnlyFiles: devOnly.size,
	devLeaks: leaks,
	routes
};

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;
const row = (label: string, size: Size & { files?: number }) =>
	`${label.padEnd(22)}${String(size.files ?? '').padStart(5)}  ${kb(size.raw).padStart(10)}  ${kb(size.gzip).padStart(10)}  ${kb(size.brotli).padStart(10)}`;

if (json) {
	console.log(JSON.stringify(report, null, 2));
} else {
	console.log(`${''.padEnd(22)}${'files'.padStart(5)}  ${'raw'.padStart(10)}  ${'gzip'.padStart(10)}  ${'brotli'.padStart(10)}`);
	console.log(row('Eager JS on /', report.eagerJs));
	console.log(row('Eager CSS on /', report.eagerCss));
	console.log(row('Preloaded fonts', report.eagerFonts));
	console.log(row('All fonts', report.allFonts));
	console.log(row('All client JS', report.allJs));
	console.log(row('SW precache', report.precache));
	console.log(`\nPrecache holds the / shell: ${precacheShell ? 'yes' : 'no'}`);
	console.log('\nJS per route (static imports of the page node, gzip):');
	for (const [route, size] of Object.entries(routes)) console.log(`  ${route.padEnd(20)}${kb(size.gzip).padStart(10)}`);
}

if (leaks.length) {
	console.error(`\n${leaks.length} /dev-only file(s) in the production precache:\n  ${leaks.join('\n  ')}`);
	process.exit(1);
}
