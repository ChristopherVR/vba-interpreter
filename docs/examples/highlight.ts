import { tokenizeForHighlight } from 'vba-interpreter/lang';

const source = 'Dim n As Long \' counter\r\nn = &HFF + 1: Debug.Print "n="; n';

// One token per coloured run, in source order; it tolerates any error.
for (const token of tokenizeForHighlight(source)) {
	const text = source.slice(token.span.start.offset, token.span.end.offset);
	console.log(token.kind.padEnd(12), JSON.stringify(text));
}
