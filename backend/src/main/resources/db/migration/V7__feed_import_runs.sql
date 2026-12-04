CREATE TABLE feed_import_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_key varchar(32) NOT NULL,
    scheduled_at timestamptz,
    started_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at timestamptz,
    status varchar(12) NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED')),
    added integer,
    skipped integer,
    failure varchar(32),
    UNIQUE (source_key, scheduled_at)
);
