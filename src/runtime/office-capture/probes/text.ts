// Text comparison and case mapping as Windows does them for VBA: StrComp and Option Compare Text
// (text-collate.ts), InStr, InStrRev, Replace, Split and Filter (text-search.ts), Like, Collection
// keys, and the length-preserving UCase, LCase, StrConv and Format case changes (text-case.ts).
// Strings are written with vbaText, so the module stays ASCII.
import { arrayOf } from '../../array-build';
import { collectionObject } from '../../collection';
import { eq, lt } from '../../compare';
import { format } from '../../format';
import { like } from '../../like';
import { ascW, lCase, len, uCase } from '../../strings';
import { strConv } from '../../strings-conv';
import { filter, inStr, inStrRev, replace, split, strComp } from '../../strings-search';
import { TRUE, vArr, vInt, vStr, type Value } from '../../value';
import { CAPTURE_ENV as L, vbaText as q, type Probe } from '../probe';

const probes: Probe[] = [];
const p = (id: string, vba: string, run: () => Value, text = false): void => {
	probes.push({ id, vba, run, text });
};
const s = vStr;
const TEXT = vInt(1);

const sc = (id: string, a: string, b: string): void =>
	p(`sc.${id}`, `StrComp(${q(a)}, ${q(b)}, vbTextCompare)`, () => strComp(s(a), s(b), TEXT, 0, L));
const scBin = (id: string, a: string, b: string): void =>
	p(`scb.${id}`, `StrComp(${q(a)}, ${q(b)}, vbBinaryCompare)`, () =>
		strComp(s(a), s(b), vInt(0), 0, L),
	);
const is = (id: string, a: string, b: string, start = 1): void =>
	p(`is.${id}`, `InStr(${start}, ${q(a)}, ${q(b)}, vbTextCompare)`, () =>
		inStr(vInt(start), s(a), s(b), TEXT, 0, L),
	);
const rev = (id: string, a: string, b: string, start = -1): void =>
	p(`rev.${id}`, `InStrRev(${q(a)}, ${q(b)}, ${start}, vbTextCompare)`, () =>
		inStrRev(s(a), s(b), vInt(start), TEXT, 0, L),
	);
const rep = (id: string, a: string, find: string, by: string): void =>
	p(`rep.${id}`, `Replace(${q(a)}, ${q(find)}, ${q(by)}, , , vbTextCompare)`, () =>
		replace(s(a), s(find), s(by), undefined, undefined, TEXT, 0, L),
	);
const spl = (id: string, a: string, d: string): void =>
	p(`split.${id}`, `Split(${q(a)}, ${q(d)}, , vbTextCompare)`, () =>
		split(s(a), s(d), undefined, TEXT, 0, L),
	);
const lk = (id: string, a: string, b: string): void =>
	p(`lk.${id}`, `${q(a)} Like ${q(b)}`, () => like(s(a), s(b), 1, L), true);
const lkBin = (id: string, a: string, b: string): void =>
	p(`lkb.${id}`, `${q(a)} Like ${q(b)}`, () => like(s(a), s(b), 0, L));
const key = (id: string, added: string, read: string): void =>
	p(`ck.${id}`, `!Dim c As New Collection: c.Add 1, ${q(added)}: v = c(${q(read)})`, () => {
		const c = collectionObject(L);
		c.call('Add', [vInt(1), s(added)]);
		return c.get('', [s(read)]) as Value;
	});

