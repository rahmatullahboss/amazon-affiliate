-- Synthetic Preview-only catalog qualification fixture.
-- Apply only with scripts/qa-seed-preview-realistic-catalog.mjs; never to Production.
-- Stable ID cutoffs reproduce the current Production marketplace proportions on this
-- isolated 5,154-product dataset. The first 100 synthetic P... ASINs remain US.
UPDATE products
SET
  marketplace = CASE
    WHEN id <= 903696 THEN 'US'
    WHEN id <= 903983 THEN 'UK'
    WHEN id <= 904036 THEN 'IT'
    WHEN id <= 904133 THEN 'FR'
    WHEN id <= 904261 THEN 'ES'
    WHEN id <= 904844 THEN 'DE'
    ELSE 'CA'
  END,
  title = CASE WHEN id % 200 = 0
    THEN substr(
      'Synthetic Preview Product ' || printf('%010d', id) || ' — Portable home and lifestyle product with representative marketplace specifications, materials, compatibility, dimensions and everyday-use details & features. ' ||
      'Synthetic Preview Product ' || printf('%010d', id) || ' — Portable home and lifestyle product with representative marketplace specifications, materials, compatibility, dimensions and everyday-use details & features.',
      1, 346)
    ELSE substr(
      'Synthetic Preview Product ' || printf('%010d', id) || ' — Portable home and lifestyle product with representative marketplace specifications, materials, compatibility, dimensions and everyday-use details & features.',
      1, 125)
  END,
  image_url = 'https://images.example.invalid/preview/' || printf('%010d', id) || '-main.webp',
  description = CASE
    WHEN id % 17 IN (0, 1, 2) THEN NULL
    WHEN id % 48 = 23 THEN substr(
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms. ' ||
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms. ' ||
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms. ' ||
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms. ' ||
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms.',
      1, 2000)
    ELSE substr(
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms. ' ||
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms. ' ||
      'Synthetic preview description: this representative marketplace product record includes realistic specifications, compatibility, material, sizing, package contents, product-use notes, and buyer-facing details. ' ||
      'The text is deterministic, contains no production data, and exercises JSON payload and product-card serialization. ' ||
      'Additional product-specific details are represented as plain text with escaped special characters & < > and quoted terms.',
      1, 630)
  END,
  review_content = CASE WHEN id % 20 = 0
    THEN substr(
      'Overview: This synthetic preview record models a retail product page with realistic editorial content, clear headings, descriptive paragraphs, and safe text-only formatting. It contains no production customer information.' || char(10) || char(10) ||
      'Design: Materials, dimensions, compatibility, included accessories, and everyday use are described in plain text. The wording is deterministic by product ID and exercises the same server-rendered editorial parsing and escaping path as a normal listing.' || char(10) || char(10) ||
      'Features:' || char(10) ||
      '- Product-specific specifications are represented as separate lines.' || char(10) ||
      '- Marketplace and affiliate attribution remain independent of editorial content.' || char(10) ||
      '- Gallery images use isolated synthetic URLs and never contact Production.' || char(10) || char(10) ||
      'Performance: The fixture stresses editorial splitting, escaping, image-gallery, structured-data, canonical URL, and HTML rendering paths without using real customer content. Special characters such as ampersands (&), quotes ("), and angle brackets (< >) remain text, not markup.' || char(10) || char(10) ||
      'Overview: This synthetic preview record models a retail product page with realistic editorial content, clear headings, descriptive paragraphs, and safe text-only formatting. It contains no production customer information.' || char(10) || char(10) ||
      'Design: Materials, dimensions, compatibility, included accessories, and everyday use are described in plain text. The wording is deterministic by product ID and exercises the same server-rendered editorial parsing and escaping path as a normal listing.' || char(10) || char(10) ||
      'Features:' || char(10) || '- Product-specific specifications are represented as separate lines.' || char(10) ||
      '- Marketplace and affiliate attribution remain independent of editorial content.' || char(10) ||
      '- Gallery images use isolated synthetic URLs and never contact Production.' || char(10) || char(10),
      1, 1092)
    ELSE substr(
      'Overview: This synthetic preview record models a retail product page with realistic editorial content, clear headings, descriptive paragraphs, and safe text-only formatting. It contains no production customer information.' || char(10) || char(10) ||
      'Design: Materials, dimensions, compatibility, included accessories, and everyday use are described in plain text. The wording is deterministic by product ID and exercises the same server-rendered editorial parsing and escaping path as a normal listing.' || char(10) || char(10) ||
      'Features:' || char(10) ||
      '- Product-specific specifications are represented as separate lines.' || char(10) ||
      '- Marketplace and affiliate attribution remain independent of editorial content.' || char(10) ||
      '- Gallery images use isolated synthetic URLs and never contact Production.' || char(10) || char(10) ||
      'Performance: The fixture stresses editorial splitting, escaping, image-gallery, structured-data, canonical URL, and HTML rendering paths without using real customer content. Special characters such as ampersands (&), quotes ("), and angle brackets (< >) remain text, not markup.' || char(10) || char(10) ||
      'Overview: This synthetic preview record models a retail product page with realistic editorial content, clear headings, descriptive paragraphs, and safe text-only formatting. It contains no production customer information.' || char(10) || char(10),
      1, 885)
  END,
  product_images = CASE WHEN id % 24 = 0
    THEN json_array(
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-01.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-02.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-03.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-04.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-05.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-06.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-07.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-08.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-09.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-10.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-11.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-12.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-13.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-14.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-15.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-16.webp'
    )
    ELSE json_array(
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-01.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-02.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-03.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-04.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-05.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-06.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-07.webp',
      'https://images.example.invalid/preview/' || printf('%010d',id) || '-08.webp'
    )
  END
