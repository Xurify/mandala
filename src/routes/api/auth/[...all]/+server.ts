import { env } from '$env/dynamic/public';
import { json, type RequestHandler } from '@sveltejs/kit';

function convexSiteUrl(): string | null {
	const explicit = env.PUBLIC_CONVEX_SITE_URL?.trim();
	if (explicit) return explicit.replace(/\/+$/, '');
	const cloud = env.PUBLIC_CONVEX_URL?.trim();
	if (!cloud) return null;
	return cloud.replace(/\/+$/, '').replace(/\.convex\.cloud$/i, '.convex.site');
}

const proxy: RequestHandler = async ({ request, url }) => {
	const targetBase = convexSiteUrl();
	if (!targetBase) {
		return json({ error: 'Convex is not configured on this server.' }, { status: 503 });
	}

	const target = new URL(url.pathname + url.search, targetBase);
	const headers = new Headers(request.headers);
	headers.delete('host');
	headers.set('x-forwarded-host', url.host);
	headers.set('x-forwarded-proto', url.protocol.replace(/:$/, ''));

	const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
	const upstream = await fetch(target, {
		method: request.method,
		headers,
		body,
		redirect: 'manual'
	});

	const responseHeaders = new Headers(upstream.headers);
	responseHeaders.delete('content-encoding');
	responseHeaders.delete('content-length');
	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: responseHeaders
	});
};

export const GET = proxy;
export const POST = proxy;
