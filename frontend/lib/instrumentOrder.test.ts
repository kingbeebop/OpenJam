import { describe, it, expect } from "vitest";
import { orderInstruments, filterInstruments, instrumentPopularity } from "./instrumentOrder";
import { Instrument, Musician } from "./types";

function inst(name: string, sortOrder = 0): Instrument {
  return { id: name, jamId: "jam", name, sortOrder };
}

function musician(instruments: string[]): Musician {
  return { id: Math.random().toString(), jamId: "jam", name: "x", instruments, createdAt: "" };
}

describe("instrumentPopularity", () => {
  it("counts how many musicians play each instrument", () => {
    const musicians = [musician(["guitar", "vocals"]), musician(["guitar"]), musician(["bass"])];
    const counts = instrumentPopularity(musicians);
    expect(counts.get("guitar")).toBe(2);
    expect(counts.get("vocals")).toBe(1);
    expect(counts.get("bass")).toBe(1);
    expect(counts.get("drums")).toBeUndefined();
  });
});

describe("orderInstruments", () => {
  it("puts pinned instruments first in a fixed order regardless of popularity", () => {
    const instruments = [inst("keys"), inst("drums"), inst("saxophone"), inst("bass"), inst("guitar"), inst("vocals")];
    // saxophone is wildly popular, but pinned instruments still come first.
    const musicians = [musician(["saxophone"]), musician(["saxophone"]), musician(["saxophone"])];
    const ordered = orderInstruments(instruments, musicians);
    expect(ordered.slice(0, 5).map((i) => i.name)).toEqual(["guitar", "bass", "drums", "vocals", "keys"]);
    expect(ordered[5].name).toBe("saxophone");
  });

  it("ranks non-pinned instruments by popularity, ties broken alphabetically", () => {
    const instruments = [inst("trumpet"), inst("violin"), inst("harmonica")];
    const musicians = [musician(["violin"]), musician(["violin"]), musician(["trumpet"])];
    const ordered = orderInstruments(instruments, musicians);
    expect(ordered.map((i) => i.name)).toEqual(["violin", "trumpet", "harmonica"]);
  });

  it("omits instruments nobody plays only from the ranking, not the list", () => {
    const instruments = [inst("theremin"), inst("trumpet")];
    const ordered = orderInstruments(instruments, []);
    // No musicians at all — stable alphabetical fallback.
    expect(ordered.map((i) => i.name)).toEqual(["theremin", "trumpet"]);
  });
});

describe("filterInstruments", () => {
  const ordered = [inst("guitar"), inst("bass"), inst("drums")];

  it("returns everything when the query is empty", () => {
    expect(filterInstruments(ordered, "")).toHaveLength(3);
    expect(filterInstruments(ordered, "   ")).toHaveLength(3);
  });

  it("filters by substring, case-insensitively", () => {
    expect(filterInstruments(ordered, "GUI").map((i) => i.name)).toEqual(["guitar"]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterInstruments(ordered, "theremin")).toEqual([]);
  });
});
