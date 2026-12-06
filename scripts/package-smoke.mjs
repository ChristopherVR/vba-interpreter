// Packs the package, installs the tarball into a clean folder and imports every public subpath,
// so a missing file or a broken export map fails here instead of for a user.
import { execFileSync } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (args, cwd) =>
	execFileSync(npm, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32' });

// The pack below skips lifecycle scripts, so it ships whatever `bun run build` last wrote.
for (const [subpath, entry] of Object.entries(pkg.exports)) {
	if (typeof entry === 'string') continue;
	await access(new URL(entry.import, root)).catch(() => {
		throw new Error(`${subpath}: ${entry.import} is missing; run \`bun run build\` first.`);
	});
}

const work = await mkdtemp(join(tmpdir(), 'vba-interpreter-smoke-'));
try {
	const packed = JSON.parse(
		run(['pack', '--json', '--ignore-scripts', '--pack-destination', work], root),
	);
	const files = packed[0].files.map((file) => file.path);
	for (const file of files) {
		assert(!/\.test\.|__fixtures__|(^|\/)src\//.test(file), `Tarball must not ship ${file}`);
	}
	await writeFile(join(work, 'package.json'), '{"name":"smoke","private":true,"type":"module"}');
	run(['install', '--no-audit', '--no-fund', join(work, packed[0].filename)], work);
	const subpaths = Object.keys(pkg.exports).filter((key) => !key.endsWith('.json'));
	const checks = subpaths.map((key) => `import('${pkg.name}${key.slice(1)}')`).join(', ');
	await writeFile(
		join(work, 'smoke.mjs'),
		`const mods = await Promise.all([${checks}]);\n` +
			`for (const m of mods) if (Object.keys(m).length === 0) throw new Error('empty entry');\n` +
			`const { parseModule } = await import('${pkg.name}/lang');\n` +
			`const r = parseModule(${JSON.stringify('Sub Hello()\r\n  Debug.Print "hi"\r\nEnd Sub\r\n')});\n` +
			`if (r.diagnostics.length) throw new Error('parse failed');\n` +
			`const { createInterpreter } = await import('${pkg.name}');\n` +
			`const printed = [];\n` +
			`const program = createInterpreter({ modules: [{ name: 'Module1', kind: 'standard', source: ${JSON.stringify('Sub Hello()\r\n  Debug.Print "hi"; 6 * 7\r\nEnd Sub\r\n')} }], session: { debug: { print: (t) => printed.push(t) } } });\n` +
			`const run = await program.run('Hello');\n` +
			`if (!run.ok || printed[0] !== 'hi 42 ') throw new Error('run failed: ' + JSON.stringify(printed));\n` +
			`console.log('ok', ${JSON.stringify(subpaths)}.join(' '));\n`,
	);
	console.log(
		execFileSync(process.execPath, ['smoke.mjs'], { cwd: work, encoding: 'utf8' }).trim(),
	);
} finally {
	await rm(work, { recursive: true, force: true });
}
