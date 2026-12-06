import { DEFAULT_CONDITIONAL_CONSTANTS, parseModule } from 'vba-interpreter/lang';

const source = [
	'#If Win64 Then',
	'Private Const Bits = 64',
	'#ElseIf Mac Then',
	'Private Const Bits = "this branch is never parsed: } {"',
	'#Else',
	'Private Const Bits = 32',
	'#End If',
].join('\r\n');

console.log('defaults:', DEFAULT_CONDITIONAL_CONSTANTS);

// 64-bit Office for Windows (the defaults), then 32-bit Office.
for (const constants of [{}, { Win64: false }]) {
	const { module } = parseModule(source, { constants });
	const active = module.members.find((m) => m.kind === 'ConstDeclaration');
	const value = active?.kind === 'ConstDeclaration' ? active.declarators[0]?.value : undefined;
	const lines = module.inactiveRanges.map((r) => `${r.start.line}-${r.end.line}`);
	console.log(
		JSON.stringify(constants),
		'->',
		value?.kind === 'NumberLiteral' ? value.value : value?.kind,
		'inactive lines:',
		lines,
	);
}
