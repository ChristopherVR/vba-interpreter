import type { HeaderBlock, HeaderProperty, ModuleHeader } from './ast/module';
import type { DiagnosticBag } from './diagnostics';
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
		const text = source.slice(offset, end);
		yield {
			text,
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

/**
 * Reads the `VERSION` line and `BEGIN ... END` block that exported `.cls` and `.frm` files (and
 * some module streams) start with. Without a `VERSION` line there is no header.
 */
export function parseHeader(source: string, diagnostics: DiagnosticBag): HeaderResult {
	const start: SourcePosition = { offset: 0, line: 1, column: 1 };
	const iterator = lines(source);
	let current = iterator.next();
	while (!current.done && current.value.text.trim() === '') current = iterator.next();
	if (current.done) return { header: null, end: start };
	const versionLine = current.value;
	const version = /^\s*VERSION\s+(\S+)(\s+CLASS)?\s*$/i.exec(versionLine.text);
	if (!version) return { header: null, end: start };
	const properties: HeaderProperty[] = [];
	const stack: MutableBlock[] = [];
	let root: MutableBlock | null = null;
	let end = versionLine.next;
	let lastEnd = versionLine.end;
	for (current = iterator.next(); !current.done; current = iterator.next()) {
		const line = current.value;
		const text = line.text.trim();
		const begin = /^Begin(?:Property)?(?:\s+(\S+))?(?:\s+(\S+))?\s*$/i.exec(text);
		if (begin) {
			const isProperty = /^BeginProperty/i.test(text);
			const block: MutableBlock = {
				kind: 'HeaderBlock',
				span: { start: line.start, end: line.end },
				type: isProperty ? 'Property' : (begin[1] ?? null),
				name: isProperty ? (begin[1] ?? null) : (begin[2] ?? null),
				properties: [],
				children: [],
			};
			const parent = stack.at(-1);
			if (parent) parent.children.push(block);
			else if (!root) root = block;
			else break;
			stack.push(block);
		} else if (/^End(?:Property)?$/i.test(text) && stack.length > 0) {
			const block = stack.pop();
			if (block) block.span.end = line.end;
		} else if (stack.length > 0) {
			const parsed = property(line);
			const top = stack.at(-1);
			if (parsed && top) top.properties.push(parsed);
			else if (text !== '' && top)
				diagnostics.add(
					'invalid-header',
					'Invalid line in the module header',
					{ start: line.start, end: line.end },
					'warning',
				);
		} else if (root || /^Attribute\s/i.test(text)) {
			break;
		} else if (text !== '') {
			const parsed = property(line);
			if (!parsed) break;
			properties.push(parsed);
		}
		end = line.next;
		lastEnd = line.end;
		if (root && stack.length === 0) break;
	}
	if (stack.length > 0)
		diagnostics.add('invalid-header', 'Expected: End', { start: versionLine.start, end: lastEnd });
	const header: ModuleHeader = {
		kind: 'ModuleHeader',
		span: { start: versionLine.start, end: lastEnd },
		version: version[1] ?? '',
		isClass: version[2] !== undefined,
		properties,
		block: root as HeaderBlock | null,
	};
	return { header, end: end.offset <= source.length ? end : lastEnd };
}
