import type { ConditionalValue } from './ast/module';

/**
 * The conditional compilation constants VBA predefines, as 64-bit Office for Windows sets them
 * (`True` is -1). Override any of them with `ParseOptions.constants`, for example
 * `{ Win64: false }` for 32-bit Office or `{ Mac: true, Win32: false, Win64: false }`.
 */
export const DEFAULT_CONDITIONAL_CONSTANTS: Readonly<Record<string, ConditionalValue>> =
	Object.freeze({
		VBA6: -1,
		VBA7: -1,
		Win16: 0,
		Win32: -1,
		Win64: -1,
		Mac: 0,
	});

/** A constant table keyed by lower-cased name, booleans as -1 and 0. */
export function constantTable(
	overrides?: Readonly<Record<string, ConditionalValue | boolean>>,
): Map<string, ConditionalValue> {
	const table = new Map<string, ConditionalValue>();
	const add = (entries: Readonly<Record<string, ConditionalValue | boolean>>) => {
		for (const [name, value] of Object.entries(entries)) {
			if (typeof value === 'boolean') table.set(name.toLowerCase(), value ? -1 : 0);
			else if (typeof value === 'number' || typeof value === 'string')
				table.set(name.toLowerCase(), value);
		}
	};
	add(DEFAULT_CONDITIONAL_CONSTANTS);
	if (overrides) add(overrides);
	return table;
}
