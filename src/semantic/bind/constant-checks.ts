// Constants ([MS-VBAL] 5.2.3.2, 5.2.3.4): a Const has a data type, not an object or a record; its
// value and an Enum member's use no variable, call or circle of constants.
import { forEachChild, type AsClause, type Expression, type NameRef } from '../../lang/index';
import type { BoundModule } from '../module';
import type { BindingTable } from '../program';
import type { ConstSymbol, EnumMemberSymbol } from '../symbols';
import type { StaticType } from '../types';
import { NumericConstants, toWhole, varyingPart } from './constant-expressions';
import { circles, type Reference } from './cycles';
import type { DeclarationContext, ProjectTables } from './declaration-context';
import { isKnownObject } from './signatures';

const LIMITS: Readonly<Record<string, readonly [number, number]>> = {
	Byte: [0, 255],
	Integer: [-32768, 32767],
	Long: [-2147483648, 2147483647],
};

const NUMERIC = new Set(
	'Byte Integer Long LongLong LongPtr Single Double Currency Decimal'.split(' '),
);

/** The Const statements of a module and of its procedures. */
export function checkConstants(ctx: DeclarationContext): void {
	const { consts, procedures } = ctx.module;
	for (const list of [consts, ...procedures.map((p) => p.consts)]) {
		const clauses = constantClauses(list);
		for (const c of list) checkConstant(ctx, c, clauses.get(c.nameRef));
	}
}

/** The `As` clause of each constant that has one, by its name node. */
export function constantClauses(consts: readonly ConstSymbol[]): Map<NameRef, AsClause> {
	const out = new Map<NameRef, AsClause>();
	for (const declaration of new Set(consts.map((c) => c.declaration)))
		for (const d of declaration.declarators) if (d.asClause) out.set(d.name, d.asClause);
	return out;
}

function checkConstant(
	ctx: DeclarationContext,
	c: ConstSymbol,
	clause: AsClause | undefined,
): void {
	const type = c.type;
	if (type && clause && (clause.isArray || type.kind === 'udt' || isKnownObject(type))) {
		ctx.report('invalid-constant-type', clause.type.span);
		return;
	}
	const varying = varyingPart(ctx.tables.table, c.value, true);
	if (varying) ctx.report('constant-expression-required', varying.span);
	else if (type) checkConversion(ctx, type, c.value);
}

/**
 * A constant the declared type cannot take: a number out of its range, or a string literal that
 * is no number in any regional setting.
 */
export function checkConversion(ctx: DeclarationContext, type: StaticType, e: Expression): void {
	if (type.kind !== 'scalar') return;
	let literal = e;
	while (literal.kind === 'Paren') literal = literal.expression;
	if (literal.kind === 'StringLiteral') {
		if (NUMERIC.has(type.name) && !/[\p{Nd}&]/u.test(literal.value))
			ctx.report('type-mismatch', e.span);
		return;
	}
	const range = LIMITS[type.name];
	const n = range && new NumericConstants(ctx.tables.table).valueOf(e);
	if (!range || n === undefined) return;
	const whole = toWhole(n);
	if (whole < range[0] || whole > range[1]) ctx.report('overflow', e.span);
}

type Declared = ConstSymbol | EnumMemberSymbol;

/** The constants and Enum members an expression names. */
function referencesIn(table: BindingTable, value: Expression): Reference<Declared, Expression>[] {
	const out: Reference<Declared, Expression>[] = [];
	const pending = [value];
	for (let e = pending.pop(); e; e = pending.pop()) {
		const b = table.bindings.get(e);
		if (b?.kind === 'const' || b?.kind === 'enumMember') out.push({ to: b.symbol, at: value });
		else forEachChild(e, (child) => pending.push(child as Expression));
	}
	return out;
}

/** Constants and Enum members whose values need each other, in one module or across modules. */
export function checkConstantCycles(
	modules: readonly BoundModule[],
	{ table, sink }: ProjectTables,
): void {
	const nodes = modules.flatMap((m): Declared[] => [
		...m.consts,
		...m.enums.flatMap((e) => e.members),
	]);
	const found = circles<Declared, Expression | null>(nodes, (node) => {
		if (node.value) return referencesIn(table, node.value);
		return node.kind === 'enumMember' && node.previous ? [{ to: node.previous, at: null }] : [];
	});
	for (const circle of found) {
		// One report in each module the circle passes through, on the value the walk came to last.
		const values = new Map<string, Expression>();
		for (const { from, reference } of circle)
			if (reference.at) values.set(from.module, reference.at);
		for (const [module, at] of values) sink.add(module, 'circular-dependency', at.span);
	}
}
