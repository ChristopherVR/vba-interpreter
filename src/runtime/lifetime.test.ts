// Reference counting shared by the executors: counting arrays and Collections retain what they
// store and release what they drop; the termination queue hands each statement what it dropped.
import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { collectionObject } from './collection';
import { TerminationQueue, counted, type Counted } from './lifetime';
import { VT } from './value';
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

	it('escapes the objects of a counting array that is copied', () => {
		const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }], { counting: true });
		const x = tracked();
		a.set([0], x.value);
		a.shallowCopy();
		expect(x.counts.escaped).toBe(true);
	});

	it('retains Collection items until they are removed', () => {
		const c = collectionObject();
		const x = tracked();
		void c.call('Add', [x.value]);
		expect(x.counts.refs).toBe(1);
		void c.call('Remove', [{ vt: 3, v: 1 }]);
		expect(x.counts.refs).toBe(0);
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
