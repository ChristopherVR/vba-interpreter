// Binding of simple names and member accesses ([MS-VBAL] 5.6.10, 5.6.12): locals, the function
// result, module and project members, qualifiers (`Module2.X`, `VBA.Left`, `Colors.Red`,
// `Err.Number`), UDT fields, With members, and what is left to run time.
import type { DictionaryAccess, MemberAccess, NameExpression, NameRef } from '../../lang/index';
import type { Binding } from '../bindings';
import {
	SCRIPTING,
	type LibraryObject,
	fn,
	isLibraryModule,
	libraryEntry,
	libraryMember,
	scriptingMember,
} from '../library/index';
import { PropertyGroup } from '../procedure';
import type { ModuleMemberSymbol } from '../module';
import { memberBinding, isVisible } from '../scope';
import { OBJECT, scalarType, VARIANT, type StaticType } from '../types';
import type { BindContext } from './context';
import { isProjectName, projectMember, qualifiedStatement } from './qualifiers';
import { isSharedEnumMember } from './enum-checks';
import { checkNameUse, checkTypeCharacter, lacksMember } from './name-checks';

/**
 * How a name is used: read, called as a statement, invoked by an enclosing `(args)` (`callee`),
 * assigned, or written before `.member`.
 */
export type NameUse = 'value' | 'call' | 'callee' | 'target' | 'qualifier';

/** The static type a binding gives its node. */
export function bindingType(b: Binding): StaticType {
	switch (b.kind) {
		case 'variable':
		case 'param':
		case 'result':
		case 'implicit':
			return b.symbol.type;
		case 'const':
			return b.symbol.type ?? VARIANT;
		case 'enumMember':
			return scalarType('Long');
		case 'libraryConstant':
			return b.entry.type;
		case 'libraryFunction':
			return b.entry.returns;
		case 'procedure':
			return b.group.reader?.returnType ?? VARIANT;
		case 'udtField':
			return b.field.type;
		case 'me':
			return {
				kind: 'object',
				className: b.module.name,
				classModule: b.module.perInstance ? b.module.name : null,
			};
		case 'module':
		case 'project':
		case 'class':
		case 'documentObject':
		case 'hostGlobal':
			return OBJECT;
		default:
			return VARIANT;
	}
}

/** A library String twin, if the name explicitly ends in `$`. */
function stringTwin(ref: NameRef, lookup: typeof libraryEntry = libraryEntry) {
	return ref.suffix === '$' ? lookup(`${ref.name}$`) : undefined;
}

// These statement names belong to host-backed forms. Only unqualified calls in
// opted-in projects can use them, and declarations still take priority.
const load = fn('Load', null, 'special', 'Object', { async: true, statement: true });
const unload = fn('Unload', null, 'special', 'Object', { async: true, statement: true });

