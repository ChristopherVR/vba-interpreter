// Arrays, Collections and fixed-length strings: ReDim Preserve's bound rules (a Variant may move
// the last lower bound, a typed array may not), Collection argument counts and errors, and the
// initial value of a `String * n` field.
import { VbaArray, type Bound } from '../../array';
import { arrayOf } from '../../array-build';
import { toStr } from '../../coerce';
import { collectionObject } from '../../collection';
import { VbaRuntimeError } from '../../errors';
import { defineUdt } from '../../udt';
import { MISSING, VT, vInt, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as L, type Probe } from '../probe';

const probes: Probe[] = [];
const p = (id: string, vba: string, run: () => Value): void => {
	probes.push({ id, vba, run });
};
const s = vStr;
const b = (lo: number, hi: number): Bound => ({ lo, hi });
const text = (v: Value): string => toStr(v, L);

// ReDim Preserve: storage order is kept; only the last dimension may change.
p(
	'redim.variant.array.lower',
	'!Dim w: w = Array(1, 2, 3): ReDim Preserve w(-1 To 1): v = LBound(w) & "|" & UBound(w) & "|" & w(-1) & w(0) & w(1)',
	() => {
		const w = arrayOf([vInt(1), vInt(2), vInt(3)], 0, L);
		w.redim([b(-1, 1)], true, true);
		return s(`${w.lbound(1)}|${w.ubound(1)}|${[-1, 0, 1].map((i) => text(w.get([i]))).join('')}`);
	},
);
p(
	'redim.variant.array.shift',
	'!Dim w: w = Array(1, 2, 3): ReDim Preserve w(5 To 9): v = LBound(w) & "|" & w(5) & w(6) & w(7) & "|" & IsEmpty(w(8))',
	() => {
		const w = arrayOf([vInt(1), vInt(2), vInt(3)], 0, L);
		w.redim([b(5, 9)], true, true);
		return s(
			`${w.lbound(1)}|${[5, 6, 7].map((i) => text(w.get([i]))).join('')}|${w.get([8]).vt === 0 ? 'True' : 'False'}`,
		);
	},
);
p(
	'redim.variant.lower',
	'!Dim w: ReDim w(1 To 3): w(1) = 7: ReDim Preserve w(0 To 3): v = LBound(w) & "|" & w(0) & "|" & w(1)',
	() => {
		const w = new VbaArray(VT.Variant, [b(1, 3)], { env: L });
		w.set([1], vInt(7));
		w.redim([b(0, 3)], true, true);
		return s(`${w.lbound(1)}|${text(w.get([0]))}|${text(w.get([1]))}`);
	},
);
p(
	'redim.variant.2d.last',
	'!Dim w: ReDim w(1 To 2, 1 To 2): w(1, 1) = 5: w(2, 1) = 6: ReDim Preserve w(1 To 2, 0 To 2): v = LBound(w, 2) & "|" & w(1, 0) & w(2, 0) & "|" & w(1, 1)',
	() => {
		const w = new VbaArray(VT.Variant, [b(1, 2), b(1, 2)], { env: L });
		w.set([1, 1], vInt(5));
		w.set([2, 1], vInt(6));
		w.redim([b(1, 2), b(0, 2)], true, true);
		return s(`${w.lbound(2)}|${text(w.get([1, 0]))}${text(w.get([2, 0]))}|${text(w.get([1, 1]))}`);
	},
);
p(
	'redim.variant.2d.shift',
	'!Dim w: ReDim w(1 To 2, 1 To 2): w(1, 1) = 5: w(2, 2) = 8: ReDim Preserve w(1 To 2, 3 To 5): v = w(1, 3) & "|" & w(2, 4)',
	() => {
		const w = new VbaArray(VT.Variant, [b(1, 2), b(1, 2)], { env: L });
		w.set([1, 1], vInt(5));
		w.set([2, 2], vInt(8));
		w.redim([b(1, 2), b(3, 5)], true, true);
		return s(`${text(w.get([1, 3]))}|${text(w.get([2, 4]))}`);
	},
);
p(
	'redim.variant.2d.first',
	'!Dim w: ReDim w(1 To 2, 1 To 2): ReDim Preserve w(0 To 2, 1 To 2): v = LBound(w, 1)',
	() => {
		const w = new VbaArray(VT.Variant, [b(1, 2), b(1, 2)], { env: L });
		w.redim([b(0, 2), b(1, 2)], true, true);
		return vLng(w.lbound(1));
	},
);
p(
	'redim.variant.typed.copy',
	'!Dim w() As Long: ReDim w(1 To 3): w(1) = 4: Dim x: x = w: ReDim Preserve x(0 To 3): v = LBound(x) & "|" & x(0) & x(1)',
	() => {
		const w = new VbaArray(VT.Long, [b(1, 3)], { env: L });
		w.set([1], vLng(4));
		// `x` is a Variant, not an array of Variants: it takes a copy of the array as it is.
		const x = w.copy();
		x.redim([b(0, 3)], true, true);
		return s(`${x.lbound(1)}|${text(x.get([0]))}${text(x.get([1]))}`);
	},
);
for (const [id, type, vt] of [
	['long', 'Long', VT.Long],
	['string', 'String', VT.String],
	['variant', 'Variant', VT.Variant],
] as const) {
	p(
		`redim.typed.${id}.lower`,
		`!Dim w() As ${type}: ReDim w(1 To 3): ReDim Preserve w(0 To 3): v = LBound(w)`,
		() => {
			const w = new VbaArray(vt, [b(1, 3)], { env: L });
			w.redim([b(0, 3)], true);
			return vLng(w.lbound(1));
		},
	);
}
p('redim.typed.rank', '!Dim w(): ReDim w(1 To 3): ReDim Preserve w(1 To 2, 1 To 3): v = 0', () => {
	const w = new VbaArray(VT.Variant, [b(1, 3)], { env: L });
	w.redim([b(1, 2), b(1, 3)], true);
	return vInt(0);
});

