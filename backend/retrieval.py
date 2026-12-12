import re
from itertools import zip_longest

from . import store


def query_parts(question: str) -> list[str]:
    pieces = re.split(r"[、，,；;。？?\n]+|(?:\s+and\s+|\s+versus\s+|以及|并且|同时|和|与|及其)", question,
                      flags=re.IGNORECASE)
    terms = []
    for part in pieces:
        part = re.sub(r"^(?:请(?:分别|简要|详细)?(?:解释|说明|定义|比较|列出|介绍)|分别|什么是)\s*", "", part.strip())
        part = re.sub(r"(?:分别是什么|有哪些区别|有什么区别|的?区别|的?定义|分别|是什么|有哪些|是什么含义)$", "", part).strip()
        if 2 <= len(part) <= 18 and part.casefold() not in {t.casefold() for t in terms}:
            terms.append(part)
    return terms[:6]


def sources_for_question(pool, models, owner, project, material, alias, question):
    if material is not None and re.search(r"梳理|概览|概述|总结|重点|summari[sz]e|overview", question, re.IGNORECASE):
        with pool.connection() as conn:
            return store.overview_sources(conn, owner, project, material, alias)
    terms = query_parts(question)
    subqueries = terms if len(terms) > 1 else []
    vectors = models.embed(["Instruct: Retrieve course material relevant to the question\nQuery: " + item
                            for item in [question, *subqueries]])
    with pool.connection() as conn:
        overall = store.search(conn, owner, project, material, alias, vectors[0], terms[0] if len(terms) == 1 else "", 6)
        focused = [store.search(conn, owner, project, material, alias, vector, term, 3)
                   for term, vector in zip(subqueries, vectors[1:], strict=True)]
    if not focused:
        return overall

    # Give each subquestion its best match before filling with broader results.
    selected = {}
    for candidates in ([group[0] for group in focused if group], overall, *zip_longest(*focused)):
        for item in candidates:
            if item is not None:
                selected.setdefault((item["source_id"], item["chunkNo"]), item)
    return list(selected.values())[:12]
