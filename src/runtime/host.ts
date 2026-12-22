// The host object protocol: the one interface every object model (Excel, Word, PowerPoint, Visio,
// and the runtime's own Collection) implements, and both executors call. Member names are
// case-insensitive. Any member may answer synchronously or with a Promise (a host behind a Worker,
// a dialog): executors `await` a member call when the result is a Promise. The runtime's own
// synchronous paths (operators reading a default member, scalar.ts) never call a host marked
// `async`, and abort with VbaAbort('internal') if a member answers with a Promise anyway; executors
// resolve object operands with `resolveDefault` first when their host may be asynchronous.
import { VbaRuntimeError } from './errors';
import type { Ref } from './ref';
import type { Value, VObj } from './value';

export { resolveDefault } from './scalar';

/** A result a host may give synchronously or as a Promise. */
export type MaybePromise<T> = T | Promise<T>;

/** What an executor makes of a host's Promise before anything waits for it (it may count waits). */
export type Awaits = <T>(p: Promise<T>) => Promise<T>;

/** Named arguments of a call (`Find(What:="x")`), by lower-case name. */
export type NamedArgs = ReadonlyMap<string, Value>;

/** Receives the events a host object raises (`WithEvents`, document modules). */
export interface EventSink {
	/**
	 * Runs the user's handler for `event`, if any. `args` are reference cells so a handler can set
	 * `Cancel = True`; the host reads them back after the returned value settles.
	 */
	fire(source: VbaObject, event: string, args: readonly Ref[]): MaybePromise<void>;
}

/**
 * The host object protocol: the one interface every object model (and the runtime's own
 * Collection) implements and both executors call. Member names are case-insensitive. Any member
 * may answer with a Promise, which executors await; the runtime's synchronous paths refuse an
 * object marked `async`. Build one with {@link hostClass}, or implement it directly.
 */
export interface VbaObject {
	/**
	 * True when members may answer with a Promise. The runtime's synchronous paths refuse such an
	 * object before calling it, so a member's side effects never run twice or half-way.
	 */
	readonly async?: boolean;
	/** `TypeName(obj)`: the class name, e.g. "Range", "Collection". */
	typeName(): string;
	/**
	 * Property Get or a Function call that returns a value: `obj.Name`, `obj.Item(1)`,
	 * `obj(1)`. `name` is "" for the default member. Unknown members raise error 438.
	 */
	get(name: string, args: readonly Value[], named?: NamedArgs): MaybePromise<Value>;
	/** Property Let: `obj.Name(args) = value`. */
	let(name: string, args: readonly Value[], value: Value, named?: NamedArgs): MaybePromise<void>;
	/** Property Set: `Set obj.Name(args) = object`. */
	set(name: string, args: readonly Value[], value: VObj, named?: NamedArgs): MaybePromise<void>;
	/** A Sub call, or a Function whose result is discarded. Returns the result if any. */
	call(name: string, args: readonly Value[], named?: NamedArgs): MaybePromise<Value>;
	/** `For Each x In obj`; absent means error 438. */
	enumerate?(): Iterable<Value> | AsyncIterable<Value>;
	/** Subscribes to the object's events; returns the function that unsubscribes. */
	connect?(sink: EventSink): () => void;
	/**
	 * The identity `Is` compares. Defaults to the object itself; a host that hands out several
	 * wrappers for one underlying object returns that object here.
	 */
	identity?(): unknown;
}

/**
 * Error 438 for a member an object does not have, with Office's description (which does not name
 * the member). `member` is accepted for callers that have it.
 */
export function noMember(_member?: string): never {
	throw new VbaRuntimeError(438);
}

/** The default member's value. Hosts without one raise 438 from `get('')`. */
export const defaultValue = (o: VbaObject): MaybePromise<Value> => o.get('', []);

/** `a Is b` ([MS-VBAL] 5.6.9.7): both must be objects or Nothing, else error 424. */
export function sameObject(a: Value, b: Value): boolean {
	if (a.vt !== 9 || b.vt !== 9) throw new VbaRuntimeError(424);
	if (a.v === null || b.v === null) return a.v === b.v;
	return (a.v.identity?.() ?? a.v) === (b.v.identity?.() ?? b.v);
}

/** Lists the items of `For Each` over an object: error 438 when it does not enumerate. */
export function enumerateObject(o: VbaObject): Iterable<Value> | AsyncIterable<Value> {
	if (!o.enumerate) throw new VbaRuntimeError(438);
	return o.enumerate();
}

/** Fan-out of a host object's events to every connected sink (hosts embed one). */
export class EventHub {
	private readonly sinks = new Set<EventSink>();

	/** Adds a sink; returns the function that removes it. */
	connect(sink: EventSink): () => void {
		this.sinks.add(sink);
		return () => this.sinks.delete(sink);
	}

	/** Fires an event at every sink in turn, awaiting asynchronous handlers. */
	async raise(source: VbaObject, event: string, args: readonly Ref[]): Promise<void> {
		for (const sink of [...this.sinks]) await sink.fire(source, event, args);
	}

	/** The number of connected sinks. */
	get size(): number {
		return this.sinks.size;
	}
}

/** The `Is` operator as a Boolean value. */
export const is = (a: Value, b: Value): Value => ({ vt: 11, v: sameObject(a, b) });
