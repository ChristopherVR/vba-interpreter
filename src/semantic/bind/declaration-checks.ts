// The compile checks on declarations ([MS-VBAL] 5.2, 5.3.1), run after the whole project is bound.
// Each rule lives in its own module and reports only what the declarations settle: a Variant, an
// Object, a host's name or type, and a name resolved at run time are left alone. Plain Basic
// modules are another dialect and are not checked.
import type { BoundModule } from '../module';
import { checkConstantCycles, checkConstants } from './constant-checks';
import { DeclarationContext, type ProjectTables } from './declaration-context';
import { checkEnums } from './enum-checks';
import { checkEvents, checkEventVariables, checkHandlers } from './event-checks';
import { checkImplements } from './interface-checks';
import { checkDirectives, checkFriend } from './module-checks';
import { checkParameters } from './parameter-checks';
import { checkProperties } from './property-checks';
import { checkTypeCycles, checkTypes } from './record-checks';
import { checkTypeReferences } from './type-reference-checks';
import { checkVariables } from './variable-checks';

/** Reports what the declarations of every module get wrong. */
export function checkDeclarations(modules: readonly BoundModule[], tables: ProjectTables): void {
	const checked = modules.filter((m) => !m.basic);
	for (const m of checked) {
		const ctx = new DeclarationContext(m, tables);
		checkDirectives(ctx);
		checkFriend(ctx);
		checkTypeReferences(ctx);
		checkTypes(ctx);
		checkEnums(ctx);
		checkConstants(ctx);
		checkVariables(ctx);
		checkParameters(ctx);
		checkProperties(ctx);
		checkEvents(ctx);
		checkEventVariables(ctx);
		checkHandlers(ctx);
		checkImplements(ctx);
	}
	checkConstantCycles(checked, tables);
	checkTypeCycles(checked, tables);
}
