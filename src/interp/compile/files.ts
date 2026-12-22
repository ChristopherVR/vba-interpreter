// The file statements: their operands are evaluated here, in order, and the runtime does the work
// (runtime/files), so every executor behaves the same. A statement that opens, closes or renames
// may wait on the platform; the rest are synchronous.
import type { Expression, LockStatement, OutputItem } from '../../lang/index';
import {
	fileClose,
	fileGetInto,
	fileInput,
	fileLineInput,
	fileLock,
	fileOpen,
	filePrint,
	filePut,
	fileSeek,
	fileWidth,
	fileWrite,
	nameFile,
	scalar,
	toLng,
	type PrintPart,
	type Ref,
	type Value,
} from '../../runtime/index';
import { inputKindOf, recordShapeOf } from '../../exec/file-shapes';
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';
import { collect, type Part } from './collect';
import type { StatementCompilerLike, StatementHandlers } from './statement-types';

type Step = (f: Frame) => MaybePromise<number | undefined>;

const done = (): undefined => undefined;

/** Evaluates `parts` in order, then runs `act` with their values. */
function emitWith<T>(
	c: StatementCompilerLike,
	parts: readonly Part<T>[],
	act: (vals: T[], f: Frame) => MaybePromise<unknown>,
): void {
	const step: Step = (f) => {
		const list = collect(parts, f);
		const go = (vals: T[]) => {
			const r = f.run.answer(act(vals, f));
			return r instanceof Promise ? r.then(done) : undefined;
		};
		return list instanceof Promise ? list.then(go) : go(list);
	};
	c.b.emit(step);
}

const valueOf = (c: StatementCompilerLike, e: Expression): Part<Value> => c.x.scalar(e);
const optional = (c: StatementCompilerLike, e: Expression | null): Part<Value | undefined> =>
	e ? c.x.scalar(e) : () => undefined;
const number = (v: Value | undefined, f: Frame): number => toLng(scalar(v as Value), f.session);

/** The items of a `Print #` list as Debug.Print's parts. */
function printParts(c: StatementCompilerLike, items: readonly OutputItem[]): Part<PrintPart[]>[] {
	return items.map((item) => {
		const value = item.value ? c.x.scalar(item.value) : null;
		const sep: PrintPart[] = item.separator ? [{ sep: item.separator }] : [];
		return (f: Frame) => {
			const make = (v: Value | null): PrintPart[] => {
				if (item.form === 'spc') return [{ spc: v ? toLng(v, f.session) : 0 }, ...sep];
				if (item.form === 'tab') return [{ tab: v ? toLng(v, f.session) : undefined }, ...sep];
				return v ? [{ value: v }, ...sep] : sep;
			};
			if (!value) return make(null);
			const v = value(f);
			return v instanceof Promise ? v.then(make) : make(v);
		};
	});
}

/** `Print #n, items`. */
export function filePrintStatement(
	c: StatementCompilerLike,
	n: Expression,
	items: readonly OutputItem[],
): void {
	const num = valueOf(c, n);
	const parts = printParts(c, items);
	emitWith<Value | PrintPart[]>(c, [num, ...parts], (vals, f) =>
		filePrint(f.session, number(vals[0] as Value, f), (vals.slice(1) as PrintPart[][]).flat()),
	);
}

/** Stores read values into the targets, in order. */
function store(refs: Part<Ref>[], values: readonly Value[], f: Frame): MaybePromise<void> {
	const cells = collect(refs, f);
	const put = (list: Ref[]) => list.forEach((r, i) => r.set(values[i] as Value));
	return cells instanceof Promise ? cells.then(put) : put(cells);
}

/** `Lock` and `Unlock`: the range is evaluated and checked even though nothing is locked. */
function lockStatement(c: StatementCompilerLike, s: LockStatement): void {
	emitWith(
		c,
		[valueOf(c, s.fileNumber), optional(c, s.from), optional(c, s.to)],
		([n, from, to], f) => fileLock(f.session, n as Value, from, to),
	);
}

