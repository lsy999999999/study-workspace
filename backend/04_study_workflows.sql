BEGIN;

CREATE TABLE IF NOT EXISTS cluedesk.material_tag (
    material_id bigint NOT NULL REFERENCES teaching_material(material_id) ON DELETE CASCADE,
    normalized_name text NOT NULL CHECK (length(normalized_name) BETWEEN 1 AND 100),
    display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
    PRIMARY KEY (material_id, normalized_name)
);
CREATE INDEX IF NOT EXISTS material_tag_by_name
    ON cluedesk.material_tag (normalized_name, material_id);

CREATE TABLE IF NOT EXISTS cluedesk.question_choices (
    question_id bigint PRIMARY KEY REFERENCES practice_question(question_id) ON DELETE CASCADE,
    choices jsonb NOT NULL CHECK (jsonb_typeof(choices) = 'array' AND jsonb_array_length(choices) = 4)
);
CREATE TABLE IF NOT EXISTS cluedesk.browser_attempt (
    user_id bigint NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
    client_id text NOT NULL,
    attempt_id bigint NOT NULL UNIQUE REFERENCES answer_attempt(attempt_id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, client_id)
);

COMMIT;
