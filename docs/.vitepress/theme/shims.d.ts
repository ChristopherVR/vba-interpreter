// Module types for the theme's non-TypeScript imports, for `bun run typecheck`.
declare module '*.vue' {
	import type { DefineComponent } from 'vue';
	const component: DefineComponent<object, object, unknown>;
	export default component;
}
declare module '*.css';
declare module '*?raw' {
	const text: string;
	export default text;
}
