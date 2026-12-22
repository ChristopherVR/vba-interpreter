// Compile errors of a declared name ([MS-VBAL] 5.2.3, 5.3.1): a type-declaration character next to
// an As clause.
import type { AsClause, NameRef, Parameter, VariableDeclarator } from '../../lang/index';
import type { DiagnosticSink } from '../diagnostics';
import type { BoundModule } from '../module';
import { forEachStatement } from './locals';

/** Checks every declaration of a module, those inside its procedures included. */
export function checkDeclarators(m: BoundModule, sink: DiagnosticSink): void {
	if (m.basic) return;
	const character = (name: NameRef, as: AsClause | null): void => {
		if (name.suffix !== null && as) sink.add(m.name, 'type-character-not-allowed', name.span);
	};
	const variable = (d: Pick<VariableDeclarator, 'name' | 'asClause'>): void =>
		character(d.name, d.asClause);
	const parameters = (list: readonly Parameter[]): void => {
		for (const p of list) character(p.name, p.asClause);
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
				character(member.name, member.returnType);
				parameters(member.parameters);
				break;
			case 'ProcedureDeclaration':
				character(member.name, member.returnType);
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
