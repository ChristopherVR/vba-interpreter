import type { ModuleMember } from './ast/declarations';
import type { ModuleKind, ModuleNode } from './ast/module';

const CLASS_ATTRIBUTES = new Set([
	'vb_predeclaredid',
	'vb_exposed',
	'vb_creatable',
	'vb_globalnamespace',
]);

/** The string value of the module attribute `name` (lower-cased), if set. */
export function attributeText(members: readonly ModuleMember[], name: string): string | null {
	for (const member of members) {
		if (member.kind !== 'AttributeStatement' || member.name.toLowerCase() !== name) continue;
		const value = member.values[0];
		if (value?.kind === 'StringLiteral') return value.value;
	}
	return null;
}

/**
 * The kind of a module whose caller does not know it: a `Begin {clsid}` form header makes a
 * form, `VB_Base` a document module, and `VERSION ... CLASS` or class attributes a class.
 */
export function inferModuleKind(module: Pick<ModuleNode, 'header' | 'members'>): ModuleKind {
	if (module.header?.block?.type?.startsWith('{')) return 'form';
	if (attributeText(module.members, 'vb_base') !== null) return 'document';
	if (module.header?.isClass) return 'class';
	const classAttribute = module.members.some(
		(m) => m.kind === 'AttributeStatement' && CLASS_ATTRIBUTES.has(m.name.toLowerCase()),
	);
	return classAttribute ? 'class' : 'standard';
}
