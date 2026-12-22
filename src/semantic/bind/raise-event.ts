// `RaiseEvent` arguments ([MS-VBAL] 5.4.2.20): positional, one for each parameter of the event, and
// for a ByRef parameter a variable of its type.
import type { RaiseEventStatement } from '../../lang/index';
import type { EventSymbol } from '../symbols';
import { eventSignature } from './event-checks';
import type { ExpressionBinder } from './expressions';
import { checkByRefType, isReference, referenceTarget } from './references';

/** Checks the arguments of a RaiseEvent once they are bound. */
export function checkRaiseEvent(
	binder: ExpressionBinder,
	s: RaiseEventStatement,
	event: EventSymbol,
): void {
	const { ctx } = binder;
	if (ctx.module.basic) return;
	const named = s.args.find((a) => a.name);
	if (named) {
		ctx.report('named-arguments-not-allowed', named.span);
		return;
	}
	const { parameters } = event;
	if (s.emptyParentheses && parameters.length === 0) ctx.report('syntax-error', s.name.span);
	const extra = s.args[parameters.length];
	if (extra) ctx.report('wrong-number-of-arguments', extra.span);
	const signature = eventSignature(ctx.types, event, ctx.module);
	signature.forEach((p, i) => {
		const value = s.args[i]?.value;
		if (!value) {
			// An Optional or ParamArray parameter is refused where the event is declared.
			if (!parameters[i]?.optional && !parameters[i]?.paramArray)
				ctx.report('argument-not-optional', s.name.span, parameters[i]?.name.name);
		} else if (p.passing === 'ByRef' && isReference(binder, value))
			checkByRefType(binder, p, referenceTarget(binder, value));
	});
}
