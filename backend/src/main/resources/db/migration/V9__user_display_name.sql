ALTER TABLE users ADD COLUMN display_name varchar(24)
    CHECK (display_name IS NULL OR btrim(display_name) <> '');
