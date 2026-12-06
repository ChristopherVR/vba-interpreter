import {
	forEachChild,
	parseModule,
	type CallOrIndex,
	type CallStatement,
	type Expression,
} from 'vba-interpreter/lang';

// Find every name a module calls, by walking the tree with an explicit stack.
const { module } = parseModule(
	[
		'Sub Main()',
		'    MsgBox Format(Now(), "yyyy")',
		'    x = Split("a,b", ",")(1)',
		'End Sub',
	].join('\r\n'),
);

const calls = new Set<string>();
const addName = (target: Expression) => {
	if (target.kind === 'Name') calls.add(target.name.name);
};
const stack: Parameters<typeof forEachChild>[0][] = [module];
while (stack.length > 0) {
	const node = stack.pop()!;
	if (node.kind === 'CallOrIndex') addName((node as CallOrIndex).target);
	if (node.kind === 'Call') addName((node as CallStatement).callee);
	forEachChild(node, (child) => stack.push(child));
}
console.log([...calls].sort());
