/* DB 카탈로그 C1 — 공용 함수 (계약: docs/ux/review/customer-feedback-1201/03-c1-contract.md §5)
   구조 정보만 다룬다(데이터 값 없음). 판(스냅샷)은 저장 뒤 바뀌지 않는다. */
(function () {
  const J = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const S = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const K_SRC = 'dbm-dbcat-src', K_SNAP = 'dbm-dbcat-snap';
  const ENV_CODE = { 운영: 'OP', 검증: 'QA', 개발: 'DV' };
  window.DBCAT_ENVS = ['운영', '검증', '개발'];
  window.DBCAT_LIMIT = { bytes: 100 * 1024 * 1024, cols: 500000 };   // CAT-5

  /* ---- 형식 v1 (계약 §3) ---- */
  const FMT = {
    tables: { n: '테이블', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'TABLE_TYPE', 'COMMENTS', 'NUM_ROWS', 'LAST_ANALYZED', 'PARTITIONED'], req: ['SCHEMA_NAME', 'TABLE_NAME'] },
    columns: { n: '컬럼', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME', 'DATA_TYPE', 'DATA_LENGTH', 'CHAR_USED', 'DATA_PRECISION', 'DATA_SCALE', 'NULLABLE', 'DATA_DEFAULT', 'COMMENTS'], req: ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE'] },
    cons: { n: '제약', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME', 'POSITION', 'R_TABLE_NAME', 'R_COLUMN_NAME', 'DELETE_RULE'], req: ['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME'] }
  };
  window.DBCAT_FMT = FMT;
  // 열 구성으로 종류 판별 — 고유 열: 제약 = CONSTRAINT_TYPE, 컬럼 = COLUMN_NAME(+DATA_TYPE), 테이블 = 나머지(TABLE_NAME만)
  const kindOf = head => head.includes('CONSTRAINT_TYPE') || head.includes('CONSTRAINT_NAME') ? 'cons' : head.includes('COLUMN_NAME') || head.includes('DATA_TYPE') ? 'columns' : head.includes('TABLE_NAME') ? 'tables' : null;

  /* ---- 시드 (계약 §7) ---- */
  const T = (t, ty, cm, rows) => ({ s: 'RQMS', t, ty: ty || 'TABLE', cm: cm || '', rows: rows == null ? null : rows, an: '2026-11-04', pt: 'N' });
  const C = (t, i, c, dt, len, cu, p, sc, nl, cm) => ({ s: 'RQMS', t, i, c, dt, len: len == null ? null : len, cu: cu || '', p: p == null ? null : p, sc: sc == null ? null : sc, nl: nl || 'Y', df: '', cm: cm || '' });
  const K = (t, k, ty, c, pos, rt, rc) => ({ s: 'RQMS', t, k, ty, c, pos: pos || 1, rt: rt || '', rc: rc || '', dr: ty === 'R' ? 'NO ACTION' : '' });
  const BASE = () => ({
    tables: [T('PRJ_M', 0, '프로젝트', 412), T('RQRM_D', 0, '요구사항', 15890), T('EMP_M', 0, '사원', 640), T('PRJ_MBR_D', 0, '프로젝트 참여자', 3021), T('CD_M', 0, '공통코드', 1288), T('RQRM_D_BAK', 0, '', 15022), T('V_PRJ_SUMM', 'VIEW', '프로젝트 요약 뷰', null)],
    columns: [
      C('PRJ_M', 1, 'PRJ_ID', 'VARCHAR2', 20, 'B', null, null, 'N', '프로젝트ID'), C('PRJ_M', 2, 'PRJ_NM', 'VARCHAR2', 200, 'B', null, null, 'N', '프로젝트명'), C('PRJ_M', 3, 'WINCON_AMT', 'NUMBER', null, '', 12, 0, 'Y', '수주금액'), C('PRJ_M', 4, 'STRT_DT', 'VARCHAR2', 8, 'B', null, null, 'Y', '시작일자'), C('PRJ_M', 5, 'END_DT', 'VARCHAR2', 8, 'B', null, null, 'Y', '종료일자'),
      C('RQRM_D', 1, 'RQRM_ID', 'VARCHAR2', 20, 'B', null, null, 'N', '요구사항ID'), C('RQRM_D', 2, 'PRJ_ID', 'VARCHAR2', 20, 'B', null, null, 'N', '프로젝트ID'), C('RQRM_D', 3, 'RQRM_NM', 'VARCHAR2', 300, 'B', null, null, 'N', '요구사항명'), C('RQRM_D', 4, 'RQRM_CN', 'CLOB', null, '', null, null, 'Y', '요구사항내용'), C('RQRM_D', 5, 'RGST_DT', 'DATE', null, '', null, null, 'Y', ''),
      C('EMP_M', 1, 'EMP_NO', 'VARCHAR2', 10, 'B', null, null, 'N', '사원번호'), C('EMP_M', 2, 'EMP_NM', 'VARCHAR2', 100, 'B', null, null, 'N', '사원명'), C('EMP_M', 3, 'DEPT_CD', 'VARCHAR2', 10, 'B', null, null, 'Y', '부서코드'),
      C('PRJ_MBR_D', 1, 'PRJ_ID', 'VARCHAR2', 20, 'B', null, null, 'N', '프로젝트ID'), C('PRJ_MBR_D', 2, 'EMP_NO', 'VARCHAR2', 10, 'B', null, null, 'N', '사원번호'), C('PRJ_MBR_D', 3, 'ROLE_CD', 'VARCHAR2', 10, 'B', null, null, 'Y', '역할코드'),
      C('CD_M', 1, 'CD_GRP', 'VARCHAR2', 20, 'B', null, null, 'N', '코드그룹'), C('CD_M', 2, 'CD', 'VARCHAR2', 20, 'B', null, null, 'N', '코드'), C('CD_M', 3, 'CD_NM', 'VARCHAR2', 200, 'B', null, null, 'N', '코드명'),
      C('RQRM_D_BAK', 1, 'RQRM_ID', 'VARCHAR2', 20, 'B', null, null, 'Y', ''), C('RQRM_D_BAK', 2, 'RQRM_NM', 'VARCHAR2', 300, 'B', null, null, 'Y', ''),
      C('V_PRJ_SUMM', 1, 'PRJ_ID', 'VARCHAR2', 20, 'B', null, null, 'N', ''), C('V_PRJ_SUMM', 2, 'RQRM_CNT', 'NUMBER', null, '', null, null, 'Y', '')
    ],
    cons: [K('PRJ_M', 'PRJ_M_PK', 'P', 'PRJ_ID'), K('RQRM_D', 'RQRM_D_PK', 'P', 'RQRM_ID'), K('RQRM_D', 'RQRM_D_FK1', 'R', 'PRJ_ID', 1, 'PRJ_M', 'PRJ_ID'), K('EMP_M', 'EMP_M_PK', 'P', 'EMP_NO'),
      K('PRJ_MBR_D', 'PRJ_MBR_D_PK', 'P', 'PRJ_ID', 1), K('PRJ_MBR_D', 'PRJ_MBR_D_PK', 'P', 'EMP_NO', 2), K('PRJ_MBR_D', 'PRJ_MBR_D_FK1', 'R', 'PRJ_ID', 1, 'PRJ_M', 'PRJ_ID'), K('PRJ_MBR_D', 'PRJ_MBR_D_FK2', 'R', 'EMP_NO', 1, 'EMP_M', 'EMP_NO'),
      K('CD_M', 'CD_M_PK', 'P', 'CD_GRP', 1), K('CD_M', 'CD_M_PK', 'P', 'CD', 2)]
  });
  const counts = d => ({ t: d.tables.length, c: d.columns.length, k: new Set(d.cons.map(x => x.s + '.' + x.t + '.' + x.k)).size });
  const seedSnaps = () => {
    const a = BASE(), b = BASE();
    // 11/17 판: 산출물 테이블 추가 · 수주금액 NUMBER(12) → NUMBER(15) · 백업 테이블 그대로
    b.tables.push(T('DLVRBL_M', 0, '산출물', 88)); b.columns.push(C('DLVRBL_M', 1, 'DLVRBL_ID', 'VARCHAR2', 20, 'B', null, null, 'N', '산출물ID'), C('DLVRBL_M', 2, 'PRJ_ID', 'VARCHAR2', 20, 'B', null, null, 'N', '프로젝트ID'), C('DLVRBL_M', 3, 'DLVRBL_NM', 'VARCHAR2', 200, 'B', null, null, 'N', '산출물명'));
    b.cons.push(K('DLVRBL_M', 'DLVRBL_M_PK', 'P', 'DLVRBL_ID'), K('DLVRBL_M', 'DLVRBL_M_FK1', 'R', 'PRJ_ID', 1, 'PRJ_M', 'PRJ_ID'));
    b.columns.find(x => x.t === 'PRJ_M' && x.c === 'WINCON_AMT').p = 15;
    b.tables.forEach(x => { x.an = '2026-11-16'; });
    const w = ['PK 없는 테이블 1건 — RQRM_D_BAK', '코멘트 없는 테이블 1건 — RQRM_D_BAK'];
    return [
      { id: 'CAT-RQMS-OP-2', src: 'SRC-RQMS-OP', seq: 2, at: '2026-11-17 10:12', by: 'kim', method: 'file', fmt: 'v1', files: [{ name: 'rqms_tables_1117.csv', size: 1180, hash: '9c1e…a40b' }, { name: 'rqms_columns_1117.csv', size: 4210, hash: '51d2…77e0' }, { name: 'rqms_constraints_1117.csv', size: 1630, hash: 'e08a…19cc' }], counts: counts(b), warns: w, data: b },
      { id: 'CAT-RQMS-OP-1', src: 'SRC-RQMS-OP', seq: 1, at: '2026-11-05 16:40', by: 'lee', method: 'file', fmt: 'v1', files: [{ name: 'rqms_tables.csv', size: 1050, hash: '3f70…c2d1' }, { name: 'rqms_columns.csv', size: 3820, hash: 'a91b…0e5f' }, { name: 'rqms_constraints.csv', size: 1420, hash: '77c3…b812' }], counts: counts(a), warns: w, data: a }
    ];
  };
  const SRC0 = [
    { id: 'SRC-RQMS-OP', sys: 'RQMS', env: '운영', dbms: 'Oracle', schemas: ['RQMS'], st: '사용', by: 'lee', at: '2026-11-05' },
    { id: 'SRC-ERP-OP', sys: 'ERP', env: '운영', dbms: 'Oracle', schemas: ['ERP'], st: '사용', by: 'lee', at: '2026-11-05' }
  ];
  const allSrc = () => J(K_SRC, null) || SRC0.map(x => Object.assign({}, x));
  const allSnap = () => J(K_SNAP, null) || seedSnaps();

  window.dbcatSources = sys => allSrc().filter(x => !sys || x.sys === sys);
  window.dbcatSnaps = srcId => allSnap().filter(x => x.src === srcId).sort((a, b) => b.seq - a.seq);
  window.dbcatSnap = id => allSnap().find(x => x.id === id) || null;

  /* 원천 추가 · 수정 — 환경 · DBMS는 처음에만 (계약 §2) */
  window.dbcatSourceSave = src => {
    const L = allSrc(), sch = [...new Set((src.schemas || []).map(x => String(x).trim().toUpperCase()).filter(Boolean))];
    if (!sch.length) return { ok: false, why: '대상 스키마를 하나 이상 입력하세요' };
    if (sch.some(x => !/^[A-Z][A-Z0-9_$#]{0,127}$/.test(x))) return { ok: false, why: '스키마 이름은 영문으로 시작하고 영문 · 숫자 · _ $ #만 씁니다' };
    const old = src.id ? L.find(x => x.id === src.id) : null;
    let rec;
    if (old) { rec = Object.assign({}, old, { schemas: sch, st: src.st === '중지' ? '중지' : '사용' }); }
    else {
      if (!ENV_CODE[src.env]) return { ok: false, why: '환경을 고르세요' };
      if (L.some(x => x.sys === src.sys && x.env === src.env)) return { ok: false, why: `이 시스템에는 이미 ‘${src.env}’ 원천이 있습니다` };
      const sys = (window.SYSLIST || []).find(s => s.code === src.sys); if (!sys) return { ok: false, why: '시스템을 찾지 못했습니다' };
      rec = { id: `SRC-${src.sys}-${ENV_CODE[src.env]}`, sys: src.sys, env: src.env, dbms: window.dbmsKey ? dbmsKey(sys.db) : 'Oracle', schemas: sch, st: '사용', by: (window.ME || {}).id, at: (window.isoToday ? isoToday() : '') };
    }
    const next = old ? L.map(x => x.id === rec.id ? rec : x) : L.concat([rec]);
    const before = J(K_SRC, null);
    if (!S(K_SRC, next)) return { ok: false, why: '저장하지 못했습니다(저장 공간)' };
    const why = old ? `스키마 ${old.schemas.join(', ')} → ${sch.join(', ')} · 상태 ${old.st} → ${rec.st}` : `${rec.env} · ${rec.dbms} · 스키마 ${sch.join(', ')}`;
    if (window.pushAudit && !pushAudit({ act: old ? 'DB 카탈로그 원천 변경' : 'DB 카탈로그 원천 등록', target: rec.id, why, kind: '관리', sys: rec.sys })) { if (before == null) localStorage.removeItem(K_SRC); else S(K_SRC, before); return { ok: false, why: '감사 기록에 실패해 저장을 되돌렸습니다' }; }
    return { ok: true, src: rec };
  };

  /* 추출 SQL — 출력 열 = 형식 v1 별칭 (계약 §5) */
  window.dbcatSql = src => {
    const sch = (src.schemas || []).map(x => `'${String(x).replace(/'/g, "''")}'`).join(', '), d = src.dbms;
    const head = `-- NeoDB DB 카탈로그 추출 SQL (형식 v1) — 원천 ${src.id} · ${d} · 스키마 ${src.schemas.join(', ')}\n-- 구조 정보만 읽습니다(데이터 값 없음). 결과 세 개를 각각 CSV(UTF-8, 첫 줄 = 열 이름)로 저장해 NeoDB에 올리세요.\n-- 1) tables.csv  2) columns.csv  3) constraints.csv\n`;
    if (d === 'PostgreSQL') return head + `
-- 1) tables.csv
SELECT t.table_schema AS "SCHEMA_NAME", t.table_name AS "TABLE_NAME",
       CASE t.table_type WHEN 'VIEW' THEN 'VIEW' ELSE 'TABLE' END AS "TABLE_TYPE",
       obj_description(c.oid, 'pg_class') AS "COMMENTS", c.reltuples::bigint AS "NUM_ROWS",
       NULL AS "LAST_ANALYZED", CASE WHEN c.relkind = 'p' THEN 'Y' ELSE 'N' END AS "PARTITIONED"
  FROM information_schema.tables t
  JOIN pg_namespace n ON n.nspname = t.table_schema
  JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.table_name
 WHERE t.table_schema IN (${sch.toLowerCase()})
 ORDER BY 1, 2;

-- 2) columns.csv
SELECT c.table_schema AS "SCHEMA_NAME", c.table_name AS "TABLE_NAME", c.ordinal_position AS "COLUMN_ID",
       c.column_name AS "COLUMN_NAME", upper(c.data_type) AS "DATA_TYPE", c.character_maximum_length AS "DATA_LENGTH",
       'C' AS "CHAR_USED", c.numeric_precision AS "DATA_PRECISION", c.numeric_scale AS "DATA_SCALE",
       CASE c.is_nullable WHEN 'YES' THEN 'Y' ELSE 'N' END AS "NULLABLE", c.column_default AS "DATA_DEFAULT",
       col_description((quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass, c.ordinal_position) AS "COMMENTS"
  FROM information_schema.columns c
 WHERE c.table_schema IN (${sch.toLowerCase()})
 ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT tc.table_schema AS "SCHEMA_NAME", tc.table_name AS "TABLE_NAME", tc.constraint_name AS "CONSTRAINT_NAME",
       CASE tc.constraint_type WHEN 'PRIMARY KEY' THEN 'P' WHEN 'UNIQUE' THEN 'U' WHEN 'FOREIGN KEY' THEN 'R' ELSE 'C' END AS "CONSTRAINT_TYPE",
       k.column_name AS "COLUMN_NAME", k.ordinal_position AS "POSITION",
       r.table_name AS "R_TABLE_NAME", r.column_name AS "R_COLUMN_NAME", rc.delete_rule AS "DELETE_RULE"
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage k ON k.constraint_schema = tc.constraint_schema AND k.constraint_name = tc.constraint_name
  LEFT JOIN information_schema.referential_constraints rc ON rc.constraint_schema = tc.constraint_schema AND rc.constraint_name = tc.constraint_name
  LEFT JOIN information_schema.key_column_usage r ON r.constraint_schema = rc.unique_constraint_schema AND r.constraint_name = rc.unique_constraint_name AND r.ordinal_position = k.position_in_unique_constraint
 WHERE tc.table_schema IN (${sch.toLowerCase()}) AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
 ORDER BY 1, 2, 3, 6;
`;
    if (d === 'MySQL') return head + `
-- 1) tables.csv
SELECT TABLE_SCHEMA AS SCHEMA_NAME, TABLE_NAME, IF(TABLE_TYPE = 'VIEW', 'VIEW', 'TABLE') AS TABLE_TYPE,
       TABLE_COMMENT AS COMMENTS, TABLE_ROWS AS NUM_ROWS, UPDATE_TIME AS LAST_ANALYZED,
       IF(CREATE_OPTIONS LIKE '%partitioned%', 'Y', 'N') AS PARTITIONED
  FROM information_schema.TABLES WHERE TABLE_SCHEMA IN (${sch}) ORDER BY 1, 2;

-- 2) columns.csv
SELECT TABLE_SCHEMA AS SCHEMA_NAME, TABLE_NAME, ORDINAL_POSITION AS COLUMN_ID, COLUMN_NAME, UPPER(DATA_TYPE) AS DATA_TYPE,
       CHARACTER_MAXIMUM_LENGTH AS DATA_LENGTH, 'C' AS CHAR_USED, NUMERIC_PRECISION AS DATA_PRECISION, NUMERIC_SCALE AS DATA_SCALE,
       IF(IS_NULLABLE = 'YES', 'Y', 'N') AS NULLABLE, COLUMN_DEFAULT AS DATA_DEFAULT, COLUMN_COMMENT AS COMMENTS
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA IN (${sch}) ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT k.TABLE_SCHEMA AS SCHEMA_NAME, k.TABLE_NAME, k.CONSTRAINT_NAME,
       CASE tc.CONSTRAINT_TYPE WHEN 'PRIMARY KEY' THEN 'P' WHEN 'UNIQUE' THEN 'U' WHEN 'FOREIGN KEY' THEN 'R' ELSE 'C' END AS CONSTRAINT_TYPE,
       k.COLUMN_NAME, k.ORDINAL_POSITION AS POSITION, k.REFERENCED_TABLE_NAME AS R_TABLE_NAME, k.REFERENCED_COLUMN_NAME AS R_COLUMN_NAME, rc.DELETE_RULE
  FROM information_schema.KEY_COLUMN_USAGE k
  JOIN information_schema.TABLE_CONSTRAINTS tc ON tc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND tc.TABLE_NAME = k.TABLE_NAME AND tc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
 WHERE k.TABLE_SCHEMA IN (${sch}) ORDER BY 1, 2, 3, 6;
`;
    // Oracle · Tibero (CAT-3: 같은 딕셔너리 뷰)
    return head + `-- ${d === 'Tibero' ? 'Tibero는 Oracle 호환 딕셔너리 뷰(ALL_*)를 씁니다.' : 'ALL_* 뷰 — 이 계정이 볼 수 있는 객체만 나옵니다(DBA 계정이 아니어도 됨).'}

-- 1) tables.csv
SELECT o.OWNER AS SCHEMA_NAME, o.OBJECT_NAME AS TABLE_NAME,
       DECODE(o.OBJECT_TYPE, 'VIEW', 'VIEW', 'MATERIALIZED VIEW', 'MVIEW', 'TABLE') AS TABLE_TYPE,
       c.COMMENTS, t.NUM_ROWS, TO_CHAR(t.LAST_ANALYZED, 'YYYY-MM-DD') AS LAST_ANALYZED, NVL(t.PARTITIONED, 'NO') AS PARTITIONED
  FROM ALL_OBJECTS o
  LEFT JOIN ALL_TABLES t ON t.OWNER = o.OWNER AND t.TABLE_NAME = o.OBJECT_NAME
  LEFT JOIN ALL_TAB_COMMENTS c ON c.OWNER = o.OWNER AND c.TABLE_NAME = o.OBJECT_NAME
 WHERE o.OWNER IN (${sch}) AND o.OBJECT_TYPE IN ('TABLE', 'VIEW', 'MATERIALIZED VIEW')
   AND o.OBJECT_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2;

-- 2) columns.csv  (DATA_DEFAULT는 LONG이라 도구에 따라 빈칸일 수 있음 — 선택 열)
SELECT c.OWNER AS SCHEMA_NAME, c.TABLE_NAME, c.COLUMN_ID, c.COLUMN_NAME, c.DATA_TYPE,
       DECODE(c.CHAR_USED, 'C', c.CHAR_LENGTH, c.DATA_LENGTH) AS DATA_LENGTH, c.CHAR_USED,
       c.DATA_PRECISION, c.DATA_SCALE, c.NULLABLE, c.DATA_DEFAULT, m.COMMENTS
  FROM ALL_TAB_COLUMNS c
  LEFT JOIN ALL_COL_COMMENTS m ON m.OWNER = c.OWNER AND m.TABLE_NAME = c.TABLE_NAME AND m.COLUMN_NAME = c.COLUMN_NAME
 WHERE c.OWNER IN (${sch}) AND c.TABLE_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT k.OWNER AS SCHEMA_NAME, k.TABLE_NAME, k.CONSTRAINT_NAME, k.CONSTRAINT_TYPE,
       cc.COLUMN_NAME, cc.POSITION, rcc.TABLE_NAME AS R_TABLE_NAME, rcc.COLUMN_NAME AS R_COLUMN_NAME, k.DELETE_RULE
  FROM ALL_CONSTRAINTS k
  JOIN ALL_CONS_COLUMNS cc ON cc.OWNER = k.OWNER AND cc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  LEFT JOIN ALL_CONS_COLUMNS rcc ON rcc.OWNER = k.R_OWNER AND rcc.CONSTRAINT_NAME = k.R_CONSTRAINT_NAME AND rcc.POSITION = cc.POSITION
 WHERE k.OWNER IN (${sch}) AND k.CONSTRAINT_TYPE IN ('P', 'U', 'R') AND k.TABLE_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2, 3, 6;
`;
  };

  /* ---- CSV 읽기 (따옴표 · 줄바꿈 · 쉼표 포함 값) ---- */
  const csvRows = text => {
    const out = []; let row = [], cur = '', q = false; const s = String(text || '').replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) { const ch = s[i];
      if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') out.push(row); row = []; } else cur += ch; }
    row.push(cur); if (row.length > 1 || row[0] !== '') out.push(row);
    return out;
  };
  window.dbcatCsvRows = csvRows;
  const num = v => { const x = String(v == null ? '' : v).trim(); return x === '' || isNaN(+x) ? null : +x; };
  const yn = v => /^(Y|YES|TRUE|1)$/i.test(String(v || '').trim()) ? 'Y' : 'N';
  const up = v => String(v == null ? '' : v).trim().toUpperCase();

  /* 파일 읽기 · 검증 — 저장하지 않는다 (계약 §4) */
  window.dbcatParse = (files, src) => {
    const blocks = [], W = {}, warn = (k, s) => { (W[k] = W[k] || []).push(s); };
    const raw = {}, met = new Set(), size = files.reduce((n, f) => n + (f.size || 0), 0);
    if (!files.length) blocks.push('파일을 고르세요');
    if (size > DBCAT_LIMIT.bytes) blocks.push(`파일 합계가 상한(100MB)을 넘습니다 — ${(size / 1048576).toFixed(1)}MB`);
    files.forEach(f => {
      const rows = csvRows(f.text); if (!rows.length) { blocks.push(`${f.name}: 내용이 없습니다`); return; }
      const head = rows[0].map(up), kind = kindOf(head); if (kind) met.add(kind);
      if (!kind) { blocks.push(`${f.name}: 어떤 파일인지 알 수 없습니다 — 첫 줄에 TABLE_NAME · COLUMN_NAME · CONSTRAINT_NAME 같은 열 이름이 있어야 합니다`); return; }
      const miss = FMT[kind].req.filter(c => !head.includes(c)); if (miss.length) { blocks.push(`${f.name}(${FMT[kind].n}): 필수 열 없음 — ${miss.join(', ')}`); return; }
      if (raw[kind]) { blocks.push(`${FMT[kind].n} 파일이 둘입니다 — ${raw[kind].name} · ${f.name}`); return; }
      const unk = head.filter(c => c && !FMT[kind].cols.includes(c)); if (unk.length) warn('모르는 열(무시)', `${f.name}: ${unk.join(', ')}`);
      const body = rows.slice(1).filter(r => r.some(x => String(x).trim() !== ''));
      if (!body.length) { blocks.push(`${f.name}(${FMT[kind].n}): 데이터 행이 없습니다`); return; }
      raw[kind] = { name: f.name, head, body };
    });
    ['tables', 'columns', 'cons'].forEach(k => { if (!raw[k] && files.length && !met.has(k)) blocks.push(`${FMT[k].n} 파일이 없습니다 — 추출 SQL의 ${k === 'tables' ? '1)' : k === 'columns' ? '2)' : '3)'} 결과를 함께 올리세요`); });
    const sch = new Set((src.schemas || []).map(up)), seen = {};
    const pick = (k, map) => { if (!raw[k]) return []; const { head, body, name } = raw[k], ix = c => head.indexOf(c), out = []; let outside = 0, dup = 0;
      body.forEach(r => { const g = c => { const i = ix(c); return i < 0 ? '' : r[i]; }; const o = map(g); if (!sch.has(o.s)) { outside++; return; }
        const key = k + '|' + (k === 'tables' ? `${o.s}.${o.t}` : k === 'columns' ? `${o.s}.${o.t}.${o.c}` : `${o.s}.${o.t}.${o.k}.${o.c}`); if (seen[key]) { dup++; return; } seen[key] = 1; out.push(o); });
      if (outside) warn('원천 스키마 밖 행(빼고 저장)', `${name}: ${outside}행`); if (dup) warn('같은 행 중복(하나만 저장)', `${name}: ${dup}행`);
      if (outside && !out.length) blocks.push(`${name}: 모든 행이 원천 스키마(${[...sch].join(', ')}) 밖입니다 — 원천 또는 추출 SQL의 스키마를 확인하세요`);
      return out; };
    const tables = pick('tables', g => ({ s: up(g('SCHEMA_NAME')), t: up(g('TABLE_NAME')), ty: /VIEW/i.test(g('TABLE_TYPE')) ? (/MAT|MVIEW/i.test(g('TABLE_TYPE')) ? 'MVIEW' : 'VIEW') : 'TABLE', cm: String(g('COMMENTS') || '').trim(), rows: num(g('NUM_ROWS')), an: String(g('LAST_ANALYZED') || '').trim().slice(0, 10), pt: /^Y/i.test(g('PARTITIONED')) ? 'Y' : 'N' }));
    let columns = pick('columns', g => ({ s: up(g('SCHEMA_NAME')), t: up(g('TABLE_NAME')), i: num(g('COLUMN_ID')), c: up(g('COLUMN_NAME')), dt: up(g('DATA_TYPE')), len: num(g('DATA_LENGTH')), cu: up(g('CHAR_USED')).slice(0, 1), p: num(g('DATA_PRECISION')), sc: num(g('DATA_SCALE')), nl: g('NULLABLE') === '' ? 'Y' : yn(g('NULLABLE')), df: String(g('DATA_DEFAULT') || '').trim(), cm: String(g('COMMENTS') || '').trim() }));
    let cons = pick('cons', g => ({ s: up(g('SCHEMA_NAME')), t: up(g('TABLE_NAME')), k: up(g('CONSTRAINT_NAME')), ty: up(g('CONSTRAINT_TYPE')).slice(0, 1), c: up(g('COLUMN_NAME')), pos: num(g('POSITION')) || 1, rt: up(g('R_TABLE_NAME')), rc: up(g('R_COLUMN_NAME')), dr: String(g('DELETE_RULE') || '').trim() }));
    cons.forEach(x => { x.ty = { P: 'P', U: 'U', R: 'R', F: 'R', C: 'C' }[x.ty] || 'C'; });
    const tk = new Set(tables.map(x => x.s + '.' + x.t));
    const orphanC = columns.filter(x => !tk.has(x.s + '.' + x.t)), orphanK = cons.filter(x => !tk.has(x.s + '.' + x.t));
    if (tables.length && orphanC.length) { warn('테이블 목록에 없는 테이블의 컬럼(빼고 저장)', [...new Set(orphanC.map(x => x.t))].join(', ')); columns = columns.filter(x => tk.has(x.s + '.' + x.t)); }
    if (tables.length && orphanK.length) { warn('테이블 목록에 없는 테이블의 제약(빼고 저장)', [...new Set(orphanK.map(x => x.t))].join(', ')); cons = cons.filter(x => tk.has(x.s + '.' + x.t)); }
    if (columns.length > DBCAT_LIMIT.cols) blocks.push(`컬럼이 상한(50만 행)을 넘습니다 — ${columns.length.toLocaleString()}행`);
    const pkT = new Set(cons.filter(x => x.ty === 'P').map(x => x.s + '.' + x.t));
    const noPk = tables.filter(x => x.ty === 'TABLE' && !pkT.has(x.s + '.' + x.t)).map(x => x.t); if (noPk.length) warn('PK 없는 테이블', noPk.join(', '));
    const fkBad = [...new Set(cons.filter(x => x.ty === 'R' && x.rt && !tables.some(t => t.t === x.rt)).map(x => `${x.k} → ${x.rt}`))]; if (fkBad.length) warn('참조 테이블이 없는 FK(다른 스키마일 수 있음)', fkBad.join(', '));
    const noCm = tables.filter(x => !x.cm).map(x => x.t); if (noCm.length) warn('코멘트 없는 테이블', noCm.join(', '));
    const warns = Object.entries(W).map(([k, L]) => { const parts = L.join(', ').split(', '); return { k, n: parts.length, sample: parts.slice(0, 5).join(', ') + (parts.length > 5 ? ` 외 ${parts.length - 5}` : '') }; });
    const data = { tables, columns, cons };
    return { ok: !blocks.length, blocks, warns, data, counts: counts(data), kinds: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.name])) };
  };

  const hashOf = t => { let h = 2166136261; const s = String(t || ''); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); const x = (h >>> 0).toString(16).padStart(8, '0'); return x.slice(0, 4) + '…' + x.slice(4); };
  window.dbcatHash = hashOf;

  /* 판 저장 — 감사가 실패하면 되돌린다 (계약 §5) */
  window.dbcatSave = (src, parsed, files) => {
    if (!parsed || !parsed.ok) return { ok: false, why: '막는 문제가 있어 저장할 수 없습니다' };
    const all = allSnap(), mine = all.filter(x => x.src === src.id), seq = mine.reduce((m, x) => Math.max(m, x.seq), 0) + 1;
    const now = window.isoToday ? isoToday() : ''; const d = new Date();
    const snap = { id: `CAT-${src.id.replace(/^SRC-/, '')}-${seq}`, src: src.id, seq, at: `${now} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, by: (window.ME || {}).id, method: 'file', fmt: 'v1',
      files: files.map(f => ({ name: f.name, size: f.size, hash: hashOf(f.text) })), counts: parsed.counts, warns: parsed.warns.map(w => `${w.k} ${w.n}건 — ${w.sample}`), data: parsed.data };
    const prev = mine.sort((a, b) => b.seq - a.seq)[0] || null;
    const before = localStorage.getItem(K_SNAP);
    if (!S(K_SNAP, [snap].concat(all))) return { ok: false, why: '저장하지 못했습니다(저장 공간이 부족할 수 있음)' };
    if (window.pushAudit && !pushAudit({ act: 'DB 카탈로그 판 저장', target: snap.id, why: `${src.id} · 테이블 ${snap.counts.t} · 컬럼 ${snap.counts.c} · 제약 ${snap.counts.k} · 파일 ${snap.files.map(f => f.name).join(', ')}`, kind: '업무', sys: src.sys })) {
      if (before == null) localStorage.removeItem(K_SNAP); else localStorage.setItem(K_SNAP, before); return { ok: false, why: '감사 기록에 실패해 저장을 되돌렸습니다' }; }
    return { ok: true, snap, diff: prev ? dbcatDiff(prev, snap) : null };
  };

  window.dbcatTypeText = c => { const dt = c.dt || ''; if (c.p != null && /NUMBER|NUMERIC|DECIMAL/.test(dt)) return `${dt}(${c.p}${c.sc ? ',' + c.sc : ''})`; if (c.len != null && /CHAR|BINARY|RAW/.test(dt)) return `${dt}(${c.len}${/^(VARCHAR2|CHAR)$/.test(dt) ? (c.cu === 'C' ? ' CHAR' : c.cu === 'B' ? ' BYTE' : '') : ''})`; return dt; };

  /* 판 비교 a → b (계약 §5) */
  window.dbcatDiff = (a, b) => {
    const T = s => new Map(s.data.tables.map(x => [x.s + '.' + x.t, x])), Cm = s => new Map(s.data.columns.map(x => [x.s + '.' + x.t + '.' + x.c, x]));
    const ta = T(a), tb = T(b), ca = Cm(a), cb = Cm(b);
    const tAdd = [...tb.keys()].filter(k => !ta.has(k)), tDel = [...ta.keys()].filter(k => !tb.has(k));
    const inT = (k, set) => set.includes(k.split('.').slice(0, 2).join('.'));
    const cAdd = [...cb.keys()].filter(k => !ca.has(k) && !inT(k, tAdd)), cDel = [...ca.keys()].filter(k => !cb.has(k) && !inT(k, tDel));
    const sig = c => [dbcatTypeText(c), c.nl === 'N' ? 'NOT NULL' : 'NULL'].join(' ');
    const cChg = [...cb.keys()].filter(k => ca.has(k) && sig(ca.get(k)) !== sig(cb.get(k))).map(k => ({ key: k, from: sig(ca.get(k)), to: sig(cb.get(k)) }));
    return { tAdd, tDel, cAdd, cDel, cChg, total: tAdd.length + tDel.length + cAdd.length + cDel.length + cChg.length };
  };
  window.dbcatDiffText = d => !d ? '' : d.total ? [d.tAdd.length && `테이블 +${d.tAdd.length}`, d.tDel.length && `테이블 −${d.tDel.length}`, d.cAdd.length && `컬럼 +${d.cAdd.length}`, d.cDel.length && `컬럼 −${d.cDel.length}`, d.cChg.length && `컬럼 변경 ${d.cChg.length}`].filter(Boolean).join(' · ') : '바뀐 것 없음';

  /* 예시 CSV — 목업에서 파일 없이 흐름을 볼 때 (최신 판 + 테이블 하나 더) */
  window.dbcatSampleFiles = src => {
    const base = (dbcatSnaps(src.id)[0] || { data: BASE() }).data, sc = (src.schemas[0] || 'RQMS');
    const q = v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const line = a => a.map(q).join(',');
    const tables = base.tables.map(x => Object.assign({}, x, { s: sc })).concat([{ s: sc, t: 'ISSUE_D', ty: 'TABLE', cm: '이슈', rows: 37, an: '', pt: 'N' }]);
    const columns = base.columns.map(x => Object.assign({}, x, { s: sc })).concat([{ s: sc, t: 'ISSUE_D', i: 1, c: 'ISSUE_ID', dt: 'VARCHAR2', len: 20, cu: 'B', nl: 'N', cm: '이슈ID' }, { s: sc, t: 'ISSUE_D', i: 2, c: 'ISSUE_CN', dt: 'VARCHAR2', len: 4000, cu: 'B', nl: 'Y', cm: '이슈내용' }]);
    const cons = base.cons.map(x => Object.assign({}, x, { s: sc })).concat([{ s: sc, t: 'ISSUE_D', k: 'ISSUE_D_PK', ty: 'P', c: 'ISSUE_ID', pos: 1 }]);
    const f = (name, head, rows) => { const text = [line(head)].concat(rows).join('\r\n') + '\r\n'; return { name, size: text.length, text }; };
    return [
      f('tables.csv', FMT.tables.cols, tables.map(x => line([x.s, x.t, x.ty, x.cm, x.rows, x.an, x.pt]))),
      f('columns.csv', FMT.columns.cols, columns.map(x => line([x.s, x.t, x.i, x.c, x.dt, x.len, x.cu, x.p, x.sc, x.nl, x.df, x.cm]))),
      f('constraints.csv', FMT.cons.cols, cons.map(x => line([x.s, x.t, x.k, x.ty, x.c, x.pos, x.rt, x.rc, x.dr])))
    ];
  };
})();
