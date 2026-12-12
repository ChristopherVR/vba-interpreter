import { expect, it } from 'vitest';
import { createInterpreter } from './program';
import { repr } from '../runtime/office-capture/probe';

const cases = [
	['Split("a,b",Null,-2)', 'ERR:5'],
	['Split(Null,",",0,2)', 'ERR:94'],
	['Split("a,b",Null,0,2)', 'ERR:94'],
	['Split(Null,",","bad",2)', 'ERR:13'],
	['Split("a,b",Null,"bad",0)', 'ERR:13'],
	['Split(Null,",",1E20,0)', 'ERR:6'],
	['Split(CVErr(7),",",Null,0)', 'ERR:94'],
	['Split("a,b","",0)', 'String()|0..0:String|a,b'],
	['Split("a,b",",",0)', 'String()|0..-1:'],
	['Split("a,b",Null,0)', 'ERR:94'],
	['Split("",",",-2)', 'ERR:5'],
	['Split("", "",0,0)', 'String()|0..0:String|'],
	['Split("",",",1,2)', 'String()|0..-1:'],
	['Split("a,b",",",1,2)', 'String()|0..0:String|a,b'],
	['Split("a,b",",",0,4)', 'String()|0..-1:'],
	['Split("a,b",",",1,-1)', 'ERR:5'],
	['Split("a,b",Null,1,-1)', 'ERR:5'],
	['Split(Null,Null,0,-1)', 'ERR:94'],
	['Split("aXbxc","x",-1,0)', 'String()|0..1:String|aXb;String|c'],
	['Split("aXbxc","x",-1,1)', 'String()|0..2:String|a;String|b;String|c'],
	['Split("a,b",CVErr(7),1,2)', 'ERR:13'],
	['Split("",CVErr(7),1,2)', 'ERR:13'],
	['Split(CVErr(7),Null,-2,2)', 'ERR:13'],
] as const;

// Captured in desktop Excel 16. Coercion order is separate from expression evaluation order.
it.each(cases)('%s matches desktop VBA', async (expression, expected) => {
	const source = `Public Function Observe() As Variant
Observe = (${expression})
End Function`;
	const program = createInterpreter({
		modules: [{ name: 'ProbeModule', kind: 'standard', source }],
	});
	const result = await program.run('Observe');
	const { value } = result;
	const received =
		result.ok && value !== undefined ? repr(() => value) : `ERR:${result.error?.number}`;
	expect(received).toBe(expected);
});
