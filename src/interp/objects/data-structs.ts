import { VbaRuntimeError, vObj, type VbaObject, type Value } from '../../runtime/index';
import type { RunContext } from '../run-context';

/** A snapshot of the exact data-type names the host made constructible in Basic. */
export class DataStructs {
	private readonly factories = new Map<string, () => VbaObject>();
	private readonly instances = new WeakSet<VbaObject>();

	constructor(
		entries: Readonly<Record<string, () => VbaObject>> = {},
		private readonly limit = 4096,
	) {
		if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Invalid maxDataStructs');
		const names = Object.keys(entries);
		if (names.length > 256) throw new RangeError('Too many data structure types');
		for (const name of names) {
			const factory = entries[name];
			if (typeof factory !== 'function') throw new TypeError('Expected a data structure factory');
			this.factories.set(name, factory);
		}
	}

	names(): Iterable<string> {
		return this.factories.keys();
	}

	create(name: string, run: RunContext): Value {
		const factory = this.factories.get(name);
		if (!factory) throw new VbaRuntimeError(429);
		if (++run.dataStructs > this.limit) throw new VbaRuntimeError(7);
		const value = factory();
		if (
			!value ||
			this.instances.has(value) ||
			typeof value.get !== 'function' ||
			typeof value.let !== 'function' ||
			typeof value.set !== 'function' ||
			typeof value.call !== 'function' ||
			typeof value.typeName !== 'function'
		)
			throw new VbaRuntimeError(429, 'Expected a fresh data structure');
		this.instances.add(value);
		return vObj(value);
	}
}
