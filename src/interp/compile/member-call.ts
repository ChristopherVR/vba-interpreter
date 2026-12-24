// Calls of a member that only run time knows (`o.Member(args)` through Object or a Variant, a public
// variable of a class, a member of a host object), and Let and Set of one.
import type { Argument, Expression } from '../../lang/index';
import { type Value } from '../../runtime/index';
import { VARIANT } from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { ClassInstance } from '../objects/class-instance';
import { InterfaceView } from '../objects/interface-view';
import { member, objectOf } from '../objects/members';
import { standing } from '../storage';
import { whileAllHeld, whileHeld } from '../holding';
import { allRefs, lateArgs, memberArguments, type LateArgs } from './args';
import { callsCode, mayDrop } from './held';
import { checked, checkedOn, collectionStore, isEarly } from './receiver';
import { RECEIVER, rankArguments, temporaries } from './release-order';
import { fail, type Access, type Compiler, type Eval } from './types';

/** `o.Member(args)`, where only run time knows the member: its object may be anything. */
export function memberCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	name: string,
	access: Access,
	value: Eval | undefined,
): Eval {
	const b = x.ctx.binding(target);
	const argsOf = lateArgs(x, memberArguments(x, b, access, args), value);
	const valueDrops = mayDrop(x.ctx, [], value);
	const drops =
		valueDrops ||
		mayDrop(
			x.ctx,
			args.map((a) => a.value),
			undefined,
		);
	/** Evaluates the right-hand side, if any, then goes on with the member. */
	const withValue = (f: Frame, r: LateArgs, go: (v?: Value) => MaybeValue): MaybeValue => {
		if (!value) return go();
		const rest = () =>
			andThen(value(f), (v) => {
				// It may have changed the Variant an element was in.
				r.refs.forEach((ref, i) => (r.refs[i] = standing(ref)));
				return go(v);
			});
		return valueDrops ? whileAllHeld(allRefs(r), rest) : rest();
	};
	if (target.kind === 'Name' && b?.kind === 'dynamic') {
		const n = x.dynamics.of(b.name, b.document, b.fallback);
		return (f) => {
			const a = argsOf(f);
			const go = (r: LateArgs) =>
				withValue(f, r, (v) =>
					x.dynamics.access(n, f, access, r.refs, r.named, checked(access, v)),
				);
			return a instanceof Promise ? a.then(go) : go(a);
		};
	}
	if (target.kind !== 'MemberAccess' && target.kind !== 'DictionaryAccess')
		return fail(51, 'Internal error: a member call without an object');
	const object = x.qualifier(target);
	const early = isEarly(x, target);
	const owner = target.object ? x.ctx.typeOf(target.object) : VARIANT;
	const named = args.some((a) => a.name);
	const last =
		!named &&
		callsCode(
			x.ctx,
			args.map((a) => a.value),
			value,
		);
	if (last)
		return (f) =>
			andThen(argsOf(f, true), (r) =>
				withValue(f, r, (v) =>
					whileAllHeld(v ? [...allRefs(r), v] : allRefs(r), () => {
						const { mark } = f.run.terminations;
						return andThen(object(f), (ov) => {
							f.rank(ov, RECEIVER);
							rankArguments(f, r.refs);
							f.run.terminations.precede(mark, temporaries(r.refs));
							const store = () => {
								const given = checkedOn(ov, name, access, v, early && r.refs.length > 0);
								return member(objectOf(ov), name, access, r.refs, undefined, f.run, given, early);
							};
							return v ? collectionStore(owner, name, access, ov, r.refs, v, f, store) : store();
						});
					}),
				),
			);
	return (f) => {
		const o = object(f);
		const go = (ov: Value) => {
			const own = ov.vt === 9 && (ov.v instanceof ClassInstance || ov.v instanceof InterfaceView);
			const a = argsOf(f, own);
			// Whether there is an object to ask shows only after its arguments and the value.
			const call = (r: LateArgs) => {
				if (!value)
					return member(objectOf(ov), name, access, r.refs, r.named, f.run, undefined, early);
				return withValue(f, r, (v) => {
					const store = () => {
						const obj = objectOf(ov);
						const put = () =>
							member(
								obj,
								name,
								access,
								r.refs,
								r.named,
								f.run,
								checkedOn(ov, name, access, v, early && r.refs.length > 0),
								early,
							);
						return v ? collectionStore(owner, name, access, ov, r.refs, v, f, put) : put();
					};
					// The value's default member may drop the object and the arguments.
					if (v?.vt !== 9 || access !== 'let') return store();
					return whileHeld(ov, () => whileAllHeld(allRefs(r), store));
				});
			};
			return a instanceof Promise ? a.then(call) : call(a);
		};
		if (!drops) return o instanceof Promise ? o.then(go) : go(o);
		const held = (ov: Value) => whileHeld(ov, () => go(ov));
		return o instanceof Promise ? o.then(held) : held(o);
	};
}