/** Resolves a simple name; reports what cannot be resolved. */
export function bindName(
	ctx: BindContext,
	node: NameExpression,
	use: NameUse,
	hasArgs: boolean,
): Binding {
	const ref = node.name;
	const p = ctx.procedure;
	if (
		p?.result &&
		!hasArgs &&
		use !== 'call' &&
		use !== 'callee' &&
		ref.name.toLowerCase() === p.name.toLowerCase()
	) {
		const result: Binding = { kind: 'result', symbol: p.result, procedure: p };
		checkTypeCharacter(ctx, ref, result);
		return ctx.bind(node, result);
	}
	let found = ctx.scope.lookup(ref.name);
	if (found && ctx.procedureScope && !ctx.procedureScope.lookup(ref.name))
		ctx.outerNames.add(ref.name.toLowerCase());
	// `Left$` names the String twin of `Left`: the library keeps both under their own names.
	if (found && typeof found === 'object' && found.kind === 'libraryFunction') {
		const twin = stringTwin(ref);
		if (twin?.kind === 'function') found = { kind: 'libraryFunction', entry: twin };
	}
	if (found && ctx.procedure && !ctx.module.basic && isSharedEnumMember(ctx, found))
		found = 'ambiguous';
	if (found === 'ambiguous') {
		ctx.report('ambiguous-name', ref.span, ref.name);
		return ctx.bind(node, { kind: 'unresolved', name: ref.name, number: 35 });
	}
	if (found) {
		if (found.kind === 'procedure' || found.kind === 'declare') addCallee(ctx, found);
		if (found.kind === 'hostGlobal') ctx.dynamic();
		checkNameUse(ctx, ref, found, use);
		checkTypeCharacter(ctx, ref, found, (name) => libraryEntry(`${name}$`) !== undefined);
		return ctx.bind(node, found);
	}
	if (ctx.scope.project.host.userForms && ref.suffix === null) {
		const name = ref.name.toLowerCase();
		if (use === 'call' && (name === 'load' || name === 'unload'))
			return ctx.bind(node, { kind: 'libraryFunction', entry: name === 'load' ? load : unload });
	}
	if (use === 'qualifier' && isProjectName(ctx, ref))
		return ctx.bind(node, { kind: 'project', name: ref.name });
	// `IOMode.ForReading`, as `VbMsgBoxResult.vbYes`; alone the name stays free for a variable.
	const entry =
		use === 'qualifier' && ctx.scope.project.host.scripting
			? scriptingMember(SCRIPTING, ref.name)
			: undefined;
	if (entry?.kind === 'object') return ctx.bind(node, { kind: 'libraryObject', entry });
	return ctx.bind(node, undeclared(ctx, ref, use, hasArgs));
}

function addCallee(ctx: BindContext, b: Binding): void {
	if (b.kind !== 'procedure' || !ctx.procedure || ctx.watching) return;
	for (const proc of [b.group.method, b.group.get, b.group.let, b.group.set])
		if (proc) ctx.procedure.facts.callees.add(proc);
}

/**
 * Whether an undeclared name can only be a variable of the procedure, whatever the host has: one
 * that a loop counts with, or that is written with a type-declaration character (`total%`). A
 * name that `DefInt` and the like give a type is one too where the procedure assigns to it, in a
 * standard module of a host that lists its own names.
 */
function isVariable(ctx: BindContext, ref: NameRef): boolean {
	if (ctx.module.basic || !ctx.procedure) return false;
	const key = ref.name.toLowerCase();
	if (ref.suffix !== null || ctx.variableNames.has(key)) return true;
	return (
		ctx.module.kind === 'standard' &&
		ctx.scope.project.host.globals.size > 0 &&
		ctx.assignedNames.has(key) &&
		ctx.types.declared(ref, null, null, ctx.module).kind !== 'variant'
	);
}

/** A name nothing declares: a host member at run time, an implicit local, or a compile error. */
function undeclared(ctx: BindContext, ref: NameRef, use: NameUse, hasArgs: boolean): Binding {
	const callLike = use === 'call' || use === 'callee' || hasArgs;
	const explicit = ctx.module.options.explicit || ctx.watching;
	if (ctx.scope.hasDynamicScope && (callLike || explicit || !isVariable(ctx, ref))) {
		ctx.dynamic();
		const fallback = !explicit ? ctx.fallbackLocal(ref) : null;
		return {
			kind: 'dynamic',
			name: ref.name,
			document: ctx.module.kind === 'document' || ctx.module.kind === 'form',
			fallback,
		};
	}
	if (callLike) {
		if (!ctx.module.basic && ctx.types.hasRecord(ref.name, ctx.module))
			ctx.report('expected-procedure-not-record', ref.span);
		else ctx.report('sub-or-function-not-defined', ref.span, ref.name);
		return { kind: 'unresolved', name: ref.name, number: 35 };
	}
	if (explicit || !ctx.procedure) {
		ctx.report('variable-not-defined', ref.span, ref.name);
		return { kind: 'unresolved', name: ref.name, number: 35 };
	}
	const symbol = ctx.implicitLocal(ref);
	return symbol ? { kind: 'implicit', symbol } : { kind: 'unresolved', name: ref.name, number: 35 };
}

