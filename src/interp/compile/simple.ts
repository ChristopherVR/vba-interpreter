// The remaining statements: assignments and calls, ReDim and Erase, RaiseEvent, Mid/LSet/RSet,
// Error, Debug.Print and Print #, declarations (which do their work when the frame starts). The
// other file statements are in files.ts.
import type { ReDimClause, Expression } from '../../lang/index';
import {
	MISSING,
	lsetRecord,
	VbaArray,
	VbaRuntimeError,
	debugPrint,
	alignString,
	midAssign,
	midBAssign,
	scalar,
	toLng,
	vArr,
	type PrintPart,
	type Ref,
	type Value,
} from '../../runtime/index';
import type { StaticType } from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import { whileAllHeld } from '../holding';
import { ArrayCell, TempCell, VariantCell } from '../storage';
import { collect, type Part } from './collect';
import { elementVt } from './cells';
import { collector } from './held';
import { Later, elementTarget } from './refs';
import type { StatementCompilerLike, StatementHandlers } from './statement-types';
import { filePrintStatement } from './files';
import { assignment } from './stores';
import type { RefEval } from './types';

function redimClause(c: StatementCompilerLike, clause: ReDimClause, preserve: boolean): void {
	const ref = c.x.ref(clause.target);
	const base = c.x.ctx.module.options.base;
	const bounds: Part<Value>[] = [];
	for (const b of clause.bounds) {
		bounds.push(b.lower ? c.x.scalar(b.lower) : () => ({ vt: 3, v: base }) as Value);
		bounds.push(c.x.scalar(b.upper));
	}
	const t = c.x.ctx.typeOf(clause.target);
	// `As` gives the elements of an array in a Variant their type; without it an array already
	// there keeps its own.
	const { basic } = c.x.ctx.module;
	const named = t.kind === 'array' ? undefined : c.x.ctx.redimType(clause);
	const element: StaticType = t.kind === 'array' ? t.element : (named ?? { kind: 'variant' });
	const vt = elementVt(element);
	const elementOptions = c.x.ctx.cells.elementOptions(element);
	c.b.emit((f) => {
		const list = collect(bounds, f);
		const apply = (vals: Value[]): MaybePromise<number | undefined> => {
			const dims: { lo: number; hi: number }[] = [];
			for (let i = 0; i < vals.length; i += 2)
				dims.push({
					lo: toLng(scalar(vals[i] as Value), f.session),
					hi: toLng(scalar(vals[i + 1] as Value), f.session),
				});
			const r = ref(f);
			const put = (cell: Ref) => {
				const cur = cell.get();
				if (cur.vt === 8192 && !(cell instanceof ArrayCell)) {
					// An array in a Variant: For Each locks it, and Preserve keeps its element type.
					if (cur.v.held > 0) throw new VbaRuntimeError(10);
					if (preserve && named && !basic && cur.v.rank > 0 && cur.v.elemVt !== vt)
						throw new VbaRuntimeError(13);
				}
				if (cur.vt === 8192 && (preserve || cell instanceof ArrayCell))
					cur.v.redim(dims, preserve, !(cell instanceof ArrayCell));
				else {
					const a = new VbaArray(cur.vt === 8192 && !named ? cur.v.elemVt : vt, dims, {
						env: f.session,
						...elementOptions,
					});
					if (cell instanceof VariantCell) cell.adopt(vArr(a));
					else cell.set(vArr(a));
				}
				return undefined;
			};
			return r instanceof Promise ? r.then(put) : put(r);
		};
		return list instanceof Promise ? list.then(apply) : apply(list);
	});
}

export const SIMPLE: Omit<
	StatementHandlers,
	| 'If'
	| 'SelectCase'
	| 'For'
	| 'ForEach'
	| 'DoLoop'
	| 'While'
	| 'With'
	| 'Label'
	| 'GoTo'
	| 'GoSub'
	| 'Return'
	| 'OnGoTo'
	| 'Exit'
	| 'End'
	| 'Stop'
	| 'OnError'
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
	| 'Resume'