// StrComp under text compare: case, width and kana fold; ß æ œ þ expand; accents are secondary.
sc('ss1', 'stra\u00dfe', 'strasse');
sc('ss2', '\u00df', 'ss');
sc('ss3', '\u00df', 's');
sc('ss4', '\u00df', 'st');
sc('ss5', '\u00df', 'sz');
sc('ss6', '\u00dfa', 'ssa');
sc('ss7', 'ss', '\u00df');
sc('ss8', '\u00df', 'sr');
sc('sharp.s', '\u1e9e', 'ss');
sc('ae', '\u00e6', 'ae');
sc('ae.upper', '\u00c6', 'ae');
sc('oe', '\u0153', 'oe');
sc('fi', '\ufb01', 'fi');
sc('ij', '\u0133', 'ij');
sc('th', '\u00fe', 'th');
sc('dz', '\u01c6', 'dz');
sc('dz.caron', '\u01c6', 'd\u017e');
sc('eth', '\u00f0', 'd');
sc('o.stroke', '\u00f8', 'o');
sc('d.stroke', '\u0111', 'd');
sc('l.stroke', '\u0142', 'l');
sc('long.s', '\u017f', 's');
sc('n.apos', '\u0149', '\u02bcn');
sc('sup2', '\u00b2', '2');
sc('half', '\u00bd', '1/2');
sc('celsius', '\u2103', '\u00b0c');
sc('roman4', '\u2163', 'iv');
sc('kana', '\u30a2', '\u3042');
sc('kana.half', '\uff71', '\u30a2');
sc('w1', 'A', '\uff21');
sc('w2', 'A', '\uff41');
sc('w3', 'a', '\uff41');
sc('w4', '1', '\uff11');
sc('w5', '-', '\uff0d');
sc('hy1', 'coop', 'co-op');
sc('hy2', 'co-op', 'coop');
sc('hy3', 'coq', 'co-op');
sc('hy4', 'coop', 'co-oq');
sc('hy5', 'co-op', 'coo-p');
sc('hy6', '-', '');
sc('hy7', 'a-', 'a');
sc('hy8', '-a', 'a');
sc('hy9', '--a', '-a');
sc('ap1', 'cant', "can't");
sc('ap2', "can't", 'can-t');
sc('ap3', "a'b", 'ab');
sc('dot', 'a.b', 'ab');
sc('space', 'a b', 'ab');
sc('underscore', 'a_b', 'ab');
sc('slash', 'a/b', 'ab');
sc('en.dash', 'co\u2013op', 'coop');
sc('em.dash', 'co\u2014op', 'coop');
sc('soft.hyphen', 'co\u00adop', 'coop');
sc('right.quote', 'can\u2019t', 'cant');
sc('minus', 'co\u2212op', 'coop');
sc('nb.hyphen', 'co\u2011op', 'coop');
sc('acc1', 'e', '\u00e9');
sc('acc2', '\u00e9', 'f');
sc('acc3', 'E', '\u00e9');
sc('acc4', '\u00c9', '\u00e9');
sc('nfd', 'e\u0301', '\u00e9');
scBin('nfd', 'e\u0301', '\u00e9');
sc('ord1', 'a', 'B');
sc('ord2', '_', 'a');
sc('ord3', '1', 'a');
sc('ord4', '~', 'a');
sc('ord5', '[', 'a');
sc('ord6', '!', '-');
sc('ord7', ' ', '!');
sc('ord8', 'a', '\u00e4');
sc('ord9', '\u00e4', 'b');
sc('ord10', 'z', '\u00e4');
sc('ord11', 'Z', 'a');
sc('ord12', 'ab', 'a');
sc('ord13', '0', '9');
sc('ord14', '9', 'A');
sc('ord15', 'Ab', 'aB');
sc('ord16', 'a', '\u0000a');
sc('ord17', 'aB', 'Ab');
sc('ord18', '$', '%');
sc('ord19', "'", 'a');
sc('ord20', '-', 'a');
sc('dotless.i', '\u0131', 'i');
sc('dotted.i', '\u0130', 'i');
sc('dotted.i.upper', '\u0130', 'I');
sc('mix1', 'a-b', "a'b");
sc('mix2', 'ab-', 'a-b');
sc('mix3', 'a-b-', 'a-b');
sc('mix4', '-ab', 'a-b');
sc('mix5', 'Co-op', 'co-op');
sc('mix6', 'co-op', "co'op");
sc('mix7', 'a-', 'a\u2013');
sc('mix8', '\u00e9-', 'e-');
sc('mix9', 'e-', '\u00e9');
sc('mix10', 'ab', 'a-c');
sc('mix11', ':', '1');
sc('mix12', '@', '1');
sc('mix13', '\u00e9', 'eb');
sc('mix14', '\u00e9a', 'eb');
sc('mix15', 'ea', '\u00e9a');
sc('mix16', '\u00e9a', 'e\u00e1');
sc('mix17', 'a\uff0db', 'ab');
sc('mix18', '\u00e4', 'ae');
sc('mix19', '1', '\u00b9');
sc('mix20', 'a b', 'a-b');

