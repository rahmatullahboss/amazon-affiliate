-- Forward-only migration: replace broad prototype revision writes with enrolled-scope writes.
-- Apply after held publication migrations 0034, 0035, 0037 and 0038.
-- Publication remains explicitly disabled until separate release admission.
DROP TRIGGER IF EXISTS public_render_scope_products_insert;
DROP TRIGGER IF EXISTS public_render_scope_agent_products_insert;
DROP TRIGGER IF EXISTS public_render_scope_tracking_ids_insert;
DROP TRIGGER IF EXISTS public_render_scope_agents_insert;
DROP TRIGGER IF EXISTS public_render_scope_social_links_settings_insert;
DROP TRIGGER IF EXISTS public_render_scope_products_update;
DROP TRIGGER IF EXISTS public_render_scope_agent_products_update;
DROP TRIGGER IF EXISTS public_render_scope_tracking_ids_update;
DROP TRIGGER IF EXISTS public_render_scope_agents_update;
DROP TRIGGER IF EXISTS public_render_scope_social_links_settings_update;
DROP TRIGGER IF EXISTS public_render_scope_products_delete;
DROP TRIGGER IF EXISTS public_render_scope_agent_products_delete;
DROP TRIGGER IF EXISTS public_render_scope_tracking_ids_delete;
DROP TRIGGER IF EXISTS public_render_scope_agents_delete;
DROP TRIGGER IF EXISTS public_render_scope_social_links_settings_delete;
DROP TRIGGER IF EXISTS public_render_scope_products_editorial_update;
DROP TRIGGER IF EXISTS public_render_publication_seed_scope_insert;
DROP TRIGGER IF EXISTS public_render_publication_seed_scope_update;
DROP TRIGGER IF EXISTS public_render_scope_publication_insert;

