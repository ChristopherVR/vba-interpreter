// Class instances seen from the host, host events handled by WithEvents variables, and runs that
// overlap: the interpreter serializes them, as VBA runs one macro at a time.
import { describe, expect, it } from 'vitest';
import type { VbaSourceModule } from '../exec/index';
import {
	EMPTY,
	hostClass,
	toStr,
	vLng,
	vStr,
	type EventSink,
	type Ref,
	type Value,
	type VbaObject,
} from '../runtime/index';
import { createInterpreter } from './program';

/** The host object of the document module that holds the WithEvents variables. */
const SHEET = hostClass<null>({ name: 'Worksheet', members: {} })(null);

const mod = (name: string, kind: VbaSourceModule['kind'], source: string): VbaSourceModule => ({
	name,
	kind,
	source: source.replace(/\r?\n/g, '\r\n'),
});

describe('interop', () => {
	it('runs Partition with VBA even rounding and Null propagation', async () => {
		const p = createInterpreter({
			modules: [
				mod(
					'Module1',
					'standard',
					`Function Bucket() As String
	Bucket = Partition(19.5, 0, 99, 10)
End Function
Function MissingBucket() As Boolean
	MissingBucket = IsNull(Partition(5, Null, 99, 10))
End Function`,
				),
			],
		});
		expect(await p.run('Bucket')).toMatchObject({ ok: true, value: vStr(' 20: 29') });
		expect(await p.run('MissingBucket')).toMatchObject({ ok: true, value: { vt: 11, v: true } });
	});

	it('hands class instances to the host, which calls their members', async () => {
		const p = createInterpreter({
			modules: [
				mod(
					'Counter',
					'class',
					'Private n As Long\nPublic Sub Add(ByVal k As Long)\n  n = n + k\nEnd Sub\nPublic Property Get Total() As Long\n  Total = n\nEnd Property\n',
				),
				mod(
					'Module1',
					'standard',
					'Function Make() As Counter\n  Set Make = New Counter\n  Make.Add 2\nEnd Function\n',
				),
			],
		});
		const r = await p.run('Make');
		expect(r.ok).toBe(true);
		const o = (r.value as { vt: 9; v: VbaObject }).v;
		expect(o.typeName()).toBe('Counter');
		await o.call('Add', [vLng(5)]);
		expect(await o.get('Total', [])).toEqual(vLng(7));
		// Outside a run the call is a callback run of its own; its failure carries the result.
		await expect(Promise.resolve().then(() => o.get('Nope', []))).rejects.toMatchObject({
			name: 'VbaCallbackFailure',
			result: { status: 'runtime', error: { number: 438 } },
		});
	});

	it('runs WithEvents handlers for a host event source', async () => {
		const sinks = new Set<EventSink>();
		const source = hostClass<null>({
			name: 'Button',
			members: { Caption: { get: () => vStr('OK') } },
			connect: (_s, sink) => {
				sinks.add(sink);
				return () => sinks.delete(sink);
			},
		})(null);
		const printed: string[] = [];
		const p = createInterpreter({
			modules: [
				mod(
					'Sheet1',
					'document',
					'Private WithEvents btn As Button\nSub Hook()\n  Set btn = TheButton\nEnd Sub\nPrivate Sub btn_Click(ByVal times As Long, Cancel As Boolean)\n  Debug.Print btn.Caption; times\n  Cancel = True\nEnd Sub\n',
				),
			],
			documentObjects: { Sheet1: SHEET },
			globals: { TheButton: source },
			session: { debug: { print: (l) => printed.push(l) } },
		});
		expect((await p.run('Hook')).ok).toBe(true);
		expect(sinks.size).toBe(1);
		let cancel: Value = { vt: 11, v: false };
		const ref: Ref = { get: () => cancel, set: (v) => void (cancel = v) };
		const times: Ref = { get: () => vLng(2), set: () => undefined };
		for (const sink of sinks) await sink.fire(source, 'Click', [times, ref]);
		expect(printed).toEqual(['OK 2 ']);
		expect(cancel).toEqual({ vt: 11, v: true });
	});

	it('serializes overlapping runs', async () => {
		const order: string[] = [];
		const host = hostClass<null>({
			name: 'Host',
			members: {
				Log: {
					call: async (_s, args) => {
						await new Promise((r) => setTimeout(r, 2));
						order.push(toStr(args[0] ?? EMPTY));
						return EMPTY;
					},
				},
			},
		})(null);
		const p = createInterpreter({
			modules: [
				mod(
					'Module1',
					'standard',
					'Sub A()\n  Host.Log "a1"\n  Host.Log "a2"\nEnd Sub\nSub B()\n  Host.Log "b1"\nEnd Sub\n',
				),
			],
			globals: { Host: host },
		});
		await Promise.all([p.run('A'), p.run('B')]);
		expect(order).toEqual(['a1', 'a2', 'b1']);
	});
});
