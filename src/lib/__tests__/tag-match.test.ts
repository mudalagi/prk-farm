import { describe, expect, it } from "vitest";
import { escapeLike, findTagByName, normalizeTagName, suggestTags } from "../tag-match";

const tags = [
  { id: "1", name: "Vijay" },
  { id: "2", name: "Vijay Farm" },
  { id: "3", name: "Electricity" },
  { id: "4", name: "Diesel" },
];

describe("tag matching", () => {
  it("treats case and spacing variants as the same tag", () => {
    expect(findTagByName(tags, "VIjay")?.id).toBe("1");
    expect(findTagByName(tags, "  vijay   farm ")?.id).toBe("2");
    expect(findTagByName(tags, "Vijay F")).toBeUndefined();
    expect(findTagByName(tags, "   ")).toBeUndefined();
    expect(normalizeTagName(" A  B ")).toBe("a b");
  });

  it("suggests tags used in this group first", () => {
    expect(suggestTags(tags, "", new Set(["4"])).map((t) => t.name)).toEqual(["Diesel", "Electricity", "Vijay", "Vijay Farm"]);
    expect(suggestTags(tags, "vij").map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("escapes LIKE wildcards", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});
