import { defineConfig } from 'tsdown';

// One entry per public subpath; the runtime and interpreter join as they land.
export default defineConfig({
	entry: { 'lang/index': 'src/lang/index.ts' },
	format: ['esm'],
	dts: true,
	platform: 'neutral',
	target: 'es2022',
	sourcemap: true,
	clean: false,
});
