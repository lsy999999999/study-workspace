BEGIN;

CREATE TABLE IF NOT EXISTS cluedesk.user_model (
    user_id bigint PRIMARY KEY REFERENCES app_user(user_id) ON DELETE CASCADE,
    base_url text NOT NULL,
    model_id varchar(100) NOT NULL,
    encrypted_api_key bytea NOT NULL
);

COMMIT;
