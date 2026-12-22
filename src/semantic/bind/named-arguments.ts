// Named arguments (`Foo Length:=1`, [MS-VBAL] 5.6.16.8): each parameter takes one argument, and an
// array index has no names. Only calls whose parameters are declared are checked: a call bound at
// run time leaves its names to the object.
import type { Argument, NameRef } from '../../lang/index';
import type { BoundArgument, Invocation } from '../bindings';
import type { LibraryFunction } from '../library/index';
import type { BindContext } from './context';

/** Reports a named argument for a parameter that has its argument already. */
export function checkGivenOnce(
	ctx: BindContext,
	given: BoundArgument | null | undefined,
	name: NameRef,
): void {
	if (given && !ctx.module.basic)
		ctx.report('named-argument-already-specified', name.span, name.name);
}

/** Reports a named argument given as the index of an array. */
export function checkIndexNames(
	ctx: BindContext,
	invocation: Invocation,
	args: readonly Argument[],
): void {
	if (invocation.kind !== 'index' || ctx.module.basic) return;
	const name = args.find((a) => a.name)?.name;
	if (name) ctx.report('named-arguments-not-allowed', name.span);
}

/**
 * How many of the required parameters behind an optional first one (`InStr`'s two strings) are
 * given by name: they decide with the positional ones whether the first is left out.
 */
export function namedRequired(
	ctx: BindContext,
	entry: LibraryFunction,
	args: readonly Argument[],
): number {
	if (ctx.module.basic) return 0;
	const required = entry.params.slice(1, entry.required + 1).map((p) => p.toLowerCase());
	return args.filter((a) => a.name && required.includes(a.name.name.toLowerCase())).length;
}
