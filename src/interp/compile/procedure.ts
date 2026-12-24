// Compiles one procedure: its body to instructions, and the storage plans of its parameters,
// result, locals and Static locals.
import { MISSING, VT, type Value } from '../../runtime/index';
import type { ParamSymbol, StaticType } from '../../semantic/index';
import type { CompileContext } from './context';
import { ExpressionCompiler } from './expressions';
import { StatementCompiler } from './statements';
import type { CompiledProcedure, ParamPlan } from './types';
import type { ArrayBound } from '../../lang/index';

function paramPlan(ctx: CompileContext, p: ParamSymbol): ParamPlan {
	let omitted: Value | null = null;
	if (p.optional) {
		if (p.defaultValue) omitted = ctx.consts.value(p.defaultValue);
		else if (p.type.kind === 'variant') omitted = MISSING;
	}
	return {
		byRef: p.passing === 'ByRef',
		optional: p.optional,
		paramArray: p.paramArray,
		stores: p.type.kind === 'scalar' ? p.type.vt : p.type.kind === 'object' ? VT.Object : undefined,
		scalar: p.type.kind === 'scalar' && !p.type.fixedLength && !p.paramArray,
		variant: p.type.kind === 'variant' && !p.paramArray,
		check: p.type.kind === 'object' && p.type.className ? ctx.cells.cast(p.type) : null,
		cell: ctx.cells.make(p.type, { bounds: null, isNew: false, base: ctx.module.options.base }),
		omitted,
	};
}

export function compileProcedure(ctx: CompileContext): CompiledProcedure {
	const p = ctx.procedure;
	if (!p) throw new Error('compileProcedure needs a procedure');
	const base = ctx.module.options.base;
	const builder = new StatementCompiler(new ExpressionCompiler(ctx)).body(p.declaration.body);
	const make = (v: { type: StaticType; bounds: readonly ArrayBound[] | null; isNew: boolean }) =>
		ctx.cells.make(v.type, { bounds: v.bounds, isNew: v.isNew, base });
	return {
		bound: p,
		code: builder.code,
		locals: p.locals.map(make),
		statics: p.statics.map(make),
		result: p.result ? make(p.result) : null,
		params: p.params.map((param) => paramPlan(ctx, param)),
	};
}
