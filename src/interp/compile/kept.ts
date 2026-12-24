// An object that a call returned lives until the statement ends, though every variable that held it
// lets go of it meanwhile (conformance case temporaries_until_statement_end).
import type { Value } from '../../runtime/index';
import type { Frame } from '../frame';
import { ClassInstance } from '../objects/class-instance';
import type { Compiler, Eval } from './types';

function keep(f: Frame, v: Value): Value {
	if (v.vt !== 9) return v;
	const { terminations } = f.run;
	// The result of a call takes its place among the statement's temporaries anew.
	terminations.rank(v, 1);
	if (v.v instanceof ClassInstance && v.v.shared) f.keep(v);
	return v;
}

/** `value`, a call, whose result the frame keeps while something else holds it too. */
export function kept(x: Compiler, value: Eval): Eval {
	if (x.ctx.program.modules.every((m) => m.kind === 'standard')) return value;
	return (f) => {
		const v = value(f);
		return v instanceof Promise ? v.then((r) => keep(f, r)) : v.vt === 9 ? keep(f, v) : v;
	};
}
