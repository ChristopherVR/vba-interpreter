// Reference counting shared by the executors: counting arrays and Collections retain what they
// store and release what they drop, and everything when they go; the termination queue hands each statement what it dropped.
import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { arrayOf } from './array-build';
import { collectionObject } from './collection';
import { ErrObject } from './err-object';
import { makeEnv } from './env';
import { makeLimits } from './limits';
import { VbaAbort, VbaRuntimeError } from './errors';
import {
	TerminationQueue,
	collectTerminations,
	counted,
	escape,
	release,
	retain,
	type Counted,
} from './lifetime';
import { assignRecord, defineUdt, type Udt } from './udt';
import { VT, vArr, vObj } from './value';
import type { Value } from './value';

function tracked(): { value: Value; counts: { refs: number; escaped: boolean } } {
	const counts = { refs: 0, escaped: false };
	const o: Counted = counted({
		retain: () => void counts.refs++,
		release: () => void counts.refs--,
		escape: () => void (counts.escaped = true),
	});
	return { value: { vt: 9, v: o as never }, counts };
}

describe('lifetime', () => {
	it('counts the references a counting array holds', () => {
		const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 2 }], { counting: true });
		const x = tracked();
		const y = tracked();
		a.set([0], x.value);
		a.set([1], x.value);
		expect(x.counts.refs).toBe(2);
		a.set([1], y.value);
		expect([x.counts.refs, y.counts.refs]).toEqual([1, 1]);
		a.redim([{ lo: 0, hi: 0 }], true);
		expect(y.counts.refs).toBe(0);
		a.releaseAll();
		expect(x.counts.refs).toBe(0);
	});

	it('counts a copied array only once a place holds it', () => {
		const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }], { counting: true });
		const x = tracked();
		a.set([0], x.value);
		const copy = { vt: 8192, v: a.copy() } as const;
		expect(x.counts).toEqual({ refs: 1, escaped: false });
		retain(copy);
		retain(copy);
		expect(x.counts.refs).toBe(2);
		release(copy);
		a.releaseAll();
		expect(x.counts.refs).toBe(1);
		release(copy);
		expect(x.counts.refs).toBe(0);
	});

	it('escapes what an array given to a host holds, then and later', () => {
		const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 1 }]);
		const [x, y] = [tracked(), tracked()];
		a.set([0], x.value);
		escape({ vt: 8192, v: a });
		a.set([1], y.value);
		expect([x.counts.escaped, y.counts.escaped]).toEqual([true, true]);
	});

	it('counts the fields of a record, those of nested records and arrays included', () => {
		const inner = defineUdt('Inner', [{ name: 'O', vt: VT.Object }]);
		const outer = defineUdt('Outer', [
			{ name: 'N', vt: VT.Long },
			{ name: 'I', vt: VT.UserDefinedType, type: inner },
			{ name: 'V', vt: VT.Variant },
		]);
		expect(defineUdt('Plain', [{ name: 'N', vt: VT.Long }]).holds).toBe(false);
		expect([inner.holds, outer.holds]).toEqual([true, true]);
		const x = tracked();
		const r = outer.create();
		const kept = { vt: 36, v: r } as const;
		(r.get('I') as { v: Udt }).v.set('O', x.value);
		expect(x.counts.refs).toBe(0);
		retain(kept);
		r.set('V', vArr(arrayOf([x.value])));
		expect(x.counts.refs).toBe(2);
		assignRecord(r, outer.create());
		expect(x.counts.refs).toBe(0);
	});

	it('counts the elements of a fixed array field that takes a whole array', () => {
		const array = () => new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }], { fixed: true });
		const r = defineUdt('R', [{ name: 'A', vt: VT.Array, array }]).create();
		// Owned and let go once while empty: nothing to walk was found.
		retain({ vt: 36, v: r });
		const x = tracked();
		const source = array();
		source.set([0], x.value);
		r.set('A', vArr(source));
		expect(x.counts.refs).toBe(1);
		release({ vt: 36, v: r });
		expect(x.counts.refs).toBe(0);
	});

	it('walks any nesting depth, and charges the work', () => {
		const x = tracked();
		let v = vArr(arrayOf([x.value]));
		for (let i = 0; i < 20_000; i++) {
			const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }]);
			a.put(0, v);
			v = vArr(a);
		}
		retain(v);
		expect(x.counts.refs).toBe(1);
		release(v);
		expect(x.counts.refs).toBe(0);
		const charged: number[] = [];
		const env = makeEnv({ meter: { charge: (n) => void charged.push(n) } });
		const wide = new VbaArray(VT.Variant, [{ lo: 1, hi: 5000 }], { env });
		wide.set([5000], x.value);
		charged.length = 0;
		retain(vArr(wide));
		expect(charged).toEqual([5000]);
	});

	it('retains Collection items until they are removed', () => {
		const c = collectionObject();
		const x = tracked();
		void c.call('Add', [x.value]);
		expect(x.counts.refs).toBe(1);
		void c.call('Remove', [{ vt: 3, v: 1 }]);
		expect(x.counts.refs).toBe(0);
	});

	it('releases the items of a dropped Collection, and takes them back if it lives on', () => {
		const o = collectionObject();
		const c = vObj(o);
		const [x, y] = [tracked(), tracked()];
		retain(c);
		void o.call('Add', [x.value]);
		void o.call('Add', [y.value]);
		expect([x.counts.refs, y.counts.refs]).toEqual([1, 1]);
		release(c);
		expect([x.counts.refs, y.counts.refs]).toEqual([0, 0]);
		// A function result on its way to a variable: the Collection lives on.
		retain(c);
		expect([x.counts.refs, y.counts.refs]).toEqual([1, 1]);
		escape(c);
		release(c);
		expect(x.counts.refs).toBe(1);
	});

	it('collects what a frame and its callees queued since the frame began', () => {
		const q = new TerminationQueue<string>();
		q.push('caller temp', 1);
		const since = q.mark;
		q.push('callee local', 2);
		expect(q.take(2, since)).toEqual(['callee local']);
		expect(q.take(1, 0)).toEqual(['caller temp']);
		expect(q.size).toBe(0);
	});
});

