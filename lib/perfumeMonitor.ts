export interface PerfumeSnapshot {
  marks: Record<string, number>;
  updatedAt: number;
}

let snapshot: PerfumeSnapshot = { marks: {}, updatedAt: Date.now() };

export function startPerfumeMark(name: string): void {
  if (typeof performance !== "undefined") {
    performance.mark(`hc:${name}:start`);
  }
}

export function endPerfumeMark(name: string): void {
  if (typeof performance === "undefined") return;

  const startMark = `hc:${name}:start`;

  if (performance.getEntriesByName(startMark, "mark").length === 0) return;

  const measureName = `hc:${name}`;
  const measure = performance.measure(measureName, startMark);

  performance.clearMarks(startMark);
  performance.clearMeasures(measureName);

  snapshot = {
    marks: { ...snapshot.marks, [name]: Math.round(measure.duration * 10) / 10 },
    updatedAt: Date.now(),
  };
}

export function getPerfumeSnapshot(): PerfumeSnapshot {
  return { marks: { ...snapshot.marks }, updatedAt: snapshot.updatedAt };
}

export function resetPerfumeSnapshot(): void {
  if (typeof performance !== "undefined") {
    performance.clearMarks();
    performance.clearMeasures();
  }

  snapshot = { marks: {}, updatedAt: Date.now() };
}

export async function runPerfumeSelfProbe(): Promise<void> {
  startPerfumeMark("self-probe");
  endPerfumeMark("self-probe");
}
