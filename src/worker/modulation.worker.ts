/// <reference lib="webworker" />
import { createModulationHost } from './modulationHost';
import type { ModulationRequest } from './modulationProtocol';

declare const self: DedicatedWorkerGlobalScope;

const host = createModulationHost((response) => {
  if (response.type === 'modulated') self.postMessage(response, [response.samples.buffer]);
  else self.postMessage(response);
});

self.onmessage = (e: MessageEvent<ModulationRequest>) => host.handle(e.data);
