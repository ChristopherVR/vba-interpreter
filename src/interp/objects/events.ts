// `WithEvents` variables ([MS-VBAL] 5.2.3.1.4): storing an object connects the module's
// `<variable>_<event>` handlers to it, and replacing it disconnects them.
import type { EventSink, Ref, Value } from '../../runtime/index';
import type { BoundProcedure } from '../../semantic/index';
import { andThen } from '../async';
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
): EventSink {
	return {
		fire(_source, event, args: readonly Ref[]) {
			const h = handlers.get(event.toLowerCase());
			if (!h) return undefined;
			const params = args.slice(0, h.params.length);
			return services.enter(
				(run) => andThen(services.invoke(h, params, [], owner, run), () => undefined),
				undefined,
			);
		},
	};
}
