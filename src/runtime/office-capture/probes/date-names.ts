import { monthName, weekdayName } from '../../datetime';
import { FALSE, NULL, TRUE, vDbl, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as E, type Probe } from '../probe';

const rows: Probe[] = [];
const m = (id: string, args: string, index: Value, abbr?: Value): void => {
	rows.push({ id: `m.${id}`, vba: `MonthName(${args})`, run: () => monthName(index, abbr, E) });
};
const w = (id: string, args: string, index: Value, abbr?: Value, first?: Value): void => {
	rows.push({
		id: `w.${id}`,
		vba: `WeekdayName(${args})`,
		run: () => weekdayName(index, abbr, first, E),
	});
};
const n = vLng;
const bad = vStr('bad');
const wide = n(32768);
const overflow = vDbl(2147483648);

m('valid', '2', n(2));
m('abbr', '2,True', n(2), TRUE);
m('range', '0,False', n(0), FALSE);
m('bad-abbr-range', '0,"bad"', n(0), bad);
m('null-abbr-range', '0,Null', n(0), NULL);
m('large-index-null-abbr', '32768,Null', wide, NULL);
m('null-index-bad-abbr', 'Null,"bad"', NULL, bad);
m('bad-index-null-abbr', '"bad",Null', bad, NULL);
m('bad-abbr-large-index', '32768,"bad"', wide, bad);
m('large-index', '32768,False', wide, FALSE);
m('overflow-long-index', '2147483648#,False', overflow, FALSE);
m('fractional-index', '1.5,False', vDbl(1.5), FALSE);

w('valid', '1,False,2', n(1), FALSE, n(2));
w('abbr', '1,True,2', n(1), TRUE, n(2));
w('range', '0,False,2', n(0), FALSE, n(2));
w('first-day-range', '1,False,8', n(1), FALSE, n(8));
w('null-abbr-range', '0,Null,1', n(0), NULL, n(1));
w('null-first-range', '0,False,Null', n(0), FALSE, NULL);
w('null-first-bad-abbr', '1,"bad",Null', n(1), bad, NULL);
w('bad-first-null-abbr', '1,Null,"bad"', n(1), NULL, bad);
w('range-first-bad-abbr', '1,"bad",8', n(1), bad, n(8));
w('bad-first-null-index', 'Null,False,"bad"', NULL, FALSE, bad);
w('null-first-bad-index', '"bad",False,Null', bad, FALSE, NULL);
w('bad-abbr-null-index', 'Null,"bad",1', NULL, bad, n(1));
w('null-abbr-bad-index', '"bad",Null,1', bad, NULL, n(1));
w('large-index-null-abbr', '32768,Null,1', wide, NULL, n(1));
w('large-first-bad-abbr', '1,"bad",32768', n(1), bad, wide);
w('null-abbr-large-first', '1,Null,32768', n(1), NULL, wide);
w('missing-abbr', '1,,2', n(1), undefined, n(2));
w('large-index', '32768,False,1', wide, FALSE, n(1));
w('overflow-long-index', '2147483648#,False,1', overflow, FALSE, n(1));
w('large-first', '1,False,32768', n(1), FALSE, wide);
w('overflow-long-first', '1,False,2147483648#', n(1), FALSE, overflow);
w('overflow-long-first-bad-abbr', '1,"bad",2147483648#', n(1), bad, overflow);
w('range-first-overflow-long-index', '2147483648#,False,8', overflow, FALSE, n(8));
w('overflow-long-first-bad-index', '"bad",False,2147483648#', bad, FALSE, overflow);
w('explicit-default-first', '1,False,0', n(1), FALSE, n(0));
w('omitted-first', '1,False', n(1), FALSE);
w('fractional-first', '1,False,1.5', n(1), FALSE, vDbl(1.5));
w('fractional-index', '1.5,False,2', vDbl(1.5), FALSE, n(2));

export const probes: readonly Probe[] = rows;
