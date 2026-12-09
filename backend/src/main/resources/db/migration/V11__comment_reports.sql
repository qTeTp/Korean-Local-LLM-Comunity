CREATE TABLE comment_reports (
    id uuid PRIMARY KEY,
    post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
    post_title varchar(120) NOT NULL,
    comment_id uuid REFERENCES comments(id) ON DELETE SET NULL,
    comment_body text NOT NULL CHECK (char_length(comment_body) BETWEEN 1 AND 2000),
    reporter_id uuid NOT NULL REFERENCES users(id),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamptz,
    resolved_by uuid REFERENCES users(id),
    UNIQUE (comment_id, reporter_id)
);
