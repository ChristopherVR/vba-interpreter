// Prints the probes of one area as JSON for capture-excel.ps1:
//   bun vba/runtime/office-capture/list-probes.ts <area> > probes.json
import type { Probe } from './probe';

const area = process.argv[2];
if (!area || !/^[a-z0-9-]+$/.test(area)) {
	console.error('usage: list-probes.ts <area>');
	process.exit(1);
}
const mod = (await import(`./probes/${area}.ts`)) as { probes: readonly Probe[] };
const ids = new Set<string>();
for (const p of mod.probes) {
	if (ids.has(p.id)) throw new Error(`duplicate probe id ${p.id}`);
	ids.add(p.id);
}
console.log(
	JSON.stringify(mod.probes.map(({ id, vba, text }) => ({ id, vba, text: text === true }))),
);
