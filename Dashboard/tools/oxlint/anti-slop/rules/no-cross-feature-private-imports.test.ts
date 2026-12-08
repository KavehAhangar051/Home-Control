import { RuleTester } from "oxlint/plugins-dev";

import { noCrossFeaturePrivateImportsRule } from "./no-cross-feature-private-imports.ts";

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const filename = "/repo/features/settings/components/SettingsPanel.tsx";
const error = { messageId: "privateImport" };

tester.run("anti-slop/no-cross-feature-private-imports", noCrossFeaturePrivateImportsRule, {
  valid: [
    { code: 'import { useState } from "react";', filename },
    { code: 'import { useIoTStore } from "@/features/iot";', filename },
    { code: 'import type { Segment } from "@/features/iot/index";', filename },
    { code: 'import { useIoTStore } from "../../iot/index";', filename },
    { code: 'import { helper } from "../utils/helper";', filename },
    { code: 'export { helper } from "@/features/settings/internal/helper";', filename },
    {
      code: 'import("./private-module");',
      filename: "/repo/features/settings/components/SettingsPanel.tsx",
    },
    {
      code: "\n".repeat(52) + 'const load = () => import("@/features/settings/components/ota-section/otaReleaseService");',
      filename: "/repo/features/dashboard/components/layout/DashboardBreadcrumb.tsx",
    },
  ],
  invalid: [
    {
      code: 'import { useIoTStore } from "@/features/iot/hooks/useIoTStore";',
      filename,
      errors: [error],
    },
    {
      code: 'export { Macro } from "@/features/iot/hooks/store/types";',
      filename,
      errors: [error],
    },
    {
      code: 'import { helper } from "../../iot/services/helper";',
      filename,
      errors: [error],
    },
    {
      code: 'const load = () => import("@/features/iot/services/private");',
      filename,
      errors: [error],
    },
  ],
});
