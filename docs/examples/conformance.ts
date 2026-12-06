// In a checkout of the repository: the corpus runner is a test helper, not part of the package.
import { createInterpreter } from 'vba-interpreter';
import { runConformance } from '../../src/conformance/run';

// Pass your own `CompileVba` instead of createInterpreter to check another executor.
const outcomes = await runConformance(createInterpreter, {
	names: ['args_named', 'err_resume_next_basic', 'macro_roman_numerals'],
});
for (const o of outcomes) {
	console.log(`${o.pass ? 'pass' : 'FAIL'} ${o.name}: ${o.actual.output.length} lines printed`);
}
