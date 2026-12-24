// Indexing and default members compiled to closures: `v(1)`, `v(1) = x` and `o(key:=k)`, where only
// the value says whether it is an array or an object.
import { VbaRuntimeError, isHeld, type Value } from '../../runtime/index';
import type { Argument } from '../../lang/index';
import { VARIANT, type StaticType } from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { kept, whileAllHeld, whileHeld } from '../holding';
import { ClassInstance } from '../objects/class-instance';
import { InterfaceView } from '../objects/interface-view';
import { indexValue, member, objectOf } from '../objects/members';
import { TempCell } from '../storage';
import { allRefs, lateArgs } from './args';
import { collect, type Part } from './collect';
import { isInert } from './deferred';
import { callsCode, collector, heldUntil, mayDrop } from './held';
import { collectionStore } from './receiver';
import { fail, type Access, type Compiler, type Eval } from './types';

/** Values of index arguments, Let-coerced to Long when used on an array. */
export function indexParts(x: Compiler, args: readonly Argument[]): Part<Value>[] {
	return args.map((a) => {
		if (!a.value) return fail(449);
		return x.value(a.value);
	});
}

/** An index or default member of what `base` gives: `indexing`, holding what a call may drop. */
export function indexed(
	x: Compiler,
	base: Eval,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
	rhsFirst = false,
	basic = false,
	type: StaticType = VARIANT,
	/** `base` is a plain variable, read once everything that calls something has run. */
	baseLast = false,
): Eval {
	const parts = indexParts(x, args);
	const named = args.some((a) => a.name) ? lateArgs(x, args) : undefined;
	const sources = args.map((a) => a.value);
	const plain = indexing(base, parts, named, access, value, rhsFirst, basic, type);
	if (!mayDrop(x.ctx, sources, value)) return plain;
	const noneHeld = heldUntil(x.ctx, sources) === 0 && !callsCode(x.ctx, sources, undefined);
	const listOf = collector(x.ctx, parts, sources);
	const valueDrops = mayDrop(x.ctx, [], value);
	const valueRuns = callsCode(x.ctx, [], value);
	const on = (a: Value, vals: readonly Value[], store: Eval | undefined) =>
		indexing(
			() => a,
			vals.map((v) => () => v),
			undefined,
			access,
			store,
			rhsFirst,
			basic,
			type,
		);
	if (baseLast && !named && !x.ctx.module.basic && callsCode(x.ctx, sources, value)) {
		const waits = sources.map((e) => e !== null && isInert(x.ctx, e));
		const ran = (_: unknown, i: number): boolean => !waits[i];
		const early = collector(x.ctx, parts.filter(ran), sources.filter(ran));
		const late = parts.filter((p, i) => !ran(p, i));
		const store = (f: Frame, first: readonly Value[], r: Value | undefined): MaybeValue =>
			whileAllHeld([...first, r], () =>
				andThen(collect(late, f), (rest) => {
					let a = 0;
					let b = 0;
					const vals = waits.map((w) => (w ? rest[b++] : first[a++]) as Value);
					return andThen(base(f), (v) => on(v, vals, r && (() => r))(f));
				}),
			);
		if (!value) return (f) => andThen(early(f), (first) => store(f, first, undefined));
		if (rhsFirst)
			return (f) =>
				andThen(value(f), (r) =>
					whileHeld(r, () => andThen(early(f), (first) => store(f, first, r))),
				);
		return (f) =>
			andThen(early(f), (first) =>
				whileAllHeld(first, () => andThen(value(f), (r) => store(f, first, r))),
			);
	}
	if (rhsFirst && value)
		return (f) => {
			const go = (r: Value): MaybeValue => {
				if (noneHeld) return isHeld(r) ? whileHeld(r, () => plain(f, r)) : plain(f, r);
				return whileHeld(r, () =>
					andThen(base(f), (a) =>
						whileHeld(a, () => andThen(listOf(f), (vals) => on(a, vals, () => r)(f))),
					),
				);
			};
			const r = value(f);
			return r instanceof Promise ? r.then(go) : go(r);
		};
	return (f) => {
		const go = (a: Value): MaybeValue => {
			// The common `v(i) = w(j)`, where only a default member of an object could run code.
			if (a.vt !== 9 && noneHeld && !valueRuns) return kept(a, f, plain);
			return whileHeld(a, () =>
				named && a.vt === 9
					? namedDefault(a, named, access, value, f, valueDrops)
					: andThen(listOf(f), (vals) => {
							const rest = on(a, vals, value);
							return valueDrops ? whileAllHeld(vals, () => rest(f)) : rest(f);
						}),
			);
		};
		const a = base(f);
		return a instanceof Promise ? a.then(go) : go(a);
	};
}

