// The remaining statements: assignments and calls, ReDim and Erase, RaiseEvent, Mid/LSet/RSet,
// Error, Debug.Print, declarations (which do their work when the frame starts), and the file
// statements, which this environment refuses honestly.
import type { ReDimClause } from '../../lang/index';
import {
	MISSING,
	VbaArray,
	VbaRuntimeError,
	debugPrint,
	fixLen,
	midAssign,
	notSupported,
	scalar,
	toLng,
	toStr,
	vArr,
	vStr,
	type PrintPart,
	type Ref,
	type Value,
} from '../../runtime/index';
import type { StaticType } from '../../semantic/index';
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';
import { ArrayCell, TempCell, VariantCell } from '../storage';
import { collect, type Part } from './args';
import { elementVt } from './cells';
import type { StatementCompilerLike, StatementHandlers } from './statement-types';
import { assignment } from './stores';

const unsupported = (what: string) => (c: StatementCompilerLike) => {
	c.b.emit(() => notSupported(what));
};

function redimClause(c: StatementCompilerLike, clause: ReDimClause, preserve: boolean): void {
	const ref = c.x.ref(clause.target);
	const base = c.x.ctx.module.options.base;
	const bounds: Part<Value>[] = [];
	for (const b of clause.bounds) {
		bounds.push(b.lower ? c.x.scalar(b.lower) : () => ({ vt: 3, v: base }) as Value);
		bounds.push(c.x.scalar(b.upper));
	}
	const t = c.x.ctx.typeOf(clause.target);
	const element: StaticType = t.kind === 'array' ? t.element : { kind: 'variant' };
	const vt = elementVt(element);
	const init = c.x.ctx.cells.elementInit(element);
	c.b.emit((f) => {
		const list = collect(bounds, f);
		const apply = (vals: Value[]): MaybePromise<number | undefined> => {
			const dims: { lo: number; hi: number }[] = [];
			for (let i = 0; i < vals.length; i += 2)
				dims.push({
					lo: toLng(scalar(vals[i] as Value), f.session.locale),
					hi: toLng(scalar(vals[i + 1] as Value), f.session.locale),
				});
			const r = ref(f);
			const put = (cell: Ref) => {
				const cur = cell.get();
				if (cur.vt === 8192 && (preserve || cell instanceof ArrayCell)) cur.v.redim(dims, preserve);
				else {
					const { limits, locale } = f.session;
					const a = new VbaArray(cur.vt === 8192 ? cur.v.elemVt : vt, dims, {
						limits,
						locale,
						...(init ? { init } : {}),
					});
					if (cell instanceof VariantCell) cell.value = vArr(a);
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
	| 'Resume'
> = {
	Assignment: (c, s) => {
		c.b.effect(assignment(c.x, s.target, s.assignment === 'Set' ? 'set' : 'let', s.value));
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
		c.b.emit((f) => {
			const instance = f.instance;
			if (!instance) throw new VbaRuntimeError(91);
			const list = collect(parts, f);
			const raise = (refs: Ref[]) => {
				const r = instance.raise(name, refs);
				return r instanceof Promise ? r.then(() => undefined) : undefined;
			};
			return list instanceof Promise ? list.then(raise) : raise(list);
		});
	},
	MidAssignment: (c, s) => {
		if (s.function === 'MidB') return unsupported('MidB statement')(c);
		const ref = c.x.ref(s.target);
		const parts: Part<Value>[] = [
			c.x.scalar(s.start),
			s.length ? c.x.scalar(s.length) : () => MISSING,
			c.x.scalar(s.value),
		];
		c.b.emit((f) => {
			const list = collect(parts, f);
			const apply = (vals: Value[]) => {
				const r = ref(f);
				const put = (cell: Ref) => {
					const [start, length, value] = vals as [Value, Value, Value];
					cell.set(midAssign(cell.get(), start, length, value, f.session));
					return undefined;
				};
				return r instanceof Promise ? r.then(put) : put(r);
			};
			return list instanceof Promise ? list.then(apply) : apply(list);
		});
	},
	LSet: (c, s) => padStatement(c, s.target, s.value, 'left'),
	RSet: (c, s) => padStatement(c, s.target, s.value, 'right'),
	Name: unsupported('Name (renaming files)'),
	Error: (c, s) => {
		const n = c.x.scalar(s.number);
		c.b.emit((f) => {
			const raise = (v: Value): never => {
				throw new VbaRuntimeError(toLng(v, f.session.locale));
			};
			const v = n(f);
			return v instanceof Promise ? v.then(raise) : raise(v);
		});
	},
	Print: (c, s) => {
		if (s.channel === 'file') return unsupported('File I/O (Print #)')(c);
		const parts: Part<PrintPart[]>[] = s.items.map((item) => {
			const value = item.value ? c.x.scalar(item.value) : null;
			const sep: PrintPart[] = item.separator ? [{ sep: item.separator }] : [];
			return (f: Frame) => {
				const make = (v: Value | null): PrintPart[] => {
					if (item.form === 'spc') return [{ spc: v ? toLng(v, f.session.locale) : 0 }, ...sep];
					if (item.form === 'tab') return [{ tab: v ? toLng(v, f.session.locale) : undefined }, ...sep];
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
	Open: unsupported('File I/O (Open)'),
	Close: unsupported('File I/O (Close)'),
	Input: unsupported('File I/O (Input #)'),
	LineInput: unsupported('File I/O (Line Input #)'),
	Write: unsupported('File I/O (Write #)'),
	Get: unsupported('File I/O (Get #)'),
	Put: unsupported('File I/O (Put #)'),
	Seek: unsupported('File I/O (Seek)'),
	Lock: unsupported('File I/O (Lock)'),
	Unlock: unsupported('File I/O (Unlock)'),
	Width: unsupported('File I/O (Width #)'),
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
	target: import('../../lang/index').Expression,
	source: import('../../lang/index').Expression,
	side: 'left' | 'right',
): void {
	const ref = c.x.ref(target);
	const value = c.x.scalar(source);
	c.b.emit((f) => {
		const apply = (v: Value) => {
			const r = ref(f);
			const put = (cell: Ref) => {
				const cur = cell.get();
				if (cur.vt === 36) return notSupported('LSet of a user-defined type');
				const n = toStr(scalar(cur), f.session.locale).length;
				const s = toStr(v, f.session.locale);
				cell.set(vStr(side === 'left' ? fixLen(s, n) : s.length >= n ? s.slice(0, n) : s.padStart(n, ' ')));
				return undefined;
			};
			return r instanceof Promise ? r.then(put) : put(r);
		};
		const v = value(f);
		return v instanceof Promise ? v.then(apply) : apply(v);
	});
}

