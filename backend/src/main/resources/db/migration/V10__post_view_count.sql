ALTER TABLE posts ADD COLUMN view_count bigint NOT NULL DEFAULT 0 CHECK (view_count >= 0);