/**
 * The index itself. `known` is what is evaluated first when the caller has it: the right-hand
 * side with `rhsFirst`, else the base.
 */
function indexing(
	base: Eval,
	parts: readonly Part<Value>[],
	named: ReturnType<typeof lateArgs> | undefined,
	access: Access,
	value: Eval | undefined,
	rhsFirst: boolean,
	basic: boolean,
	type: StaticType,
): (f: Frame, known?: Value) => MaybeValue {
	if (rhsFirst && value)
		return (f, known) => {
			const r = known ?? value(f);
			const store = (rv: Value): ReturnType<Eval> => {
				const a = base(f);
				const on = (av: Value): ReturnType<Eval> => {
					const list = collect(parts, f);
					const put = (vals: Value[]) => indexValue(av, vals, [], f, access, rv);
					return list instanceof Promise ? list.then(put) : put(list);
				};
				return a instanceof Promise ? a.then(on) : on(a);
			};
			return r instanceof Promise ? r.then(store) : store(r);
		};
	return (f, known) => {
		const a = known ?? base(f);
		const go = (av: Value): ReturnType<Eval> => {
			// Only an object's default member has names to place the arguments by.
			if (named && av.vt === 9) return namedDefault(av, named, access, value, f);
			const list = collect(parts, f);
			const withArgs = (vals: Value[]) => {
				const refs = av.vt === 9 ? vals.map((v) => new TempCell(v)) : [];
				if (!value) return indexValue(av, vals, refs, f, access === 'call' ? 'get' : access);
				const rhs = value(f);
				const put = (r: Value) => {
					// A Variant can hold either an array or an object with a default
					// property. Only array storage gets implicit object assignment.
					if (basic && av.vt === 8192) {
						if (av.v.elemVt === 9 && r.vt !== 9) throw new VbaRuntimeError(424);
						if (av.v.elemVt === 9 || av.v.elemVt === 12)
							return indexValue(av, vals, refs, f, 'set', r);
					}
					return collectionStore(type, '', access, av, refs, r, f, () =>
						indexValue(av, vals, refs, f, access, r),
					);
				};
				return rhs instanceof Promise ? rhs.then(put) : put(rhs);
			};
			return list instanceof Promise ? list.then(withArgs) : withArgs(list);
		};
		return a instanceof Promise ? a.then(go) : go(a);
	};
}

/** `v(key:=k)`: the default member of the object `v` holds, its arguments placed by name. */
function namedDefault(
	v: Value,
	argsOf: ReturnType<typeof lateArgs>,
	access: Access,
	value: Eval | undefined,
	f: Frame,
	valueDrops = false,
): ReturnType<Eval> {
	const o = objectOf(v);
	const how = !value && access === 'call' ? 'get' : access;
	const a = argsOf(f, o instanceof ClassInstance || o instanceof InterfaceView);
	return andThen(a, (r) => {
		if (!value) return member(o, '', how, r.refs, r.named, f.run);
		const rest = () => andThen(value(f), (rhs) => member(o, '', how, r.refs, r.named, f.run, rhs));
		return valueDrops ? whileAllHeld(allRefs(r), rest) : rest();
	});
}
