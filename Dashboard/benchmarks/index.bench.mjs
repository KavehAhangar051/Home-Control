import { withCodSpeed } from "@codspeed/tinybench-plugin";
import { Bench } from "tinybench";
import { registerCanvasInteractionBenchmarks } from "./canvas-interactions.bench.mjs";
import { registerConfigSyncBenchmarks } from "./config-sync.bench.mjs";
import { registerMqttBenchmarks } from "./mqtt.bench.mjs";
import { registerPinInteractionBenchmarks } from "./pin-interactions.bench.mjs";
import { registerWireParticleBenchmarks } from "./wire-particles.bench.mjs";
import { registerWorkflowBenchmarks } from "./workflow.bench.mjs";

const suite = process.argv[2];

if (suite === "sync") {
  const bench = withCodSpeed(new Bench());
  registerMqttBenchmarks(bench);
  registerWorkflowBenchmarks(bench);
  registerConfigSyncBenchmarks(bench);
  registerCanvasInteractionBenchmarks(bench);
  registerWireParticleBenchmarks(bench);
  bench.runSync();
  console.table(bench.table());
} else if (suite === "async") {
  const bench = withCodSpeed(new Bench());
  registerPinInteractionBenchmarks(bench);
  await bench.run();
  console.table(bench.table());
} else {
  throw new Error('Expected "sync" or "async" benchmark suite.');
}
