-- Held schema: skip redundant revision sweeps when the existing mutation
-- signals are unchanged. No additional trigger or catalog-write amplification.
ALTER TABLE public_render_scheduler_state ADD COLUMN scan_signal TEXT NOT NULL DEFAULT '';
ALTER TABLE public_render_scheduler_state ADD COLUMN scan_version TEXT NOT NULL DEFAULT '';
ALTER TABLE public_render_scheduler_state ADD COLUMN scanned_signal TEXT NOT NULL DEFAULT '';
ALTER TABLE public_render_scheduler_state ADD COLUMN scanned_version TEXT NOT NULL DEFAULT '';
ALTER TABLE public_render_scheduler_state ADD COLUMN scanned_at INTEGER NOT NULL DEFAULT 0;
