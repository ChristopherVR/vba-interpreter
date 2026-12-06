// Binds the statements that move control ([MS-VBAL] 5.4.2): GoTo, GoSub, Return, On ... GoTo,
// On Error, Resume, Exit, Stop and End. Each checks its target (a label the procedure defines,
// a loop or procedure kind it may leave) and records the procedure facts the executors read.
import type { Statement } from '../../lang/index';
import type { StatementBinder, Table } from './statements';

type JumpKind =
	| 'Exit'
	| 'GoTo'
	| 'GoSub'
	| 'Return'
	| 'Stop'
	| 'End'
	| 'OnError'
	| 'Resume'
	| 'OnGoTo';

/** Reports a jump to a label the procedure does not define. */
function checkLabel(
	b: StatementBinder,
	l: { readonly name: string; readonly span: Statement['span']; readonly isLineNumber: boolean },
): void {
	const p = b.expr.ctx.procedure;
	if (!p) return;
	if (l.isLineNumber && (l.name === '0' || l.name === '-1')) return;
	if (!p.labels.has(l.name.toLowerCase())) b.expr.ctx.report('label-not-defined', l.span, l.name);
}

export const JUMP_HANDLERS: Table<JumpKind> = {
	Exit: (b, s) => {
		const p = b.expr.ctx.procedure;
		if (s.target === 'Do' || s.target === 'For') {
			if (!b.expr.ctx.loopStack.includes(s.target))
				b.expr.ctx.report('exit-not-in-loop', s.span, s.target);
			return;
		}
		if (!p) return;
		const kind = p.declaration.procedureKind;
		const fits =
			s.target === 'Sub'
				? kind === 'Sub'
				: s.target === 'Function'
					? kind === 'Function'
					: kind.startsWith('Property');
		if (!fits) b.expr.ctx.report('exit-not-allowed', s.span, s.target);
	},
	GoTo: (b, s) => {
		const f = b.facts();
		if (f) {
			if (s.kind === 'GoSub') f.hasGoSub = true;
			else f.hasGoTo = true;
		}
		checkLabel(b, s.label);
	},
	GoSub: (b, s) => JUMP_HANDLERS.GoTo(b, s),
	Return: () => undefined,
	Stop: (b) => {
		const f = b.facts();
		if (f) f.hasEnd = true;
	},
	End: (b) => {
		const f = b.facts();
		if (f) f.hasEnd = true;
	},
	OnError: (b, s) => {
		const f = b.facts();
		if (f) f.hasOnError = true;
		if (s.action === 'goto' && s.label) checkLabel(b, s.label);
	},
	Resume: (b, s) => {
		const f = b.facts();
		if (f) f.hasResume = true;
		if (s.action === 'label' && s.label) checkLabel(b, s.label);
	},
	OnGoTo: (b, s) => {
		const f = b.facts();
		if (f) {
			f.hasOnGoTo = true;
			if (s.gosub) f.hasGoSub = true;
		}
		b.expr.value(s.selector);
		for (const l of s.labels) checkLabel(b, l);
	},
};
