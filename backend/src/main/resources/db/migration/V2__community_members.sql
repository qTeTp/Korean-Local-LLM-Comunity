CREATE TABLE users (
    id uuid PRIMARY KEY,
    username varchar(24) UNIQUE NOT NULL,
    password_hash varchar(100) NOT NULL,
    role varchar(8) NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER', 'ADMIN'))
);

ALTER TABLE posts ADD COLUMN author_id uuid REFERENCES users(id);

CREATE TABLE comments (
    id uuid PRIMARY KEY,
    post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES users(id),
    parent_id uuid,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (post_id, id),
    FOREIGN KEY (post_id, parent_id) REFERENCES comments(post_id, id) ON DELETE CASCADE
);

CREATE TABLE post_likes (
    post_id uuid REFERENCES posts(id) ON DELETE CASCADE,
    user_id uuid REFERENCES users(id),
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE post_reports (
    id uuid PRIMARY KEY,
    post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
    post_title varchar(120) NOT NULL,
    reporter_id uuid NOT NULL REFERENCES users(id),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamptz,
    resolved_by uuid REFERENCES users(id),
    UNIQUE (post_id, reporter_id)
);
