// Module-level declarations ([MS-VBAL] 5.2): options, DefType, variables, constants, enums,
// user-defined types, events, Declare statements, procedures and class attributes. Runs in two
// passes over the project: `collectTypes` first registers every type name (a declaration may name
// a type declared later or in another module), then `declareMembers` resolves everything else.
import type {
	AttributeStatement,
	ModuleMember,
	NameRef,
	Parameter,
	ProcedureDeclaration,
	Span,
} from '../lang/index';
import type { DiagnosticSink } from './diagnostics';
import type { BoundModule, ModuleMemberSymbol } from './module';
import { BoundProcedure, PropertyGroup } from './procedure';
import {
	UsageFacts,
	type ConstSymbol,
	type EnumMemberSymbol,
	type EnumSymbol,
	type IdSource,
	type ParamSymbol,
	type UdtSymbol,
	type VariableSymbol,
} from './symbols';
import type { TypeIndex, TypeResolver } from './types-resolve';
import { scalarType, VARIANT, type ScalarTypeName } from './types';

const isPublicScope = (scope: string | null, standardDefault: boolean): boolean =>
	scope === null ? standardDefault : scope === 'Public' || scope === 'Global';

export class ModuleDeclarer {
	constructor(
		private readonly ids: IdSource,
		private readonly index: TypeIndex,
		private readonly types: TypeResolver,
		private readonly diagnostics: DiagnosticSink,
	) {}

	/** Pass 1: options, DefType, UDT and Enum names. */
	collectTypes(m: BoundModule): void {
		this.index.addModule(m);
		let base: 0 | 1 = 0;
		let compareText = false;
		let explicit = false;
		let privateModule = false;
		for (const member of m.ast.members) {
			switch (member.kind) {
				case 'OptionBase':
					base = member.base;
					break;
				case 'OptionCompare':
					compareText = member.mode === 'Text';
					break;
				case 'OptionExplicit':
					explicit = true;
					break;
				case 'OptionPrivateModule':
					privateModule = true;
					break;
				case 'DefTypeStatement':
					for (const r of member.ranges) this.defType(m, member.type, r.from, r.to);
					break;
				case 'TypeDeclaration': {
					const udt: UdtSymbol = {
						kind: 'udt',
						id: this.ids.take(),
						name: member.name.name,
						module: m.name,
						isPublic: member.scope !== 'Private',
						fields: [],
						declaration: member,
					};
					m.udts.push(udt);
					this.index.addUdt(udt);
					break;
				}
				case 'EnumDeclaration':
					this.declareEnum(m, member);
					break;
				case 'AttributeStatement':
					this.moduleAttribute(m, member);
					break;
				default:
			}
		}
		m.options = { base, compareText, explicit, privateModule };
	}

	private defType(m: BoundModule, type: string, from: string, to: string): void {
		if (type === 'Variant' || type === 'Object') return;
		const t = (type === 'LongPtr' ? 'LongLong' : type) as ScalarTypeName;
		const a = from.toLowerCase().charCodeAt(0);
		const b = to.toLowerCase().charCodeAt(0);
		for (let c = Math.min(a, b); c <= Math.max(a, b) && c - a < 26; c++)
			m.defTypes.set(String.fromCharCode(c), t);
	}

	private moduleAttribute(m: BoundModule, a: AttributeStatement): void {
		if (a.name.toLowerCase() !== 'vb_predeclaredid') return;
		const v = a.values[0];
		m.predeclared = v?.kind === 'BooleanLiteral' && v.value;
	}

	private declareEnum(
		m: BoundModule,
		decl: Extract<ModuleMember, { kind: 'EnumDeclaration' }>,
	): void {
		const members: EnumMemberSymbol[] = [];
		const isPublic = decl.scope !== 'Private';
		let previous: EnumMemberSymbol | null = null;
		for (const em of decl.members) {
			const symbol: EnumMemberSymbol = {
				kind: 'enumMember',
				id: this.ids.take(),
				name: em.name.name,
				enumName: decl.name.name,
				module: m.name,
				value: em.value,
				previous,
				isPublic,
			};
			members.push(symbol);
			previous = symbol;
		}
		const symbol: EnumSymbol = {
			kind: 'enum',
			id: this.ids.take(),
			name: decl.name.name,
			module: m.name,
			isPublic,
			members,
			declaration: decl,
		};
		m.enums.push(symbol);
		this.index.addEnum(symbol);
		this.addMember(m, decl.name, symbol);
		for (const member of members) m.members.set(member.name.toLowerCase(), member);
	}