-- Publication-first prototype: scope epochs by ASIN and related category.
-- Global epoch for shared tracking/agent/settings; fallback epoch for uncategorized pages.
-- Prototype migration, not authorized for production application.
-- Revision scopes are seeded from explicitly enrolled URLs. Product changes
-- update only existing scope keys; related scopes ignore gallery/review-only edits.
CREATE TABLE IF NOT EXISTS public_render_scope_revision (kind TEXT NOT NULL, scope_key TEXT NOT NULL, revision TEXT NOT NULL, PRIMARY KEY(kind,scope_key));
INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision) VALUES('global','',lower(hex(randomblob(16)))),('fallback','',lower(hex(randomblob(16))));
CREATE TRIGGER IF NOT EXISTS public_render_scope_products_insert AFTER INSERT ON products
BEGIN
  -- Only enrolled ASINs seed additional category/fallback scope keys.
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'category',NEW.category,lower(hex(randomblob(16))) WHERE NEW.category IS NOT NULL AND EXISTS(SELECT 1 FROM public_render_scope_revision WHERE kind='asin' AND scope_key=NEW.asin);
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'fallback','',lower(hex(randomblob(16)))
  WHERE (NEW.category IS NULL OR trim(NEW.category,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))='') AND EXISTS(SELECT 1 FROM public_render_scope_revision WHERE kind='asin' AND scope_key=NEW.asin);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=NEW.asin;
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=NEW.category;
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='fallback' AND scope_key='';
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_agent_products_insert AFTER INSERT ON agent_products
BEGIN
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=(SELECT asin FROM products WHERE id=NEW.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=(SELECT category FROM products WHERE id=NEW.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='fallback' AND scope_key='';
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_tracking_ids_insert AFTER INSERT ON tracking_ids
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_agents_insert AFTER INSERT ON agents
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_social_links_settings_insert AFTER INSERT ON social_links_settings
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_products_update AFTER UPDATE ON products
WHEN OLD.id IS NOT NEW.id OR OLD.asin IS NOT NEW.asin OR OLD.title IS NOT NEW.title OR OLD.image_url IS NOT NEW.image_url OR OLD.category IS NOT NEW.category OR OLD.marketplace IS NOT NEW.marketplace OR OLD.is_active IS NOT NEW.is_active OR OLD.status IS NOT NEW.status OR OLD.is_adult IS NOT NEW.is_adult OR OLD.created_at IS NOT NEW.created_at
BEGIN
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=OLD.asin;
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=NEW.asin AND OLD.asin IS NOT NEW.asin;
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=OLD.category AND (OLD.asin IS NOT NEW.asin OR OLD.title IS NOT NEW.title OR OLD.image_url IS NOT NEW.image_url OR OLD.category IS NOT NEW.category OR OLD.marketplace IS NOT NEW.marketplace OR OLD.is_active IS NOT NEW.is_active OR OLD.status IS NOT NEW.status OR OLD.is_adult IS NOT NEW.is_adult OR OLD.created_at IS NOT NEW.created_at);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=NEW.category AND OLD.category IS NOT NEW.category AND (OLD.asin IS NOT NEW.asin OR OLD.title IS NOT NEW.title OR OLD.image_url IS NOT NEW.image_url OR OLD.category IS NOT NEW.category OR OLD.marketplace IS NOT NEW.marketplace OR OLD.is_active IS NOT NEW.is_active OR OLD.status IS NOT NEW.status OR OLD.is_adult IS NOT NEW.is_adult OR OLD.created_at IS NOT NEW.created_at);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='fallback' AND scope_key='' AND (OLD.asin IS NOT NEW.asin OR OLD.title IS NOT NEW.title OR OLD.image_url IS NOT NEW.image_url OR OLD.category IS NOT NEW.category OR OLD.marketplace IS NOT NEW.marketplace OR OLD.is_active IS NOT NEW.is_active OR OLD.status IS NOT NEW.status OR OLD.is_adult IS NOT NEW.is_adult OR OLD.created_at IS NOT NEW.created_at);
  -- Only enrolled ASINs seed additional category/fallback scope keys.
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'category',NEW.category,lower(hex(randomblob(16))) WHERE NEW.category IS NOT NULL AND EXISTS(SELECT 1 FROM public_render_scope_revision WHERE kind='asin' AND scope_key=NEW.asin);
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'fallback','',lower(hex(randomblob(16)))
  WHERE (NEW.category IS NULL OR trim(NEW.category,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))='') AND EXISTS(SELECT 1 FROM public_render_scope_revision WHERE kind='asin' AND scope_key=NEW.asin);
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_agent_products_update AFTER UPDATE ON agent_products
WHEN OLD.id IS NOT NEW.id OR OLD.agent_id IS NOT NEW.agent_id OR OLD.product_id IS NOT NEW.product_id OR OLD.tracking_id IS NOT NEW.tracking_id OR OLD.is_active IS NOT NEW.is_active OR OLD.updated_at IS NOT NEW.updated_at OR OLD.show_on_homepage IS NOT NEW.show_on_homepage OR OLD.homepage_rank IS NOT NEW.homepage_rank
BEGIN
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=(SELECT asin FROM products WHERE id=OLD.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=(SELECT category FROM products WHERE id=OLD.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=(SELECT asin FROM products WHERE id=NEW.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=(SELECT category FROM products WHERE id=NEW.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='fallback' AND scope_key='';
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_tracking_ids_update AFTER UPDATE ON tracking_ids
WHEN OLD.id IS NOT NEW.id OR OLD.agent_id IS NOT NEW.agent_id OR OLD.marketplace IS NOT NEW.marketplace OR OLD.tag IS NOT NEW.tag OR OLD.is_active IS NOT NEW.is_active OR OLD.is_site_primary IS NOT NEW.is_site_primary
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_agents_update AFTER UPDATE ON agents
WHEN OLD.id IS NOT NEW.id OR OLD.is_active IS NOT NEW.is_active
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_social_links_settings_update AFTER UPDATE ON social_links_settings
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_products_delete AFTER DELETE ON products
BEGIN
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=OLD.asin;
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=OLD.category;
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='fallback' AND scope_key='';
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_agent_products_delete AFTER DELETE ON agent_products
BEGIN
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='asin' AND scope_key=(SELECT asin FROM products WHERE id=OLD.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='category' AND scope_key=(SELECT category FROM products WHERE id=OLD.product_id);
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16))) WHERE kind='fallback' AND scope_key='';
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_tracking_ids_delete AFTER DELETE ON tracking_ids
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_agents_delete AFTER DELETE ON agents
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS public_render_scope_social_links_settings_delete AFTER DELETE ON social_links_settings
BEGIN
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
  SELECT 'global','',lower(hex(randomblob(16))) WHERE 1
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision;
END;

-- Review/gallery-only edits affect product meta/gallery, but do not affect
-- related cards on other product pages. Separate the own-ASIN epoch path so
-- high-volume editorial regeneration does not run category/fallback SQL.
CREATE TRIGGER IF NOT EXISTS public_render_scope_products_editorial_update
AFTER UPDATE OF review_content,product_images ON products
WHEN (OLD.review_content IS NOT NEW.review_content OR OLD.product_images IS NOT NEW.product_images)
 AND NOT (OLD.id IS NOT NEW.id OR OLD.asin IS NOT NEW.asin OR OLD.title IS NOT NEW.title OR OLD.image_url IS NOT NEW.image_url OR OLD.category IS NOT NEW.category OR OLD.marketplace IS NOT NEW.marketplace OR OLD.is_active IS NOT NEW.is_active OR OLD.status IS NOT NEW.status OR OLD.is_adult IS NOT NEW.is_adult OR OLD.created_at IS NOT NEW.created_at)
 AND EXISTS(SELECT 1 FROM public_render_scope_revision WHERE kind='asin' AND scope_key=NEW.asin)
BEGIN
  UPDATE public_render_scope_revision SET revision=lower(hex(randomblob(16)))
  WHERE kind='asin' AND scope_key=NEW.asin;
END;


-- Explicit opt-in catalog for pre-rendering. Never auto-enroll the whole catalog.
-- The first prototype is intentionally capped at 100 exact document URLs.
CREATE TABLE IF NOT EXISTS public_render_publication (
  path TEXT PRIMARY KEY CHECK(
    substr(path,1,7)='/deals/' AND length(substr(path,8,10))=10
    AND substr(path,8,10) NOT GLOB '*[^A-Z0-9]*'
    AND substr(path,18) IN ('','?market=US','?market=CA','?market=UK','?market=DE','?market=IT','?market=FR','?market=ES')
  ),
  last_checked_at INTEGER NOT NULL DEFAULT 0,
  next_check_at INTEGER NOT NULL DEFAULT 0,
  checked_version TEXT NOT NULL DEFAULT '',
  checked_revision TEXT NOT NULL DEFAULT '',
  dirty_token TEXT NOT NULL DEFAULT (lower(hex(randomblob(16))))
);
CREATE INDEX IF NOT EXISTS idx_public_render_publication_checked ON public_render_publication(last_checked_at,path);
CREATE INDEX IF NOT EXISTS idx_public_render_publication_due ON public_render_publication(next_check_at);
-- Keep only scopes required by currently enrolled URLs, then seed existing enrollments.
DELETE FROM public_render_scope_revision
WHERE kind='asin' AND scope_key NOT IN (SELECT DISTINCT substr(path,8,10) FROM public_render_publication);
DELETE FROM public_render_scope_revision
WHERE kind='category' AND scope_key NOT IN (
  SELECT DISTINCT p.category
  FROM public_render_publication e
  JOIN products p ON p.asin=substr(e.path,8,10)
  WHERE p.category IS NOT NULL
    AND trim(p.category,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))<>''
);
INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
SELECT 'asin',substr(path,8,10),lower(hex(randomblob(16))) FROM public_render_publication;
INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
SELECT 'category',p.category,lower(hex(randomblob(16)))
FROM public_render_publication e
JOIN products p ON p.asin=substr(e.path,8,10)
WHERE p.category IS NOT NULL
  AND trim(p.category,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))<>'';
-- The scalable-queue migration 0037 intentionally removed the prototype cap.
-- The scheduler compares persisted and current scope revisions. Never fan out
-- queue updates from catalog-write triggers; this keeps bulk imports bounded.

-- Enrollment is the single source of truth for active revision scopes. This
-- trigger runs only when an exact pilot URL is added; it never runs per visitor.
CREATE TRIGGER IF NOT EXISTS public_render_publication_seed_scope_insert AFTER INSERT ON public_render_publication
BEGIN
  -- Seed only explicitly enrolled ASINs and their potentially selected
  -- categories. Unrelated catalog updates then cannot create revision rows.
  -- Re-enrolling a removed URL must change its revision identity, otherwise
  -- the prior durable R2 slot could become valid again without regeneration.
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
    VALUES('asin',substr(NEW.path,8,10),lower(hex(randomblob(16))))
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision
  WHERE NOT EXISTS(
    SELECT 1 FROM public_render_publication
    WHERE substr(path,8,10)=substr(NEW.path,8,10) AND path<>NEW.path
  );
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
    SELECT 'category',p.category,lower(hex(randomblob(16)))
    FROM products p WHERE p.asin=substr(NEW.path,8,10) AND p.category IS NOT NULL;
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
    SELECT 'fallback','',lower(hex(randomblob(16)))
    WHERE EXISTS(
      SELECT 1 FROM products p WHERE p.asin=substr(NEW.path,8,10)
        AND (p.category IS NULL OR trim(p.category,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))='')
    );