// Option Compare Text operators.
p(
	'eq.ss',
	`${q('stra\u00dfe')} = "strasse"`,
	() => eq(s('stra\u00dfe'), s('strasse'), 1, false, L),
	true,
);
p('eq.width', `"A" = ${q('\uff41')}`, () => eq(s('A'), s('\uff41'), 1, false, L), true);
p('lt.hyphen', '"coop" < "co-op"', () => lt(s('coop'), s('co-op'), 1, false, L), true);
p('lt.hyphen.rev', '"co-op" < "coop"', () => lt(s('co-op'), s('coop'), 1, false, L), true);
p('eq.hyphen', '"coop" = "co-op"', () => eq(s('coop'), s('co-op'), 1, false, L), true);

// InStr, InStrRev, Replace, Split and Filter: case and the ß æ œ þ expansions only.
is('ss1', 'stra\u00dfe', 'ss');
is('ss2', 'strasse', '\u00df');
is('ss3', 'stra\u00dfe', 'SSE');
is('ss4', 'stra\u00dfex', 'sex');
is('ss5', '\u00df\u00df', 'sss');
is('s1', '\u00df', 's');
is('s2', 'stra\u00dfe', 'se');
is('s3', 'x\u00dfx', 'sx');
is('s4', 'stra\u00dfe', 'e', 6);
is('s5', 'a\u00dfb', 'ssb');
is('s6', 'a\u00dfb', 'as');
is('w1', 'xAx', '\uff21');
is('w2', 'xAx', '\uff41');
is('w4', 'x\uff21x', 'a');
is('hy1', 'co-op', 'coop');
is('hy2', 'coop', 'co-op');
is('ap', 'xcantx', "can't");
is('acc', 'x\u00e9x', 'e');
is('case', 'xAx', 'a');
is('nfd', 'xe\u0301x', '\u00e9');
is('nfd2', 'x\u00e9x', 'e\u0301');
for (const [id, ch, plain] of [
	['ae', '\u00e6', 'ae'],
	['oe', '\u0153', 'oe'],
	['th', '\u00fe', 'th'],
	['sharp.s', '\u1e9e', 'ss'],
	['fi', '\ufb01', 'fi'],
	['eth', '\u00f0', 'd'],
	['sup2', '\u00b2', '2'],
	['kana', '\u30a2', '\u3042'],
] as const) {
	is(`${id}.in`, `x${ch}x`, plain);
	is(`${id}.find`, `x${plain}x`, ch);
}
rev('ss', 'stra\u00dfe', 'ss');
rev('s1', 'a\u00dfb\u00df', 's');
rev('s2', 'a\u00dfb', 'ss', 2);
rev('s3', 'assb', '\u00df');
rep('ss', 'stra\u00dfe', 'ss', 'S');
rep('width', 'xAx', '\uff21', 'y');
rep('s1', 'a\u00dfb', 's', '-');
rep('s2', 'a\u00dfb', 'sb', '-');
rep('s3', 'assb', '\u00df', '-');
spl('ss', 'a\u00dfb', 'ss');
spl('s1', 'a\u00dfb', 's');
p('filter.ss', `Filter(Array(${q('stra\u00dfe')}, "x"), "ss", True, vbTextCompare)`, () =>
	filter(vArr(arrayOf([s('stra\u00dfe'), s('x')], 0, L)), s('ss'), TRUE, TEXT, 0, L),
);
p('filter.width', `Filter(Array("A", "x"), ${q('\uff21')}, True, vbTextCompare)`, () =>
	filter(vArr(arrayOf([s('A'), s('x')], 0, L)), s('\uff21'), TRUE, TEXT, 0, L),
);

