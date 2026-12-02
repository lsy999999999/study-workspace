import re,json, pathlib
r=pathlib.Path(__file__).resolve().parent
s=(r/'01_schema.sql').read_text()
ix=(r/'02_indexes.sql').read_text()
tr=(r/'03_integrity_triggers.sql').read_text()
sem=(r/'06_semantic_search.sql').read_text()
D=json.loads((r/'schema_dictionary.json').read_text())
assert len(D['tables'])==21 and D['column_count']==172
assert sum(len(t['fields'])-sum(1 for f in t['fields'] if f.get('added_in')) for t in D['tables'])==168
names=[t['table'] for t in D['tables']]
assert len(names)==len(set(names))
field_map={t['table']:{f['name'] for f in t['fields']} for t in D['tables']}
for t in D['tables']:
    for fk in t['foreign_keys']:
        assert fk['on_delete']=='CASCADE', (t['table'],fk['name'],fk['on_delete'])
        assert set(fk['columns'])<=field_map[t['table']],fk
        assert fk['references_table'] in field_map,fk
        assert set(fk['references_columns'])<=field_map[fk['references_table']],fk
    for pk in t['primary_key']:
        assert pk in field_map[t['table']]
    for un in t['unique_constraints']:
        assert set(un['columns'])<=field_map[t['table']],un
assert set(D['tables'][16]['primary_key'])=={'message_id','material_id','chunk_no','display_order'}
for sql in (ix,sem):
    for m in re.finditer(r'CREATE (?:UNIQUE )?INDEX (\w+)\s+ON\s+(\w+)(?:\s+USING\s+\w+)?\s*\(([^;]+?)\)(?:\s+WHERE|\s*;)',sql,flags=re.S):
        idx,table,cols=m.groups()
        assert table in field_map,(idx,table)
        for raw in cols.split(','):
            field=raw.strip().split(' ')[0]
            assert field in field_map[table], (idx,field,table)
assert 'CREATE TRIGGER trg_delete_conversation_scoped_artifacts' in tr
assert 'ALTER TABLE chat_message' in sem and 'ALTER TABLE material_chunk' in sem
assert 'CREATE EXTENSION IF NOT EXISTS vector' in sem
assert 'idx_chat_message_embedding_hnsw' in sem
assert 'idx_material_chunk_embedding_hnsw' in sem
assert '50MiB' in (r/'STORAGE_DESIGN.md').read_text()
assert '7天' in (r/'STORAGE_DESIGN.md').read_text()
print('PASS: 21 tables; 168 original + 4 semantic fields = 172; all foreign keys cascade; PKs/FKs/index columns valid; semantic scripts present.')
print('Foreign keys:',sum(len(t['foreign_keys']) for t in D['tables']))
print('Base indexes:',len(re.findall(r'\bCREATE INDEX\b',ix)))
print('Semantic indexes:',len(re.findall(r'\bCREATE INDEX\b',sem)))
print('Triggers:',len(re.findall(r'\bCREATE (?:CONSTRAINT )?TRIGGER\b',tr))+len(re.findall(r'\bCREATE TRIGGER\b',sem)))
