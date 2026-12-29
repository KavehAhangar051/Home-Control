export interface CanvasSpatialBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasSpatialIndex {
  forEachCandidate: (
    left: number,
    top: number,
    right: number,
    bottom: number,
    visit: (index: number) => void,
  ) => void;
}

const DEFAULT_CANVAS_SPATIAL_CELL_SIZE = 512;

/**
 * Build a uniform world-space grid once, then visit only cells intersecting
 * the camera's overscanned viewport. A stamp array deduplicates nodes that
 * occupy more than one cell without allocating a Set on every frame.
 */
export function createCanvasSpatialIndex(
  items: readonly CanvasSpatialBounds[],
  requestedCellSize = DEFAULT_CANVAS_SPATIAL_CELL_SIZE,
): CanvasSpatialIndex {
  const cellSize =
    Number.isFinite(requestedCellSize) && requestedCellSize > 0
      ? requestedCellSize
      : DEFAULT_CANVAS_SPATIAL_CELL_SIZE;

  const columns = new Map<number, Map<number, number[]>>();
  const visited = new Uint32Array(items.length);
  let visitStamp = 0;

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item) continue;
    const minCellX = Math.floor(item.x / cellSize);
    const maxCellX = Math.floor((item.x + item.width) / cellSize);
    const minCellY = Math.floor(item.y / cellSize);
    const maxCellY = Math.floor((item.y + item.height) / cellSize);

    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      let rows = columns.get(cellX);

      if (!rows) {
        rows = new Map<number, number[]>();
        columns.set(cellX, rows);
      }

      for (let cellY = minCellY; cellY <= maxCellY; cellY++) {
        let bucket: number[] | undefined = rows.get(cellY);

        if (!bucket) {
          bucket = [];
          rows.set(cellY, bucket);
        }

        bucket.push(index);
      }
    }
  }

  return {
    forEachCandidate(left, top, right, bottom, visit) {
      visitStamp = (visitStamp + 1) >>> 0;

      if (visitStamp === 0) {
        visited.fill(0);
        visitStamp = 1;
      }

      const minCellX = Math.floor(Math.min(left, right) / cellSize);
      const maxCellX = Math.floor(Math.max(left, right) / cellSize);
      const minCellY = Math.floor(Math.min(top, bottom) / cellSize);
      const maxCellY = Math.floor(Math.max(top, bottom) / cellSize);

      for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
        const rows = columns.get(cellX);

        if (!rows) continue;

        for (let cellY = minCellY; cellY <= maxCellY; cellY++) {
          const bucket: number[] | undefined = rows.get(cellY);

          if (!bucket) continue;

          for (let bucketIndex = 0; bucketIndex < bucket.length; bucketIndex++) {
            const itemIndex = bucket[bucketIndex];
            if (itemIndex === undefined || visited[itemIndex] === visitStamp) continue;

            visited[itemIndex] = visitStamp;
            visit(itemIndex);
          }
        }
      }
    },
  };
}
