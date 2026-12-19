import adapter from '@sveltejs/adapter-vercel';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { precacheSkip } from './scripts/precache-skip.ts';

export default defineConfig({
	envPrefix: ['VITE_', 'PUBLIC_'],
	define: { __PRECACHE_SKIP__: '[]' },
	plugins: [
		precacheSkip(),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			paths: { relative: false },
			prerender: {
				handleMissingId: 'ignore'
			}
		})
	],
	test: {
		include: ['src/**/*.test.ts']
	}
});
