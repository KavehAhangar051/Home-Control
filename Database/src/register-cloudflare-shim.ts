/**
 * Local Node.js runtime hook that redirects `cloudflare:workers` imports
 * to `./cloudflare-shim.ts`. Loaded only by the local Node.js server entrypoint.
 */

import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const shimUrl = pathToFileURL(path.resolve(__dirname, "cloudflare-shim.ts")).href;

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier === "cloudflare:workers") {
			return {
				shortCircuit: true,
				url: shimUrl,
			};
		}
		return nextResolve(specifier, context);
	},
});
