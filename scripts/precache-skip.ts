import type { Plugin, ResolvedConfig } from 'vite';

type Chunk = {
	type: 'chunk';
	fileName: string;
	isEntry: boolean;
	moduleIds: string[];
	imports: string[];
	dynamicImports: string[];
	viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> };
};

const DEV_ROUTE = /[\\/]src[\\/]routes[\\/]dev[\\/]/;

const shared = globalThis as { __precacheDefines?: Set<Record<string, unknown>> };
const defines = (shared.__precacheDefines ??= new Set());

export function precacheSkip(): Plugin {
	return {
		name: 'mandala-precache-skip',
		apply: 'build',
		configResolved(config: ResolvedConfig) {
			if (config.define) defines.add(config.define);
		},
		generateBundle(_options, bundle) {
			if (this.environment?.name !== 'client') return;
			const chunks = new Map<string, Chunk>();
			for (const item of Object.values(bundle)) if (item.type === 'chunk') chunks.set(item.fileName, item as unknown as Chunk);
			const isDevNode = (chunk: Chunk) => chunk.isEntry && chunk.moduleIds.some((id) => DEV_ROUTE.test(id));

			const reach = (roots: Chunk[], blocked: (chunk: Chunk) => boolean) => {
				const files = new Set<string>();
				const visit = (chunk: Chunk | undefined) => {
					if (!chunk || files.has(chunk.fileName) || blocked(chunk)) return;
					files.add(chunk.fileName);
					chunk.viteMetadata?.importedCss.forEach((file) => files.add(file));
					chunk.viteMetadata?.importedAssets.forEach((file) => files.add(file));
					for (const next of [...chunk.imports, ...chunk.dynamicImports]) visit(chunks.get(next));
				};
				roots.forEach(visit);
				return files;
			};

			const all = [...chunks.values()];
			const devNodes = all.filter(isDevNode);
			const app = reach(all.filter((chunk) => chunk.isEntry && !isDevNode(chunk)), isDevNode);
			const dev = reach(devNodes, () => false);
			const skip = [...dev].filter((file) => !app.has(file)).sort();
			for (const define of defines) define.__PRECACHE_SKIP__ = JSON.stringify(skip);
		}
	};
}
