// Err.Raise under On Error Resume Next: the number's rounding and range, HRESULT mapping, the
// "Automation error" texts, and which Description and Source survive from earlier errors. Each
// probe runs its statements against one ErrObject, as an executor would.
import { ErrObject } from '../../err-object';
import { VbaRuntimeError } from '../../errors';
import { MISSING, NULL, vDbl, vInt, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as L, type Probe } from '../probe';

const probes: Probe[] = [];
const s = vStr;

/** Runs one statement as On Error Resume Next does: a raised error is recorded, then skipped. */
function attempt(err: ErrObject, f: () => void): void {
	try {
		f();
	} catch (e) {
		if (!(e instanceof VbaRuntimeError)) throw e;
		err.capture(e);
	}
}

type Step = (err: ErrObject) => void;
const raise =
	(n: Value, source?: Value, description?: Value, helpFile?: Value, helpContext?: Value): Step =>
	(err) =>
		err.raise(n, source, description, helpFile, helpContext, L);
const trap =
	(n: number): Step =>
	() => {
		throw new VbaRuntimeError(n);
	};

/** Statements, then `v = Err.Number & "|" & Err.Description & "|" & Err.Source`. */
function er(id: string, body: string, steps: readonly Step[]): void {
	probes.push({
		id: `raise.${id}`,
		vba: `!On Error Resume Next: ${body}: v = Err.Number & "|" & Err.Description & "|" & Err.Source: Err.Clear`,
		run: () => {
			const err = new ErrObject('VBAProject');
			for (const step of steps) attempt(err, () => step(err));
			return s(`${err.number}|${err.description}|${err.source}`);
		},
	});
}

