import { parseExpression } from 'vba-interpreter/lang';

// Date literals are read without looking at the clock or the machine's locale when every
// option is given, so the result is the same on every machine.
const read = (text: string, options = {}) => {
	const { expression } = parseExpression(text, { currentYear: 2026, ...options });
	if (expression.kind !== 'DateLiteral') return expression.kind;
	const { year, month, day } = expression.parts;
	return `${year}-${month}-${day} (serial ${expression.value})`;
};

console.log('#1/2/2003#  ', read('#1/2/2003#'));
console.log('#2003-01-02#', read('#2003-01-02#'));
console.log('#1/2#       ', read('#1/2#'));
console.log('#1/2/49#    ', read('#1/2/49#'));
console.log('#1/2/50#    ', read('#1/2/50#'));
console.log('#1/2/49# max 2029', read('#1/2/49#', { twoDigitYearMax: 2029 }));
console.log('#1/2/2003# dmy first', read('#1/2/2003#', { dateOrder: ['dmy', 'mdy'] }));
