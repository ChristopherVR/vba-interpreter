// Where a module's declarations may stand ([MS-VBAL] 5.2): one Option statement of each kind, Def
// statements before the variables, Option Base before the arrays it applies to, and every
// declaration before the first procedure. Each rule is one the reference states outright; what it
// leaves open (Option Explicit after a Dim, Option Base after a Type with arrays) is accepted.
import type { ModuleMember } from '../../lang/index';
import { defTypeLetters } from '../def-types';
import type { DiagnosticSink } from '../diagnostics';
import type { BoundModule } from '../module';

const OPTIONS: ReadonlySet<ModuleMember['kind']> = new Set([
	'OptionBase',
	'OptionCompare',
	'OptionExplicit',
	'OptionPrivateModule',
]);

/** Checks the order and the kinds of a module's members. Plain Basic has rules of its own. */
export function checkModuleRules(m: BoundModule, sink: DiagnosticSink): void {
	if (m.basic) return;
	const options = new Set<ModuleMember['kind']>();
	const letters = new Set<string>();
	let variables = false;
	let arrays = false;
	let procedures = false;
	for (const member of m.ast.members) {
		if (member.kind === 'ProcedureDeclaration') {
			procedures = true;
			if (member.scope === 'Friend' && m.kind === 'standard')
				sink.add(m.name, 'only-valid-in-object-module', member.name.span);
			continue;
		}
		if (member.kind === 'AttributeStatement') continue;
		if (procedures) {
			sink.add(m.name, 'declaration-after-procedure', member.span);
			continue;
		}
		if (OPTIONS.has(member.kind)) {
			if (options.has(member.kind)) sink.add(m.name, 'duplicate-option', member.span);
			else if (member.kind === 'OptionBase' && arrays)
				sink.add(m.name, 'array-already-dimensioned', member.span);
			else if (member.kind === 'OptionPrivateModule' && m.kind !== 'standard')
				sink.add(m.name, 'option-private-in-object-module', member.span);
			options.add(member.kind);
		} else if (member.kind === 'DefTypeStatement') {
			const own = defTypeLetters(member);
			if (variables) sink.add(m.name, 'deftype-after-declaration', member.span);
			else if ([...own].some((letter) => letters.has(letter)))
				sink.add(m.name, 'duplicate-deftype', member.span);
			for (const letter of own) letters.add(letter);
		} else if (member.kind === 'VariableDeclaration') {
			variables = true;
			arrays ||= member.declarators.some((d) => (d.dimensions?.bounds.length ?? 0) > 0);
		}
	}
}
