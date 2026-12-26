import type { SensorHistoryPoint } from "./sensorAnalytics";

export interface SensorCsvRow {
  at: number;
  value: number;
  unit: string;
  sensorId: string;
  sensorName: string;
  gpio: number | string;
}

export function escapeCsvCell(value: string | number): string {
  const text = String(value);

  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function createSensorCsv(rows: readonly SensorCsvRow[]): string {
  const header = [
    "timestamp_iso",
    "timestamp_ms",
    "sensor_id",
    "sensor_name",
    "gpio",
    "value",
    "unit",
  ];

  const body = rows.map((row) => [
    new Date(row.at).toISOString(),
    row.at,
    row.sensorId,
    row.sensorName,
    row.gpio,
    row.value,
    row.unit,
  ]);

  return [header, ...body].map((cells) => cells.map(escapeCsvCell).join(",")).join("\n");
}

export function createSensorCsvRows(options: {
  points: readonly SensorHistoryPoint[];
  unit: string;
  sensorId: string;
  sensorName: string;
  gpio: number | string;
}): SensorCsvRow[] {
  return options.points
    .filter((point) => Number.isFinite(point.at) && Number.isFinite(point.value))
    .map((point) => ({
      at: point.at,
      value: point.value,
      unit: options.unit,
      sensorId: options.sensorId,
      sensorName: options.sensorName,
      gpio: options.gpio,
    }));
}

export function downloadCsv(filename: string, csv: string): boolean {
  if (globalThis.document === undefined || globalThis.URL === undefined) return false;

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  return true;
}