WHERE id BETWEEN 83001 AND 905024;

-- Match the current Production affiliate-tag shape: no site-primary fallback,
-- 2 active tags for CA/DE/ES/FR/IT/UK and 3 for US.
UPDATE tracking_ids SET is_site_primary = 0 WHERE is_site_primary <> 0;
UPDATE tracking_ids
SET is_active = 0
WHERE id IN (
  SELECT MAX(id) FROM tracking_ids
  WHERE marketplace IN ('CA','DE','FR','UK') AND is_active = 1
  GROUP BY marketplace
)
AND (
  SELECT COUNT(*) FROM tracking_ids t2
  WHERE t2.marketplace = tracking_ids.marketplace AND t2.is_active = 1
) > 2;

-- Match Production's 15-agent / 9-active-agent shape with synthetic-only identities.
INSERT OR IGNORE INTO agents (slug, name, is_active) VALUES
  ('qa-cpu-agent-04','QA CPU Preview Agent 04',1),
  ('qa-cpu-agent-05','QA CPU Preview Agent 05',1),
  ('qa-cpu-agent-06','QA CPU Preview Agent 06',1),
  ('qa-cpu-agent-07','QA CPU Preview Agent 07',1),
  ('qa-cpu-agent-08','QA CPU Preview Agent 08',1),
  ('qa-cpu-agent-09','QA CPU Preview Agent 09',1),
  ('qa-cpu-agent-10','QA CPU Preview Agent 10',0),
  ('qa-cpu-agent-11','QA CPU Preview Agent 11',0),
  ('qa-cpu-agent-12','QA CPU Preview Agent 12',0),
  ('qa-cpu-agent-13','QA CPU Preview Agent 13',0),
  ('qa-cpu-agent-14','QA CPU Preview Agent 14',0),
  ('qa-cpu-agent-15','QA CPU Preview Agent 15',0);

-- Reuse synthetic agents for the two missing marketplaces.
WITH chosen AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM agents WHERE is_active = 1
)
INSERT OR IGNORE INTO tracking_ids
  (agent_id, tag, label, marketplace, is_default, is_active, is_portal_editable, is_site_primary)
SELECT id, 'qa-cpu-it-a-20', 'Synthetic Preview IT A', 'IT', 0, 1, 0, 0 FROM chosen WHERE rn = 4;
WITH chosen AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM agents WHERE is_active = 1
)
INSERT OR IGNORE INTO tracking_ids
  (agent_id, tag, label, marketplace, is_default, is_active, is_portal_editable, is_site_primary)
SELECT id, 'qa-cpu-it-b-20', 'Synthetic Preview IT B', 'IT', 0, 1, 0, 0 FROM chosen WHERE rn = 5;
WITH chosen AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM agents WHERE is_active = 1
)
INSERT OR IGNORE INTO tracking_ids
  (agent_id, tag, label, marketplace, is_default, is_active, is_portal_editable, is_site_primary)
SELECT id, 'qa-cpu-es-a-20', 'Synthetic Preview ES A', 'ES', 0, 1, 0, 0 FROM chosen WHERE rn = 6;
WITH chosen AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM agents WHERE is_active = 1
)
INSERT OR IGNORE INTO tracking_ids
  (agent_id, tag, label, marketplace, is_default, is_active, is_portal_editable, is_site_primary)
SELECT id, 'qa-cpu-es-b-20', 'Synthetic Preview ES B', 'ES', 0, 1, 0, 0 FROM chosen WHERE rn = 7;

-- Spread the 15 active marketplace tags across 9 active synthetic agents.
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-04') WHERE tag='qa-cpu-it-a-20';
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-05') WHERE tag='qa-cpu-it-b-20';
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-06') WHERE tag='qa-cpu-es-a-20';
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-07') WHERE tag='qa-cpu-es-b-20';
WITH us_tags AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS tag_rank
  FROM tracking_ids WHERE marketplace='US' AND is_active=1
)
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-08')
WHERE id IN (SELECT id FROM us_tags WHERE tag_rank=2);
WITH us_tags AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS tag_rank
  FROM tracking_ids WHERE marketplace='US' AND is_active=1
)
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-09')
WHERE id IN (SELECT id FROM us_tags WHERE tag_rank=3);
UPDATE agents SET is_active=0 WHERE slug='qa-cpu-agent-03';
UPDATE agents SET is_active=1 WHERE slug='qa-cpu-agent-10';
WITH ca_tags AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS tag_rank
  FROM tracking_ids WHERE marketplace='CA' AND is_active=1
)
UPDATE tracking_ids SET agent_id=(SELECT id FROM agents WHERE slug='qa-cpu-agent-10')
WHERE id IN (SELECT id FROM ca_tags WHERE tag_rank=2);

