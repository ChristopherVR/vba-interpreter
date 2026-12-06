import { defineConfig } from 'tsdown';

// One entry per public subpath; the interpreter joins when it lands.
export default defineConfig({
	entry: {
		'lang/index': 'src/lang/index.ts',
		'runtime/index': 'src/runtime/index.ts',
		'exec/index': 'src/exec/index.ts',
		'semantic/index': 'src/semantic/index.ts',
	},
	format: ['esm'],
	dts: true,
	platform: 'neutral',
	target: 'es2022',
	sourcemap: true,
	clean: false,
});
