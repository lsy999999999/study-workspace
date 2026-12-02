BEGIN;

-- Keep the Step 4 domain tables and their numeric keys intact.
CREATE SCHEMA IF NOT EXISTS cluedesk;

CREATE TABLE IF NOT EXISTS cluedesk.browser_project (
    user_id bigint NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
    client_id text NOT NULL,
    project_id bigint NOT NULL UNIQUE REFERENCES study_project(project_id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, client_id)
);

CREATE TABLE IF NOT EXISTS cluedesk.browser_conversation (
    project_id bigint NOT NULL REFERENCES study_project(project_id) ON DELETE CASCADE,
    client_id text NOT NULL,
    conversation_id bigint NOT NULL UNIQUE REFERENCES conversation(conversation_id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, client_id)
);

CREATE TABLE IF NOT EXISTS cluedesk.browser_material (
    project_id bigint NOT NULL REFERENCES study_project(project_id) ON DELETE CASCADE,
    client_id text NOT NULL,
    material_id bigint NOT NULL REFERENCES teaching_material(material_id) ON DELETE CASCADE,
    mapped_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (project_id, client_id)
);
CREATE INDEX IF NOT EXISTS browser_material_source_idx
    ON cluedesk.browser_material (material_id, mapped_at, client_id);

CREATE TABLE IF NOT EXISTS cluedesk.browser_answer (
    conversation_id bigint NOT NULL REFERENCES conversation(conversation_id) ON DELETE CASCADE,
    client_id text NOT NULL,
    user_message_id bigint NOT NULL UNIQUE REFERENCES chat_message(message_id) ON DELETE CASCADE,
    assistant_message_id bigint NOT NULL UNIQUE REFERENCES chat_message(message_id) ON DELETE CASCADE,
    requested_material_id text,
    PRIMARY KEY (conversation_id, client_id)
);

COMMIT;
