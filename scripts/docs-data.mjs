// Facts the documentation reports that come from the code, read here so the site and the README
// never drift from it: the conformance corpus (its cases and capture machine) and the known gaps
// the interpreter's corpus test lists. Used by scripts/docs.mjs (generated pages) and by the docs
// tests (docs/examples/pages.test.ts), which check the README's figures.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const casesDir = new URL('src/conformance/cases/', root);

/** The conformance cases: every `<name>.bas` that has a captured `<name>.expected.json`. */
export function readCorpus() {
	const files = readdirSync(fileURLToPath(casesDir));
	const captured = new Set(
		files.filter((f) => f.endsWith('.expected.json')).map((f) => f.slice(0, -14)),
	);
	const cases = files
		.filter((f) => /^[^.]+\.bas$/.test(f))
		.map((f) => f.slice(0, -4))
		.filter((name) => captured.has(name))
		.sort();
	const capture = JSON.parse(
		readFileSync(new URL('src/conformance/capture-info.json', root), 'utf8'),
	);
	return { cases, capture };
}

/**
 * The `KNOWN_GAPS` table of src/interp/conformance.test.ts: case name -> reason. The test makes
 * every listed case fail and every other case pass, so the pass count follows from it.
 */
export function readKnownGaps() {
	const text = readFileSync(new URL('src/interp/conformance.test.ts', root), 'utf8');
	// The table may be empty (`= {};`) or one entry per line.
	const block = /const KNOWN_GAPS[^=]*=\s*\{(\}|[\s\S]*?\n\})\s*;/.exec(text);
	if (!block) throw new Error('KNOWN_GAPS not found in src/interp/conformance.test.ts');
	const gaps = {};
	const entry = /(\w+):\s*(['"`])((?:\\.|(?!\2)[\s\S])*)\2\s*,?/g;
	for (const m of block[1].matchAll(entry)) gaps[m[1]] = m[3].replace(/\\(.)/g, '$1');
	return gaps;
}

/** Corpus figures: cases, known gaps and the cases that match Excel. */
export function corpusStatus() {
	const { cases, capture } = readCorpus();
	const gaps = readKnownGaps();
	const failing = cases.filter((name) => name in gaps);
	return { cases, capture, gaps, total: cases.length, passing: cases.length - failing.length };
}
