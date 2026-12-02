BEGIN;

-- A trigger row only has the fields from the table being updated.
CREATE OR REPLACE FUNCTION sa_invalidate_content_embedding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'chat_message' THEN
        IF NEW.message_content IS NOT DISTINCT FROM OLD.message_content THEN
            RETURN NEW;
        END IF;
    ELSE
        IF NEW.chunk_content IS NOT DISTINCT FROM OLD.chunk_content THEN
            RETURN NEW;
        END IF;
    END IF;
    NEW.embedding := NULL;
    NEW.embedding_model := NULL;
    RETURN NEW;
END;
$$;

COMMIT;
