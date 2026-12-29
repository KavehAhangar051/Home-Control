export interface PerfumeSnapshot {
  marks: Record<string, number>;
  updatedAt: number;
}

const marks = new Map<string, number>();
let snapshot: PerfumeSnapshot = { marks: {}, updatedAt: Date.now() };

export function startPerfumeMonitor(): void {
  // No-op lightweight monitor fallback.
}

export function startPerfumeMark(name: string): void {
  if (typeof performance !== "undefined") {
    marks.set(name, performance.now());
  }
}

export function endPerfumeMark(name: string): void {
  if (typeof performance === "undefined") return;
  const start = marks.get(name);
  if (start === undefined) return;
  marks.delete(name);
  snapshot = {
    marks: { ...snapshot.marks, [name]: Math.round((performance.now() - start) * 10) / 10 },
    updatedAt: Date.now(),
  };
}

export function getPerfumeSnapshot(): PerfumeSnapshot {
  return { marks: { ...snapshot.marks }, updatedAt: snapshot.updatedAt };
}

export function resetPerfumeSnapshot(): void {
  marks.clear();
  snapshot = { marks: {}, updatedAt: Date.now() };
}

export async function runPerfumeSelfProbe(): Promise<void> {
  startPerfumeMark("self-probe");
  endPerfumeMark("self-probe");
}
