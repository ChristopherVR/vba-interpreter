import { forEachChild, type Expression } from 'vba-interpreter/lang';
import { bindProgram } from 'vba-interpreter/semantic';

const program = bindProgram(
	[
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Option Explicit',
				'Public Const Rate As Double = 0.2',
				'Function Gross(ByVal net As Currency) As Currency',
				'    Dim factor As Double',
				'    factor = 1 + Rate',
				'    Gross = net * factor + Len(Application.Name)',
				'End Function',
				'Sub Bad()',
				'    total = 1',
				'End Sub',
			].join('\r\n'),
		},
	],
	{ globals: ['Application'] },
);

// Compile errors in the VBA editor's wording (Option Explicit is enforced here).
for (const d of program.diagnostics) console.log(`${d.module} ${d.span.start.line}: ${d.message}`);

// The bound model: modules, procedures, parameters and locals with their static types.
const module1 = program.module('Module1')!;
for (const p of module1.procedures) {
	const params = p.params.map((s) => s.name).join(', ');
	const locals = p.locals.map((s) => s.name).join(', ');
	console.log(`${p.qualifiedName} (${p.kind}) params: [${params}] locals: [${locals}]`);
}

// What every name in Gross refers to, and its static type.
const gross = module1.groups.get('gross')!.method!;
const visit = (node: Parameters<typeof forEachChild>[0]): void => {
	if (node.kind === 'Name') {
		const expression = node as Expression & { kind: 'Name' };
		const binding = program.binding(expression);
		const type = program.typeOf(expression);
		console.log(
			`${expression.name.name}: ${binding?.kind ?? '?'} as ${type.kind === 'scalar' ? type.name : type.kind}`,
		);
	}
	forEachChild(node, visit);
};
for (const statement of gross.declaration.body) visit(statement);
