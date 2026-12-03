CREATE TABLE posts (
    id uuid PRIMARY KEY,
    category varchar(32) NOT NULL CHECK (category IN ('local-llm', 'troubleshooting', 'hardware', 'image-video')),
    title varchar(120) NOT NULL CHECK (char_length(title) > 0),
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 10000),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX posts_created_at_id_idx ON posts (created_at DESC, id DESC);
