import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ColumnWall, placeColumns } from "./column-wall";
import { planNarrow } from "./narrow";

describe("ColumnWall (Tuner 5.2c)", () => {
  it("each tile goes into the shortest column so far, the first of equals", () => {
    const { tiles, height } = placeColumns([100, 200, 150, 50, 80], [], 3, 10);
    expect(tiles.map((t) => t.col)).toEqual([0, 1, 2, 0, 2]);
    expect(tiles.map((t) => t.y)).toEqual([0, 0, 0, 110, 160]);
    expect(height).toBe(240);
  });

  it("tiles added later start from the columns' feet and move nothing already placed", () => {
    const first = placeColumns([100, 200, 150], [], 3, 10);
    const known = first.tiles.map((t) => t.col);
    const more = placeColumns([100, 200, 150, 60, 60], known, 3, 10);
    expect(more.tiles.slice(0, 3)).toEqual(first.tiles);
    expect(more.tiles.slice(3).map((t) => t.col)).toEqual([0, 2]);
  });

  it("a tile that changes height keeps every tile in its column and moves only those under it", () => {
    const before = placeColumns([100, 200, 150, 50, 80], [], 3, 10);
    const known = before.tiles.map((t) => t.col);
    const after = placeColumns([300, 200, 150, 50, 80], known, 3, 10);
    expect(after.tiles.map((t) => t.col)).toEqual(known);
    expect(after.tiles[1]).toEqual(before.tiles[1]);
    expect(after.tiles[2]).toEqual(before.tiles[2]);
    expect(after.tiles[3].y).toBe(310);
  });

  it("a column no longer there is placed again", () => {
    const { tiles } = placeColumns([100, 100], [4, undefined], 2, 10);
    expect(tiles.map((t) => t.col)).toEqual([0, 1]);
  });

  it("is one named list in the order given, before its script runs", () => {
    const html = renderToStaticMarkup(
      <ColumnWall label="Parts for sale" items={["a", "b", "c"].map((key) => ({ key, content: <span>{key}</span> }))} />
    );
    expect(html).toContain('<ul class="colwall__list" aria-label="Parts for sale">');
    expect([...html.matchAll(/<li class="colwall__item" data-key="\w"><span>(\w)<\/span><\/li>/g)].map((m) => m[1])).toEqual(["a", "b", "c"]);
    expect(html).not.toContain("data-placed");
  });
});

describe("ColumnWall, narrowed (Tuner 5.2c)", () => {
  const at = (entries: Array<[string, number, number]>) => new Map(entries.map(([key, x, y]) => [key, { x, y, w: 100, h: 100 }]));

  it("parts that stay glide from their old places, new ones rise, gone ones leave, and one that has not moved stays still", () => {
    const before = at([["a", 0, 0], ["b", 300, 0], ["c", 600, 0]]);
    const after = at([["b", 0, 0], ["c", 600, 0.5], ["d", 300, 0]]);
    expect(planNarrow(before, after)).toEqual({ glide: [{ key: "b", dx: 300, dy: 0 }], rise: ["d"], gone: ["a"] });
  });
});
