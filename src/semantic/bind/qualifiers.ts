// Qualifiers that are no declaration ([MS-VBAL] 5.6.10): the project's own name before one of its
// members (`VBAProject.Module2.Foo`), and the statements the library has only after `VBA.`.
import type { NameRef } from '../../lang/index';
import type { Binding } from '../bindings';
import { fn, type LibraryFunction } from '../library/index';
import type { BindContext } from './context';

/** Whether an otherwise undeclared name before a `.` is the project's own. */
export function isProjectName(ctx: BindContext, ref: NameRef): boolean {
	const name = ctx.scope.project.host.projectName;
	return !ctx.module.basic && ref.suffix === null && name?.toLowerCase() === ref.name.toLowerCase();
}

/** What `Project.member` refers to: a module, a Public member of one, or a host object. */
export function projectMember(ctx: BindContext, member: NameRef): Binding {
	const project = ctx.scope.project;
	const found = project.qualified(member.name);
	if (found && found !== 'ambiguous') return found;
	// The host's own objects (`ThisWorkbook`) may be documents of the project.
	if (!found && project.host.globals.has(member.name.toLowerCase())) {
		ctx.dynamic();
		return { kind: 'hostGlobal', name: member.name };
	}
	// A document the host keeps on its global object is known only at run time.
	if (!found && ctx.scope.hasDynamicScope) {
		ctx.dynamic();
		return { kind: 'dynamic', name: member.name, document: false, fallback: null };
	}
	const code = found ? 'ambiguous-name' : 'method-or-data-member-not-found';
	ctx.report(code, member.span, member.name);
	return { kind: 'unresolved', name: member.name, number: 438 };
}

// `VBA.Width 1, 5` is `Width #1, 5`. Unqualified, `Width` is any other name.
const WIDTH = fn('Width', 'fileWidth', 'session', 'FileNumber Width', { statement: true });

/** The entry of a statement that only its qualified form names. */
export function qualifiedStatement(
	ctx: BindContext,
	owner: string,
	key: string,
): LibraryFunction | undefined {
	return owner === 'VBA' && key === 'width' && !ctx.module.basic ? WIDTH : undefined;
}
