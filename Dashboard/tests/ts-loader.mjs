import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CANDIDATE_EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs"];
const require = createRequire(import.meta.url);

let tsCompiler = null;
function getTsCompiler() {
  if (!tsCompiler) {
    tsCompiler = require("@typescript/typescript6");
  }
  return tsCompiler;
}

function resolveFileCandidate(basePath) {
  if (existsSync(basePath) && statSync(basePath).isFile()) {
    return basePath;
  }

  for (const ext of CANDIDATE_EXTENSIONS) {
    const withExt = `${basePath}${ext}`;
    if (existsSync(withExt) && statSync(withExt).isFile()) {
      return withExt;
    }
  }

  for (const ext of CANDIDATE_EXTENSIONS) {
    const indexFile = resolve(basePath, `index${ext}`);
    if (existsSync(indexFile) && statSync(indexFile).isFile()) {
      return indexFile;
    }
  }

  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = resolveFileCandidate(resolve(PROJECT_ROOT, specifier.slice(2)));
      if (target) {
        return { url: pathToFileURL(target).href, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const target = resolveFileCandidate(resolve(parentDir, specifier));
      if (target) {
        return { url: pathToFileURL(target).href, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("file://") && url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }

    if (url.startsWith("file://") && url.endsWith(".tsx")) {
      const ts = getTsCompiler();
      const filePath = fileURLToPath(url);
      const source = readFileSync(filePath, "utf8");
      const { outputText } = ts.transpileModule(source, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          verbatimModuleSyntax: false,
        },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    }

    return nextLoad(url, context);
  },
});
