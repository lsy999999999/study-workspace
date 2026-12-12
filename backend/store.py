from dataclasses import asdict

from fastapi import HTTPException

from .catalog import save_classification
from .config import EMBEDDING_MODEL
from .documents import Chunk, Upload


def ensure_project(conn, user_id, client_id):
    conn.execute("SELECT user_id FROM app_user WHERE user_id = %s FOR NO KEY UPDATE", (user_id,))
    row = conn.execute(
        """
        SELECT p.project_id, p.project_status
        FROM cluedesk.browser_project b JOIN study_project p USING (project_id)
        WHERE b.user_id = %s AND p.user_id = %s AND b.client_id = %s
    """,
        (user_id, user_id, client_id),
    ).fetchone()
    if row:
        if row["project_status"] != "active":
            raise HTTPException(409, "Project is archived")
        return row["project_id"]

    row = conn.execute(
        """
        INSERT INTO study_project (user_id, project_name)
        VALUES (%s, %s) RETURNING project_id
    """,
        (user_id, f"ClueDesk · {client_id}"),
    ).fetchone()
    project_id = row["project_id"]
    conn.execute("INSERT INTO cluedesk.browser_project VALUES (%s, %s, %s)", (user_id, client_id, project_id))
    return project_id


def lock_project(conn, project_id):
    row = conn.execute(
        """
        SELECT project_id FROM study_project WHERE project_id = %s AND project_status = 'active'
        FOR NO KEY UPDATE
    """,
        (project_id,),
    ).fetchone()
    if not row:
        raise HTTPException(409, "Project is unavailable")


def ensure_conversation(conn, project_id, client_id):
    lock_project(conn, project_id)
    row = conn.execute(
        """
        SELECT c.conversation_id
        FROM cluedesk.browser_conversation b JOIN conversation c USING (conversation_id)
        WHERE b.project_id = %s AND b.client_id = %s AND c.project_id = b.project_id
    """,
        (project_id, client_id),
    ).fetchone()
    if row:
        return row["conversation_id"]
    row = conn.execute(
        """
        INSERT INTO conversation (project_id) VALUES (%s) RETURNING conversation_id
    """,
        (project_id,),
    ).fetchone()
    conversation_id = row["conversation_id"]
    conn.execute(
        "INSERT INTO cluedesk.browser_conversation VALUES (%s, %s, %s)",
        (project_id, client_id, conversation_id),
    )
    return conversation_id


def attach_existing_upload(conn, project_id, client_id, upload: Upload):
    lock_project(conn, project_id)
    row = conn.execute(
        """
        SELECT t.material_id, t.file_hash, t.file_format, t.material_status, t.parsing_status, t.page_count,
               t.material_category
        FROM cluedesk.browser_material b JOIN teaching_material t USING (material_id)
        WHERE b.project_id = %s AND b.client_id = %s AND t.project_id = b.project_id
    """,
        (project_id, client_id),
    ).fetchone()
    if row and row["file_hash"] != upload.digest:
        raise HTTPException(409, "This material ID already refers to a different file")
    if not row:
        row = conn.execute(
            """
            SELECT material_id, file_format, material_status, parsing_status, page_count, material_category
            FROM teaching_material WHERE project_id = %s AND file_hash = %s
        """,
            (project_id, upload.digest),
        ).fetchone()
    if not row:
        return None
    if row["file_format"] != upload.extension and {row["file_format"], upload.extension} != {"txt", "md"}:
        raise HTTPException(415, "File contents do not match its extension")
    if row["material_status"] != "active" or row["parsing_status"] != "completed":
        raise HTTPException(409, "This file already exists and is unavailable")

    conn.execute(
        """
        INSERT INTO cluedesk.browser_material (project_id, client_id, material_id)
        VALUES (%s, %s, %s) ON CONFLICT DO NOTHING
    """,
        (project_id, client_id, row["material_id"]),
    )
    chunks = conn.execute(
        """
        SELECT page_or_slide_no AS page, COALESCE(section_title, '') AS title, chunk_content AS text
        FROM material_chunk WHERE material_id = %s ORDER BY chunk_no
    """,
        (row["material_id"],),
    ).fetchall()
    return {"pageCount": row["page_count"], "chunks": chunks, "category": row["material_category"]}


