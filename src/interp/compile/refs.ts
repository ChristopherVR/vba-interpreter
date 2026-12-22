// References for ByRef arguments ([MS-VBAL] 5.3.1.11): a variable, an array element or a UDT field
// the callee writes through; anything else is a temporary holding the value.
import type { Expression } from '../../lang/index';
import { VbaRuntimeError, type Ref, type Value } from '../../runtime/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import { whileHeld } from '../holding';
import { arrayIndices } from '../objects/members';
import { ElementRef, FieldRef } from '../storage';
import { collector, mayDrop } from './held';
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
			const base = x.ref(e.target);
			if (!e.args.length && x.ctx.typeOf(e.target).kind === 'array') return base;
			const parts = e.args.map((a) => (a.value ? x.value(a.value) : () => ({ vt: 0 }) as Value));
			const whole = inv.kind === 'dynamic' ? x.value(e) : undefined;
			const sources = e.args.map((a) => a.value);
			const drops = mayDrop(x.ctx, sources, undefined);
			const listOf = collector(x.ctx, parts, sources);
			return (f) => {
				const r = base(f);
				const go = (ref: Ref): MaybePromise<Ref> => {
					const v = ref.get();
					return drops ? whileHeld(v, () => at(ref, v)) : at(ref, v);
				};
				const at = (ref: Ref, v: Value): MaybePromise<Ref> => {
					if (v.vt !== 8192) {
						if (!whole) throw new VbaRuntimeError(13);
						const w = whole(f);
						return w instanceof Promise ? w.then(temp) : temp(w);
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
				return r instanceof Promise ? r.then(go) : go(r);
			};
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
