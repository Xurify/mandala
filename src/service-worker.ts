/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/// <reference types="@sveltejs/kit" />

import { base, build, files, version } from '$service-worker';

declare const __PRECACHE_SKIP__: string[];

const self = globalThis.self as unknown as ServiceWorkerGlobalScope;
const SHELL = 'mandala-shell-';
const CACHE = `${SHELL}${version}`;
const HOME = `${base}/`;
const skip = new Set(__PRECACHE_SKIP__.map((file) => `${base}/${file}`));
const onDemand = (path: string) => path.includes('-latin-ext-');
const ASSETS = [HOME, ...build.filter((path) => !skip.has(path) && !onDemand(path)), ...files];
const outsideApp = (path: string) => path.startsWith(`${base}/api/`) || path === `${base}/dev` || path.startsWith(`${base}/dev/`);

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			// Only previous app shells; a cache this app did not make stays.
			const hadOldCache = keys.some((key) => key.startsWith(SHELL) && key !== CACHE);
			for (const key of keys) {
				if (key.startsWith(SHELL) && key !== CACHE) await caches.delete(key);
			}
			await self.clients.claim();
			if (!hadOldCache) return;
			const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			for (const client of clientList) {
				client.postMessage({ type: 'mandala-updated' });
			}
		})
	);
});

async function respond(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);
	if (request.mode === 'navigate') return (await cache.match(HOME)) ?? fetch(request);
	const cached = await cache.match(request);
	if (cached) return cached;
	const response = await fetch(request);
	if (response.ok && url.pathname.startsWith(`${base}/_app/immutable/`)) await cache.put(request, response.clone());
	return response;
}

self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET') return;
	if (url.origin !== location.origin || outsideApp(url.pathname)) return;
	event.respondWith(respond(event.request, url));
});