def save_upload(conn, project_id, client_id, upload: Upload, chunks: list[Chunk], page_count, vectors, root,
                classification=None):
    existing = attach_existing_upload(conn, project_id, client_id, upload)
    if existing is not None:
        return existing

    storage_key = f"materials/{project_id}/{upload.digest[:4]}/{upload.digest}.{upload.extension}"
    row = conn.execute(
        """
        INSERT INTO teaching_material (
            project_id, material_name, original_filename, storage_path, file_format,
            file_size_bytes, file_hash, page_count, parsing_status
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'completed') RETURNING material_id
    """,
        (
            project_id,
            upload.filename,
            upload.filename,
            storage_key,
            upload.extension,
            upload.size,
            upload.digest,
            page_count,
        ),
    ).fetchone()
    material_id = row["material_id"]
    if classification is not None:
        save_classification(conn, material_id, classification)
    conn.execute(
        "INSERT INTO cluedesk.browser_material (project_id, client_id, material_id) VALUES (%s, %s, %s)",
        (project_id, client_id, material_id),
    )
    with conn.cursor() as cursor:
        cursor.executemany(
            """
            INSERT INTO material_chunk (material_id, chunk_no, page_or_slide_no, section_title,
                                        chunk_content, embedding, embedding_model)
            VALUES (%s, %s, %s, %s, %s, %s::vector(1024), %s)
        """,
            [
                (material_id, i, ch.page, ch.title, ch.text, vector, EMBEDDING_MODEL)
                for i, (ch, vector) in enumerate(zip(chunks, vectors, strict=True), 1)
            ],
        )

    # A retry can replace an orphan at this content-addressed path with the same bytes.
    target = root / storage_key
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    upload.path.replace(target)
    return {"pageCount": page_count, "chunks": [asdict(chunk) for chunk in chunks],
            "category": classification.category if classification else "unclassified"}


