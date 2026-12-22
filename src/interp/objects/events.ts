// `WithEvents` variables ([MS-VBAL] 5.2.3.1.4): storing an object connects the module's
// `<variable>_<event>` handlers to it, and replacing it disconnects them.
import type { EventSink, Ref, Value } from '../../runtime/index';
import type { BoundProcedure } from '../../semantic/index';
import { isTrappable } from '../../exec/outcome';
import type { Services } from '../services';
import { ObjectCell } from '../storage';
import type { ClassInstance } from './class-instance';

export class WithEventsCell extends ObjectCell {
	private disconnect: (() => void) | null = null;

	constructor(
		cast: (v: Value) => Value,
		private readonly sink: EventSink,
		/** Every connected WithEvents variable of the program, for `End`, Reset and dispose. */
		private readonly connections: Set<{ detach(): void }>,
	) {
		super(cast);
	}

	override set(v: Value): void {
		super.set(v);
		this.detach();
		const o = this.value.v;
		if (o && o.connect) {
			this.disconnect = o.connect(this.sink);
			this.connections.add(this);
		}
	}

	/** Disconnects without changing the value. */
	detach(): void {
		this.disconnect?.();
		this.disconnect = null;
		this.connections.delete(this);
	}
}

/** The sink that runs `handlers` (by lower-case event name) on `owner` (null in a module). */
export function handlerSink(
	services: Services,
	handlers: ReadonlyMap<string, BoundProcedure>,
	owner: ClassInstance | null,
	enter: Services['enter'] = (work, halted) => services.enter(work, halted),
): EventSink {
	return {
		fire(_source, event, args: readonly Ref[]) {
			const h = handlers.get(event.toLowerCase());
			if (!h) return undefined;
			const params = args.slice(0, h.params.length);
			return enter((run) => {
				// An error that leaves an event handler is unhandled: no On Error of the code that
				// raised the event traps it, as in Office.
				const unhandled = (e: unknown): never => {
					if (isTrappable(e) && typeof e === 'object' && e !== null) run.untrappable.set(e, null);
					throw e;
				};
				let r;
				try {
					r = services.invoke(h, params, [], owner, run);
				} catch (e) {
					return unhandled(e);
				}
				return r instanceof Promise ? r.then(() => undefined, unhandled) : undefined;
			}, undefined);
		},
	};
}
