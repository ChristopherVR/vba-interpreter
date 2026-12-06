import type { HeaderBlock, HeaderProperty, ModuleHeader } from './ast/module';
import type { DiagnosticBag } from './diagnostics';
import type { VbaLangLimits } from './limits';
import type { SourcePosition, Span } from './span';

interface MutableBlock {
	kind: 'HeaderBlock';
	span: { start: SourcePosition; end: SourcePosition };
	type: string | null;
	name: string | null;
	properties: HeaderProperty[];
	children: MutableBlock[];
}

export interface HeaderResult {
	readonly header: ModuleHeader | null;
	/** Where the module body starts. */
	readonly end: SourcePosition;
}

interface Line {
	readonly text: string;
	readonly start: SourcePosition;
	/** The position after the line break. */
	readonly next: SourcePosition;
	/** The position before the line break. */
	readonly end: SourcePosition;
}

function* lines(source: string): Generator<Line> {
	let offset = 0;
	let line = 1;
	while (offset < source.length) {
		let end = offset;
		while (end < source.length && source.charAt(end) !== '\n' && source.charAt(end) !== '\r') end++;
		let next = end;
		if (source.charAt(next) === '\r') next++;
		if (source.charAt(next) === '\n') next++;
		yield {
			text: source.slice(offset, end),
			start: { offset, line, column: 1 },
			end: { offset: end, line, column: end - offset + 1 },
			next: { offset: next, line: line + 1, column: 1 },
		};
		offset = next;
		line++;
	}
}

/** The text before a `'` comment that is outside quotes. */
function stripComment(value: string): string {
	let quoted = false;
	for (let i = 0; i < value.length; i++) {
		const ch = value.charAt(i);
		if (ch === '"') quoted = !quoted;
		else if (ch === "'" && !quoted) return value.slice(0, i).trimEnd();
	}
	return value.trimEnd();
}

function property(line: Line): HeaderProperty | null {
	const match = /^\s*([\w.$]+)\s*=\s*(.*)$/.exec(line.text);
	if (!match) return null;
	const span: Span = { start: line.start, end: line.end };
	return {
		kind: 'HeaderProperty',
		span,
		name: match[1] ?? '',
		value: stripComment(match[2] ?? ''),
	};
}

const BEGIN = /^Begin(?:Property)?(?:\s+(\S+))?(?:\s+(\S+))?\s*$/i;
const END = /^End(?:Property)?$/i;

/**
 * Reads the `VERSION` line and `BEGIN ... END` block that exported `.cls` and `.frm` files (and
 * some module streams) start with. Without a `VERSION` line there is no header. Blocks nest (form
 * controls) up to `maxNestingDepth`; deeper blocks are reported and left out of the tree.
 */
export class HeaderReader {
	readonly #stack: MutableBlock[] = [];
	readonly #properties: HeaderProperty[] = [];
	#root: MutableBlock | null = null;
	/** How many `Begin` lines past the depth limit are open. */
	#skippedDepth = 0;

	constructor(
		private readonly source: string,
		private readonly diagnostics: DiagnosticBag,
		private readonly limits: VbaLangLimits,
	) {}

	read(): HeaderResult {
		const start: SourcePosition = { offset: 0, line: 1, column: 1 };
		const iterator = lines(this.source);
		let current = iterator.next();
		while (!current.done && current.value.text.trim() === '') current = iterator.next();
		if (current.done) return { header: null, end: start };
		const versionLine = current.value;
		const version = /^\s*VERSION\s+(\S+)(\s+CLASS)?\s*$/i.exec(versionLine.text);
		if (!version) return { header: null, end: start };
		let end = versionLine.next;
		let lastEnd = versionLine.end;
		for (current = iterator.next(); !current.done; current = iterator.next()) {
			const line = current.value;
			if (!this.#line(line)) break;
			end = line.next;
			lastEnd = line.end;
			if (this.#root && this.#stack.length === 0 && this.#skippedDepth === 0) break;
		}
		if (this.#stack.length > 0)
			this.diagnostics.add('invalid-header', 'Expected: End', {
				start: versionLine.start,
				end: lastEnd,
			});
		const header: ModuleHeader = {
			kind: 'ModuleHeader',
			span: { start: versionLine.start, end: lastEnd },
			version: version[1] ?? '',
			isClass: version[2] !== undefined,
			properties: this.#properties,
			block: this.#root as HeaderBlock | null,
		};
		return { header, end: end.offset <= this.source.length ? end : lastEnd };
	}

	/** Takes one header line; false when the line is not part of the header. */
	#line(line: Line): boolean {
		const text = line.text.trim();
		const begin = BEGIN.exec(text);
		const top = this.#stack.at(-1);
		if (begin) return this.#begin(line, begin, /^BeginProperty/i.test(text));
		if (END.test(text) && this.#skippedDepth > 0) {
			this.#skippedDepth--;
			return true;
		}
		if (END.test(text) && top) {
			top.span.end = line.end;
			this.#stack.pop();
			return true;
		}
		if (this.#skippedDepth > 0) return true;
		if (top) {
			const parsed = property(line);
			if (parsed) top.properties.push(parsed);
			else if (text !== '')
				this.diagnostics.add(
					'invalid-header',
					'Invalid line in the module header',
					{ start: line.start, end: line.end },
					'warning',
				);
			return true;
		}
		if (this.#root || /^Attribute\s/i.test(text)) return false;
		if (text === '') return true;
		const parsed = property(line);
		if (parsed) this.#properties.push(parsed);
		return parsed !== null;
	}

	#begin(line: Line, match: RegExpExecArray, isProperty: boolean): boolean {
		if (this.#skippedDepth > 0 || this.#stack.length >= this.limits.maxNestingDepth) {
			if (this.#skippedDepth === 0)
				this.diagnostics.add('too-complex', 'Header blocks nested too deeply', {
					start: line.start,
					end: line.end,
				});
			this.#skippedDepth++;
			return true;
		}
		const block: MutableBlock = {
			kind: 'HeaderBlock',
			span: { start: line.start, end: line.end },
			type: isProperty ? 'Property' : (match[1] ?? null),
			name: isProperty ? (match[1] ?? null) : (match[2] ?? null),
			properties: [],
			children: [],
		};
		const parent = this.#stack.at(-1);
		if (parent) parent.children.push(block);
		else if (!this.#root) this.#root = block;
		else return false;
		this.#stack.push(block);
		return true;
	}
}

/** Reads a module header; see {@link HeaderReader}. */
export function parseHeader(
	source: string,
	diagnostics: DiagnosticBag,
	limits: VbaLangLimits,
): HeaderResult {
	return new HeaderReader(source, diagnostics, limits).read();
}
