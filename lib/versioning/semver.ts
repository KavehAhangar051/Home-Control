const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export interface SemanticVersion {
  major: string;
  minor: string;
  patch: string;
  prerelease: string[];
}

export function parseSemVer(value: string): SemanticVersion | null {
  const match = SEMVER_PATTERN.exec(value);

  if (!match) return null;

  return {
    major: match[1],
    minor: match[2],
    patch: match[3],
    prerelease: match[4]?.split(".") ?? [],
  };
}

function compareNumericIdentifiers(left: string, right: string): number {
  if (left.length !== right.length) return left.length > right.length ? 1 : -1;

  return left === right ? 0 : left > right ? 1 : -1;
}

/** Returns -1, 0, or 1; build metadata is intentionally ignored. */
export function compareSemVer(left: string, right: string): number | null {
  const a = parseSemVer(left);
  const b = parseSemVer(right);

  if (!a || !b) return null;

  for (const key of ["major", "minor", "patch"] as const) {
    const order = compareNumericIdentifiers(a[key], b[key]);

    if (order !== 0) return order;
  }

  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    if (a.prerelease.length === b.prerelease.length) return 0;

    return a.prerelease.length === 0 ? 1 : -1;
  }

  const length = Math.max(a.prerelease.length, b.prerelease.length);

  for (let index = 0; index < length; index += 1) {
    const leftId = a.prerelease[index];
    const rightId = b.prerelease[index];

    if (leftId === undefined || rightId === undefined) {
      return leftId === rightId ? 0 : leftId === undefined ? -1 : 1;
    }

    if (leftId === rightId) continue;

    const leftNumeric = /^(0|[1-9]\d*)$/.test(leftId);
    const rightNumeric = /^(0|[1-9]\d*)$/.test(rightId);

    if (leftNumeric && rightNumeric) return compareNumericIdentifiers(leftId, rightId);

    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;

    return leftId > rightId ? 1 : -1;
  }

  return 0;
}
