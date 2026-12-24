// Events ([MS-VBAL] 5.2.4.3, 5.2.3.1.2, 5.3.1.8): Event declarations, WithEvents variables and the
// handlers of a class of the project. The events of a host object or a form are not known here.
import type { BoundModule } from '../module';
import type { EventSymbol } from '../symbols';
import type { StaticType } from '../types';
import type { TypeResolver } from '../types-resolve';
import type { DeclarationContext } from './declaration-context';
import { checkEventParameters } from './parameter-checks';
import { isKnownObject, parametersDiffer, type SignatureParam } from './signatures';

/** The parameters of an event as its handlers must declare them. */
export function eventSignature(
	types: TypeResolver,
	event: EventSymbol,
	owner: BoundModule,
): SignatureParam[] {
	return event.parameters.map((p) => ({
		type: types.declared(p.name, p.asClause, null, owner, p.isArray),
		passing: p.passing ?? 'ByRef',
	}));
}

export function checkEvents(ctx: DeclarationContext): void {
	const m = ctx.module;
	const names = new Set<string>();
	for (const event of m.events) {
		const { name, scope, span, parameters } = event.declaration;
		if (m.kind === 'standard') {
			ctx.report('only-valid-in-object-module', span);
			continue;
		}
		if (scope === 'Private' || scope === 'Global') ctx.report('syntax-error', span);
		if (name.name.includes('_')) ctx.report('invalid-event-name', name.span, name.name);
		const key = name.name.toLowerCase();
		if (key !== '' && names.has(key)) ctx.report('duplicate-declaration', name.span, name.name);
		names.add(key);
		const types = eventSignature(ctx.tables.types, event, m).map((p) => p.type);
		checkEventParameters(ctx, parameters, types);
	}
}

/** The module of a class of the project, unless its source could not be read in full. */
function classOf(ctx: DeclarationContext, type: StaticType): BoundModule | undefined {
	if (type.kind !== 'object' || !type.classModule) return undefined;
	const m = ctx.tables.project.module(type.classModule);
	return m?.kind === 'class' && !m.hasErrors ? m : undefined;
}

/** A WithEvents variable names one class that has events, and is no array and not `As New`. */
export function checkEventVariables(ctx: DeclarationContext): void {
	if (ctx.module.kind === 'standard') return;
	for (const v of ctx.module.variables) {
		if (!v.withEvents || !v.declaration) continue;
		const { span, asClause } = v.declaration;
		if (v.bounds || asClause?.isNew) {
			ctx.report('syntax-error', span);
			continue;
		}
		const cls = classOf(ctx, v.type);
		const silent = v.type.kind !== 'object' || (isKnownObject(v.type) && !v.type.classModule);
		if (silent || cls?.events.length === 0) ctx.report('no-automation-events', span);
		else if (cls && cls === ctx.module) ctx.report('own-events', span);
	}
}

/** A Sub or Function named `<variable>_<event>` handles that event, so it must fit it. */
export function checkHandlers(ctx: DeclarationContext): void {
	const m = ctx.module;
	if (m.kind === 'standard') return;
	for (const v of m.variables) {
		const owner = v.withEvents ? classOf(ctx, v.type) : undefined;
		if (!owner) continue;
		for (const event of owner.events) {
			const handler = m.groups.get(`${v.name}_${event.name}`.toLowerCase())?.method;
			if (!handler) continue;
			const expected = eventSignature(ctx.tables.types, event, owner);
			if (handler.kind !== 'Sub' || parametersDiffer(expected, handler.params))
				ctx.report('signature-mismatch', handler.declaration.name.span);
		}
	}
}
