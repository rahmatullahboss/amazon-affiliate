-- Explicit release rollback only. First disable/drain every publication-capable
-- Worker and verify ordinary SSR. Derived publication data must be backed up
-- if retention is required. Never apply to an active publication deployment.
-- Does not touch source catalog, tracking, settings or ordinary migrations.
DROP TRIGGER IF EXISTS public_render_scope_products_insert;
DROP TRIGGER IF EXISTS public_render_scope_products_update;
DROP TRIGGER IF EXISTS public_render_scope_products_delete;
DROP TRIGGER IF EXISTS public_render_scope_products_editorial_update;
DROP TRIGGER IF EXISTS public_render_scope_agent_products_insert;
DROP TRIGGER IF EXISTS public_render_scope_agent_products_update;
DROP TRIGGER IF EXISTS public_render_scope_agent_products_delete;
DROP TRIGGER IF EXISTS public_render_scope_tracking_ids_insert;
DROP TRIGGER IF EXISTS public_render_scope_tracking_ids_update;
DROP TRIGGER IF EXISTS public_render_scope_tracking_ids_delete;
DROP TRIGGER IF EXISTS public_render_scope_agents_insert;
DROP TRIGGER IF EXISTS public_render_scope_agents_update;
DROP TRIGGER IF EXISTS public_render_scope_agents_delete;
DROP TRIGGER IF EXISTS public_render_scope_social_links_settings_insert;
DROP TRIGGER IF EXISTS public_render_scope_social_links_settings_update;
DROP TRIGGER IF EXISTS public_render_scope_social_links_settings_delete;
DROP TRIGGER IF EXISTS public_render_scope_publication_insert;
DROP TRIGGER IF EXISTS public_render_publication_seed_scope_insert;
DROP TRIGGER IF EXISTS public_render_publication_seed_scope_update;
DROP TRIGGER IF EXISTS public_render_publication_cap;
DROP TABLE IF EXISTS public_render_scheduler_state;
DROP TABLE IF EXISTS public_render_publication;
DROP TABLE IF EXISTS public_render_scope_revision;
