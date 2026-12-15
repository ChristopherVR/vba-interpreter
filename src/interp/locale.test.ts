import { expect, it } from 'vitest';
import { createInterpreter } from './program';
import { DE_DE, EN_GB, EN_AU, FR_FR, vStr, type VbaLocale } from '../runtime/index';

const fixture = (locale?: VbaLocale) =>
	createInterpreter({
		modules: [
			{
				name: 'Report',
				kind: 'standard',
				source: `Option Explicit
Function Main() As String
 Dim d As Date
 d = CDate("4/3/2024")
 Main = Format$(d, "dddd d mmmm") & "|" & FormatCurrency(-1234.5) & "|" & _
 CStr(WeekdayName(1)) & "|" & Format$(DateSerial(2021,1,1),"ww",vbUseSystemDayOfWeek,vbUseSystem)
End Function
Function Dates() As String
 Dates = CStr(DateValue("29 févr. 2024")) & "|" & CStr(CDbl("1\u202f234,5"))
End Function`,
			},
		],
		...(locale ? { session: { locale } } : {}),
	});

it('keeps locale-dependent parsing, formatting and week defaults separate across concurrent sessions', async () => {
	const results = await Promise.all(
		[fixture(DE_DE), fixture(FR_FR), fixture(EN_GB), fixture(EN_AU), fixture()].map((p) =>
			p.run('Main'),
		),
	);
	expect(results.map((r) => r.value)).toEqual([
		vStr('Montag 4 März|-1.234,50 €|Montag|53'),
		vStr('lundi 4 mars|-1\u202f234,50 €|lundi|53'),
		vStr('Monday 4 March|-£1,234.50|Monday|53'),
		vStr('Monday 4 March|-$1,234.50|Monday|1'),
		vStr('Wednesday 3 April|($1,234.50)|Sunday|1'),
	]);
});

it('converts the same local names and numeric text only in the selected profile', async () => {
	expect(await fixture(FR_FR).run('Dates')).toMatchObject({ value: vStr('29/02/2024|1234,5') });
	expect(await fixture(EN_AU).run('Dates')).toMatchObject({
		status: 'runtime',
		error: { number: 13 },
	});
});
