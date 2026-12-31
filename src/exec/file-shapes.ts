// What an executor tells the runtime about the variables of Get, Put and Input #, from their
// declared types: the runtime sees only values, which do not say whether a variable is a Variant.
import type { InputKind, RecordShape } from '../runtime/index';
import type { StaticType } from '../semantic/index';

/** The shape of a Get/Put variable: Variant (its VarType is written too) and `String * n`. */
export function recordShapeOf(type: StaticType, fixedLength?: number): RecordShape {
	return {
		variant: type.kind === 'variant',
		...(fixedLength !== undefined ? { fixedLength } : {}),
	};
}

const NUMBERS = new Set([2, 3, 4, 5, 6, 14, 17, 20]);

/** How `Input #` fills a target: a String gets the field's text, a number Val of it, a Variant its value. */
export function inputKindOf(type: StaticType): InputKind {
	if (type.kind !== 'scalar') return 'value';
	if (type.vt === 8) return 'string';
	if (type.vt === 7) return 'date';
	if (type.vt === 11) return 'boolean';
	return NUMBERS.has(type.vt) ? 'number' : 'value';
}
