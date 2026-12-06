import { describe, expect, it } from "vitest";
import { folderSlot, moveTo, orderedFolders, reorderedFolders } from "./home-folder-order";
import { homeFolders } from "./home-folders";

describe("the phone's folder order, shared with the desktop's sidebar", () => {
  it("shows folders in the workspace's order until someone saves one, then in the desktop's saved order", () => {
    expect(orderedFolders(["Research", "Ops", "Writing"], { order: [], simple: [] })).toEqual(["Research", "Ops", "Writing"]);
    expect(orderedFolders(["Research", "Ops", "Writing"], { order: [], simple: ["section:Writing", "section:Research", "section:Ops", "builtin:bots"] }))
      .toEqual(["Writing", "Research", "Ops"]);
  });

  it("puts a folder the saved order never named next to its neighbour in the workspace's order", () => {
    expect(orderedFolders(["Research", "Ops", "Writing", "Sales"], { order: [], simple: ["section:Writing", "section:Research", "section:Ops"] }))
      .toEqual(["Writing", "Sales", "Research", "Ops"]);
  });

  it("saves the phone's order where the desktop's sidebar reads it, keeping the desktop's own sections in their places", () => {
    const saved = reorderedFolders(["section:Research", "section:Ops", "section:Writing", "builtin:bots"], ["Writing", "Research", "Ops"]);
    expect(saved.filter((id) => id.startsWith("section:"))).toEqual(["section:Writing", "section:Research", "section:Ops"]);
    expect(saved.at(-1)).not.toBe("section:Ops");
    expect(orderedFolders(["Research", "Ops", "Writing"], { order: [], simple: saved })).toEqual(["Writing", "Research", "Ops"]);
  });

  it("lands a lifted folder before the first folder whose middle it has not passed", () => {
    expect(folderSlot([100, 300], 50)).toBe(0);
    expect(folderSlot([100, 300], 200)).toBe(1);
    expect(folderSlot([100, 300], 400)).toBe(2);
    expect(moveTo(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveTo(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });

  it("orders the home list's folders by that order, any it does not name by name after them", () => {
    const entry = (id: string, folder?: string) => ({ id, at: 1, folder, unread: false });
    const { folders } = homeFolders([entry("a", "Ops"), entry("b", "Writing"), entry("c", "Alpha"), entry("d", "Research")], (one) => one.folder, ["Writing", "Research", "Ops"]);
    expect(folders.map((folder) => folder.name)).toEqual(["Writing", "Research", "Ops", "Alpha"]);
  });
});
