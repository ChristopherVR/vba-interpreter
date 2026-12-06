// Procedure declarations ([MS-VBAL] 5.3.1): each Sub, Function and Property becomes a
// BoundProcedure with its parameters and result variable, grouped by name into a PropertyGroup
// (a Get, Let and Set of one property share one), with its VB_UserMemId attribute (the default
// member, the For Each enumerator).
import type { AttributeStatement, Parameter, ProcedureDeclaration } from '../lang/index';
import type { DiagnosticSink } from './diagnostics';
import type { BoundModule } from './module';
import { BoundProcedure, PropertyGroup } from './procedure';
import { UsageFacts, type IdSource, type ParamSymbol } from './symbols';
import type { TypeResolver } from './types-resolve';
import { VARIANT } from './types';

export class ProcedureDeclarer {
	constructor(
		private readonly ids: IdSource,
		private readonly types: TypeResolver,
		private readonly diagnostics: DiagnosticSink,
	) {}

	/** Declares a procedure: its parameters, result variable, property group and attributes. */
	declare(m: BoundModule, decl: ProcedureDeclaration): void {
		const returns =
			decl.procedureKind === 'Function' || decl.procedureKind === 'PropertyGet'
				? this.types.declared(decl.name, decl.returnType, null, m)
				: null;
		const p = new BoundProcedure(this.ids.take(), m, decl, returns);
		decl.parameters.forEach((param, i) => p.params.push(this.param(m, param, i)));
		if (returns) {
			p.result = {
				kind: 'variable',
				id: this.ids.take(),
				name: decl.name.name,
				scope: 'result',
				module: m.name,
				isPublic: false,
				type: returns,
				bounds: null,
				isNew: false,
				withEvents: false,
				implicit: false,
				slot: p.params.length,
				declaration: null,
				usage: new UsageFacts(),
			};
		}
		m.procedures.push(p);
		const key = decl.name.name.toLowerCase();
		const existing = m.members.get(key);
		let group = existing instanceof PropertyGroup ? existing : undefined;
		if (!group) {
			group = new PropertyGroup(decl.name.name, m);
			if (existing)
				this.diagnostics.add(m.name, 'duplicate-declaration', decl.name.span, decl.name.name);
			else m.members.set(key, group);
			m.groups.set(key, group);
		}
		if (!group.add(p))
			this.diagnostics.add(m.name, 'ambiguous-name', decl.name.span, decl.name.name);
		for (const a of decl.attributes) this.memberAttribute(m, group, a);
	}

	private param(m: BoundModule, param: Parameter, index: number): ParamSymbol {
		const type = param.paramArray
			? { kind: 'array' as const, element: VARIANT, rank: null, fixed: false }
			: this.types.declared(param.name, param.asClause, null, m, param.isArray);
		return {
			kind: 'param',
			id: this.ids.take(),
			name: param.name.name,
			index,
			slot: index,
			passing: param.passing === 'ByVal' ? 'ByVal' : 'ByRef',
			optional: param.optional,
			defaultValue: param.defaultValue,
			paramArray: param.paramArray,
			type,
			declaration: param,
			usage: new UsageFacts(),
		};
	}

	private memberAttribute(m: BoundModule, group: PropertyGroup, a: AttributeStatement): void {
		if (!a.name.toLowerCase().endsWith('.vb_usermemid')) return;
		const v = a.values[0];
		const n =
			v?.kind === 'NumberLiteral'
				? v.value
				: v?.kind === 'Unary' && v.operator === '-' && v.operand.kind === 'NumberLiteral'
					? -v.operand.value
					: undefined;
		if (n === 0) m.defaultMember = group;
		else if (n === -4) m.newEnum = group;
	}
}
