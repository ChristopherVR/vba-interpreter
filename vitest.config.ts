import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src/', import.meta.url));

export default defineConfig({
	// The documentation's examples import the package by name, as a user would; they run against
	// the source here (docs/examples/examples.test.ts).
	resolve: {
		alias: [
			{ find: /^vba-interpreter$/, replacement: `${src}index.ts` },
			{
				find: /^vba-interpreter\/(lang|runtime|semantic|exec|interp|node|browser)$/,
				replacement: `${src}$1/index.ts`,
			},
		],
	},
	test: { include: ['src/**/*.test.ts', 'docs/examples/**/*.test.ts'] },
});
