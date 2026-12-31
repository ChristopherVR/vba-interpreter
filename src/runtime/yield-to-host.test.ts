import { expect, it } from 'vitest';
import { resting, scheduler } from './yield-to-host';

type Task = () => void;

it('yields with a message where there is no setImmediate, and with the timer where neither is', () => {
	const posted: Task[] = [];
	class MessageChannel {
		port1 = { onmessage: null as Task | null, postMessage: () => undefined };
		port2 = {
			onmessage: null,
			postMessage: () => void posted.push(() => this.port1.onmessage?.()),
		};
	}
	const ran: number[] = [];
	const message = scheduler({ MessageChannel });
	message(() => ran.push(1));
	message(() => ran.push(2));
	expect(ran).toEqual([]);
	for (const p of posted) p();
	expect(ran).toEqual([1, 2]);
	const waits: number[] = [];
	scheduler({ setTimeout: (task, ms) => (waits.push(ms), task()) })(() => ran.push(3));
	scheduler({})(() => ran.push(4));
	expect([ran, waits]).toEqual([[1, 2, 3, 4], [0]]);
});

it('rests on the timer in a loop that only waits', () => {
	let clock = 0;
	let rests = 0;
	const engine = {
		setImmediate: (task: Task) => task(),
		setTimeout: (task: Task) => (rests++, task()),
	};
	const quick = resting(engine, () => clock);
	for (let i = 0; i < 3000; i++) quick(() => undefined);
	expect(rests).toBe(3);
	const working = resting(engine, () => clock++);
	for (let i = 0; i < 50_000; i++) working(() => (clock += 1));
	expect(rests).toBe(3);
});