export const FILES: Pick<
	StatementHandlers,
	| 'Open'
	| 'Close'
	| 'Input'
	| 'LineInput'
	| 'Write'
	| 'Get'
	| 'Put'
	| 'Seek'
	| 'Lock'
	| 'Unlock'
	| 'Width'
	| 'Name'
> = {
	Open: (c, s) =>
		emitWith(
			c,
			[valueOf(c, s.path), valueOf(c, s.fileNumber), optional(c, s.recordLength)],
			([path, n, len], f) => fileOpen(f.session, path as Value, s.mode, s.access, n as Value, len),
		),
	Close: (c, s) =>
		emitWith(
			c,
			s.fileNumbers.map((e) => valueOf(c, e)),
			(vals, f) => fileClose(f.session, vals),
		),
	Input: (c, s) => {
		const kinds = s.targets.map((t) => inputKindOf(c.x.ctx.typeOf(t)));
		const refs = s.targets.map((t) => c.x.ref(t));
		emitWith(c, [valueOf(c, s.fileNumber)], ([n], f) =>
			store(refs, fileInput(f.session, number(n, f), kinds), f),
		);
	},
	LineInput: (c, s) => {
		const ref = c.x.ref(s.target);
		emitWith(c, [valueOf(c, s.fileNumber)], ([n], f) =>
			store([ref], [fileLineInput(f.session, number(n, f))], f),
		);
	},
	Write: (c, s) => {
		const values = s.items.filter((i) => i.value).map((i) => c.x.scalar(i.value as Expression));
		const newline = (s.items.at(-1)?.separator ?? null) === null;
		emitWith(c, [valueOf(c, s.fileNumber), ...values], (vals, f) =>
			fileWrite(f.session, number(vals[0], f), vals.slice(1), newline),
		);
	},
	Get: (c, s) => {
		const shape = recordShapeOf(c.x.ctx.typeOf(s.target), fixedLength(c, s.target));
		const ref = c.x.ref(s.target);
		emitWith(c, [valueOf(c, s.fileNumber), optional(c, s.recordNumber)], ([n, rec], f) => {
			const r = ref(f);
			const read = (cell: Ref) =>
				fileGetInto(
					f.session,
					number(n, f),
					rec === undefined ? null : number(rec, f),
					cell,
					shape,
				);
			return r instanceof Promise ? r.then(read) : read(r);
		});
	},
	Put: (c, s) => {
		const shape = recordShapeOf(c.x.ctx.typeOf(s.target), fixedLength(c, s.target));
		emitWith(
			c,
			[valueOf(c, s.fileNumber), optional(c, s.recordNumber), c.x.value(s.target)],
			([n, rec, v], f) =>
				filePut(
					f.session,
					number(n, f),
					rec === undefined ? null : number(rec, f),
					v as Value,
					shape,
				),
		);
	},
	Seek: (c, s) =>
		emitWith(c, [valueOf(c, s.fileNumber), valueOf(c, s.position)], ([n, p], f) =>
			fileSeek(f.session, number(n, f), number(p, f)),
		),
	Lock: (c, s) => lockStatement(c, s),
	Unlock: (c, s) => lockStatement(c, s),
	Width: (c, s) =>
		emitWith(c, [valueOf(c, s.fileNumber), valueOf(c, s.width)], ([n, w], f) =>
			fileWidth(f.session, n as Value, w as Value),
		),
	Name: (c, s) =>
		emitWith(c, [valueOf(c, s.oldPath), valueOf(c, s.newPath)], ([a, b], f) =>
			nameFile(f.session, a as Value, b as Value),
		),
};

/** The `String * n` length of a Get/Put variable, when it has one. */
function fixedLength(c: StatementCompilerLike, target: Expression): number | undefined {
	const t = c.x.ctx.typeOf(target);
	return t.kind === 'scalar' && t.fixedLength ? c.x.ctx.consts.number(t.fixedLength) : undefined;
}
