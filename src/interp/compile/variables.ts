// Where a variable lives at run time: a frame slot, a Static slot, the current instance's field
// or a module variable. Each binding compiles to one small accessor.
import { VbaRuntimeError, copyValue, type Ref, type Value } from '../../runtime/index';
import type { ParamSymbol, VariableSymbol } from '../../semantic/index';
import type { Frame } from '../frame';
import { TempCell } from '../storage';
import type { CompileContext } from './context';

export type RefAt = (f: Frame) => Ref;

export function variableRef(ctx: CompileContext, sym: VariableSymbol | ParamSymbol): RefAt {
	const i = sym.slot;
	if (sym.kind === 'param') return (f) => f.slots[i] as Ref;
	switch (sym.scope) {
		case 'local':
		case 'result':
			return (f) => f.slots[i] as Ref;
		case 'static':
			return (f) => f.statics[i] as Ref;
		case 'instance':
			return (f) => {
				if (!f.instance) throw new VbaRuntimeError(91);
				return f.instance.vars[i] as Ref;
			};
		case 'module': {
			const m = ctx.program.module(sym.module);
			if (!m) throw new Error(`unknown module ${sym.module}`);
			const state = ctx.services.moduleState(m);
			return () => state.vars[i] as Ref;
		}
	}
}

/** A temporary for an expression passed ByRef: arrays and records are copied, as VBA does. */
export const temp = (v: Value): TempCell =>
	new TempCell(v.vt === 8192 || v.vt === 36 ? copyValue(v) : v);
