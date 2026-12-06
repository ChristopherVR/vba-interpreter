// A tiny in-memory host that exercises the whole host object protocol: properties with and without
// arguments, a default member, methods with named arguments, an asynchronous method, For Each,
// events and identity. Executor tests (in this package and in the compiler) use it.
import { scalar, toDbl, toStr } from './coerce';
import { EventHub, type VbaObject } from './host';
import { hostClass } from './host-class';
import { tempRef } from './ref';
import { EMPTY, vDbl, vObj, vStr, type Value } from './value';

/**
 * The state behind a test application object from {@link createTestApp}. Tests read and change it
 * directly to check what VBA code did.
 */
export interface TestAppState {
	/** The `Name` property, also the default member. */
	name: string;
	/** The values of the `Cells(row, col)` property, keyed by `"row,col"`. */
	readonly cells: Map<string, Value>;
	/** The event hub the `Change` method raises `Changed` through. */
	readonly events: EventHub;
	/** Every method call, for assertions. */
	readonly log: string[];
	/** The application object itself, the source of its events. */
	self?: VbaObject;
}

const makeApp: (state: TestAppState) => VbaObject = hostClass<TestAppState>({
	name: 'TestApp',
	defaultMember: 'Name',
	members: {
		Name: {
			get: (s) => vStr(s.name),
			let: (s, _args, v) => {
				s.name = toStr(scalar(v));
			},
		},
		/** `Cells(row, col)`: an indexed property. */
		Cells: {
			params: ['Row', 'Column'],
			get: (s, args) => s.cells.get(cellKey(args)) ?? EMPTY,
			let: (s, args, v) => {
				s.cells.set(cellKey(args), scalar(v));
			},
		},
		/** `Add(a, b)`: a Function with named parameters. */
		Add: {
			params: ['A', 'B'],
			get: (s, args) => {
				s.log.push('Add');
				return vDbl(toDbl(args[0] ?? EMPTY) + toDbl(args[1] ?? EMPTY));
			},
		},
		/** `Later(x)`: answers asynchronously, like a host behind a Worker. */
		Later: {
			get: async (_s, args) => {
				await Promise.resolve();
				return args[0] ?? EMPTY;
			},
		},
		/** `Me`: returns a new wrapper of the same object (identity must still match). */
		Me: { get: (s): Value => vObj(makeApp(s)) },
		/** `Change(x)`: raises the Changed event with a ByRef Cancel argument; returns Cancel. */
		Change: {
			call: async (s, args) => {
				const cancel = tempRef({ vt: 11, v: false });
				await s.events.raise(s.self as VbaObject, 'Changed', [tempRef(args[0] ?? EMPTY), cancel]);
				return cancel.get();
			},
		},
	},
	enumerate: (s) => [...s.cells.values()],
	identity: (s) => s,
	connect: (s, sink) => s.events.connect(sink),
});

function cellKey(args: readonly Value[]): string {
	return `${toDbl(args[0] ?? EMPTY)},${toDbl(args[1] ?? EMPTY)}`;
}

/**
 * A fresh test application object and its state: a small in-memory host that exercises the whole
 * host object protocol (indexed properties, a default member, named arguments, an asynchronous
 * member, For Each, events and identity). For executor tests.
 */
export function createTestApp(name = 'Test'): { app: VbaObject; state: TestAppState } {
	const state: TestAppState = { name, cells: new Map(), events: new EventHub(), log: [] };
	const app = makeApp(state);
	state.self = app;
	return { app, state };
}