/**
 * Binds `object.member` once the object is bound: a qualified project or library name, a UDT
 * field, or a run-time member.
 */
export function bindMember(
	ctx: BindContext,
	node: MemberAccess,
	objectBinding: Binding | null,
	objectType: StaticType,
	use: NameUse,
): Binding {
	const name = node.member.name;
	usesOwn(ctx, name, objectBinding, objectType);
	const qualified = objectBinding
		? qualifiedMember(ctx, objectBinding, node.member, use)
		: undefined;
	if (qualified) return ctx.bind(node, qualified);
	if (objectType.kind === 'object' && objectType.classModule) {
		const early = classMember(ctx, objectType.classModule, node.member);
		if (early) return ctx.bind(node, early);
	}
	if (objectType.kind === 'udt') {
		const index = objectType.udt.fields.findIndex(
			(f) => f.name.toLowerCase() === name.toLowerCase(),
		);
		const field = objectType.udt.fields[index];
		if (!field) {
			ctx.report('method-or-data-member-not-found', node.member.span, name);
			return ctx.bind(node, { kind: 'unresolved', name, number: 438 });
		}
		const bound: Binding = { kind: 'udtField', field, index };
		checkTypeCharacter(ctx, node.member, bound);
		return ctx.bind(node, bound);
	}
	if (lacksMember(ctx, objectType, name)) {
		ctx.report('method-or-data-member-not-found', node.member.span, name);
		return ctx.bind(node, { kind: 'unresolved', name, number: 438 });
	}
	ctx.dynamic();
	return ctx.bind(node, { kind: 'member', name, objectType, dictionary: false });
}

/**
 * `Me.Total`, `Module1.Total` and `other.Total` in the module that declares it are uses of its name
 * like `Total` itself: a local of that name cannot be declared after them.
 */
function usesOwn(ctx: BindContext, name: string, object: Binding | null, type: StaticType): void {
	const own = ctx.module;
	const isOwn =
		object?.kind === 'me' || object?.kind === 'module' || object?.kind === 'documentObject'
			? object.module === own
			: type.kind === 'object' && type.classModule?.toLowerCase() === own.name.toLowerCase();
	const key = name.toLowerCase();
	if (isOwn && own.members.has(key)) ctx.outerNames.add(key);
}

function qualifiedMember(
	ctx: BindContext,
	object: Binding,
	member: NameRef,
	use: NameUse,
): Binding | undefined {
	const key = member.name.toLowerCase();
	switch (object.kind) {
		case 'module':
		case 'documentObject': {
			const symbol = object.module.members.get(key);
			if (symbol && isVisible(symbol, object.module, ctx.module)) {
				const b = memberBinding(symbol, 'none');
				addCallee(ctx, b);
				return b;
			}
			if (object.kind === 'documentObject') return undefined;
			ctx.report('method-or-data-member-not-found', member.span, member.name);
			return { kind: 'unresolved', name: member.name, number: 438 };
		}
		case 'project': {
			const found = projectMember(ctx, member);
			addCallee(ctx, found);
			return found;
		}
		case 'me': {
			const symbol = object.module.members.get(key);
			if (symbol && !isPublicMember(symbol)) {
				// `Me` is the object's public interface: its Private members are not on it.
				ctx.report('method-or-data-member-not-found', member.span, member.name);
				return { kind: 'unresolved', name: member.name, number: 438 };
			}
			if (symbol) {
				const b = memberBinding(symbol, object.module.perInstance ? 'self' : 'none');
				addCallee(ctx, b);
				return b;
			}
			return undefined;
		}
		case 'enum': {
			const m = object.symbol.members.find((e) => e.name.toLowerCase() === key);
			if (m) return { kind: 'enumMember', symbol: m };
			ctx.report('method-or-data-member-not-found', member.span, member.name);
			return { kind: 'unresolved', name: member.name, number: 438 };
		}
		case 'libraryObject': {
			if (object.entry.name === 'Err' || object.entry.name === 'Debug')
				if (lacksMember(ctx, object.entry.name, member.name)) {
					ctx.report('method-or-data-member-not-found', member.span, member.name);
					return { kind: 'unresolved', name: member.name, number: 438 };
				}
			if (object.entry.name === 'Err') return { kind: 'errMember', name: member.name };
			if (object.entry.name === 'Debug') return { kind: 'debugMember', name: member.name };
			if (object.entry.name === 'Scripting') return scripting(ctx, object.entry, member);
			const owner = object.entry.name;
			const lookup = (name: string) => libraryMember(owner, name);
			const entry =
				stringTwin(member, lookup) ?? lookup(member.name) ?? qualifiedStatement(ctx, owner, key);
			if (
				entry?.kind === 'object' &&
				(isLibraryModule(entry.name) || entry.name === 'Err') &&
				member.suffix === null
			)
				return { kind: 'libraryObject', entry };
			if (entry?.kind === 'function') return { kind: 'libraryFunction', entry };
			if (entry?.kind === 'constant') return { kind: 'libraryConstant', entry };
			ctx.report('method-or-data-member-not-found', member.span, member.name);
			return { kind: 'unresolved', name: member.name, number: 438 };
		}
		default:
			void use;
			return undefined;
	}
}

