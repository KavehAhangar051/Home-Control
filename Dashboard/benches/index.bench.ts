import { withCodSpeed } from "@codspeed/tinybench-plugin";
import { Bench } from "tinybench";
import { registerMacroEngineBenchmarks } from "./macro-engine.bench";
import { registerMqttMessageParserBenchmarks } from "./mqtt-message-parser.bench";
import { registerWorkflowGraphBenchmarks } from "./workflow-graph.bench";

// Run with `bun run bench` (plain Node.js + tests/ts-loader.mjs, no bundler in between).
// Outside of CodSpeed this falls back to regular tinybench timings.
const bench = withCodSpeed(new Bench());

registerMqttMessageParserBenchmarks(bench);
registerWorkflowGraphBenchmarks(bench);
registerMacroEngineBenchmarks(bench);

await bench.run();
console.table(bench.table());
