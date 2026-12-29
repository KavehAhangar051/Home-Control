/**
 * @file features/iot/workers/iotWorkerClient/workerDispatcher.ts
 * @description Sends a typed compute request to the IoT worker and resolves it with a local fallback.
 */

import type { IotComputeWorkerRequest } from "../iotCompute.protocol";
import {
  allocateWorkerRequestId,
  getIotComputeWorker,
  type PendingResolver,
  pendingRequests,
} from "./workerTransport";

export interface WorkerDispatchOptions<T> {
  kind: PendingResolver["kind"];
  fallback: () => T | PromiseLike<T>;
  createMessage: (id: number) => IotComputeWorkerRequest;
  transfer?: (message: IotComputeWorkerRequest) => Transferable[];
}

/**
 * Posts a request to the shared compute worker. Without a worker, resolves with the
 * local fallback. If posting fails, removes the pending entry and uses the fallback.
 */
export function dispatchWorkerRequest<T>(options: WorkerDispatchOptions<T>): Promise<T> {
  const worker = getIotComputeWorker();

  if (!worker) {
    return Promise.resolve(options.fallback());
  }

  const id = allocateWorkerRequestId();
  const message = options.createMessage(id);

  return new Promise<T>((resolve) => {
    pendingRequests.set(id, {
      kind: options.kind,
      resolve,
      fallback: options.fallback,
    } as unknown as PendingResolver);

    try {
      const transfer = options.transfer?.(message) ?? [];
      if (transfer.length > 0) {
        worker.postMessage(message, transfer);
      } else {
        worker.postMessage(message);
      }
    } catch {
      pendingRequests.delete(id);
      resolve(options.fallback());
    }
  });
}
