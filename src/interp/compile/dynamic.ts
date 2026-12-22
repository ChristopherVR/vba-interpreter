// Names declared nowhere in the project, resolved at run time ([MS-VBAL] 5.6.10 with the host's
// global object): a member of the document module's host object, then a member of the host's
// global object, then (without Option Explicit) an implicit local. A 438 from an object is
// remembered per name for the rest of the run, so a local used in a loop asks the host once per
// run; the next run asks again (the host may have gained the member).
import { VbaRuntimeError, type Ref, type Value, type VbaObject } from '../../runtime/index';
import type { VariableSymbol } from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import type { NamedRefs } from '../objects/class-instance';
import type { Frame } from '../frame';
import { indexValue, letRef, member, objectOf } from '../objects/members';
import type { CompileContext } from './context';
import type { Access } from './types';
import { variableRef, type RefAt } from './variables';

const is438 = (e: unknown): boolean => e instanceof VbaRuntimeError && e.number === 438;

/** What is known about one undeclared name in one procedure. */
class DynamicName {
	private readonly onDocument: boolean;
	private readonly onGlobal: boolean;
	/** The run in which the document object, or the global object, answered 438 for the name. */
	documentMiss: object | null = null;
	globalMiss: object | null = null;
	readonly local: RefAt | null;

	constructor(
		ctx: CompileContext,
		readonly name: string,
		document: boolean,
		fallback: VariableSymbol | null,
	) {
		this.onDocument = document;
		this.onGlobal = ctx.services.host.globalObject !== undefined;
		this.local = fallback ? variableRef(ctx, fallback) : null;
	}

	/** Whether to look on the document's host object in `run`. */
	askDocument(run: object): boolean {
		return this.onDocument && this.documentMiss !== run;
	}

	askGlobal(run: object): boolean {
		return this.onGlobal && this.globalMiss !== run;
	}

	/** Whether the name is the implicit local in `run` (no host object has it). */
	isLocal(run: object): boolean {
		return !this.askDocument(run) && !this.askGlobal(run) && this.local !== null;
	}
}

export class DynamicNames {
	private readonly names = new Map<string, DynamicName>();

	constructor(private readonly ctx: CompileContext) {}

	of(name: string, document: boolean, fallback: VariableSymbol | null): DynamicName {
		const key = name.toLowerCase();
		let n = this.names.get(key);
		if (!n) {
			n = new DynamicName(this.ctx, name, document, fallback);
			this.names.set(key, n);
		}
		return n;
	}

	/** Reads, calls or assigns the name, with arguments (`Range("A1")`) or without. */
	access(
		n: DynamicName,
		f: Frame,
		access: Access,
		refs: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value?: Value,
	): MaybeValue {
		return this.attempt(n, f, access, refs, named, value, 0);
	}

	private attempt(
		n: DynamicName,
		f: Frame,
		access: Access,
		refs: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
		stage: number,
	): MaybeValue {
		const host = this.ctx.services.host;
		if (stage === 0 && n.askDocument(f.run) && f.me) {
			const r = this.tryOn(f.me, n, f, access, refs, named, value, () => (n.documentMiss = f.run));
			if (r !== MISS)
				return r instanceof Promise
					? r.then((v) => (v === MISS ? this.attempt(n, f, access, refs, named, value, 1) : v))
					: r;
		}
		if (stage <= 1 && n.askGlobal(f.run) && host.globalObject) {
			const r = this.tryOn(
				host.globalObject,
				n,
				f,
				access,
				refs,
				named,
				value,
				() => (n.globalMiss = f.run),
			);
			if (r !== MISS)
				return r instanceof Promise
					? r.then((v) => (v === MISS ? this.local(n, f, access, refs, named, value) : v))
					: r;
		}
		return this.local(n, f, access, refs, named, value);
	}

	private tryOn(
		o: VbaObject,
		n: DynamicName,
		f: Frame,
		access: Access,
		refs: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
		miss: () => void,
	): MaybeValue | typeof MISS {
		try {
			const r = member(o, n.name, access, refs, named, f.run, value);
			if (r instanceof Promise)
				return r.catch((e: unknown) => {
					if (!is438(e)) throw e;
					miss();
					return MISS as unknown as Value;
				});
			return r;
		} catch (e) {
			if (!is438(e)) throw e;
			miss();
			return MISS;
		}
	}

	private local(
		n: DynamicName,
		f: Frame,
		access: Access,
		refs: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
	): MaybeValue {
		if (!n.local) throw new VbaRuntimeError(438, `Variable not defined (${n.name})`);
		const cell = n.local(f);
		if (named) {
			const held = cell.get();
			if (held.vt !== 9) throw new VbaRuntimeError(13);
			const how = access === 'call' ? 'get' : access;
			return member(objectOf(held), '', how, refs, named, f.run, value);
		}
		if (access === 'let' || access === 'set') {
			if (refs.length > 0) {
				const target = cell.get();
				return andThen(
					indexValue(
						target,
						refs.map((r) => r?.get() ?? { vt: 0 }),
						refs,
						f,
						access,
						value,
					),
					(v) => v,
				);
			}
			if (access === 'let') return letRef(cell, value ?? { vt: 0 }, f.run);
			cell.set(value ?? { vt: 0 });
			return { vt: 0 };
		}
		const v = cell.get();
		if (refs.length === 0) return v;
		return indexValue(
			v,
			refs.map((r) => r?.get() ?? { vt: 0 }),
			refs,
			f,
		);
	}
}

const MISS = Object.freeze({ vt: -1 }) as unknown as Value;