END;
-- A rare manual URL change is equivalent to adding the replacement exact URL.
CREATE TRIGGER IF NOT EXISTS public_render_publication_seed_scope_update AFTER UPDATE OF path ON public_render_publication
WHEN OLD.path IS NOT NEW.path
BEGIN
  -- Seed only explicitly enrolled ASINs and their potentially selected
  -- categories. Unrelated catalog updates then cannot create revision rows.
  -- Re-enrolling a removed URL must change its revision identity, otherwise
  -- the prior durable R2 slot could become valid again without regeneration.
  INSERT INTO public_render_scope_revision(kind,scope_key,revision)
    VALUES('asin',substr(NEW.path,8,10),lower(hex(randomblob(16))))
  ON CONFLICT(kind,scope_key) DO UPDATE SET revision=excluded.revision
  WHERE NOT EXISTS(
    SELECT 1 FROM public_render_publication
    WHERE substr(path,8,10)=substr(NEW.path,8,10) AND path<>NEW.path
  );
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
    SELECT 'category',p.category,lower(hex(randomblob(16)))
    FROM products p WHERE p.asin=substr(NEW.path,8,10) AND p.category IS NOT NULL;
  INSERT OR IGNORE INTO public_render_scope_revision(kind,scope_key,revision)
    SELECT 'fallback','',lower(hex(randomblob(16)))
    WHERE EXISTS(
      SELECT 1 FROM products p WHERE p.asin=substr(NEW.path,8,10)
        AND (p.category IS NULL OR trim(p.category,char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))='')
    );
END;
