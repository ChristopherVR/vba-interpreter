import { describe, expect, it } from 'vitest';
import { parseModule } from '../parse';

const messages = (source: string) => parseModule(source).diagnostics.map((d) => d.message);

describe('conditional compilation values that are no condition', () => {
	it('reports a text that spells no number instead of throwing', () => {
		expect(messages('#If "abc" Then\n#End If')).toEqual(['Type mismatch']);
		expect(messages('#If False Then\n#ElseIf "" Then\n#End If')).toEqual(['Type mismatch']);
		expect(messages('#Const A = "x"\n#If A Then\n#Else\nDim b\n#End If')).toEqual([
			'Type mismatch',
		]);
	});
	it('accepts a text that spells one', () => {
		expect(messages('#If "1" Then\n#ElseIf "True" Then\n#End If')).toEqual([]);
	});
});

describe('#Const takes literals and conditional constants only', () => {
	it('refuses an undefined name and a Const', () => {
		expect(messages('#Const Q = Zork')).toEqual(['Constant expression required']);
		expect(messages('Const K = 1\n#Const Q = K + 1')).toEqual(['Constant expression required']);
	});
	it('accepts defined ones, and an undefined name in #If or in inactive code', () => {
		expect(messages('#Const A = 1\n#Const B = A And Win64\n#If Zork Then\n#End If')).toEqual([]);
		expect(messages('#If False Then\n#Const Q = Zork\n#End If')).toEqual([]);
		expect(parseModule('#Const Q = HOSTED', { constants: { Hosted: true } }).diagnostics).toEqual(
			[],
		);
	});
});
