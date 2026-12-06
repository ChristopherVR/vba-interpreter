/// <reference lib="webworker" />
// The VBA Worker of the playground and of the guide's Run buttons: the page can terminate it
// whatever the macro does.
import { analyze, inspect, runMacro } from './engine';
import type { FromWorker, Question, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

const post = (message: FromWorker) => self.postMessage(message);
const waiting = new Map<number, (value: number | string | null) => void>();
let nextQuestion = 1;

const ask = (run: number, question: Question) =>
	new Promise<number | string | null>((resolve) => {
		const id = nextQuestion++;
		waiting.set(id, resolve);
		post({ type: 'ask', id, run, question });
	});

self.onmessage = (event: MessageEvent<ToWorker>) => {
	const message = event.data;
	switch (message.type) {
		case 'analyze':
			post({ type: 'analysis', id: message.id, analysis: analyze(message.source) });
			break;
		case 'inspect':
			post({ type: 'inspection', id: message.id, inspection: inspect(message.source) });
			break;
		case 'answer':
			waiting.get(message.id)?.(message.value);
			waiting.delete(message.id);
			break;
		case 'run': {
			const run = message.id;
			void runMacro(message.source, message.macro, {
				print: (line) => post({ type: 'print', id: run, line }),
				ui: {
					msgBox: async (prompt, buttons, title) =>
						Number(await ask(run, { kind: 'msgbox', prompt, buttons, title })),
					inputBox: async (prompt, title, defaultText) => {
						const value = await ask(run, { kind: 'inputbox', prompt, title, defaultText });
						return typeof value === 'string' ? value : null;
					},
				},
			}).then((outcome) => post({ type: 'done', id: run, outcome }));
			break;
		}
	}
};
