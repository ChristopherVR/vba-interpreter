import { defineConfig } from 'tsdown';

// One entry per public subpath, plus the package root.
export default defineConfig({
	entry: {
		'lang/index': 'src/lang/index.ts',
		'runtime/index': 'src/runtime/index.ts',
		'exec/index': 'src/exec/index.ts',
		'semantic/index': 'src/semantic/index.ts',
		'interp/index': 'src/interp/index.ts',
		'node/index': 'src/node/index.ts',
		'browser/index': 'src/browser/index.ts',
		index: 'src/index.ts',
	},
	format: ['esm'],
	dts: true,
	platform: 'neutral',
	// Only vba-interpreter/node imports Node built-ins; they stay imports.
	external: [/^node:/],
	target: 'es2022',
	sourcemap: true,
	clean: false,
});
