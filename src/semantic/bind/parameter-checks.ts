// Parameter lists ([MS-VBAL] 5.3.1.5): the order of Optional and ParamArray, what can be passed
// ByVal or left out, and one name for each parameter.
import type { Parameter } from '../../lang/index';
import type { BoundProcedure } from '../procedure';
import type { StaticType } from '../types';
import { checkConversion } from './constant-checks';
import { varyingPart } from './constant-expressions';
import type { DeclarationContext } from './declaration-context';
import { isKnownObject } from './signatures';

export function checkParameters(ctx: DeclarationContext): void {
	for (const p of ctx.module.procedures) {
		const { parameters, returnType } = p.declaration;
		// The value of a Property Let or Set comes after the parameters callers write.
		const takesValue = p.kind === 'PropertyLet' || p.kind === 'PropertySet';
		checkOrder(ctx, takesValue ? parameters.slice(0, -1) : parameters);
		checkNames(ctx, parameters, p);
		p.params.forEach((param) => {
			checkParameter(ctx, param.declaration, param.type);
			if (param.optional && param.defaultValue) checkDefault(ctx, param.type, param.defaultValue);
		});
		if (returnType && (returnType.fixedLength || returnType.isNew))
			ctx.report('syntax-error', returnType.span);
	}
}

/** Reports the first parameter out of place: one mistake often displaces the rest. */
function checkOrder(ctx: DeclarationContext, parameters: readonly Parameter[]): void {
	const paramArray = parameters.find((p) => p.paramArray);
	if (paramArray && parameters.some((p) => p.optional)) {
		ctx.report('paramarray-with-optional', paramArray.span);
		return;
	}
	if (paramArray && paramArray !== parameters.at(-1)) {
		ctx.report('syntax-error', paramArray.span);
		return;
	}
	const optional = parameters.findIndex((p) => p.optional);
	const required = parameters.find((p, i) => optional >= 0 && i > optional && !p.optional);
	if (required) ctx.report('expected-optional', required.span);
}

function checkNames(
	ctx: DeclarationContext,
	parameters: readonly Parameter[],
	p: BoundProcedure | null,
): void {
	const names = new Set<string>(p?.result ? [p.name.toLowerCase()] : []);
	for (const { name } of parameters) {
		const key = name.name.toLowerCase();
		if (key !== '' && names.has(key)) ctx.report('duplicate-declaration', name.span, name.name);
		names.add(key);
	}
}

/** What one parameter may not be, in a procedure or an event. */
export function checkParameter(ctx: DeclarationContext, p: Parameter, type: StaticType): void {
	const at = p.span;
	if (p.asClause && (p.asClause.isNew || p.asClause.fixedLength)) ctx.report('syntax-error', at);
	if (p.paramArray) {
		if (p.passing) ctx.report('syntax-error', at);
		else if (!isVariantArray(ctx, p)) ctx.report('paramarray-type', at);
		return;
	}
	if (p.passing === 'ByVal' && type.kind === 'array') ctx.report('array-by-value', at);
	if (p.passing === 'ByVal' && type.kind === 'udt') ctx.report('record-by-value', at);
	if (p.optional && type.kind === 'array') ctx.report('optional-array', at);
	if (p.optional && type.kind === 'udt') ctx.report('optional-record', at);
}

/** The parameters of an event, which take neither Optional nor ParamArray. */
export function checkEventParameters(
	ctx: DeclarationContext,
	parameters: readonly Parameter[],
	types: readonly StaticType[],
): void {
	checkNames(ctx, parameters, null);
	parameters.forEach((p, i) => {
		if (p.optional || p.paramArray) ctx.report('syntax-error', p.span);
		else checkParameter(ctx, p, types[i] as StaticType);
	});
}

function isVariantArray(ctx: DeclarationContext, p: Parameter): boolean {
	if (!p.isArray) return false;
	if (p.asClause) return p.asClause.type.builtin === 'Variant';
	return p.name.suffix === null && !ctx.module.defTypes.has(p.name.name.charAt(0).toLowerCase());
}

function checkDefault(
	ctx: DeclarationContext,
	type: StaticType,
	value: NonNullable<Parameter['defaultValue']>,
): void {
	const varying = varyingPart(ctx.tables.table, value, false);
	if (varying) ctx.report('constant-expression-required', varying.span);
	else if (isKnownObject(type)) {
		if (value.kind !== 'NothingLiteral') ctx.report('type-mismatch', value.span);
	} else checkConversion(ctx, type, value);
}
