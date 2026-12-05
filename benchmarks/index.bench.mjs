import { withCodSpeed } from "@codspeed/tinybench-plugin";
import { Bench } from "tinybench";
import { registerConfigSyncBenchmarks } from "./config-sync.bench.mjs";
import { registerMqttBenchmarks } from "./mqtt.bench.mjs";
import { registerWorkflowBenchmarks } from "./workflow.bench.mjs";

const bench = withCodSpeed(new Bench());

registerMqttBenchmarks(bench);
registerWorkflowBenchmarks(bench);
registerConfigSyncBenchmarks(bench);

await bench.run();
console.table(bench.table());
