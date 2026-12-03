CREATE TABLE feed_articles (
    id uuid PRIMARY KEY,
    title varchar(160) NOT NULL,
    summary varchar(3000) NOT NULL DEFAULT '',
    category varchar(24) NOT NULL CHECK (category IN ('MODEL', 'RUNTIME', 'HARDWARE', 'DEVELOPMENT')),
    source_name varchar(100) NOT NULL,
    source_url varchar(1500) NOT NULL UNIQUE,
    source_date date NOT NULL,
    status varchar(12) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    revision integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_at timestamptz,
    published_by uuid REFERENCES users(id),
    CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL AND published_by IS NOT NULL)
);

CREATE INDEX feed_articles_published_idx ON feed_articles (published_at DESC, id DESC)
    WHERE status = 'PUBLISHED';
