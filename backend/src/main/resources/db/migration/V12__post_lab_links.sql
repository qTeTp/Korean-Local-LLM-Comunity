ALTER TABLE posts
    ADD COLUMN lab_gpu_id text REFERENCES lab_gpus(id) ON DELETE SET NULL,
    ADD COLUMN lab_model_id text REFERENCES lab_models(id) ON DELETE SET NULL,
    ADD COLUMN lab_experiment_id uuid REFERENCES lab_experiments(id) ON DELETE SET NULL;

CREATE INDEX posts_lab_gpu_idx ON posts (lab_gpu_id) WHERE lab_gpu_id IS NOT NULL;
CREATE INDEX posts_lab_model_idx ON posts (lab_model_id) WHERE lab_model_id IS NOT NULL;
CREATE INDEX posts_lab_experiment_idx ON posts (lab_experiment_id) WHERE lab_experiment_id IS NOT NULL;
