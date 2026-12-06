/// <reference lib="webworker" />
// The Worker script: a module Worker that runs one request at a time.
import { handleRunRequest, type RunRequest } from '../lib/worker-protocol';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<RunRequest>) => {
	void handleRunRequest(event.data, (message) => self.postMessage(message));
};