// Collections: a late-bound call with the wrong number of arguments raises 450.
const coll = (
	id: string,
	vba: string,
	run: (c: ReturnType<typeof collectionObject>) => Value,
): void =>
	p(`collection.${id}`, `!Dim c As New Collection, o As Object: Set o = c: ${vba}`, () =>
		run(collectionObject(L)),
	);
coll('add.none', 'o.Add: v = c.Count', (c) => {
	c.call('Add', []);
	return c.get('Count', []) as Value;
});
coll('add.too.many', 'o.Add 1, "k", 1, 2, 3: v = c.Count', (c) => {
	c.call('Add', [vInt(1), s('k'), vInt(1), vInt(2), vInt(3)]);
	return c.get('Count', []) as Value;
});
coll('add.missing.item', 'o.Add , "k": v = c.Count', (c) => {
	c.call('Add', [MISSING, s('k')]);
	return c.get('Count', []) as Value;
});
coll('item.none', 'c.Add 1: v = o.Item()', (c) => {
	c.call('Add', [vInt(1)]);
	return c.get('Item', []) as Value;
});
coll('remove.none', 'c.Add 1: o.Remove: v = c.Count', (c) => {
	c.call('Add', [vInt(1)]);
	c.call('Remove', []);
	return c.get('Count', []) as Value;
});
coll('unknown.member', 'o.Nope', (c) => {
	c.call('Nope', []);
	return vInt(0);
});
coll(
	'unknown.member.text',
	'On Error Resume Next: o.Nope: v = Err.Number & "|" & Err.Description',
	(c) => {
		try {
			c.call('Nope', []);
		} catch (e) {
			if (e instanceof VbaRuntimeError) return s(`${e.number}|${e.description}`);
			throw e;
		}
		return s('');
	},
);
coll('let.item', 'c.Add 1: c(1) = 5: v = c(1)', (c) => {
	c.call('Add', [vInt(1)]);
	c.let('', [vInt(1)], vInt(5));
	return c.get('', [vInt(1)]) as Value;
});

// A fixed-length String starts as NULs and pads with spaces when assigned.
const Rec = defineUdt('Rec', [{ name: 'Zip', vt: VT.String, fixedLength: 5 }], L);
p('fixed.string.initial', '!Dim s As String * 5: v = Asc(s) & "|" & Len(s)', () => {
	const zip = Rec.create().get('Zip');
	return s(`${zip.vt === 8 ? zip.v.charCodeAt(0) : -1}|${zip.vt === 8 ? zip.v.length : -1}`);
});
p('fixed.string.assigned', '!Dim s As String * 5: s = "ab": v = "[" & s & "]"', () => {
	const r = Rec.create();
	r.set('Zip', s('ab'));
	return s(`[${text(r.get('Zip'))}]`);
});

export { probes };