def find_material(conn, project_id, client_id):
    row = conn.execute(
        """
        SELECT t.material_id
        FROM cluedesk.browser_material b JOIN teaching_material t USING (material_id)
        WHERE b.project_id = %s AND b.client_id = %s AND t.project_id = b.project_id
          AND t.parsing_status = 'completed' AND t.material_status = 'active'
    """,
        (project_id, client_id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Material is unavailable. Upload it to this course first.")
    return row["material_id"]


def search(conn, user_id, project_id, material_id, selected_alias, vector, term="", limit=6):
    return conn.execute(
        """
        WITH candidates AS MATERIALIZED (
            SELECT ch.chunk_no, ch.embedding, ch.chunk_content AS quoted,
                   tm.material_id AS source_id, tm.material_name AS title
            FROM material_chunk ch JOIN teaching_material tm USING (material_id)
            JOIN study_project p USING (project_id)
            WHERE p.user_id = %s AND p.project_id = %s AND p.project_status = 'active'
              AND (%s::bigint IS NULL OR tm.material_id = %s)
              AND tm.material_status = 'active' AND tm.parsing_status = 'completed'
              AND ch.embedding_model = %s AND ch.embedding IS NOT NULL
        ), nearest AS (
            SELECT source_id, chunk_no, quoted, title, embedding <=> %s::vector(1024) AS distance,
                   NULLIF(strpos(lower(quoted), lower(NULLIF(%s, ''))), 0) IS NOT NULL AS exact
            FROM candidates ORDER BY exact DESC, distance, source_id, chunk_no LIMIT %s
        )
        SELECT n.source_id, n.chunk_no AS "chunkNo", n.quoted, n.title,
               COALESCE(%s, b.client_id, 'db-material-' || n.source_id) AS "materialId"
        FROM nearest n LEFT JOIN LATERAL (
            SELECT client_id FROM cluedesk.browser_material b
            WHERE b.project_id = %s AND b.material_id = n.source_id
            ORDER BY mapped_at, client_id LIMIT 1
        ) b ON true
        ORDER BY n.exact DESC, n.distance, n.source_id, n.chunk_no
    """,
        (user_id, project_id, material_id, material_id, EMBEDDING_MODEL, vector, term, limit, selected_alias, project_id),
    ).fetchall()


def history(conn, conversation_id):
    return conn.execute(
        """
        SELECT role, content FROM (
            SELECT message_role AS role, left(message_content, 2500) AS content, sequence_no
            FROM chat_message WHERE conversation_id = %s AND generation_status = 'completed'
              AND message_role IN ('user', 'assistant') ORDER BY sequence_no DESC LIMIT 6
        ) recent ORDER BY sequence_no
    """,
        (conversation_id,),
    ).fetchall()


def overview_sources(conn, user_id, project_id, material_id, selected_alias):
    return conn.execute("""
        WITH ordered AS (
            SELECT ch.material_id AS source_id, ch.chunk_no, ch.chunk_content AS quoted,
                   tm.material_name AS title, ntile(10) OVER (ORDER BY ch.material_id, ch.chunk_no) AS bucket,
                   row_number() OVER (ORDER BY ch.material_id, ch.chunk_no) AS position,
                   count(*) OVER () AS total
            FROM material_chunk ch JOIN teaching_material tm USING (material_id)
            JOIN study_project p USING (project_id)
            WHERE p.user_id = %s AND p.project_id = %s AND p.project_status = 'active'
              AND tm.material_id = %s AND tm.material_status = 'active' AND tm.parsing_status = 'completed'
        ), representatives AS (
            SELECT DISTINCT ON (bucket) * FROM ordered ORDER BY bucket, length(quoted) DESC, chunk_no
        ), selected AS (
            SELECT * FROM ordered WHERE position <= 2 OR position >= total - 1 UNION SELECT * FROM representatives
        )
        SELECT source_id, chunk_no AS "chunkNo", quoted, title, %s AS "materialId"
        FROM selected ORDER BY source_id, chunk_no
    """, (user_id, project_id, material_id, selected_alias)).fetchall()


def saved_answer(conn, conversation_id, client_id, question, selected_alias):
    row = conn.execute(
        """
        SELECT req.message_content AS question, ans.message_content AS body,
               b.requested_material_id, b.assistant_message_id
        FROM cluedesk.browser_answer b JOIN chat_message req ON req.message_id = b.user_message_id
        JOIN chat_message ans ON ans.message_id = b.assistant_message_id
        WHERE b.conversation_id = %s AND b.client_id = %s
    """,
        (conversation_id, client_id),
    ).fetchone()
    if not row:
        return None
    if row["question"] != question or row["requested_material_id"] != selected_alias:
        raise HTTPException(409, "This message ID already refers to a different request")

    citations = conn.execute(
        """
        SELECT COALESCE(%s, b.client_id, 'db-material-' || mc.material_id) AS "materialId",
               mc.chunk_no AS "chunkNo", mc.display_order AS "order", mc.quoted_text AS quoted,
               tm.material_name AS title
        FROM message_citation mc JOIN teaching_material tm USING (material_id)
        LEFT JOIN LATERAL (
            SELECT client_id FROM cluedesk.browser_material b
            WHERE b.project_id = tm.project_id AND b.material_id = mc.material_id
            ORDER BY mapped_at, client_id LIMIT 1
        ) b ON true WHERE mc.message_id = %s ORDER BY mc.display_order
    """,
        (selected_alias, row["assistant_message_id"]),
    ).fetchall()
    return {"body": row["body"], "citations": citations}


def save_answer(conn, conversation_id, client_id, question, selected_alias, body, citations, model):
    row = conn.execute(
        """
        SELECT conversation_id FROM conversation
        WHERE conversation_id = %s AND conversation_status = 'active' AND NOT is_archived
        FOR NO KEY UPDATE
    """,
        (conversation_id,),
    ).fetchone()
    if not row:
        raise HTTPException(409, "Conversation is unavailable")
    existing = saved_answer(conn, conversation_id, client_id, question, selected_alias)
    if existing is not None:
        return existing

    row = conn.execute(
        """
        INSERT INTO chat_message (conversation_id, message_role, message_content, sequence_no)
        SELECT %s, 'user', %s, COALESCE(max(sequence_no), 0) + 1
        FROM chat_message WHERE conversation_id = %s RETURNING message_id, sequence_no
    """,
        (conversation_id, question, conversation_id),
    ).fetchone()
    user_message_id = row["message_id"]
    row = conn.execute(
        """
        INSERT INTO chat_message (conversation_id, parent_message_id, message_role,
                                  message_content, sequence_no, model_id)
        VALUES (%s, %s, 'assistant', %s, %s, %s) RETURNING message_id
    """,
        (conversation_id, user_message_id, body, row["sequence_no"] + 1, model),
    ).fetchone()
    assistant_id = row["message_id"]
    conn.execute(
        "INSERT INTO cluedesk.browser_answer VALUES (%s, %s, %s, %s, %s)",
        (conversation_id, client_id, user_message_id, assistant_id, selected_alias),
    )
    with conn.cursor() as cursor:
        cursor.executemany(
            """
            INSERT INTO message_citation (message_id, material_id, chunk_no, quoted_text, display_order)
            VALUES (%s, %s, %s, %s, %s)
        """,
            [(assistant_id, c["source_id"], c["chunkNo"], c["quoted"], c["order"]) for c in citations],
        )
    return {
        "body": body,
        "citations": [
            {key: value for key, value in citation.items() if key != "source_id"} for citation in citations
        ],
    }
