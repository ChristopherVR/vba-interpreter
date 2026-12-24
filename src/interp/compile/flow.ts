// Jumps and error handling ([MS-VBAL] 5.4.2.x, 5.4.4): labels and line numbers, GoTo, GoSub and
// Return, On...GoTo, Exit, End, Stop, On Error and Resume.
import { VbaAbort, VbaRuntimeError, scalar, toInt, type Value } from '../../runtime/index';
import { nextOf } from '../error-handler';
import { VbaStop } from '../../exec/index';
import { closeCursor, jumpedTo, type Frame } from '../frame';
import type { StatementHandlers } from './statement-types';

/**
 * Pushes a GoSub return point. Recursive GoSub runs out of stack space (error 28) at the call
 * depth limit; the procedure's own On Error cannot trap it (its callers can), as in Office.
 */
function pushReturn(f: Frame, back: number): void {
	const returns = (f.gosub ??= []);
	if (returns.length >= f.run.guard.limits.maxCallDepth) {
		const e = new VbaRuntimeError(28);
		f.run.untrappable.set(e, f);
		throw e;
	}
	returns.push(back);
}

/** Where a GoSub jumps from, for a For Each: it comes back, so it frees nothing, but may go in. */
const GOSUB = -1;

export const FLOW: Pick<
	StatementHandlers,
	'Label' | 'GoTo' | 'GoSub' | 'Return' | 'OnGoTo' | 'Exit' | 'End' | 'Stop' | 'OnError' | 'Resume'
> = {
	Label: (c, s) => {
		c.b.mark(c.b.label(s.label.name));
		if (s.label.isLineNumber) {
			const n = Number(s.label.name);
			c.b.emit((f) => {
				f.line = n;
				return undefined;
			});
		}
	},
	GoTo: (c, s) => {
		const t = c.b.label(s.label.name);
		if (s.kind === 'GoSub') {
			const back = c.b.pc + 1;
			c.b.emit((f) => {
				pushReturn(f, back);
				return jumpedTo(f, t.pc, GOSUB);
			});
		} else {
			const from = c.b.pc;
			c.b.emit((f) => (f.loops.length > 0 ? jumpedTo(f, t.pc, from) : t.pc));
		}
	},
	GoSub: (c, s) => FLOW.GoTo(c, s),
	Return: (c) => {
		const from = c.b.pc;
		c.b.emit((f) => {
			const back = f.gosub?.pop();
			if (back === undefined) throw new VbaRuntimeError(3);
			return jumpedTo(f, back, from);
		});
	},
	OnGoTo: (c, s) => {
		const selector = c.x.scalar(s.selector);
		const targets = s.labels.map((l) => c.b.label(l.name));
		const gosub = s.gosub;
		const back = c.b.pc + 1;
		c.b.emit((f) => {
			const pick = (v: Value) => {
				const n = toInt(scalar(v), f.session);
				if (n < 0 || n > 255) throw new VbaRuntimeError(5);
				const t = targets[n - 1];
				if (n === 0 || !t) return undefined;
				if (!gosub) return jumpedTo(f, t.pc, back - 1);
				pushReturn(f, back);
				return jumpedTo(f, t.pc, GOSUB);
			};
			const v = selector(f);
			return v instanceof Promise ? v.then(pick) : pick(v);
		});
	},
	Exit: (c, s) => {
		if (s.target === 'For' || s.target === 'Do') {
			const found = c.b.loop(s.target);
			if (!found) return; // The binder reports Exit outside its loop as a compile error.
			const { loop, cursors } = found;
			if (cursors.length > 0)
				c.b.emit((f) => {
					for (const id of cursors) closeCursor(f, id);
					return loop.exit.pc;
				});
			else c.b.jump(loop.exit);
			return;
		}
		const end = c.b.end;
		c.b.emit((f) => {
			if (f.handler.handling) f.session.err.clear();
			return end.pc;
		});
	},
	End: (c) => {
		c.b.emit(() => {
			throw new VbaAbort('end', 'End statement');
		});
	},
	Stop: (c) => {
		c.b.emit((f) => {
			if (f.run.debugger) return undefined;
			throw new VbaStop();
		});
	},
	OnError: (c, s) => {
		switch (s.action) {
			case 'goto': {
				const label = s.label;
				if (!label || (label.isLineNumber && label.name === '0')) {
					c.b.emit((f) => {
						f.handler.set('goto0', -1, f.session.err);
						f.erl = 0;
						return undefined;
					});
					return;
				}
				const t = c.b.label(label.name);
				c.b.emit((f) => {
					f.handler.set('label', t.pc, f.session.err);
					f.erl = 0;
					return undefined;
				});
				return;
			}
			case 'resumeNext':
				c.b.emit((f) => {
					f.handler.set('next', -1, f.session.err);
					f.erl = 0;
					return undefined;
				});
				return;
			case 'disable':
				c.b.emit((f) => {
					f.handler.set('goto0', -1, f.session.err);
					f.erl = 0;
					return undefined;
				});
				return;
			case 'clear':
				c.b.emit((f) => {
					f.handler.reset(f.session.err);
					f.erl = 0;
					return undefined;
				});
				return;
		}
	},
	Resume: (c, s) => {
		const t = s.action === 'label' && s.label ? c.b.label(s.label.name) : null;
		const kind = s.action;
		const from = c.b.pc;
		c.b.emit((f) => {
			const pc = f.handler.resume(kind, t ? t.pc : -1, f.session.err, (at) =>
				nextOf(f.code.code, at),
			);
			f.erl = 0;
			return jumpedTo(f, pc, from);
		});
	},
};
