import { describe, expect, it } from "vitest";
import { getStudioTutorLevel, getStudioTutorUrl, studioUrl } from "./pages";

describe("ModelScope tutor handoff", () => {
  it("uses the official wrapper and forwards a fixed app path with only a known level", () => {
    const url = new URL(getStudioTutorUrl("10-5"));
    expect(url.origin + url.pathname).toBe(studioUrl);
    expect(url.searchParams.get("mode")).toBe("full");
    expect(url.searchParams.get("app_path")).toBe("/?view=tutor&level=10-5");
    expect(getStudioTutorUrl("missing")).toBe(studioUrl);
  });

  it("ignores unknown or ambiguous lesson IDs and views", () => {
    expect(getStudioTutorLevel("?view=tutor&level=3-4")?.id).toBe("3-4");
    for (const search of ["?level=3-4", "?view=tutor", "?view=tutor&level=3-9",
      "?view=tutor&level=3-4&level=1-1", "?view=other&view=tutor&level=3-4"]) {
      expect(getStudioTutorLevel(search)).toBeNull();
    }
  });
});
