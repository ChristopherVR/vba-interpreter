// The limit guard ends a wait with cancel or the time limit without leaving the host's Promise
// unhandled: its later rejection must not surface as an unhandled rejection.
import { describe, expect, it } from 'vitest';
import { DEFAULT_EXEC_LIMITS } from './contract';
import { LimitGuard } from './limit-guard';

/** Runs `body`, then reports every unhandled rejection seen within a few event-loop turns. */
async function unhandledDuring(body: () => void): Promise<unknown[]> {
	const seen: unknown[] = [];
	const on = (reason: unknown) => seen.push(reason);
	process.on('unhandledRejection', on);
	try {
		body();
		await new Promise((r) => setTimeout(r, 20));
	} finally {
		process.off('unhandledRejection', on);
	}
	return seen;
}

function rejectLater(): Promise<never> {
	return new Promise((_, reject) => setTimeout(() => reject(new Error('late host failure')), 1));
}

it.each([0, 1, 16, 2048, 2050, 8200])('checks the first statement beyond %i steps', (maxSteps) => {
	const guard = new LimitGuard({ ...DEFAULT_EXEC_LIMITS, maxSteps });
	for (let i = 0; i < maxSteps; i++) guard.step();
	expect(guard.executed).toBe(maxSteps);
	expect(() => guard.step()).toThrow(/step limit/i);
});

describe('LimitGuard.wait', () => {
	it('handles the pending Promise when a cancelled signal stops the wait', async () => {
		const controller = new AbortController();
		controller.abort();
		const guard = new LimitGuard(DEFAULT_EXEC_LIMITS, { signal: controller.signal });
		const seen = await unhandledDuring(() => {
			expect(() => guard.wait(rejectLater())).toThrow(/cancel/i);
		});
		expect(seen).toEqual([]);
	});

	it('handles the pending Promise when the time limit has passed', async () => {
		let t = 0;
		const guard = new LimitGuard({ ...DEFAULT_EXEC_LIMITS, maxMillis: 10 }, {}, () => t);
		t = 100;
		const seen = await unhandledDuring(() => {
			expect(() => guard.wait(rejectLater())).toThrow(/time limit/i);
		});
		expect(seen).toEqual([]);
	});

	it('still rejects with the host error when no check stops the wait', async () => {
		const guard = new LimitGuard(DEFAULT_EXEC_LIMITS);
		await expect(guard.wait(rejectLater())).rejects.toThrow('late host failure');
		guard.close();
	});
});

describe('LimitGuard.poll', () => {
	it('ends a long operation when the run is out of time or cancelled', () => {
		let t = 0;
		const guard = new LimitGuard({ ...DEFAULT_EXEC_LIMITS, maxMillis: 10 }, {}, () => t);
		expect(() => guard.poll()).not.toThrow();
		t = 11;
		expect(() => guard.poll()).toThrow(/Time limit/);
		let cancelled = false;
		const host = new LimitGuard(DEFAULT_EXEC_LIMITS, { isCancelled: () => cancelled });
		expect(() => host.poll()).not.toThrow();
		cancelled = true;
		expect(() => host.poll()).toThrow(/cancel/i);
	});
});
