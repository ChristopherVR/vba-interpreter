import { handleRunRequest, type WorkerMessage } from './lib/worker-protocol';

// What the Worker posts for a request, called directly here instead of through postMessage.
const messages: WorkerMessage[] = [];
await handleRunRequest(
	{
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: 'Sub Main()\r\n    Debug.Print "in the worker"\r\n    Do: Loop\r\nEnd Sub\r\n',
			},
		],
		macro: 'Main',
		limits: { maxSteps: 10_000 },
	},
	(message) => messages.push(message),
);
for (const message of messages) console.log(message);
