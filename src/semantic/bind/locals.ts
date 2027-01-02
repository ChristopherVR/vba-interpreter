// Procedure-level declarations: parameters, `Dim`/`Static` locals, local constants and labels. A
// local is visible in the whole procedure, so they are collected before the body is bound.
import type {
	ArrayBound,
	AsClause,
	ConstDeclaration,
	ConstantDeclarator,
	NameRef,
	Statement,
	VariableDeclarator,
} from '../../lang/index';
import { UsageFacts, type ConstSymbol, type VariableSymbol } from '../symbols';
import type { BindContext } from './context';

/** The statement lists nested in a statement (If branches, loop bodies, Case bodies). */
export function nestedBodies(s: Statement): (readonly Statement[])[] {
	switch (s.kind) {
		case 'If':
			return [...s.branches.map((b) => b.body), ...(s.elseBody ? [s.elseBody] : [])];
		case 'SelectCase':
			return [...s.cases.map((c) => c.body), ...(s.elseBody ? [s.elseBody] : [])];
		case 'For':
		case 'ForEach':
		case 'DoLoop':
		case 'While':
		case 'With':
			return [s.body];
		default:
			return [];
	}
}

/** Visits every statement of a body, nested ones included, in source order. */
export function forEachStatement(body: readonly Statement[], visit: (s: Statement) => void): void {
	// Recursion depth is bounded by the parser's nesting limit.
	for (const s of body) {
		visit(s);
		for (const inner of nestedBodies(s)) forEachStatement(inner, visit);
	}
}

/** Declares a local variable (or Static local), reporting a duplicate. */
export function declareLocal(
	ctx: BindContext,
	name: NameRef,
	declarator: VariableDeclarator | null,
	asClause: AsClause | null,
	bounds: readonly ArrayBound[] | null,
	isStatic: boolean,
): VariableSymbol | null {
	const p = ctx.procedure;
	if (!p || !ctx.procedureScope) return null;
	const staticStore = isStatic || p.declaration.isStatic;
	const type = ctx.types.declared(name, asClause, bounds, ctx.module);
	const symbol: VariableSymbol = {
		kind: 'variable',
		id: ctx.ids.take(),
		name: name.name,
		scope: staticStore ? 'static' : 'local',
		module: ctx.module.name,
		isPublic: false,
		type,
		bounds,
		isNew: ctx.types.autoNew(asClause, type, ctx.module),
		withEvents: false,
		implicit: false,
		slot: staticStore ? p.statics.length : p.params.length + 1 + p.locals.length,
		declaration: declarator,
		usage: new UsageFacts(),
	};
	if (!ctx.procedureScope.declare(symbol)) {
		ctx.report('duplicate-declaration', name.span, name.name);
		return null;
	}
	if (ctx.outerNames.has(name.name.toLowerCase()))
		ctx.report('duplicate-definition', name.span, name.name);
	(staticStore ? p.statics : p.locals).push(symbol);
	return symbol;
}

export function declareLocalConst(
	ctx: BindContext,
	s: ConstDeclaration,
	d: ConstantDeclarator,
): ConstSymbol | null {
	const p = ctx.procedure;
	if (!p || !ctx.procedureScope) return null;
	const symbol: ConstSymbol = {
		kind: 'const',
		id: ctx.ids.take(),
		name: d.name.name,
		module: ctx.module.name,
		procedure: p.name,
		isPublic: false,
		type: d.asClause ? ctx.types.named(d.asClause.type, ctx.module, d.asClause.fixedLength) : null,
		value: d.value,
		declaration: s,
		nameRef: d.name,
	};
	if (!ctx.procedureScope.declare(symbol)) {
		ctx.report('duplicate-declaration', d.name.span, d.name.name);
		return null;
	}
	if (ctx.outerNames.has(d.name.name.toLowerCase()))
		ctx.report('duplicate-definition', d.name.span, d.name.name);
	p.consts.push(symbol);
	return symbol;
}

/** Collects labels of a body before it is bound (GoTo may jump forward), and what loops count with. */
export function collectLocals(ctx: BindContext, body: readonly Statement[]): void {
	const p = ctx.procedure;
	if (!p) return;
	forEachStatement(body, (s) => {
		const counter = s.kind === 'For' ? s.counter : s.kind === 'ForEach' ? s.element : null;
		if (counter?.kind === 'Name') ctx.variableNames.add(counter.name.name.toLowerCase());
		if (s.kind === 'Assignment' && s.target.kind === 'Name')
			ctx.assignedNames.add(s.target.name.name.toLowerCase());
		if (s.kind === 'Label') {
			const key = s.label.name.toLowerCase();
			if (p.labels.has(key)) ctx.report('duplicate-declaration', s.label.span, s.label.name);
			else p.labels.set(key, s);
			if (s.label.isLineNumber) p.facts.hasLineNumbers = true;
		}
	});
}
