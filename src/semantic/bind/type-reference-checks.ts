// Type names ([MS-VBAL] 5.6.16.7): what `As` and `New` may name. Only names the project itself
// settles are refused; any other may be a class or an Enum of the host.
import type { AsClause, ReDimClause, Span, TypeRef } from '../../lang/index';
import type { SemanticDiagnosticCode } from '../diagnostics';
import type { BoundModule } from '../module';
import type { ProjectScope } from '../scope';
import type { StaticType } from '../types';
import type { TypeResolver } from '../types-resolve';
import { constantClauses } from './constant-checks';
import type { BindContext } from './context';
import type { DeclarationContext } from './declaration-context';
import { MAX_DIMENSIONS } from './variable-checks';

type Report = (code: SemanticDiagnosticCode, span: Span, detail?: string) => void;

/** Whether a name no type of the project or library has is one of its standard modules. */
const isStandardModule = (project: ProjectScope, ref: TypeRef, type: StaticType): boolean =>
	ref.parts.length === 1 &&
	type.kind === 'object' &&
	type.classModule === null &&
	project.module(ref.name)?.kind === 'standard';

function checkClause(
	clause: AsClause,
	from: BoundModule,
	project: ProjectScope,
	types: TypeResolver,
	report: Report,
): void {
	const ref = clause.type;
	if (ref.builtin === 'Decimal') {
		report('expected-type-name', ref.span);
		return;
	}
	if (types.isAmbiguous(ref, from)) {
		report('ambiguous-name', ref.span, ref.name);
		return;
	}
	const type = types.named(ref, from);
	const isModule = isStandardModule(project, ref, type);
	if (clause.isNew) {
		if (isModule || type.kind !== 'object' || type.className === null)
			report('invalid-use-of-new', ref.span);
	} else if (isModule) report('module-as-type', ref.span);
	else if (ref.name.toLowerCase() === 'vba' && type.kind === 'object' && !project.module(ref.name))
		report('project-as-type', ref.span);
}

/** Every `As` clause of a module's declarations and of its procedures' locals. */
export function checkTypeReferences(ctx: DeclarationContext): void {
	const { project, types } = ctx.tables;
	const report: Report = (code, span, detail) => ctx.report(code, span, detail);
	const check = (clause: AsClause | null | undefined): void => {
		if (clause) checkClause(clause, ctx.module, project, types, report);
	};
	for (const member of ctx.module.ast.members) {
		switch (member.kind) {
			case 'VariableDeclaration':
			case 'ConstDeclaration':
				for (const d of member.declarators) check(d.asClause);
				break;
			case 'TypeDeclaration':
				for (const f of member.members) check(f.asClause);
				break;
			case 'EventDeclaration':
				for (const p of member.parameters) check(p.asClause);
				break;
			default:
		}
	}
	for (const p of ctx.module.procedures) {
		for (const param of p.declaration.parameters) if (!param.asClause?.isNew) check(param.asClause);
		if (!p.declaration.returnType?.isNew) check(p.declaration.returnType);
		for (const v of [...p.locals, ...p.statics]) check(v.declaration?.asClause);
		for (const clause of constantClauses(p.consts).values()) check(clause);
	}
}

/** `New Module1`: a standard module has no instances. */
export function checkNew(ctx: BindContext, ref: TypeRef, type: StaticType): void {
	if (!ctx.module.basic && isStandardModule(ctx.scope.project, ref, type))
		ctx.report('invalid-use-of-new', ref.span);
}

/** What one clause of a ReDim gives as type and dimensions. */
export function checkReDim(ctx: BindContext, clause: ReDimClause): void {
	if (ctx.module.basic) return;
	if (clause.bounds.length > MAX_DIMENSIONS) ctx.report('too-many-dimensions', clause.target.span);
	if (clause.asClause && !clause.asClause.isNew)
		checkClause(clause.asClause, ctx.module, ctx.scope.project, ctx.types, (code, span, detail) =>
			ctx.report(code, span, detail),
		);
}
