import { describe, expect, it } from 'vitest';
import { dateDiff } from './datetime-calc';
import { partsToSerial } from './date-serial';
import { VbaRuntimeError } from './errors';
import { NULL, vDate, vDbl, vInt, vLng, vStr, type Value } from './value';

const saturday = vDate(partsToSerial(2024, 1, 6));
const sunday = vDate(partsToSerial(2024, 1, 7));

const outcome = (interval: Value, a: Value, b: Value, fd: Value, fw: Value): unknown => {
	try {
		return dateDiff(interval, a, b, fd, fw);
	} catch (error) {
		if (!(error instanceof VbaRuntimeError)) throw error;
		return error.number;
	}
};

describe('DateDiff Excel argument handling', () => {
	it('coerces optional calendar arguments as Long before checking dates or interval', () => {
		expect(outcome(vStr('d'), saturday, sunday, vInt(1), NULL)).toBe(94);
		expect(outcome(vStr('d'), saturday, sunday, vStr('bad'), NULL)).toBe(94);
		expect(outcome(vStr('d'), saturday, sunday, NULL, vStr('bad'))).toBe(13);
		expect(outcome(NULL, saturday, sunday, vStr('bad'), vInt(1))).toBe(13);
		expect(outcome(vStr('d'), saturday, sunday, vDbl(2_147_483_648), vInt(1))).toBe(6);
		expect(outcome(vStr('d'), saturday, sunday, vInt(1), vDbl(2_147_483_648))).toBe(6);
	});

	it('propagates a Null date before coercing the other date or validating the interval', () => {
		expect(outcome(vStr('bad'), vStr('bad'), NULL, vInt(1), vInt(1))).toBe(NULL);
		expect(outcome(vStr('bad'), NULL, vStr('bad'), vInt(1), vInt(1))).toBe(NULL);
		expect(outcome(vStr('bad'), saturday, vStr('bad'), vInt(1), vInt(1))).toBe(13);
		expect(outcome(NULL, saturday, NULL, vInt(1), vInt(1))).toBe(94);
	});

	it('only range-checks the first day for calendar weeks, without using the first week', () => {
		expect(outcome(vStr('d'), saturday, sunday, vDbl(2_147_483_647), vInt(9))).toEqual(vLng(1));
		expect(outcome(vStr('w'), saturday, sunday, vInt(8), vInt(9))).toEqual(vLng(0));
		expect(outcome(vStr('ww'), saturday, sunday, vInt(1), vInt(9))).toEqual(vLng(1));
		expect(outcome(vStr('ww'), saturday, sunday, vInt(2), vInt(9))).toEqual(vLng(0));
		expect(outcome(vStr('ww'), saturday, sunday, vDbl(7.5), vInt(9))).toBe(5);
		expect(outcome(vStr('ww'), saturday, vStr('bad'), vInt(8), vInt(9))).toBe(13);
		expect(outcome(vStr('ww'), NULL, sunday, vInt(8), vInt(9))).toBe(NULL);
	});
});
