// Type blocks ([MS-VBAL] 5.2.3.3): at least one member, each named once, and no member of a Type
// that is not defined yet or that contains the block itself.
import type { TypeRef } from '../../lang/index';
import type { BoundModule } from '../module';
import type { UdtSymbol } from '../symbols';
import type { StaticType } from '../types';
import { circles, type Reference } from './cycles';
import type { DeclarationContext, ProjectTables } from './declaration-context';

const recordOf = (type: StaticType): UdtSymbol | undefined => {
	const element = type.kind === 'array' ? type.element : type;
	return element.kind === 'udt' ? element.udt : undefined;
};

/** The Types the fields of a Type hold, with where each is named. */
function referencesOf(u: UdtSymbol): Reference<UdtSymbol, TypeRef>[] {
	const out: Reference<UdtSymbol, TypeRef>[] = [];
	u.fields.forEach((field, i) => {
		const to = recordOf(field.type);
		const at = u.declaration.members[i]?.asClause?.type;
		if (to && at) out.push({ to, at });
	});
	return out;
}

/** Whether `to` is `from` itself or a Type written after it in the same module. */
const isForward = (from: UdtSymbol, to: UdtSymbol): boolean =>
	to.module === from.module &&
	to.declaration.span.start.offset >= from.declaration.span.start.offset;

export function checkTypes(ctx: DeclarationContext): void {
	const m = ctx.module;
	const enums = new Set(m.enums.map((e) => e.name.toLowerCase()));
	const types = new Set<string>();
	for (const u of m.udts) {
		const { name, members } = u.declaration;
		const key = name.name.toLowerCase();
		if (key !== '' && (types.has(key) || enums.has(key)))
			ctx.report('ambiguous-name', name.span, name.name);
		types.add(key);
		if (members.length === 0) ctx.report('empty-type', name.span);
		const fields = new Set<string>();
		for (const { name: field } of members) {
			const fieldKey = field.name.toLowerCase();
			if (fieldKey !== '' && fields.has(fieldKey))
				ctx.report('duplicate-declaration', field.span, field.name);
			fields.add(fieldKey);
		}
		for (const { to, at } of referencesOf(u))
			if (isForward(u, to)) ctx.report('forward-type-reference', at.span);
	}
}

/** Types of two or more modules that contain each other; in one module that is a forward reference. */
export function checkTypeCycles(modules: readonly BoundModule[], { sink }: ProjectTables): void {
	const all = modules.flatMap((m) => m.udts);
	for (const circle of circles(all, referencesOf)) {
		const names = new Map<string, TypeRef>();
		for (const { from, reference } of circle) names.set(from.module, reference.at);
		if (names.size < 2) continue;
		for (const [module, at] of names) sink.add(module, 'circular-dependency', at.span);
	}
}
