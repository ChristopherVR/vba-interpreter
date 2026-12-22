// `DefInt A-Z` and friends ([MS-VBAL] 5.2.2): the type of the names a module declares without an
// `As` clause or a type suffix, by their first letter.
import type { DefTypeStatement } from '../lang/index';
import type { BoundModule } from './module';
import { OBJECT, VARIANT, scalarType, type ScalarTypeName, type StaticType } from './types';

/** The letters (lower case) a statement's ranges name; `Z-A` is read as `A-Z`. */
export function defTypeLetters(statement: DefTypeStatement): Set<string> {
	const letters = new Set<string>();
	for (const { from, to } of statement.ranges) {
		const a = from.toLowerCase().charCodeAt(0);
		const b = to.toLowerCase().charCodeAt(0);
		const low = Math.max(Math.min(a, b), 97);
		const high = Math.min(Math.max(a, b), 122);
		for (let c = low; c <= high; c++) letters.add(String.fromCharCode(c));
	}
	return letters;
}

/** Records the types a `DefType` statement gives. Letters without an entry stay Variant. */
export function declareDefType(m: BoundModule, statement: DefTypeStatement): void {
	const { type } = statement;
	if (type === 'Variant' || (type === 'Object' && m.basic)) return;
	const scalar = (type === 'LongPtr' ? 'LongLong' : type) as ScalarTypeName;
	for (const letter of defTypeLetters(statement)) {
		if (type === 'Object') m.defObjects.add(letter);
		else m.defTypes.set(letter, scalar);
	}
	// The whole range A-Z also covers the names that start with a letter outside it.
	const whole = statement.ranges.some((r) => r.from === 'A' && r.to === 'Z');
	if (whole && !m.basic) m.defInternational = type === 'Object' ? type : scalar;
}

/** The type of a name declared (or used undeclared) without `As` or a suffix. */
export function defaultType(m: BoundModule, name: string): StaticType {
	const first = name.charAt(0);
	const letter = first.toLowerCase();
	const type =
		first > '\u007f'
			? m.defInternational
			: m.defObjects.has(letter)
				? 'Object'
				: m.defTypes.get(letter);
	if (type === 'Object') return OBJECT;
	return type ? scalarType(type) : VARIANT;
}