-- Existing rows are synthetic. Repoint active mappings to the first valid
-- marketplace-specific tag; preserve inactive history and homepage ranking.
UPDATE agent_products
SET
  agent_id = (
    SELECT t.agent_id FROM tracking_ids t
    JOIN agents a ON a.id = t.agent_id AND a.is_active = 1
    JOIN products p ON p.id = agent_products.product_id
    WHERE t.marketplace = p.marketplace AND t.is_active = 1
    ORDER BY t.id LIMIT 1
  ),
  tracking_id = (
    SELECT t.id FROM tracking_ids t
    JOIN agents a ON a.id = t.agent_id AND a.is_active = 1
    JOIN products p ON p.id = agent_products.product_id
    WHERE t.marketplace = p.marketplace AND t.is_active = 1
    ORDER BY t.id LIMIT 1
  ),
  updated_at = datetime('now')
WHERE is_active = 1
  AND EXISTS (
    SELECT 1 FROM products p
    JOIN tracking_ids t ON t.marketplace = p.marketplace AND t.is_active = 1
    JOIN agents a ON a.id = t.agent_id AND a.is_active = 1
    WHERE p.id = agent_products.product_id
  );

-- Repoint the 49 inactive secondary US mappings to the new second US tag.
UPDATE agent_products
SET
  agent_id=(SELECT t.agent_id FROM tracking_ids t WHERE t.marketplace='US' AND t.is_active=1 ORDER BY t.id LIMIT 1 OFFSET 1),
  tracking_id=(SELECT t.id FROM tracking_ids t WHERE t.marketplace='US' AND t.is_active=1 ORDER BY t.id LIMIT 1 OFFSET 1)
WHERE is_active=0 AND product_id IN (SELECT id FROM products ORDER BY id LIMIT 49);

-- Scale active product mappings to the Production ratio (5,108 active rows).
INSERT OR IGNORE INTO agent_products
  (agent_id, product_id, tracking_id, is_active, created_at, updated_at, show_on_homepage, homepage_rank)
SELECT t.agent_id, p.id, t.id, 1, datetime('now'), datetime('now'), 0, NULL
FROM products p
JOIN tracking_ids t ON t.id = (
  SELECT t2.id FROM tracking_ids t2
  JOIN agents a2 ON a2.id = t2.agent_id AND a2.is_active = 1
  WHERE t2.marketplace = p.marketplace AND t2.is_active = 1
  ORDER BY t2.id LIMIT 1
)
JOIN agents a ON a.id = t.agent_id AND a.is_active = 1
WHERE p.id IN (SELECT id FROM products ORDER BY id LIMIT 5108)
  AND NOT EXISTS (
    SELECT 1 FROM agent_products ap
    WHERE ap.product_id = p.id AND ap.is_active = 1
  );

-- 46 products have no active mapping; retain a lower-priority inactive record.
UPDATE agent_products
SET is_active = 0, updated_at = '2000-01-01'
WHERE product_id IN (SELECT id FROM products ORDER BY id DESC LIMIT 46);
INSERT OR IGNORE INTO agent_products
  (agent_id, product_id, tracking_id, is_active, created_at, updated_at, show_on_homepage, homepage_rank)
SELECT t.agent_id, p.id, t.id, 0, datetime('now'), '2000-01-01', 0, NULL
FROM products p
JOIN tracking_ids t ON t.id = (
  SELECT t2.id FROM tracking_ids t2
  JOIN agents a2 ON a2.id = t2.agent_id AND a2.is_active = 1
  WHERE t2.marketplace = p.marketplace AND t2.is_active = 1
  ORDER BY t2.id LIMIT 1
)
JOIN agents a ON a.id = t.agent_id AND a.is_active = 1
WHERE p.id IN (SELECT id FROM products ORDER BY id DESC LIMIT 46)
  AND NOT EXISTS (SELECT 1 FROM agent_products ap WHERE ap.product_id = p.id);

-- 49 inactive secondary mappings reproduce the Production active/inactive
-- relationship without changing the winning active affiliate tag.
WITH second_tags AS (
  SELECT t.id, t.agent_id, t.marketplace,
    ROW_NUMBER() OVER (PARTITION BY t.marketplace ORDER BY t.id) AS tag_rank
  FROM tracking_ids t
  JOIN agents a ON a.id = t.agent_id AND a.is_active = 1
  WHERE t.is_active = 1
),
first_products AS (
  SELECT id, marketplace FROM products ORDER BY id LIMIT 49
)
INSERT OR IGNORE INTO agent_products
  (agent_id, product_id, tracking_id, is_active, created_at, updated_at, show_on_homepage, homepage_rank)
SELECT t.agent_id, p.id, t.id, 0, datetime('now'), '2000-01-01', 0, NULL
FROM first_products p
JOIN second_tags t ON t.marketplace = p.marketplace AND t.tag_rank = 2;
