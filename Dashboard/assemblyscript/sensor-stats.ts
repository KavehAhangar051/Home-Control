export function summarize(valuesPointer: i32, length: i32, outputPointer: i32): void {
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  let total = 0.0;
  let latest = 0.0;

  for (let i = 0; i < length; i++) {
    const value = load<f64>(valuesPointer + (i << 3));
    if (!isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
    total += value;
    latest = value;
    count++;
  }

  store<f64>(outputPointer, count);
  store<f64>(outputPointer + 8, min);
  store<f64>(outputPointer + 16, max);
  store<f64>(outputPointer + 24, count === 0 ? 0.0 : total / count);
  store<f64>(outputPointer + 32, latest);
}