er('fraction', 'Err.Raise 6.6', [raise(vDbl(6.6))]);
er('half.even', 'Err.Raise 6.5', [raise(vDbl(6.5))]);
er('half.odd', 'Err.Raise 7.5', [raise(vDbl(7.5))]);
er('max', 'Err.Raise 65535', [raise(vLng(65535))]);
er('max.half', 'Err.Raise 65535.5', [raise(vDbl(65535.5))]);
er('over', 'Err.Raise 65536', [raise(vLng(65536))]);
er('over.70000', 'Err.Raise 70000', [raise(vLng(70000))]);
er('zero', 'Err.Raise 0', [raise(vInt(0))]);
er('string', 'Err.Raise "12"', [raise(s('12'))]);
er('null', 'Err.Raise Null', [raise(NULL)]);
er('long.max', 'Err.Raise 2147483647', [raise(vLng(2_147_483_647))]);
er('long.over', 'Err.Raise 2147483648#', [raise(vDbl(2_147_483_648))]);
er('long.min', 'Err.Raise -2147483648#', [raise(vDbl(-2_147_483_648))]);
er('neg5', 'Err.Raise -5', [raise(vInt(-5))]);
er('neg1', 'Err.Raise -1', [raise(vInt(-1))]);
er('neg32768', 'Err.Raise -32768', [raise(vInt(-32768))]);
er('neg70000', 'Err.Raise -70000', [raise(vLng(-70000))]);
er('fresh1000', 'Err.Raise 1000', [raise(vInt(1000))]);
er('440', 'Err.Raise 440', [raise(vInt(440))]);
er('objerr', 'Err.Raise vbObjectError', [raise(vLng(-2147221504))]);
er('objerr1', 'Err.Raise vbObjectError + 1', [raise(vLng(-2147221503))]);
er('objerr512', 'Err.Raise vbObjectError + 512', [raise(vLng(-2147220992))]);
er('objerr1000', 'Err.Raise vbObjectError + 1000', [raise(vLng(-2147220504))]);
for (const [id, hresult] of [
	['out.of.memory', 0x8007000e],
	['type.mismatch', 0x80020005],
	['overflow', 0x8002000a],
	['bad.index', 0x8002000b],
	['div.zero', 0x80020012],
	['param.not.found', 0x80020004],
	['unknown.name', 0x80020006],
	['member.not.found', 0x80020003],
	['ctl.13', 0x800a000d],
	['ctl.1004', 0x800a03ec],
	['not.impl', 0x80004001],
	['no.interface', 0x80004002],
	['fail', 0x80004005],
	['ole.2', 0x80040002],
	['ole.100', 0x80040100],
	['ole.1ff', 0x800401ff],
	['ole.200', 0x80040200],
	['win32.access', 0x80070005],
	['win32.file', 0x80070002],
	['win32.param', 0x80070057],
] as const) {
	const n = hresult | 0;
	er(`hresult.${id}`, `Err.Raise ${n}`, [raise(vLng(n))]);
}
er('keep.description', 'Err.Description = "custom": Err.Raise 1000', [
	(err) => {
		err.description = 'custom';
	},
	raise(vInt(1000)),
]);
er('keep.description.9', 'Err.Description = "D": Err.Raise 9', [
	(err) => {
		err.description = 'D';
	},
	raise(vInt(9)),
]);
er('keep.description.zero', 'Err.Description = "D": Err.Raise 0', [
	(err) => {
		err.description = 'D';
	},
	raise(vInt(0)),
]);
er('keep.source', 'Err.Source = "S": Err.Raise 1000', [
	(err) => {
		err.source = 'S';
	},
	raise(vInt(1000)),
]);
er('empty.source', 'Err.Source = "": Err.Raise 5', [
	(err) => {
		err.source = '';
	},
	raise(vInt(5)),
]);
er('empty.description', 'Err.Description = "keep": Err.Raise 5, , ""', [
	(err) => {
		err.description = 'keep';
	},
	raise(vInt(5), MISSING, s('')),
]);
er('after.trap', 'Dim x: x = 1 / 0: Err.Raise 5', [trap(11), raise(vInt(5))]);
er('after.trap.same', 'Dim x: x = 1 / 0: Err.Raise 11', [trap(11), raise(vInt(11))]);
er('after.custom', 'Err.Raise 1000, "Src", "D1": Err.Raise 2000', [
	raise(vInt(1000), s('Src'), s('D1')),
	raise(vInt(2000)),
]);
er('after.source', 'Err.Raise 5, "S": Err.Raise 6', [raise(vInt(5), s('S')), raise(vInt(6))]);
er('after.negative', 'Err.Raise -5: Err.Raise 5', [raise(vInt(-5)), raise(vInt(5))]);
er('after.number.zero', 'Err.Raise 1000, "A", "B": Err.Number = 0: Err.Raise 5', [
	raise(vInt(1000), s('A'), s('B')),
	(err) => {
		err.number = 0;
	},
	raise(vInt(5)),
]);
er('after.clear', 'Err.Raise 1000, "A", "B": Err.Clear: Err.Raise 5', [
	raise(vInt(1000), s('A'), s('B')),
	(err) => err.clear(),
	raise(vInt(5)),
]);
er('number.then.raise', 'Err.Description = "x": Err.Number = 5: Err.Raise Err.Number', [
	(err) => {
		err.description = 'x';
		err.number = 5;
	},
	(err) => err.raise(vLng(err.number), undefined, undefined, undefined, undefined, L),
]);
er('description.number', 'Err.Raise 5, , 123', [raise(vInt(5), MISSING, vInt(123))]);
er('source.number', 'Err.Raise 5, 12', [raise(vInt(5), vInt(12))]);
er('source.null', 'Err.Raise 5, Null', [raise(vInt(5), NULL)]);
er('description.null', 'Err.Raise 5, , Null', [raise(vInt(5), MISSING, NULL)]);
probes.push({
	id: 'raise.help',
	vba: '!On Error Resume Next: Err.Raise 5, , , "h.chm", 7.6: v = Err.HelpFile & "|" & Err.HelpContext: Err.Clear',
	run: () => {
		const err = new ErrObject('VBAProject');
		attempt(err, () => err.raise(vInt(5), MISSING, MISSING, s('h.chm'), vDbl(7.6), L));
		return s(`${err.helpFile}|${err.helpContext}`);
	},
});
const numberOnly = (id: string, n: number): void => {
	probes.push({
		id: `number.set.${id}`,
		vba: `!On Error Resume Next: Err.Number = ${n}: v = Err.Description & "|" & Err.Source: Err.Clear`,
		run: () => {
			const err = new ErrObject('VBAProject');
			err.number = n;
			return s(`${err.description}|${err.source}`);
		},
	});
};
numberOnly('5', 5);
numberOnly('11', 11);
numberOnly('1000', 1000);

export { probes };
