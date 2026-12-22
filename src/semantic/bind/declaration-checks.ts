// Compile errors of declarations themselves ([MS-VBAL] 5.2.3, 5.3.1): bounds without values, a
// type-declaration character next to an As clause, and `As New` with what cannot be created.
import type { AsClause, NameRef, Parameter, VariableDeclarator } from '../../lang/index';
import type { DiagnosticSink } from '../diagnostics';
import type { BoundModule } from '../module';
import type { ProjectScope } from '../scope';
import type { TypeResolver } from '../types-resolve';
import { boundsError } from './array-checks';
import { forEachStatement } from './locals';
import { isNotCreatable } from './name-checks';

/** Checks every declaration of a module, those inside its procedures included. */
export function checkDeclarations(
	m: BoundModule,
	project: ProjectScope,
	types: TypeResolver,
	sink: DiagnosticSink,
): void {
	if (m.basic) return;
	const character = (name: NameRef, as: AsClause | null): void => {
		if (name.suffix !== null && as) sink.add(m.name, 'type-character-not-allowed', name.span);
	};
	const variable = (d: Pick<VariableDeclarator, 'name' | 'asClause' | 'dimensions'>): void => {
		character(d.name, d.asClause);
		if (d.asClause?.isNew && isNotCreatable(types, project, d.asClause.type, m))
			sink.add(m.name, 'invalid-use-of-new', d.asClause.span);
		const wrong = d.dimensions && boundsError(d.dimensions.bounds, m.options.base);
		if (wrong) sink.add(m.name, wrong, d.dimensions.span);
	};
	/** A parameter or a result is never created by its declaration. */
	const passed = (name: NameRef, as: AsClause | null): void => {
		character(name, as);
		if (as?.isNew) sink.add(m.name, 'invalid-use-of-new', as.span);
	};
	const parameters = (list: readonly Parameter[]): void => {
		for (const p of list) passed(p.name, p.asClause);
	};
	for (const member of m.ast.members) {
		switch (member.kind) {
			case 'VariableDeclaration':
				member.declarators.forEach(variable);
				break;
			case 'ConstDeclaration':
				for (const d of member.declarators) character(d.name, d.asClause);
				break;
			case 'TypeDeclaration':
				member.members.forEach(variable);
				break;
			case 'EventDeclaration':
				parameters(member.parameters);
				break;
			case 'DeclareStatement':
				passed(member.name, member.returnType);
				parameters(member.parameters);
				break;
			case 'ProcedureDeclaration':
				passed(member.name, member.returnType);
				parameters(member.parameters);
				forEachStatement(member.body, (s) => {
					if (s.kind === 'VariableDeclaration') s.declarators.forEach(variable);
					else if (s.kind === 'ConstDeclaration')
						for (const d of s.declarators) character(d.name, d.asClause);
				});
				break;
			default:
		}
	}
}
