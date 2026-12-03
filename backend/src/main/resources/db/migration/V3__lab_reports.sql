CREATE TABLE lab_gpus (
    id text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    vram_gib integer NOT NULL CHECK (vram_gib > 0),
    source_url text NOT NULL
);

CREATE TABLE lab_models (
    id text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    provider text NOT NULL,
    parameters text NOT NULL,
    license text NOT NULL,
    source_url text NOT NULL
);

INSERT INTO lab_gpus VALUES
    ('rtx-3060-12gb', 'RTX 3060 12GB', 12, 'https://www.nvidia.com/en-us/geforce/graphics-cards/30-series/rtx-3060-3060ti/'),
    ('rtx-4060-ti-16gb', 'RTX 4060 Ti 16GB', 16, 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4060-4060ti/'),
    ('rtx-4090', 'RTX 4090', 24, 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4090/');

INSERT INTO lab_models VALUES
    ('qwen25-14b', 'Qwen 2.5 14B Instruct', 'Qwen', '14B', 'Apache 2.0', 'https://huggingface.co/Qwen/Qwen2.5-14B-Instruct'),
    ('llama31-8b', 'Llama 3.1 8B Instruct', 'Meta', '8B', 'Llama 3.1 Community License', 'https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct'),
    ('gemma2-9b', 'Gemma 2 9B IT', 'Google', '9B', 'Gemma Terms of Use', 'https://huggingface.co/google/gemma-2-9b-it');

CREATE TABLE lab_devices (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES users(id),
    name varchar(80) NOT NULL,
    gpu_id text NOT NULL REFERENCES lab_gpus(id),
    cpu varchar(100),
    ram_gib integer CHECK (ram_gib BETWEEN 1 AND 4096),
    connection varchar(80),
    archived_at timestamptz
);

CREATE INDEX lab_devices_owner_idx ON lab_devices (owner_id) WHERE archived_at IS NULL;

CREATE TABLE lab_environments (
    id uuid PRIMARY KEY,
    device_id uuid NOT NULL REFERENCES lab_devices(id),
    gpu_id text NOT NULL REFERENCES lab_gpus(id),
    cpu varchar(100),
    ram_gib integer,
    connection varchar(80),
    os varchar(80) NOT NULL,
    runtime varchar(80) NOT NULL,
    runtime_version varchar(50) NOT NULL,
    driver_version varchar(50)
);

CREATE INDEX lab_environments_device_idx ON lab_environments (device_id);

CREATE TABLE lab_experiments (
    id uuid PRIMARY KEY,
    environment_id uuid NOT NULL REFERENCES lab_environments(id),
    model_id text NOT NULL REFERENCES lab_models(id),
    model_revision varchar(100) NOT NULL,
    quantization varchar(50) NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE')),
    measured_on date NOT NULL,
    context_tokens integer CHECK (context_tokens BETWEEN 1 AND 10000000),
    tokens_per_second numeric(12, 3) CHECK (tokens_per_second > 0 AND tokens_per_second <= 1000000),
    ttft_ms integer CHECK (ttft_ms BETWEEN 1 AND 86400000),
    peak_vram_mib integer CHECK (peak_vram_mib BETWEEN 1 AND 4194304),
    elapsed_ms integer CHECK (elapsed_ms BETWEEN 1 AND 86400000),
    notes varchar(1500),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (outcome = 'SUCCESS' OR tokens_per_second IS NULL)
);

CREATE INDEX lab_experiments_order_idx ON lab_experiments (created_at DESC, id DESC);
