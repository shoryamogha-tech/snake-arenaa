export type SpatialHit<T> = { x: number; y: number; value: T };

/** A reusable uniform grid for nearby food and body-segment queries. */
export class SpatialGrid<T> {
  private readonly cells = new Map<number, SpatialHit<T>[]>();
  private readonly activeKeys = new Set<number>();

  constructor(private readonly cellSize = 80) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError("Spatial grid cell size must be a positive finite number.");
    }
  }

  clear() {
    for (const key of this.activeKeys) {
      const cell = this.cells.get(key);
      if (cell) cell.length = 0;
    }
    this.activeKeys.clear();
  }

  add(x: number, y: number, value: T) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const key = this.key(Math.floor(x / this.cellSize), Math.floor(y / this.cellSize));
    let cell = this.cells.get(key);
    if (!cell) {
      cell = [];
      this.cells.set(key, cell);
    }
    this.activeKeys.add(key);
    cell.push({ x, y, value });
  }

  remove(x: number, y: number, value: T): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const cell = this.cells.get(this.key(Math.floor(x / this.cellSize), Math.floor(y / this.cellSize)));
    if (!cell) return false;
    const index = cell.findIndex(hit => hit.value === value);
    if (index < 0) return false;
    cell.splice(index, 1);
    return true;
  }

  nearby(x: number, y: number, radius: number): SpatialHit<T>[] {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius < 0) return [];
    const radiusSquared = radius * radius;
    const found: SpatialHit<T>[] = [];
    const minX = Math.floor((x - radius) / this.cellSize);
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minY = Math.floor((y - radius) / this.cellSize);
    const maxY = Math.floor((y + radius) / this.cellSize);
    for (let cellX = minX; cellX <= maxX; cellX++) {
      for (let cellY = minY; cellY <= maxY; cellY++) {
        for (const hit of this.cells.get(this.key(cellX, cellY)) ?? []) {
          if ((hit.x - x) ** 2 + (hit.y - y) ** 2 <= radiusSquared) found.push(hit);
        }
      }
    }
    return found;
  }

  private key(x: number, y: number) {
    // Numbers avoid building a string for every lookup.
    return (x + 32768) * 65536 + (y + 32768);
  }
}