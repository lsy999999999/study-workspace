import unicodedata
from typing import Annotated

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints


Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40,
                                         pattern=r"^[^\x00-\x1f\x7f]+$")]


class Classification(BaseModel):
    category: Label
    confidence: float = Field(ge=0, le=1)


class Labels(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tags: list[Label] = Field(max_length=20)
    category: Label | None = None


def normalize_label(value):
    display = " ".join(unicodedata.normalize("NFKC", value).split())
    key = display.casefold()
    if not display or len(display) > 40 or len(key) > 100 or any(not char.isprintable() for char in display):
        raise HTTPException(422, "标签须为 1–40 个可见字符。")
    return key, display


def classify(models, provider, filename, excerpts):
    return models.structured(provider, "给资料选择一个简洁的用途类别，如课件、习题、讲义、试卷或参考资料。"
                             "根据实际内容判断，并给出 0 到 1 的置信度。",
                             {"filename": filename, "excerpts": excerpts}, Classification, timeout=10)


def save_classification(conn, material_id, classification):
    conn.execute("""
        UPDATE teaching_material SET material_category = %s, classification_source = 'model',
          classification_confidence = %s WHERE material_id = %s AND NOT classification_confirmed
    """, (classification.category, classification.confidence, material_id))


def list_materials(conn, owner, project_key=None, tag=None, category=None, selected=None, before=None):
    normalized = normalize_label(tag)[0] if tag else None
    return conn.execute("""
        SELECT tm.material_id::text AS "recordId", b.client_id AS "materialId", p.client_id AS "projectId",
               sp.project_name AS "projectName", tm.material_name AS name, tm.file_format AS format,
               tm.material_category AS category, tm.classification_source AS "categorySource",
               tm.classification_confirmed AS "categoryConfirmed", tm.classification_confidence AS confidence,
               tm.page_count AS "pageCount", tm.uploaded_at AS "uploadedAt", tm.file_size_bytes AS size,
               ARRAY(SELECT mt.display_name FROM cluedesk.material_tag mt
                     WHERE mt.material_id = tm.material_id ORDER BY mt.normalized_name) AS tags
        FROM teaching_material tm JOIN study_project sp USING (project_id)
        JOIN cluedesk.browser_project p ON p.project_id = sp.project_id AND p.user_id = sp.user_id
        JOIN LATERAL (SELECT client_id FROM cluedesk.browser_material WHERE project_id = sp.project_id
                      AND material_id = tm.material_id AND (%(selected)s::text IS NULL OR client_id = %(selected)s)
                      ORDER BY mapped_at, client_id LIMIT 1) b ON true
        WHERE sp.user_id = %(owner)s AND sp.project_status = 'active' AND tm.material_status = 'active'
          AND (%(project)s::text IS NULL OR p.client_id = %(project)s)
          AND (%(tag)s::text IS NULL OR EXISTS (SELECT 1 FROM cluedesk.material_tag mt
               WHERE mt.material_id = tm.material_id AND mt.normalized_name = %(tag)s))
          AND (%(category)s::text IS NULL OR tm.material_category = %(category)s)
          AND (%(before)s::bigint IS NULL OR tm.material_id < %(before)s)
        ORDER BY tm.material_id DESC LIMIT 101
    """, dict(owner=owner, project=project_key, tag=normalized, category=category,
              selected=selected, before=before)).fetchall()


def update_labels(conn, material_id, labels):
    tags = dict(normalize_label(item) for item in labels.tags)
    conn.execute("SELECT material_id FROM teaching_material WHERE material_id = %s FOR UPDATE", (material_id,))
    conn.execute("DELETE FROM cluedesk.material_tag WHERE material_id = %s", (material_id,))
    with conn.cursor() as cursor:
        cursor.executemany("INSERT INTO cluedesk.material_tag VALUES (%s, %s, %s)",
                           [(material_id, key, display) for key, display in tags.items()])
    if labels.category is not None:
        conn.execute("""
            UPDATE teaching_material SET material_category = %s, classification_source = 'user',
              classification_confirmed = true, classification_confidence = NULL WHERE material_id = %s
        """, (labels.category, material_id))