// Like under text compare: folded code units, a pattern's ß is "ss", ranges by folded unit.
lk('ss1', '\u00df', 'ss');
lk('ss2', 'ss', '\u00df');
lk('ss3', '\u00df', 's?');
lk('ss4', '\u00df', '?');
lk('ss5', '\u00df', '[r-t]');
lk('ss6', '\u00df', 's*');
lk('ss7', '\u00df', '[\u00df]');
lk('ss8', 's', '[\u00df]');
lk('a1', '\u00df', '[r-t]?');
lk('a2', '\u00df', '[s][s]');
lk('a3', '\u00df', 's[s]');
lk('a4', '\u00df', '?s');
lk('a5', '\u00df', '#');
lk('a6', '\u00dfx', 's*x');
lk('a7', '\u00df', '*s');
lk('a8', '\u00df', 'sss');
lk('a9', '\u00dfs', 'sss');
lk('a10', 's\u00df', '\u00df?');
lk('a11', '\u00df', '[!a]');
lk('a12', '\u00df', '[!s]');
lk('a13', '\u00df', '[!s]s');
lk('a14', '\u00df\u00df', 's??s');
lk('a15', 'SS', '\u00df');
lk('a16', '\u00c4', '[\u00e4]');
lk('a17', '\u00e4', '[A-\u00c4]');
lk('a18', 'b', '[A-C]');
lk('a20', '_', '[A-z]');
lk('a21', '\u00df', '\u00df');
lk('a22', 'ss', 's?');
lk('a23', 'ae', '\u00c6');
lk('a24', '\u00c6', 'a?');
lk('w1', 'A', '\uff21');
lk('w2', 'A', '[\uff21]');
lk('hyphen', 'co-op', 'coop');
lk('acc', '\u00e9', 'e');
lk('rng', '\u00e9', '[a-f]');
lk('rng2', '\u00e4', '[a-b]');
lk('rng3', 'B', '[a-c]');
lk('case', 'a', 'A');
lk('nfd', 'e\u0301', '\u00e9');
for (const [id, ch, plain] of [
	['ae', '\u00e6', 'ae'],
	['oe', '\u0153', 'oe'],
	['th', '\u00fe', 'th'],
	['fi', '\ufb01', 'fi'],
	['eth', '\u00f0', 'd'],
	['kana', '\u30a2', '\u3042'],
	['sup2', '\u00b2', '2'],
] as const) {
	lk(`${id}.plain`, ch, plain);
	lk(`${id}.pattern`, plain, ch);
	lk(`${id}.any`, ch, '?');
}
lkBin('ss', '\u00df', 'ss');
lkBin('case', 'a', 'A');
lkBin('surrogate.two', '\ud83d\ude00', '??');
lkBin('surrogate.one', '\ud83d\ude00', '?');
lkBin('surrogate.list', '\ud83d\ude00', '[\ud83d]?');
lkBin('digit.super', '\u00b2', '#');

// Collection keys: case, width, kana and the expansions fold; accents and hyphens count.
key('ss', 'stra\u00dfe', 'STRASSE');
key('ss2', 'strasse', 'stra\u00dfe');
key('width', 'A', '\uff21');
key('width2', 'a', '\uff21');
key('accent', 'e', '\u00e9');
key('hyphen', 'coop', 'co-op');
key('ae', '\u00e6', 'ae');
key('kana', '\u30a2', '\u3042');
key('dotted.i', '\u0130', 'i');
key('soft.hyphen', 'co\u00adop', 'coop');
key('nul', 'a\u0000', 'a');
key('empty', '', '');
p(
	'ck.duplicate',
	`!Dim c As New Collection: c.Add 1, ${q('stra\u00dfe')}: c.Add 2, "STRASSE": v = c.Count`,
	() => {
		const c = collectionObject(L);
		c.call('Add', [vInt(1), s('stra\u00dfe')]);
		c.call('Add', [vInt(2), s('STRASSE')]);
		return c.get('Count', []) as Value;
	},
);

