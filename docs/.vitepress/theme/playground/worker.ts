/// <reference lib="webworker" />
// The playground's Worker: the page can terminate it whatever the macro does.
import { analyze, runMacro } from './engine';
import type { FromWorker, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

const post = (message: FromWorker) => self.postMessage(message);
const waiting = new Map<number, (value: number | string | null) => void>();
let nextQuestion = 1;

const ask = (question: Extract<FromWorker, { type: 'ask' }>['question']) =>
	new Promise<number | string | null>((resolve) => {
		const id = nextQuestion++;
		waiting.set(id, resolve);
		post({ type: 'ask', id, question });
	});

self.onmessage = (event: MessageEvent<ToWorker>) => {
	const message = event.data;
	if (message.type === 'analyze') {
		post({ type: 'analysis', id: message.id, analysis: analyze(message.source) });
	} else if (message.type === 'answer') {
		waiting.get(message.id)?.(message.value);
		waiting.delete(message.id);
	} else {
		void runMacro(message.source, message.macro, {
			print: (line) => post({ type: 'print', line }),
			ui: {
				msgBox: async (prompt, buttons, title) =>
					Number(await ask({ kind: 'msgbox', prompt, buttons, title })),
				inputBox: async (prompt, title, defaultText) => {
					const value = await ask({ kind: 'inputbox', prompt, title, defaultText });
					return typeof value === 'string' ? value : null;
				},
			},
		}).then((outcome) => post({ type: 'done', id: message.id, outcome }));
	}
};
