-- Held migration: remove the 100-document experiment limit without touching
-- original migrations. Publication remains disabled until separately authorized.
DROP TRIGGER IF EXISTS public_render_publication_cap;
ALTER TABLE public_render_publication ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_public_render_publication_queue ON public_render_publication(next_check_at, priority DESC, path);
CREATE TABLE IF NOT EXISTS public_render_scheduler_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  scan_after TEXT NOT NULL DEFAULT '',
  catalog_after INTEGER NOT NULL DEFAULT 0,
  catalog_next_at INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT NOT NULL DEFAULT '',
  lease_until INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO public_render_scheduler_state(id) VALUES(1);
