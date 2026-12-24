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
import { scalarOf } from '../ops';
import { valueList } from './args';
import { collect, type Part } from './collect';
import { elementVt } from './cells';
import { collector } from './held';
import { called, scalarAlone, store } from './ahead';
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
		bounds.push(b.lower ? scalarAlone(c.x, b.lower) : () => ({ vt: 3, v: base }) as Value);
		bounds.push(scalarAlone(c.x, b.upper));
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
				// `ReDim Preserve` of a Variant without an array has nothing to preserve.
				if (preserve && !basic && cur.vt !== 8192) throw new VbaRuntimeError(13);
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
		c.b.effect(store(c.x, s.target, s.value, () => assignment(c.x, s)));
	},
	Call: (c, s) => {
		c.b.effect(called(c.x, s, s.callee, s.args, () => c.x.invoke(s, s.callee, s.args, 'call')));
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
					// An element of an array in a Variant is on loan, or a loop walks the array.
					if (v.v.held > 0 && !(cell instanceof ArrayCell)) throw new VbaRuntimeError(10);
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
		const { items } = s;
		const values = valueList(
			c.x,
			items.map((item) => item.value),
		);
		const partsOf = (v: Value | undefined, i: number, f: Frame): PrintPart[] => {
			const item = items[i] as (typeof items)[number];
			const sep: PrintPart[] = item.separator ? [{ sep: item.separator }] : [];
			if (item.form === 'spc') return [{ spc: v ? toLng(v, f.session) : 0 }, ...sep];
			if (item.form === 'tab') return [{ tab: v ? toLng(v, f.session) : undefined }, ...sep];
			return v ? [{ value: v }, ...sep] : sep;
		};
		/** Prints the items one by one: what stands before one that fails has been printed. */
		const inTurn = (
			f: Frame,
			list: readonly (Value | undefined)[],
			i = 0,
		): MaybePromise<undefined> => {
			for (; i < list.length; i++) {
				const at = i;
				const v = list[at];
				const print = (value: Value | undefined): void => {
					const parts = partsOf(value, at, f);
					const open: PrintPart[] = at < list.length - 1 ? [{ sep: ';' }] : [];
					debugPrint(f.session, [...parts, ...open]);
				};
				const r = v?.vt === 9 ? scalarOf(v, f.run) : v;
				if (r instanceof Promise)
					return r.then((value) => {
						print(value);
						return inTurn(f, list, at + 1);
					});
				print(r);
			}
			return undefined;
		};
		const plain = (v: Value | undefined): boolean => !v || v.vt < 9 || v.vt === 11 || v.vt === 20;
		c.b.emit((f) =>
			andThen(values(f), (list) => {
				if (f.session.debugLine && !list.every(plain))
					return whileAllHeld(list, () => inTurn(f, list));
				const parts = collect(
					list.map((v) => () => (v?.vt === 9 ? scalarOf(v, f.run) : v)),
					f,
				);
				return andThen(parts, (scalars) => {
					debugPrint(
						f.session,
						scalars.flatMap((v, i) => partsOf(v, i, f)),
					);
					return undefined;
				});
			}),
		);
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