/** `Scripting.TextCompare`, `Scripting.IOMode.ForReading`. */
function scripting(ctx: BindContext, owner: LibraryObject, member: NameRef): Binding {
	const entry = scriptingMember(owner, member.name);
	if (entry?.kind === 'object') return { kind: 'libraryObject', entry };
	if (entry?.kind === 'constant') return { kind: 'libraryConstant', entry };
	ctx.report('method-or-data-member-not-found', member.span, member.name);
	return { kind: 'unresolved', name: member.name, number: 438 };
}

/** `object!key` or `!key`: the default member with the key as a String. */
export function bindDictionary(
	ctx: BindContext,
	node: DictionaryAccess,
	objectType: StaticType,
): Binding {
	ctx.dynamic();
	return ctx.bind(node, { kind: 'member', name: node.key.name, objectType, dictionary: true });
}

/**
 * `obj.Member` where `obj` is declared as a class of the project that no class implements: the
 * object can only be an instance of that class (or Nothing), so a public procedure binds early
 * (receiver `object`), and a public field is a member read that never waits. A name the class does
 * not have is the editor's compile error. Returns undefined to bind the member late.
 */
function classMember(ctx: BindContext, className: string, member: NameRef): Binding | undefined {
	const project = ctx.scope.project;
	const m = project.module(className);
	if (!m || m.kind !== 'class') return undefined;
	const symbol = m.members.get(member.name.toLowerCase());
	if (!symbol) {
		ctx.report('method-or-data-member-not-found', member.span, member.name);
		return { kind: 'unresolved', name: member.name, number: 438 };
	}
	if (!isPublicMember(symbol)) {
		// A Private member is not part of the class's interface, even through `Me`.
		ctx.report('method-or-data-member-not-found', member.span, member.name);
		return { kind: 'unresolved', name: member.name, number: 438 };
	}
	if (project.isImplemented(m)) return undefined;
	if (symbol instanceof PropertyGroup) {
		const procs = [symbol.method, symbol.get, symbol.let, symbol.set].filter((p) => p !== null);
		// A property with a Private part is bound late (run time raises 438 for that part).
		if (!procs.every((p) => p.isPublic)) return undefined;
		const b: Binding = { kind: 'procedure', group: symbol, receiver: 'object' };
		addCallee(ctx, b);
		return b;
	}
	if (symbol.kind === 'variable' && symbol.isPublic)
		return { kind: 'member', name: member.name, objectType: OBJECT, dictionary: false };
	return undefined;
}

/** A member on the module's public interface: a non-Private procedure (any part of a property) or variable. */
function isPublicMember(symbol: ModuleMemberSymbol): boolean {
	return symbol instanceof PropertyGroup ? symbol.isPublic : symbol.isPublic;
}
