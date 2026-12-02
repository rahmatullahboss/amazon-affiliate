export interface QaWebhookRow {
  rowNumber: number;
  asin: string;
  marketplace: string;
  trackingTag: string;
  previousResolvedTrackingTag: string;
  previousAgentSlug: string;
  customTitle: string;
  forceUpdateExisting: boolean;
}
export function buildWebhookPayload(rowCount?: number): {
  rows: QaWebhookRow[];
  body: string;
};
