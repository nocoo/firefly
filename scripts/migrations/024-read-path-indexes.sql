-- Dedicated index for prev/next adjacent-post seeks using row-value comparison
-- `(published_at, id) < (?, ?)` / `> (?, ?)`. Keep `idx_posts_status_published_created`
-- intact because `listPosts` orders by `(published_at, created_at)`.
CREATE INDEX IF NOT EXISTS idx_posts_status_published_id
  ON posts(status, published_at, id);

-- Speeds up same-category candidate lookups in `getRelatedPosts`.
CREATE INDEX IF NOT EXISTS idx_posts_category_status_published
  ON posts(category_id, status, published_at);
