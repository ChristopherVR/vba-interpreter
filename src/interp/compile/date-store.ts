// Storing a number in a Date. A value outside the Date range raises Overflow (6) when its type is
// declared or it is a literal, and Type mismatch (13) when it comes out of a Variant: the split
// `CDate` makes (runtime/coerce.ts, `toDate`).
import type { Expression } from '../../lang/index';
import { VT, letAs } from '../../runtime/index';
import { isStaticallyTyped, type StaticType } from '../../semantic/index';
import { andThen } from '../async';
import type { Compiler, Eval } from './types';

/** The value of `e` as a Date place stores it, or undefined when nothing special applies. */
export function asDate(x: Compiler, e: Expression, destination?: StaticType): Eval | undefined {
	if (destination?.kind !== 'scalar' || destination.name !== 'Date' || x.ctx.module.basic)
		return undefined;
	const source = x.ctx.typeOf(e);
	if (source.kind !== 'scalar' || source.name === 'Date' || source.name === 'String')
		return undefined;
	if (!isStaticallyTyped(x.ctx.program, e)) return undefined;
	const value = x.value(e);
	return (f) => andThen(value(f), (v) => letAs(VT.Date, v, f.session, true));
}
