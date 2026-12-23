// References for ByRef arguments ([MS-VBAL] 5.3.1.11): a variable, an array element or a UDT field
// the callee writes through; anything else is a temporary holding the value.
import type { CallOrIndex, Expression } from '../../lang/index';
import { VbaRuntimeError, type Ref, type Value } from '../../runtime/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import { whileHeld } from '../holding';
import { arrayIndices } from '../objects/members';
import { ElementRef, FieldRef } from '../storage';
import { collector, mayDrop, runsCode } from './held';
import { indexed } from './indexing';
import type { Compiler, RefEval } from './types';
import { temp, variableRef } from './variables';

/** Satisfied by `ExpressionCompiler`; named here so the expression module can import this one. */
export type RefCompiler = Compiler;

function valueTemp(x: Compiler, e: Expression): RefEval {
	const v = x.value(e);
	return (f) => {
		const r = v(f);
		return r instanceof Promise ? r.then(temp) : temp(r);
	};
}

/** What an index of an object stands for: found only once the object's default member is called. */
export class Later {
	constructor(
		/** The object, which has to live until then. */
		readonly object: Value,
		readonly find: RefEval,
	) {}
}

/** Finds a place, or what is left to do for one that an object's default member gives. */
export type PlaceEval = (f: Frame) => MaybePromise<Ref | Later>;

/** The element `e` names: its subscripts are evaluated and checked against the array's bounds. */
function elementPlace(x: Compiler, e: CallOrIndex, base: PlaceEval): PlaceEval {
	const parts = e.args.map((a) => (a.value ? x.value(a.value) : () => ({ vt: 0 }) as Value));
	const dynamic = x.ctx.invocation(e)?.kind === 'dynamic';
	const whole = dynamic ? x.value(e) : undefined;
	// Evaluating the whole expression again would run the code of a subscript before it twice.
	const again = dynamic && runsCode(x.ctx, e.target);
	const sources = e.args.map((a) => a.value);
	const drops = mayDrop(x.ctx, sources, undefined);
	const listOf = collector(x.ctx, parts, sources);
	const at = (f: Frame, ref: Ref, v: Value): MaybePromise<Ref | Later> => {
		if (v.vt !== 8192) {
			if (!whole) throw new VbaRuntimeError(13);
			const value = again ? indexed(x, () => v, e.args, 'get', undefined) : whole;
			const found: RefEval = (g) => andThen(value(g), temp);
			// What is no object has no element to find: error 13, before other operands run.
			return v.vt === 9 ? new Later(v, found) : found(f);
		}
		if (parts.length === 0) return ref;
		return andThen(listOf(f), (vals) => {
			const find = () =>
				andThen(arrayIndices(vals, f.run), (idx) => {
					v.v.offset(idx);
					return new ElementRef(v.v, idx);
				});
			// The default member of an index may drop the array.
			return vals.some((i) => i.vt === 9) ? whileHeld(v, find) : find();
		});
	};
	const inside = (f: Frame, ref: Ref): MaybePromise<Ref | Later> => {
		const v = ref.get();
		return drops && v.vt === 8192 ? whileHeld(v, () => at(f, ref, v)) : at(f, ref, v);
	};
	const from = (f: Frame, r: Ref | Later): MaybePromise<Ref | Later> => {
		if (!(r instanceof Later)) return inside(f, r);
		return new Later(r.object, (g) =>
			andThen(r.find(g), (ref) =>
				andThen(inside(g, ref), (place) => (place instanceof Later ? place.find(g) : place)),
			),
		);
	};
	return (f) => {
		const r = base(f);
		return r instanceof Promise ? r.then((found) => from(f, found)) : from(f, r);
	};
}

/**
 * The array element `e` names, or the field of one, to be found before the other operands of a
 * statement run; null when `e` is anything else.
 */
export function elementTarget(x: Compiler, e: Expression): PlaceEval | null {
	if (!x.isVariable(e)) return null;
	if (e.kind === 'CallOrIndex' && e.args.length > 0)
		return elementPlace(x, e, elementTarget(x, e.target) ?? x.ref(e.target));
	if (e.kind === 'MemberAccess' && e.object && elementTarget(x, e.object)) return x.ref(e);
	return null;
}

export function referenceOf(x: Compiler, e: Expression): RefEval {
	const b = x.ctx.binding(e);
	switch (e.kind) {
		case 'Name':
			if (
				b?.kind === 'variable' ||
				b?.kind === 'param' ||
				b?.kind === 'implicit' ||
				b?.kind === 'result'
			)
				return x.ctx.services.forms.variable(b.symbol, variableRef(x.ctx, b.symbol));
			if (b?.kind === 'dynamic' && b.fallback) {
				const n = x.dynamics.of(b.name, b.document, b.fallback);
				const v = x.value(e);
				return (f) => {
					const r = v(f);
					const pick = (value: Value): Ref =>
						n.isLocal(f.run) && n.local ? n.local(f) : temp(value);
					return r instanceof Promise ? r.then(pick) : pick(r);
				};
			}
			return valueTemp(x, e);
		case 'CallOrIndex': {
			const inv = x.ctx.invocation(e);
			if (inv?.kind === 'dynamic' && inv.whole) return x.ref(e.target);
			if (inv?.kind !== 'index' && inv?.kind !== 'dynamic') return valueTemp(x, e);
			if (!e.args.length && x.ctx.typeOf(e.target).kind === 'array') return x.ref(e.target);
			const place = elementPlace(x, e, x.ref(e.target));
			return (f) => andThen(place(f), (r) => (r instanceof Later ? r.find(f) : r));
		}
		case 'MemberAccess': {
			if (b?.kind === 'variable' && b.symbol.scope === 'module')
				return x.ctx.services.forms.variable(b.symbol, variableRef(x.ctx, b.symbol));
			if (b?.kind !== 'udtField') return valueTemp(x, e);
			const object = x.qualifier(e);
			const i = b.index;
			return (f: Frame) => {
				const o = object(f);
				const field = (v: Value): Ref => {
					if (v.vt !== 36) throw new VbaRuntimeError(13);
					return new FieldRef(v.v, i);
				};
				return o instanceof Promise ? o.then(field) : field(o);
			};
		}
		default:
			return valueTemp(x, e);
	}
}
