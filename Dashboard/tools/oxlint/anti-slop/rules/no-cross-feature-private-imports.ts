import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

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
  return /(?:^|\/)features\/[^/]+(?:\/index(?:\.[cm]?[jt]sx?)?|\/public\/[^/]+(?:\.[cm]?[jt]sx?)?)?$/.test(path);
}

/** Keep App Router and cross-feature dependencies on deliberate feature entry points. */
export const noCrossFeaturePrivateImportsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require App Router and cross-feature imports to use the target feature's public entry point.",
    },
    messages: {
      privateImport:
        "App Router and cross-feature imports must use the target feature's public entry point, not a private implementation path.",
    },
    schema: [],
  },
  createOnce(context) {
    let sourceFeature: string | null = null;
    let sourceIsAppComposition = false;

    function inspect(node: ModuleReference): void {
      if ((!sourceFeature && !sourceIsAppComposition) || !("source" in node) || !node.source || node.source.type !== "Literal") return;
      if (typeof node.source.value !== "string") return;

      const targetPath = resolveTargetPath(context.getFilename(), node.source.value);
      if (!targetPath) return;
      const targetFeature = featureName(targetPath);
      if (!targetFeature || (sourceFeature && targetFeature === sourceFeature)) return;
      if (isFeaturePublicEntry(targetPath)) return;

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
        sourceIsAppComposition = /(?:^|\/)app\/.*\.[cm]?[jt]sx?$/.test(filename);
      },
      ImportDeclaration: inspect,
      ExportNamedDeclaration: inspect,
      ExportAllDeclaration: inspect,
      ImportExpression: inspect,
    };
  },
});
