// Names declared nowhere in the project, resolved at run time ([MS-VBAL] 5.6.10 with the host's
// global object): a member of the document module's host object, then a member of the host's
// global object, then (without Option Explicit) an implicit local. A 438 from an object is
// remembered per name, so a local used in a loop asks the host once.
import { VbaRuntimeError, type NamedArgs, type Ref, type Value } from '../../runtime/index';
import type { VariableSymbol } from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { indexValue, member } from '../objects/members';
import type { CompileContext } from './context';
import type { Access } from './types';
import { variableRef, type RefAt } from './variables';

const is438 = (e: unknown): boolean => e instanceof VbaRuntimeError && e.number === 438;

/** What is known about one undeclared name in one procedure. */
class DynamicName {
	document: boolean;
	global: boolean;
	readonly local: RefAt | null;

	constructor(
		ctx: CompileContext,
		readonly name: string,
		document: boolean,
		fallback: VariableSymbol | null,
	) {
		this.document = document;
		this.global = ctx.services.host.globalObject !== undefined;
		this.local = fallback ? variableRef(ctx, fallback) : null;
	}

	/** Whether the name is known to be the implicit local. */
	get isLocal(): boolean {
		return !this.document && !this.global && this.local !== null;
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
		named: NamedArgs | undefined,
		value?: Value,
	): MaybeValue {
		return this.attempt(n, f, access, refs, named, value, 0);
	}

	private attempt(
		n: DynamicName,
		f: Frame,
		access: Access,
		refs: readonly (Ref | null)[],
		named: NamedArgs | undefined,
		value: Value | undefined,
		stage: number,
	): MaybeValue {
		const host = this.ctx.services.host;
		if (stage === 0 && n.document && f.me) {
			const r = this.tryOn(f.me, n, f, access, refs, named, value, () => (n.document = false));
			if (r !== MISS)
				return r instanceof Promise
					? r.then((v) => (v === MISS ? this.attempt(n, f, access, refs, named, value, 1) : v))
					: r;
		}
		if (stage <= 1 && n.global && host.globalObject) {
			const r = this.tryOn(
				host.globalObject,
				n,
				f,
				access,
				refs,
				named,
				value,
				() => (n.global = false),
			);
			if (r !== MISS)
				return r instanceof Promise
					? r.then((v) => (v === MISS ? this.local(n, f, access, refs, value) : v))
					: r;
		}
		return this.local(n, f, access, refs, value);
	}

	private tryOn(
		o: NonNullable<import('../../runtime/index').VObj['v']>,
		n: DynamicName,
		f: Frame,
		access: Access,
		refs: readonly (Ref | null)[],
		named: NamedArgs | undefined,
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
		value: Value | undefined,
	): MaybeValue {
		if (!n.local) throw new VbaRuntimeError(438, `Variable not defined (${n.name})`);
		const cell = n.local(f);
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