	/** Pass 2: UDT fields, variables, constants, events, Declares, procedures, Implements. */
	declareMembers(m: BoundModule): void {
		const standard = m.kind === 'standard';
		for (const member of m.ast.members) {
			switch (member.kind) {
				case 'TypeDeclaration':
					this.udtFields(m, member);
					break;
				case 'VariableDeclaration':
					for (const d of member.declarators) {
						const symbol: VariableSymbol = {
							kind: 'variable',
							id: this.ids.take(),
							name: d.name.name,
							scope: m.perInstance ? 'instance' : 'module',
							module: m.name,
							isPublic: member.keyword === 'Public' || member.keyword === 'Global',
							type: this.types.declared(d.name, d.asClause, d.dimensions?.bounds ?? null, m),
							bounds: d.dimensions?.bounds ?? null,
							isNew: d.asClause?.isNew ?? false,
							withEvents: d.withEvents,
							implicit: false,
							slot: m.variables.length,
							declaration: d,
							usage: new UsageFacts(),
						};
						m.variables.push(symbol);
						this.addMember(m, d.name, symbol);
					}
					break;
				case 'ConstDeclaration':
					for (const d of member.declarators) {
						const symbol: ConstSymbol = {
							kind: 'const',
							id: this.ids.take(),
							name: d.name.name,
							module: m.name,
							procedure: null,
							isPublic: isPublicScope(member.scope, false) && standard,
							type: d.asClause
								? this.types.named(d.asClause.type, m, d.asClause.fixedLength)
								: null,
							value: d.value,
							declaration: member,
							nameRef: d.name,
						};
						m.consts.push(symbol);
						this.addMember(m, d.name, symbol);
					}
					break;
				case 'EventDeclaration':
					m.events.push({
						kind: 'event',
						id: this.ids.take(),
						name: member.name.name,
						module: m.name,
						parameters: member.parameters,
						declaration: member,
					});
					break;
				case 'DeclareStatement': {
					const symbol = {
						kind: 'declare' as const,
						id: this.ids.take(),
						name: member.name.name,
						module: m.name,
						isPublic: isPublicScope(member.scope, true),
						declaration: member,
					};
					m.declares.push(symbol);
					this.addMember(m, member.name, symbol);
					this.diagnostics.add(m.name, 'declare-not-supported', member.span, member.name.name);
					break;
				}
				case 'ProcedureDeclaration':
					this.declareProcedure(m, member);
					break;
				case 'ImplementsStatement': {
					const name = member.type.parts.at(-1)?.name ?? member.type.name;
					const target = this.index.classes.get(name.toLowerCase());
					if (target) m.implements.push(target);
					else
						this.diagnostics.add(m.name, 'user-defined-type-not-defined', member.type.span, name);
					break;
				}
				default:
			}
		}
	}

	private udtFields(
		m: BoundModule,
		decl: Extract<ModuleMember, { kind: 'TypeDeclaration' }>,
	): void {
		const udt = m.udts.find((u) => u.declaration === decl);
		if (!udt) return;
		for (const f of decl.members) {
			const bounds = f.dimensions?.bounds ?? null;
			udt.fields.push({
				name: f.name.name,
				type: this.types.declared(f.name, f.asClause, bounds, m),
				bounds,
			});
		}
	}

	private declareProcedure(m: BoundModule, decl: ProcedureDeclaration): void {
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

	/** Records a module-level name, reporting a duplicate. */
	addMember(m: BoundModule, name: NameRef, symbol: ModuleMemberSymbol): void {
		const key = name.name.toLowerCase();
		if (m.members.has(key)) this.reportDuplicate(m, name.span, name.name);
		else m.members.set(key, symbol);
	}

	private reportDuplicate(m: BoundModule, span: Span, name: string): void {
		this.diagnostics.add(m.name, 'duplicate-declaration', span, name);
	}
}

/** The Long type every Enum member has. */
export const ENUM_MEMBER_TYPE = scalarType('Long');
