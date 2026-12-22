// Assignments whose target is a procedure ([MS-VBAL] 5.4.3.8): a Property Let or Set, or a call that
// returns the object whose default member takes the value.
import type { Argument, Expression } from '../../lang/index';
import type { CallSite, Invocation } from '../bindings';
import type { BoundProcedure, PropertyGroup } from '../procedure';
import { matchArgs } from './calls';
import type { ExpressionBinder } from './expressions';

/** Binds an assignment to a Property Let/Set with arguments (`Foo(1) = x`, `Module2.P(i) = x`). */
export function propertySite(
	binder: ExpressionBinder,
	group: PropertyGroup,
	assignment: 'Let' | 'Set',
	args: readonly Argument[],
	at: Expression,
): CallSite | null {
	const proc: BoundProcedure | null = assignment === 'Set' ? group.set : group.let;
	if (!proc) return null;
	return matchArgs(binder, proc.params, args, at, true);
}

/**
 * An assignment to a Function or Property Get that has no Let or Set of its own, when what it
 * returns may be an object: that object's default member takes the value, with the arguments a
 * procedure without parameters does not take. Null when the editor refuses the assignment.
 */
export function throughResult(
	binder: ExpressionBinder,
	group: PropertyGroup,
	assignment: 'Let' | 'Set',
	args: readonly Argument[],
	at: Expression,
): Invocation | null {
	const reader = group.reader;
	const type = reader?.returnType;
	if (
		!reader ||
		reader.kind === 'Sub' ||
		(type && type.kind !== 'variant' && type.kind !== 'object')
	)
		return null;
	if (reader.params.length === 0 && args.length > 0)
		return { kind: 'call', group, site: { params: [], rest: [] }, indexResult: true };
	if (assignment === 'Set') return null;
	return {
		kind: 'call',
		group,
		site: matchArgs(binder, reader.params, args, at),
		throughResult: true,
	};
}