// Case mapping keeps the length: one UTF-16 code unit at a time.
const code = (id: string, fn: 'LCase' | 'UCase', unit: number): void =>
	p(`cm.${id}`, `AscW(${fn}(ChrW(${unit})))`, () =>
		ascW((fn === 'LCase' ? lCase : uCase)(s(String.fromCharCode(unit)), L), L),
	);
code('lower.dotted.I', 'LCase', 0x130);
code('upper.eszett', 'UCase', 0xdf);
code('upper.fi', 'UCase', 0xfb01);
code('upper.dotless.i', 'UCase', 0x131);
code('upper.n.apos', 'UCase', 0x149);
code('upper.j.caron', 'UCase', 0x1f0);
code('upper.greek.1f80', 'UCase', 0x1f80);
code('upper.greek.1fb3', 'UCase', 0x1fb3);
code('lower.greek.1f88', 'LCase', 0x1f88);
code('lower.sigma', 'LCase', 0x3a3);
code('upper.final.sigma', 'UCase', 0x3c2);
code('upper.micro', 'UCase', 0xb5);
code('upper.y.diaeresis', 'UCase', 0xff);
code('upper.fullwidth', 'UCase', 0xff41);
code('upper.dz', 'UCase', 0x1c6);
code('lower.dz.title', 'LCase', 0x1c5);
code('upper.dz.title', 'UCase', 0x1c5);
code('upper.long.s', 'UCase', 0x17f);
code('lower.sharp.s', 'LCase', 0x1e9e);
code('lower.kelvin', 'LCase', 0x212a);
code('lower.ohm', 'LCase', 0x2126);
code('upper.georgian', 'UCase', 0x10d0);
code('lower.cherokee', 'LCase', 0x13a0);
code('upper.cherokee', 'UCase', 0xab70);
code('upper.circled', 'UCase', 0x24d0);
code('upper.roman', 'UCase', 0x2170);
code('upper.i', 'UCase', 0x69);
p('cm.ucase.strasse', `UCase(${q('stra\u00dfe')})`, () => uCase(s('stra\u00dfe'), L));
p('cm.len.lcase.dotted.I', 'Len(LCase(ChrW(304)))', () => len(lCase(s('\u0130'), L), L));
p('cm.len.ucase.fi', 'Len(UCase(ChrW(64257)))', () => len(uCase(s('\ufb01'), L), L));
p('cm.len.ucase.eszett', 'Len(UCase(ChrW(223)))', () => len(uCase(s('\u00df'), L), L));
const conv = (id: string, text: string, mode: number): void =>
	p(`cv.${id}`, `StrConv(${q(text)}, ${mode})`, () => strConv(s(text), vInt(mode), L));
conv('upper.strasse', 'stra\u00dfe', 1);
conv('upper.eszett.a', '\u00dfa', 1);
conv('proper.eszett', '\u00dfa', 3);
conv('proper.mixed', '\u00dfa \u01c6b', 3);
conv('lower.sigma', '\u03a3', 2);
conv('upper.a.macron', '\u0101', 1);
conv('upper.euro', '\u20ac', 1);
conv('upper.oe', '\u0153', 1);
conv('none.sigma', '\u03a3', 0);
conv('proper.sigma', '\u03c3', 3);
const fmt = (id: string, text: string, f: string): void =>
	p(`fmt.${id}`, `Format(${q(text)}, ${q(f)})`, () =>
		format(s(text), s(f), undefined, undefined, L),
	);
fmt('upper.strasse', 'stra\u00dfe', '>');
fmt('upper.dotless.i', '\u0131', '>');
fmt('upper.micro', '\u00b5', '>');
fmt('lower.dotted.I', '\u0130x', '<');
fmt('surrogate', '\ud83d\ude00', '@@@');
// A lone surrogate does not survive the capture's UTF-8 file, so this one reads its code.
p('fmt.surrogate.left', 'AscW(Format(ChrW(55357) & ChrW(56832) & "x", "!@@"))', () =>
	ascW(format(s('\ud83d\ude00x'), s('!@@'), undefined, undefined, L), L),
);
fmt('surrogate.tail', 'ab\ud83d\ude00', '@@@');

export { probes };
