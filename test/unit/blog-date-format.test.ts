import { describe, expect, it, vi } from "vitest";

describe("blog date formatting", () => {
  it("reuses one Intl formatter while preserving the existing en-US output", async () => {
    const originalIntl = Intl;
    const options: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "long",
      day: "numeric",
    };
    let constructions = 0;

    class CountingDateTimeFormat extends originalIntl.DateTimeFormat {
      constructor(...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
        super(...args);
        constructions += 1;
      }
    }

    vi.stubGlobal(
      "Intl",
      Object.assign(Object.create(originalIntl), {
        DateTimeFormat: CountingDateTimeFormat,
      })
    );
    vi.resetModules();

    try {
      const { formatBlogDate } = await import("../../app/utils/blog");
      const first = "2026-11-29T12:00:00.000Z";
      const second = "2026-11-30T12:00:00.000Z";
      const expectedFirst = new originalIntl.DateTimeFormat("en-US", options).format(new Date(first));
      const expectedSecond = new originalIntl.DateTimeFormat("en-US", options).format(new Date(second));

      expect(formatBlogDate(first)).toBe(expectedFirst);
      expect(formatBlogDate(second)).toBe(expectedSecond);
      expect(formatBlogDate(null)).toBe("Draft");
      expect(constructions).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