> = {
	Assignment: (c, s) => {
		c.b.effect(assignment(c.x, s));
	},
	Call: (c, s) => {
		c.b.effect(c.x.invoke(s, s.callee, s.args, 'call'));
	},
	ReDim: (c, s) => {
		for (const clause of s.clauses) redimClause(c, clause, s.preserve);
	},
	Erase: (c, s) => {
		for (const target of s.targets) {
			const ref = c.x.ref(target);
			c.b.emit((f) => {
				const erase = (cell: Ref) => {
					const v = cell.get();
					if (v.vt !== 8192) throw new VbaRuntimeError(13);
					v.v.erase();
					return undefined;
				};
				const r = ref(f);
				return r instanceof Promise ? r.then(erase) : erase(r);
			});
		}
	},
	RaiseEvent: (c, s) => {
		const name = s.name.name;
		const parts: Part<Ref>[] = s.args.map((a) => {
			if (!a.value) return () => new TempCell(MISSING);
			return c.x.ref(a.value);
		});
		const listOf = collector(
			c.x.ctx,
			parts,
			s.args.map((a) => a.value),
		);
		c.b.emit((f) => {
			const instance = f.instance;
			if (!instance) throw new VbaRuntimeError(91);
			const list = listOf(f);
			// A handler may drop what the next one is given.
			const raise = (refs: Ref[]) => {
				const r = whileAllHeld(refs, () => instance.raise(name, refs));
				return r instanceof Promise ? r.then(() => undefined) : undefined;
			};
			return list instanceof Promise ? list.then(raise) : raise(list);
		});
	},
	MidAssignment: (c, s) => {
		const assign = s.function === 'MidB' ? midBAssign : midAssign;
		const ref = c.x.ref(s.target);
		// Excel finds an array element, checking its subscripts, before the other operands run, and
		// reads it after them. No evidence says when the member of an object is found: after them.
		const element = elementTarget(c.x, s.target);
		const parts: Part<Value>[] = [
			c.x.scalar(s.start),
			s.length ? c.x.scalar(s.length) : () => MISSING,
			c.x.scalar(s.value),
		];
		c.b.emit((f) => {
			if (element)
				return andThen(element(f), (place) => {
					const later = place instanceof Later;
					const rest = () => run(f, later ? place.find : () => place);
					return whileAllHeld([later ? place.object : place], rest);
				});
			return run(f, ref);
		});
		const run = (f: Frame, find: RefEval): MaybePromise<undefined> => {
			const list = collect(parts, f);
			const apply = (vals: Value[]) => {
				const r = find(f);
				const put = (cell: Ref) => {
					const [start, length, value] = vals as [Value, Value, Value];
					cell.set(assign(cell.get(), start, length, value, f.session));
					return undefined;
				};
				return r instanceof Promise ? r.then(put) : put(r);
			};
			return list instanceof Promise ? list.then(apply) : apply(list);
		};
	},
	LSet: (c, s) => padStatement(c, s.target, s.value, 'left'),
	RSet: (c, s) => padStatement(c, s.target, s.value, 'right'),
	Error: (c, s) => {
		const n = c.x.scalar(s.number);
		c.b.emit((f) => {
			const raise = (v: Value): never => {
				throw new VbaRuntimeError(toLng(v, f.session));
			};
			const v = n(f);
			return v instanceof Promise ? v.then(raise) : raise(v);
		});
	},
	Print: (c, s) => {
		if (s.channel === 'file') return filePrintStatement(c, s.fileNumber as Expression, s.items);
		const parts: Part<PrintPart[]>[] = s.items.map((item) => {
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
		c.b.emit((f) => {
			const list = collect(parts, f);
			const print = (groups: PrintPart[][]) => {
				debugPrint(f.session, groups.flat());
				return undefined;
			};
			return list instanceof Promise ? list.then(print) : print(list);
		});
	},
	VariableDeclaration: () => undefined,
	ConstDeclaration: () => undefined,
	AttributeStatement: () => undefined,
	InvalidStatement: (c) => {
		c.b.emit(() => {
			throw new VbaRuntimeError(5, 'Syntax error');
		});
	},
};

/** `LSet s = v` / `RSet s = v`: the value padded or cut to the target's current length. */
function padStatement(
	c: StatementCompilerLike,
	target: Expression,
	source: Expression,
	side: 'left' | 'right',
): void {
	const ref = c.x.ref(target);
	const value = c.x.scalar(source);
	c.b.emit((f) => {
		const apply = (v: Value) => {
			const r = ref(f);
			const put = (cell: Ref) => {
				const cur = cell.get();
				if (cur.vt === 36) {
					if (side === 'right') throw new VbaRuntimeError(13);
					lsetRecord(cur.v, v, f.session);
					return undefined;
				}
				cell.set(alignString(cur, v, side, f.session));
				return undefined;
			};
			return r instanceof Promise ? r.then(put) : put(r);
		};
		const v = value(f);
		return v instanceof Promise ? v.then(apply) : apply(v);
	});
}
