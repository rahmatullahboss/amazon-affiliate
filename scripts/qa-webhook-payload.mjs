export function buildWebhookPayload(rowCount = 1) {
  if (!Number.isInteger(rowCount) || rowCount < 1 || rowCount > 25) {
    throw new Error("Webhook row count must be an integer from 1 through 25");
  }

  const rows = Array.from({ length: rowCount }, (_, index) => {
    const suffix = String(index + 1).padStart(3, "0");
    const trackingTag = "qa-fixture-us-20";
    return {
      rowNumber: index + 2,
      asin: "B0WEBHK" + suffix,
      marketplace: "US",
      trackingTag,
      previousResolvedTrackingTag: trackingTag,
      previousAgentSlug: "qa-catalog-agent",
      customTitle: "QA Existing Title",
      forceUpdateExisting: false,
    };
  });

  return { rows, body: JSON.stringify({ rows }) };
}
