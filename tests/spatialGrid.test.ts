import { describe, expect, test } from "bun:test";
import { SpatialGrid } from "../src/lib/game/spatialGrid";

describe("SpatialGrid", () => {
  test("returns only nearby entries across cell boundaries and negative coordinates", () => {
    const grid = new SpatialGrid<string>(10);
    grid.add(9, 0, "edge");
    grid.add(-3, 4, "near-negative");
    grid.add(20, 20, "far");

    expect(grid.nearby(0, 0, 10).map((hit) => hit.value).sort()).toEqual(["edge", "near-negative"]);
  });

  test("clears reusable buckets without returning stale entries", () => {
    const grid = new SpatialGrid<number>(8);
    grid.add(2, 2, 1);
    grid.clear();
    grid.add(3, 3, 2);

    expect(grid.nearby(2, 2, 4).map((hit) => hit.value)).toEqual([2]);
  });

  test("rejects invalid cell sizes and ignores non-finite points", () => {
    expect(() => new SpatialGrid(0)).toThrow(RangeError);
    const grid = new SpatialGrid<number>();
    grid.add(Number.NaN, 0, 1);
    grid.add(0, Number.POSITIVE_INFINITY, 2);

    expect(grid.nearby(0, 0, 100)).toEqual([]);
  });
});