import { holdMorph } from '$lib/chart/morph';

export class Lazy<T> {
	current = $state.raw<T | null>(null);
	#loading: Promise<T> | null = null;
	readonly #importer: () => Promise<{ default: T }>;

	constructor(importer: () => Promise<{ default: T }>) {
		this.#importer = importer;
	}

	load(): Promise<T> {
		if (!this.#loading) {
			this.#loading = this.#importer().then(
				(module) => (this.current = module.default),
				(error: unknown) => {
					this.#loading = null;
					throw error;
				}
			);
		}
		if (!this.current) holdMorph(this.#loading);
		return this.#loading;
	}
}
