// Where Spc and Tab move the print position. With an output line width (`Width #`) a move longer
// than a line is cut to its remainder, and Spc goes on at the start of the next line when the
// rest of this one is too short (the reference's Spc and Tab pages). Columns here are 0-based:
// the number of characters already on the line.
import { chargeWork, type VbaEnv } from './env';
import { checkStringLength } from './limits';

/** A move: whether it starts a new line first, and the spaces it writes. */
export interface PrintMove {
	readonly newLine: boolean;
	readonly spaces: number;
}

const reduce = (n: number, width: number): number => (width > 0 && n > width ? n % width : n);

/** `Spc(n)`; nothing for a count below 1. */
export function spcMove(n: number, column: number, width: number): PrintMove {
	const count = Math.max(0, reduce(n, width));
	const left = Math.max(0, width - column);
	return width > 0 && left < count
		? { newLine: true, spaces: count - left }
		: { newLine: false, spaces: count };
}

/** `Tab(n)`, `n` counting from 1; a column already passed is on the next line. */
export function tabMove(n: number, column: number, width: number): PrintMove {
	const target = Math.max(1, reduce(n, width)) - 1;
	return target < column
		? { newLine: true, spaces: target }
		: { newLine: false, spaces: target - column };
}

/** `count` spaces after `length` characters: error 14 when the text would pass the string limit. */
export function printSpaces(count: number, length: number, env: VbaEnv): string {
	checkStringLength(length + count, env.limits);
	chargeWork(env, count);
	return ' '.repeat(count);
}
