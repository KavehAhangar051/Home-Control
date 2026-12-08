import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { legacyFeatureImportLocations } from "../legacy-feature-import-baseline.ts";

type ModuleReference =
  | ESTree.ImportDeclaration
  | ESTree.ExportNamedDeclaration
  | ESTree.ExportAllDeclaration
  | ESTree.ImportExpression;

function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return "/" + parts.join("/");
}

function resolveTargetPath(filename: string, source: string): string | null {
  if (source.startsWith("@/")) return normalizePath(source.slice(1));
  if (source.startsWith("features/")) return normalizePath(source);
  if (!source.startsWith(".")) return null;
  const directory = filename.replace(/\\/g, "/").split("/").slice(0, -1).join("/");
  return normalizePath(directory + "/" + source);
}

function featureName(path: string): string | null {
  return new RegExp("(?:^|/)features/([^/]+)(?:/|$)").exec(path)?.[1] ?? null;
}

function isFeaturePublicEntry(path: string): boolean {
  return new RegExp("(?:^|/)features/[^/]+(?:/index(?:\\.(?:[cm]?[jt]sx?))?)?$").test(path);
}

/** Keep cross-feature dependencies on deliberate feature entry points. */
export const noCrossFeaturePrivateImportsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require cross-feature imports to use the target feature's public entry point.",
    },
    messages: {
      privateImport:
        "Cross-feature imports must use the target feature's public entry point, not a private implementation path.",
    },
    schema: [],
  },
  createOnce(context) {
    let sourceFeature: string | null = null;
    let relativeFilename: string | null = null;

    function inspect(node: ModuleReference): void {
      if (!sourceFeature || !relativeFilename || !("source" in node) || !node.source || node.source.type !== "Literal") return;
      if (typeof node.source.value !== "string") return;

      const targetPath = resolveTargetPath(context.getFilename(), node.source.value);
      if (!targetPath) return;
      const targetFeature = featureName(targetPath);
      if (!targetFeature || targetFeature === sourceFeature) return;
      if (isFeaturePublicEntry(targetPath)) return;

      const location = node.loc ? relativeFilename + ":" + node.loc.start.line : null;
      if (location && legacyFeatureImportLocations.has(location)) return;

      context.report({
        node,
        messageId: "privateImport",
        data: { feature: targetFeature },
      });
    }

    return {
      before() {
        const filename = context.getFilename().replace(/\\/g, "/");
        sourceFeature = featureName(filename);
        relativeFilename = new RegExp("(?:^|/)(features/.*)$").exec(filename)?.[1] ?? null;
      },
      ImportDeclaration: inspect,
      ExportNamedDeclaration: inspect,
      ExportAllDeclaration: inspect,
      ImportExpression: inspect,
    };
  },
});
