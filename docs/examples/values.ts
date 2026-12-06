import {
	BINARY_COMPARE,
	TEXT_COMPARE,
	VbaRuntimeError,
	add,
	cat,
	createSession,
	eq,
	fromJs,
	left,
	makeLocale,
	toDbl,
	toStr,
	vCur,
	vInt,
	vStr,
	type Value,
} from 'vba-interpreter/runtime';

// Values are plain tagged objects: `vt` is the VarType number.
const show = (v: Value) => `${v.vt}:${toStr(v)}`;

console.log(show(vInt(42)), show(vStr('42')), show(vCur(12_3400n)), show(fromJs(3_000_000_000)));

// Operators follow VBA's rules: + on two strings concatenates, on a string and a number adds.
console.log(
	show(add(vStr('1'), vStr('2'))),
	show(add(vStr('1'), vInt(2))),
	show(cat(vInt(1), vInt(2))),
);

// Integer arithmetic overflows like VBA (error 6) when both operands are typed Integers.
try {
	add(vInt(32_000), vInt(1_000), true);
} catch (e) {
	if (e instanceof VbaRuntimeError) console.log('error', e.number, e.description);
}

// Comparison takes the module's Option Compare.
console.log(
	toStr(eq(vStr('abc'), vStr('ABC'), BINARY_COMPARE)),
	toStr(eq(vStr('abc'), vStr('ABC'), TEXT_COMPARE)),
);

// Library functions are plain functions; the environment (regional settings, limits, clock)
// is the last argument. A session is an environment.
const german = createSession({ locale: makeLocale({ decimal: ',', thousands: '.' }) });
console.log(
	toStr(left(vStr('Hello'), vInt(2))),
	toDbl(vStr('1,5'), german),
	toStr(fromJs(0.5), german),
);