describe('collectTerminations', () => {
	it('releases nested fields before the next owner, including after an asynchronous hook', async () => {
		const q = new TerminationQueue<string>();
		const ran: string[] = [];
		q.push('held', 2);
		const since = q.mark;
		q.push('parent', 2);
		q.push('sibling', 2);
		await collectTerminations(q, 2, since, new ErrObject(), (key) => {
			ran.push(key);
			if (key === 'parent')
				return Promise.resolve().then(() => {
					q.push('first', 2);
					q.push('second', 2);
					q.push('caller', 1);
				});
			if (key === 'first') q.push('grandchild', 2);
			return undefined;
		});
		expect(ran).toEqual(['parent', 'first', 'grandchild', 'second', 'sibling']);
		expect(q.take(0, 0)).toEqual(['held', 'caller']);
	});

	it('bounds a termination hook that continually queues more cleanup', () => {
		const q = new TerminationQueue<number>();
		const env = makeEnv({ limits: makeLimits({ maxIterations: 3 }) });
		const ran: number[] = [];
		q.push(0, 0);
		expect(() =>
			collectTerminations(
				q,
				0,
				0,
				new ErrObject(),
				(n) => {
					ran.push(n);
					q.push(n + 1, 0);
				},
				undefined,
				env,
			),
		).toThrow(expect.objectContaining({ reason: 'limit' }));
		expect(ran).toEqual([0, 1, 2]);
	});

	it('processes a deep chain without growing the JavaScript stack', () => {
		const q = new TerminationQueue<number>();
		q.push(0, 0);
		let last = 0;
		expect(
			collectTerminations(q, 0, 0, new ErrObject(), (n) => {
				last = n;
				if (n < 15_000) q.push(n + 1, 0);
			}),
		).toBeUndefined();
		expect(last).toBe(15_000);
	});

	it('runs what a statement collects in order, waiting for each, and restores Err', async () => {
		const q = new TerminationQueue<string>();
		const err = new ErrObject();
		err.number = 9;
		q.push('outer', 0);
		const since = q.mark;
		q.push('a', 1);
		q.push('b', 2);
		q.push('c', 1);
		const ran: string[] = [];
		const done = collectTerminations(q, 1, since, err, (o) => {
			ran.push(o);
			err.number = 5;
			if (o === 'a') throw new VbaRuntimeError(5);
			if (o === 'b') return Promise.reject(new VbaRuntimeError(6));
			return undefined;
		});
		expect(done).toBeInstanceOf(Promise);
		await done;
		expect(ran).toEqual(['a', 'b', 'c']);
		expect(err.number).toBe(5);
		expect(q.size).toBe(1);
	});

	it('is synchronous when no Terminate waits, and does nothing when nothing is due', () => {
		const q = new TerminationQueue<string>();
		const err = new ErrObject();
		expect(collectTerminations(q, 0, 0, err, () => undefined)).toBeUndefined();
		q.push('x', 0);
		const ran: string[] = [];
		expect(collectTerminations(q, 0, 0, err, (o) => void ran.push(o))).toBeUndefined();
		expect(ran).toEqual(['x']);
	});

	it('rethrows an error that ends the run and runs nothing after it', () => {
		const q = new TerminationQueue<string>();
		const err = new ErrObject();
		q.push('x', 0);
		q.push('y', 0);
		const ran: string[] = [];
		expect(() =>
			collectTerminations(q, 0, 0, err, (o) => {
				ran.push(o);
				throw new VbaAbort('end', 'End');
			}),
		).toThrow(VbaAbort);
		expect(ran).toEqual(['x']);
	});
});
