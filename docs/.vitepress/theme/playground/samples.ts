// The programs the playground offers: its starting module and the guide's VBA examples, all of
// them run by the documentation tests.
import start from './start.bas?raw';

const examples = import.meta.glob<string>('../../../examples/vba/*.bas', {
	query: '?raw',
	import: 'default',
	eager: true,
});

export interface Sample {
	readonly name: string;
	readonly title: string;
	readonly source: string;
	readonly macro: string;
}

const TITLES: Record<string, string> = {
	hero: 'Invoice totals (home page)',
	coercion: 'Coercion and operators',
	'copy-on-assign': 'Arrays copy on assignment',
	'on-error': 'Error handling',
};

export const SAMPLES: readonly Sample[] = [
	{ name: 'start', title: 'Spreadsheet, dialogs and limits', source: start, macro: 'Squares' },
	...Object.entries(examples)
		.map(([path, source]) => {
			const name = path.replace(/^.*\//, '').replace(/\.bas$/, '');
			return { name, title: TITLES[name] ?? name, source, macro: 'Main' };
		})
		.sort((a, b) => a.title.localeCompare(b.title)),
].map((s) => ({ ...s, source: s.source.replace(/\r\n/g, '\n') }));
