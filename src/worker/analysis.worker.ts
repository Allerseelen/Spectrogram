/// <reference lib="webworker" />
import { createAnalysisHost } from './analysisHost';
import type { AnalysisRequest } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

const host = createAnalysisHost((response) => {
  if (response.type === 'frames') self.postMessage(response, [response.frames.buffer]);
  else self.postMessage(response);
});

self.onmessage = (e: MessageEvent<AnalysisRequest>) => host.handle(e.data);
