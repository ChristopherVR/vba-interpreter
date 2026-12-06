/// <reference lib="webworker" />
// The page side: start a Worker per run, and terminate it if it outlives its budget. Terminating
// stops even a loop that never yields, which no in-thread limit can interrupt sooner.
import type { RunRequest, WorkerMessage } from '../lib/worker-protocol';

export function runInWorker(
	request: RunRequest,
	onPrint: (line: string) => void,
	budgetMillis = 10_000,
): Promise<Extract<WorkerMessage, { type: 'done' }>> {
	const worker = new Worker(new URL('./vba-worker.js', import.meta.url), { type: 'module' });
	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			worker.terminate();
			resolve({ type: 'done', ok: false, aborted: 'limit', error: 'The Worker was terminated' });
		}, budgetMillis);
		worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
			const message = event.data;
			if (message.type === 'print') return onPrint(message.line);
			clearTimeout(timer);
			worker.terminate();
			resolve(message);
		};
		worker.postMessage(request);
	});
}
