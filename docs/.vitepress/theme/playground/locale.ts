// The regional settings every VBA example runs with, in the tests and on the site: en-US with an
// ISO short date, so dates print the same on every machine.
import { makeLocale } from 'vba-interpreter/runtime';

export const EXAMPLE_LOCALE = makeLocale({
	shortDate: 'yyyy-mm-dd',
	dateOrder: 'ymd',
	dateSep: '-',
});
