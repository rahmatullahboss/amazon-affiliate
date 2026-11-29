import { describe, expect, it } from "vitest";
import { buildWebhookPayload } from "../../scripts/qa-webhook-payload.mjs";

describe("live-shaped sheet webhook payload", () => {
  it("matches the Apps Script existing-row contract for a full 25-row batch", () => {
    const payload = buildWebhookPayload(25);
    expect(payload.rows).toHaveLength(25);
    expect(payload.rows[0]).toEqual({
      rowNumber: 2,
      asin: "B0WEBHK001",
      marketplace: "US",
      trackingTag: "qa-fixture-us-20",
      previousResolvedTrackingTag: "qa-fixture-us-20",
      previousAgentSlug: "qa-catalog-agent",
      customTitle: "QA Existing Title",
      forceUpdateExisting: false,
    });
    expect(payload.rows.at(-1)?.rowNumber).toBe(26);
    expect(new Set(payload.rows.map((row) => row.asin)).size).toBe(25);
    expect(payload.body).toBe(JSON.stringify({ rows: payload.rows }));
    expect(Buffer.byteLength(payload.body)).toBeGreaterThan(5000);
    expect(Buffer.byteLength(payload.body)).toBeLessThan(6000);
  });

  it("supports a one-row profile and rejects sizes outside the Apps Script limit", () => {
    expect(buildWebhookPayload(1).rows).toHaveLength(1);
    expect(() => buildWebhookPayload(0)).toThrow(/1 through 25/i);
    expect(() => buildWebhookPayload(26)).toThrow(/1 through 25/i);
    expect(() => buildWebhookPayload(1.5)).toThrow(/1 through 25/i);
  });
});
