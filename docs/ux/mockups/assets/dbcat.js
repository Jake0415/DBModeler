/* DB 카탈로그 C1 — 공용 함수 (계약: docs/ux/review/customer-feedback-1201/03-c1-contract.md §5)
   구조 정보만 다룬다(데이터 값 없음). 판(스냅샷)은 저장 뒤 바뀌지 않는다.
   수정 1회차 (04-review1-summary R-01 ~ R-15): RFC 4180 CSV · 필수 값 · 같은 키 다른 내용 막음 · 원래 철자 보관 · 필수 열 조합으로 종류 판별 ·
     제약 0행 = 경고 · 상한은 원본 행 수 · 시스템 스키마 제외 · 필드별 판 비교 · 저장 함수 안에서 권한 · 원천 · 시스템 상태 재확인 */
(function () {
  const J = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const S = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const K_SRC = 'dbm-dbcat-src', K_SNAP = 'dbm-dbcat-snap';
  const ENV_CODE = { 운영: 'OP', 검증: 'QA', 개발: 'DV' };
  const LIVE_NO = '권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요';
  window.DBCAT_ENVS = ['운영', '검증', '개발'];
  window.DBCAT_LIMIT = { bytes: 100 * 1024 * 1024, rows: 500000 };   // CAT-5 — 행 상한은 파일마다 **원본 데이터 행** 수(R-08)

  /* ---- 형식 v1 (계약 §3) — R_SCHEMA_NAME은 1회차에 더한 선택 열 ---- */
  const FMT = {
    tables: { n: '테이블', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'TABLE_TYPE', 'COMMENTS', 'NUM_ROWS', 'LAST_ANALYZED', 'PARTITIONED'], req: ['SCHEMA_NAME', 'TABLE_NAME'] },
    columns: { n: '컬럼', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME', 'DATA_TYPE', 'DATA_LENGTH', 'CHAR_USED', 'DATA_PRECISION', 'DATA_SCALE', 'NULLABLE', 'DATA_DEFAULT', 'COMMENTS'], req: ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE'] },
    cons: { n: '제약', cols: ['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME', 'POSITION', 'R_SCHEMA_NAME', 'R_TABLE_NAME', 'R_COLUMN_NAME', 'DELETE_RULE'], req: ['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME'] }
  };
  window.DBCAT_FMT = FMT;
  /* 종류 판별 (R-06) — 필수 열이 모두 있는 종류. 컬럼 · 제약이 둘 다 맞으면 막음.
     둘 다 아니면서 그 종류에만 있는 열이 보이면 ‘그 파일로 보이지만 필수 열 없음’. 테이블은 필수 열(SCHEMA_NAME · TABLE_NAME)만 있으면 됨 */
  const SIG = { columns: ['COLUMN_ID', 'DATA_TYPE', 'DATA_LENGTH', 'CHAR_USED', 'DATA_PRECISION', 'DATA_SCALE', 'NULLABLE', 'DATA_DEFAULT'], cons: ['CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'POSITION', 'R_SCHEMA_NAME', 'R_TABLE_NAME', 'R_COLUMN_NAME', 'DELETE_RULE'] };
  const kindOf = head => {
    const has = k => FMT[k].req.every(c => head.includes(c)), miss = k => FMT[k].req.filter(c => !head.includes(c)).join(', ');
    const full = ['columns', 'cons'].filter(has);
    if (full.length > 1) return { err: '컬럼 파일과 제약 파일의 필수 열이 함께 있어 어떤 파일인지 정할 수 없습니다 — 추출 SQL 결과를 하나씩 따로 저장하세요' };
    if (full.length) return { kind: full[0] };
    const near = ['columns', 'cons'].filter(k => SIG[k].some(c => head.includes(c)));
    if (near.length === 1) return { kind: near[0], err: `${FMT[near[0]].n} 파일로 보이지만 필수 열이 없습니다 — ${miss(near[0])}` };
    if (near.length > 1) return { err: '컬럼 열과 제약 열이 섞여 있어 어떤 파일인지 정할 수 없습니다 — 추출 SQL 결과를 하나씩 따로 저장하세요' };
    if (has('tables')) return { kind: 'tables' };
    return { err: '어떤 파일인지 알 수 없습니다 — 첫 줄(열 이름)에 테이블: SCHEMA_NAME · TABLE_NAME, 컬럼: + COLUMN_NAME · DATA_TYPE, 제약: + CONSTRAINT_NAME · CONSTRAINT_TYPE · COLUMN_NAME이 있어야 합니다' };
  };

  /* ---- DBMS별 이름 규칙 · 시스템 스키마 (R-05 · R-10) ---- */
  const SYS_SCHEMA = {
    Oracle: ['SYS', 'SYSTEM', 'OUTLN', 'DBSNMP', 'XDB', 'MDSYS', 'CTXSYS', 'ORDSYS', 'ORDDATA', 'ORDPLUGINS', 'SI_INFORMTN_SCHEMA', 'WMSYS', 'OLAPSYS', 'LBACSYS', 'DVSYS', 'DVF', 'APPQOSSYS', 'AUDSYS', 'GSMADMIN_INTERNAL', 'GSMCATUSER', 'GSMUSER', 'OJVMSYS', 'DBSFWUSER', 'REMOTE_SCHEDULER_AGENT', 'ANONYMOUS', 'XS$NULL', 'PUBLIC', 'SYSBACKUP', 'SYSDG', 'SYSKM', 'SYSRAC', 'MDDATA', 'DIP', 'ORACLE_OCM', 'FLOWS_FILES', 'APEX_PUBLIC_USER'],
    Tibero: ['SYS', 'SYSCAT', 'SYSGIS', 'OUTLN', 'TIBERO', 'TIBERO1', 'PUBLIC'],
    PostgreSQL: ['pg_catalog', 'information_schema', 'pg_toast'],
    MySQL: ['mysql', 'information_schema', 'performance_schema', 'sys']
  };
  window.DBCAT_SYS_SCHEMA = SYS_SCHEMA;
  const NAME_RULE = {
    Oracle: [x => x.toUpperCase(), /^[A-Z][A-Z0-9_$#]{0,127}$/, '영문으로 시작하고 영문 · 숫자 · _ $ #만 씁니다(128자까지, 대문자로 저장)'],
    PostgreSQL: [x => x, /^[A-Za-z_][A-Za-z0-9_$-]{0,62}$/, '영문 또는 _로 시작하고 영문 · 숫자 · _ $ -만 씁니다(63자까지, 대소문자 그대로)'],
    MySQL: [x => x, /^(?!\d+$)[A-Za-z0-9_$-]{1,64}$/, '영문 · 숫자 · _ $ -만 씁니다(64자까지, 숫자로만은 안 됨)']
  };
  NAME_RULE.Tibero = NAME_RULE.Oracle;
  const isSysSchema = (dbms, x) => { const L = SYS_SCHEMA[dbms] || []; return dbms === 'PostgreSQL' ? L.includes(x) || /^pg_/i.test(x) : dbms === 'MySQL' ? L.includes(x.toLowerCase()) : L.includes(x.toUpperCase()); };
  /* 스키마 비교 — MySQL만 대소문자 구분 없이(lower_case_table_names가 서버마다 다름), 나머지는 원래 철자 그대로 */
  const schKey = (dbms, x) => dbms === 'MySQL' ? String(x).toLowerCase() : String(x);   // 2회차 (V1-03): 공백을 자르지 않는다 — 원천 스키마는 저장할 때 이미 다듬어져 있다

  /* 시스템 상태 (R-14) — 저장소의 지금 목록으로 본다. 사용 중지 · 삭제면 이유 글, 쓸 수 있으면 '' */
  window.dbcatSysOff = code => {
    const L = J('dbm-systems', null) || window.SYSLIST || [], s = L.find(x => x && x.code === code);
    if (!s) return '시스템을 찾지 못했습니다 — 삭제되었을 수 있습니다. 화면을 새로 고치세요';
    if (s.del) return '삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다';
    if (s.off) return '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다';
    return '';
  };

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

  /* 원천 추가 · 수정 — 환경 · DBMS는 처음에만 (계약 §2). 권한 · 시스템 상태는 여기서도 본다(R-13 · R-14) */
  window.dbcatSourceSave = src => {
    if (window.liveCan && !liveCan('dbcat.source')) return { ok: false, why: LIVE_NO };
    const L = allSrc(), old = src.id ? L.find(x => x.id === src.id) : null;
    if (src.id && !old) return { ok: false, why: '원천을 찾지 못했습니다 — 화면을 새로 고치세요' };
    const sysCode = old ? old.sys : src.sys, off = dbcatSysOff(sysCode); if (off) return { ok: false, why: off };
    const sys = (J('dbm-systems', null) || window.SYSLIST || []).find(s => s && s.code === sysCode);
    const dbms = old ? old.dbms : (window.dbmsKey && sys ? dbmsKey(sys.db) : 'Oracle'), R = NAME_RULE[dbms] || NAME_RULE.Oracle;
    const sch = [...new Set((src.schemas || []).map(x => R[0](String(x).trim())).filter(Boolean))];
    if (!sch.length) return { ok: false, why: '대상 스키마를 하나 이상 입력하세요' };
    const badN = sch.filter(x => !R[1].test(x)); if (badN.length) return { ok: false, why: `스키마 이름 규칙(${dbms})에 맞지 않습니다 — ${badN.join(', ')}: ${R[2]}` };
    const sysS = sch.filter(x => isSysSchema(dbms, x)); if (sysS.length) return { ok: false, why: `시스템 스키마는 수집 대상이 될 수 없습니다 — ${sysS.join(', ')}` };
    if (new Set(sch.map(x => schKey(dbms, x))).size !== sch.length) return { ok: false, why: '대소문자만 다른 스키마를 함께 넣을 수 없습니다(MySQL)' };
    let rec;
    if (old) { rec = Object.assign({}, old, { schemas: sch, st: src.st === '중지' ? '중지' : '사용' }); }
    else {
      if (!ENV_CODE[src.env]) return { ok: false, why: '환경을 고르세요' };
      if (L.some(x => x.sys === src.sys && x.env === src.env)) return { ok: false, why: `이 시스템에는 이미 ‘${src.env}’ 원천이 있습니다` };
      if (!sys) return { ok: false, why: '시스템을 찾지 못했습니다' };
      rec = { id: `SRC-${src.sys}-${ENV_CODE[src.env]}`, sys: src.sys, env: src.env, dbms, schemas: sch, st: '사용', by: (window.ME || {}).id, at: (window.isoToday ? isoToday() : '') };
    }
    const next = old ? L.map(x => x.id === rec.id ? rec : x) : L.concat([rec]);
    const before = J(K_SRC, null);
    if (!S(K_SRC, next)) return { ok: false, why: '저장하지 못했습니다(저장 공간)' };
    const why = old ? `스키마 ${old.schemas.join(', ')} → ${sch.join(', ')} · 상태 ${old.st} → ${rec.st}` : `${rec.env} · ${rec.dbms} · 스키마 ${sch.join(', ')}`;
    if (window.pushAudit && !pushAudit({ act: old ? 'DB 카탈로그 원천 변경' : 'DB 카탈로그 원천 등록', target: rec.id, why, kind: '관리', sys: rec.sys })) { if (before == null) localStorage.removeItem(K_SRC); else S(K_SRC, before); return { ok: false, why: '감사 기록에 실패해 저장을 되돌렸습니다' }; }
    return { ok: true, src: rec };
  };

  /* 추출 SQL — 출력 열 = 형식 v1 별칭 (계약 §5). 1회차 (R-09 · R-10): PostgreSQL은 pg_catalog(권한과 무관하게 구조가 보임) ·
     구체화 뷰 · 파티션 자식 제외 · 미수집 추정치 NULL, Oracle은 구체화 뷰를 한 번만 · PARTITIONED Y/N, MySQL은 통계 일자 비움 · 스키마 대소문자 무시,
     네 DBMS 모두 R_SCHEMA_NAME과 시스템 스키마 제외. 파일 앞에 BOM을 붙이지 않는다(CL-08) */
  window.dbcatSql = src => {
    const d = src.dbms, lit = L => L.map(x => `'${String(x).replace(/'/g, "''")}'`).join(', ');
    const sch = lit(src.schemas || []), sysL = lit(SYS_SCHEMA[d] || SYS_SCHEMA.Oracle);
    const head = `-- NeoDB DB 카탈로그 추출 SQL (형식 v1) — 원천 ${src.id} · ${d} · 스키마 ${src.schemas.join(', ')}\n-- 구조 정보만 읽습니다(데이터 값 없음). 결과 세 개를 각각 CSV(UTF-8, 첫 줄 = 열 이름)로 저장해 NeoDB에 올리세요.\n-- 1) tables.csv  2) columns.csv  3) constraints.csv   · 시스템 스키마는 조건에서 뺍니다.\n`;
    if (d === 'PostgreSQL') return head + `-- PostgreSQL 10 이상. 시스템 카탈로그(pg_catalog)를 읽어 조회 권한이 없는 객체의 구조도 나옵니다. 파티션 자식 테이블은 부모 하나로 셉니다.

-- 1) tables.csv
SELECT n.nspname AS "SCHEMA_NAME", c.relname AS "TABLE_NAME",
       CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MVIEW' ELSE 'TABLE' END AS "TABLE_TYPE",
       obj_description(c.oid, 'pg_class') AS "COMMENTS",
       CASE WHEN c.reltuples < 0 THEN NULL ELSE c.reltuples::bigint END AS "NUM_ROWS",
       to_char(greatest(s.last_analyze, s.last_autoanalyze), 'YYYY-MM-DD') AS "LAST_ANALYZED",
       CASE WHEN c.relkind = 'p' THEN 'Y' ELSE 'N' END AS "PARTITIONED"
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_stat_all_tables s ON s.relid = c.oid
 WHERE n.nspname IN (${sch}) AND n.nspname NOT IN (${sysL}) AND n.nspname NOT LIKE 'pg\\_%'
   AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition
 ORDER BY 1, 2;

-- 2) columns.csv
SELECT n.nspname AS "SCHEMA_NAME", c.relname AS "TABLE_NAME", a.attnum AS "COLUMN_ID", a.attname AS "COLUMN_NAME",
       upper(format_type(a.atttypid, NULL)) AS "DATA_TYPE",
       CASE WHEN a.atttypid IN (1042, 1043) AND a.atttypmod > 0 THEN a.atttypmod - 4 END AS "DATA_LENGTH",
       CASE WHEN a.atttypid IN (1042, 1043) THEN 'C' END AS "CHAR_USED",
       CASE WHEN a.atttypid = 1700 AND a.atttypmod > 0 THEN ((a.atttypmod - 4) >> 16) & 65535 END AS "DATA_PRECISION",
       CASE WHEN a.atttypid = 1700 AND a.atttypmod > 0 THEN (((a.atttypmod - 4) & 2047) # 1024) - 1024 END AS "DATA_SCALE",
       CASE WHEN a.attnotnull THEN 'N' ELSE 'Y' END AS "NULLABLE",
       pg_get_expr(ad.adbin, ad.adrelid) AS "DATA_DEFAULT", col_description(c.oid, a.attnum) AS "COMMENTS"
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
 WHERE n.nspname IN (${sch}) AND n.nspname NOT IN (${sysL}) AND n.nspname NOT LIKE 'pg\\_%'
   AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition AND a.attnum > 0 AND NOT a.attisdropped
 ORDER BY 1, 2, 3;

-- 3) constraints.csv  (제약은 테이블 oid로 잇는다 — 이름이 같은 FK가 두 테이블에 있어도 섞이지 않음)
SELECT n.nspname AS "SCHEMA_NAME", c.relname AS "TABLE_NAME", k.conname AS "CONSTRAINT_NAME",
       CASE k.contype WHEN 'p' THEN 'P' WHEN 'u' THEN 'U' WHEN 'f' THEN 'R' END AS "CONSTRAINT_TYPE",
       a.attname AS "COLUMN_NAME", u.ord AS "POSITION",
       rn.nspname AS "R_SCHEMA_NAME", rc.relname AS "R_TABLE_NAME", ra.attname AS "R_COLUMN_NAME",
       CASE WHEN k.contype = 'f' THEN CASE k.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END END AS "DELETE_RULE"
  FROM pg_catalog.pg_constraint k
  JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord)
  JOIN pg_catalog.pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.attnum
  LEFT JOIN pg_catalog.pg_class rc ON rc.oid = k.confrelid
  LEFT JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace
  LEFT JOIN pg_catalog.pg_attribute ra ON ra.attrelid = k.confrelid AND ra.attnum = k.confkey[u.ord]
 WHERE n.nspname IN (${sch}) AND n.nspname NOT IN (${sysL}) AND n.nspname NOT LIKE 'pg\\_%'
   AND k.contype IN ('p', 'u', 'f') AND NOT c.relispartition
 ORDER BY 1, 2, 3, 6;
`;
    if (d === 'MySQL') { const lo = lit((src.schemas || []).map(x => String(x).toLowerCase())); return head + `-- MySQL 5.7 이상. 스키마는 대소문자 구분 없이 찾습니다. 통계 수집 일자는 information_schema로 알 수 없어 비웁니다(UPDATE_TIME은 데이터 변경 시각이라 쓰지 않음).

-- 1) tables.csv
SELECT TABLE_SCHEMA AS SCHEMA_NAME, TABLE_NAME, IF(TABLE_TYPE = 'VIEW', 'VIEW', 'TABLE') AS TABLE_TYPE,
       TABLE_COMMENT AS COMMENTS, TABLE_ROWS AS NUM_ROWS, NULL AS LAST_ANALYZED,
       IF(CREATE_OPTIONS LIKE '%partitioned%', 'Y', 'N') AS PARTITIONED
  FROM information_schema.TABLES
 WHERE LOWER(TABLE_SCHEMA) IN (${lo}) AND LOWER(TABLE_SCHEMA) NOT IN (${sysL}) AND TABLE_TYPE IN ('BASE TABLE', 'VIEW')
 ORDER BY 1, 2;

-- 2) columns.csv
SELECT TABLE_SCHEMA AS SCHEMA_NAME, TABLE_NAME, ORDINAL_POSITION AS COLUMN_ID, COLUMN_NAME, UPPER(DATA_TYPE) AS DATA_TYPE,
       CHARACTER_MAXIMUM_LENGTH AS DATA_LENGTH, IF(CHARACTER_MAXIMUM_LENGTH IS NULL, NULL, 'C') AS CHAR_USED,
       NUMERIC_PRECISION AS DATA_PRECISION, NUMERIC_SCALE AS DATA_SCALE,
       IF(IS_NULLABLE = 'YES', 'Y', 'N') AS NULLABLE, COLUMN_DEFAULT AS DATA_DEFAULT, COLUMN_COMMENT AS COMMENTS
  FROM information_schema.COLUMNS
 WHERE LOWER(TABLE_SCHEMA) IN (${lo}) AND LOWER(TABLE_SCHEMA) NOT IN (${sysL})
 ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT k.TABLE_SCHEMA AS SCHEMA_NAME, k.TABLE_NAME, k.CONSTRAINT_NAME,
       CASE tc.CONSTRAINT_TYPE WHEN 'PRIMARY KEY' THEN 'P' WHEN 'UNIQUE' THEN 'U' WHEN 'FOREIGN KEY' THEN 'R' END AS CONSTRAINT_TYPE,
       k.COLUMN_NAME, k.ORDINAL_POSITION AS POSITION, k.REFERENCED_TABLE_SCHEMA AS R_SCHEMA_NAME,
       k.REFERENCED_TABLE_NAME AS R_TABLE_NAME, k.REFERENCED_COLUMN_NAME AS R_COLUMN_NAME, rc.DELETE_RULE
  FROM information_schema.KEY_COLUMN_USAGE k
  JOIN information_schema.TABLE_CONSTRAINTS tc ON tc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND tc.TABLE_NAME = k.TABLE_NAME AND tc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
  LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND rc.TABLE_NAME = k.TABLE_NAME AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
 WHERE LOWER(k.TABLE_SCHEMA) IN (${lo}) AND LOWER(k.TABLE_SCHEMA) NOT IN (${sysL})
   AND tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
 ORDER BY 1, 2, 3, 6;
`; }
    // Oracle · Tibero (CAT-3: 같은 딕셔너리 뷰)
    return head + `-- ${d === 'Tibero' ? 'Tibero는 Oracle 호환 딕셔너리 뷰(ALL_*)를 씁니다.' : 'ALL_* 뷰 — 이 계정이 볼 수 있는 객체만 나옵니다(DBA 계정이 아니어도 됨).'} 구체화 뷰는 같은 이름의 저장 테이블과 겹치지 않게 한 번만 나옵니다.

-- 1) tables.csv
SELECT o.OWNER AS SCHEMA_NAME, o.OBJECT_NAME AS TABLE_NAME,
       CASE o.OBJECT_TYPE WHEN 'VIEW' THEN 'VIEW' WHEN 'MATERIALIZED VIEW' THEN 'MVIEW' ELSE 'TABLE' END AS TABLE_TYPE,
       c.COMMENTS, t.NUM_ROWS, TO_CHAR(t.LAST_ANALYZED, 'YYYY-MM-DD') AS LAST_ANALYZED,
       CASE WHEN t.PARTITIONED = 'YES' THEN 'Y' ELSE 'N' END AS PARTITIONED
  FROM ALL_OBJECTS o
  LEFT JOIN ALL_TABLES t ON t.OWNER = o.OWNER AND t.TABLE_NAME = o.OBJECT_NAME
  LEFT JOIN ALL_TAB_COMMENTS c ON c.OWNER = o.OWNER AND c.TABLE_NAME = o.OBJECT_NAME
 WHERE o.OWNER IN (${sch}) AND o.OWNER NOT IN (${sysL})
   AND o.OBJECT_TYPE IN ('TABLE', 'VIEW', 'MATERIALIZED VIEW') AND o.OBJECT_NAME NOT LIKE 'BIN$%'
   AND NOT (o.OBJECT_TYPE = 'TABLE' AND EXISTS (SELECT 1 FROM ALL_OBJECTS m WHERE m.OWNER = o.OWNER AND m.OBJECT_NAME = o.OBJECT_NAME AND m.OBJECT_TYPE = 'MATERIALIZED VIEW'))
 ORDER BY 1, 2;

-- 2) columns.csv  (DATA_DEFAULT는 LONG이라 도구에 따라 빈칸일 수 있음 — 선택 열)
SELECT c.OWNER AS SCHEMA_NAME, c.TABLE_NAME, c.COLUMN_ID, c.COLUMN_NAME, c.DATA_TYPE,
       DECODE(c.CHAR_USED, 'C', c.CHAR_LENGTH, c.DATA_LENGTH) AS DATA_LENGTH, c.CHAR_USED,
       c.DATA_PRECISION, c.DATA_SCALE, c.NULLABLE, c.DATA_DEFAULT, m.COMMENTS
  FROM ALL_TAB_COLUMNS c
  LEFT JOIN ALL_COL_COMMENTS m ON m.OWNER = c.OWNER AND m.TABLE_NAME = c.TABLE_NAME AND m.COLUMN_NAME = c.COLUMN_NAME
 WHERE c.OWNER IN (${sch}) AND c.OWNER NOT IN (${sysL}) AND c.TABLE_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2, 3;

-- 3) constraints.csv
SELECT k.OWNER AS SCHEMA_NAME, k.TABLE_NAME, k.CONSTRAINT_NAME, k.CONSTRAINT_TYPE,
       cc.COLUMN_NAME, cc.POSITION, rcc.OWNER AS R_SCHEMA_NAME, rcc.TABLE_NAME AS R_TABLE_NAME, rcc.COLUMN_NAME AS R_COLUMN_NAME,
       CASE WHEN k.CONSTRAINT_TYPE = 'R' THEN k.DELETE_RULE END AS DELETE_RULE
  FROM ALL_CONSTRAINTS k
  JOIN ALL_CONS_COLUMNS cc ON cc.OWNER = k.OWNER AND cc.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND cc.TABLE_NAME = k.TABLE_NAME
  LEFT JOIN ALL_CONS_COLUMNS rcc ON rcc.OWNER = k.R_OWNER AND rcc.CONSTRAINT_NAME = k.R_CONSTRAINT_NAME AND rcc.POSITION = cc.POSITION
 WHERE k.OWNER IN (${sch}) AND k.OWNER NOT IN (${sysL}) AND k.CONSTRAINT_TYPE IN ('P', 'U', 'R') AND k.TABLE_NAME NOT LIKE 'BIN$%'
 ORDER BY 1, 2, 3, 6;
`;
  };

  /* ---- CSV 읽기 (R-01, RFC 4180) → { rows: [{ n: 시작 줄, v: [칸] }], err } ----
     따옴표는 칸 첫 글자일 때만 묶음 · 칸 중간 " 는 글자 · 닫는 따옴표 뒤에 쉼표 · 줄바꿈이 아닌 글자 = 오류 · 끝까지 안 닫힌 따옴표 = 오류 */
  const csvParse = text => {
    const s = String(text || '').replace(/^﻿/, ''), rows = []; let row = [], cur = '', q = false, after = false, start = true, line = 1, rowLine = 1, qLine = 0;
    let quoted = false;   // 3회차 (V1-01): 이 줄에 따옴표 칸이 있었나 — ""만 있는 줄은 빈 줄이 아니라 한 칸짜리 레코드
    const endField = () => { row.push(cur); cur = ''; start = true; after = false; };
    const endRow = () => { endField(); if (!(row.length === 1 && row[0] === '' && !quoted)) rows.push({ n: rowLine, v: row, q: quoted }); row = []; quoted = false; };
    for (let i = 0; i < s.length; i++) { const ch = s[i];
      if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else { q = false; after = true; } } else { cur += ch; if (ch === '\n' || (ch === '\r' && s[i + 1] !== '\n')) line++; } continue; }
      if (ch === ',') { endField(); continue; }
      if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; endRow(); line++; rowLine = line; continue; }
      if (after) return { rows, err: `${line}행: 닫는 따옴표 뒤에 다른 글자가 있습니다` };
      if (ch === '"' && start) { q = true; qLine = line; start = false; quoted = true; continue; }
      cur += ch; start = false;
    }
    if (q) return { rows, err: `${qLine}행에서 연 따옴표가 파일 끝까지 닫히지 않았습니다` };
    if (cur !== '' || row.length || after) endRow();
    return { rows, err: null };
  };
  window.dbcatCsvRows = csvParse;
  const num = v => { const x = String(v == null ? '' : v).trim(); return x === '' || isNaN(+x) ? null : +x; };
  const yn = v => /^(Y|YES|TRUE|1)$/i.test(String(v || '').trim()) ? 'Y' : 'N';
  const up = v => String(v == null ? '' : v).trim().toUpperCase();
  const tx = v => String(v == null ? '' : v).trim();
  const raw0 = v => String(v == null ? '' : v);   // 2회차 (V1-03): 식별자(스키마 · 테이블 · 컬럼 · 제약 · 참조)는 앞뒤 공백까지 원문 그대로
  const CTY = { P: 'P', U: 'U', R: 'R', F: 'R', C: 'C', 'PRIMARY KEY': 'P', UNIQUE: 'U', 'FOREIGN KEY': 'R', CHECK: 'C' };
  const tyOf = v => { const x = up(v); return x === '' ? '' : CTY[x] || '?'; };
  const SEP = '\u0001';   // 키 구분 — 이름에 점이 있어도 섞이지 않게(CL-16)
  /* 이름은 **원래 철자 그대로** 보관(R-05). 같은지 판단도 원래 철자 — 대소문자만 다른 이름은 경고로 알린다 */
  const MAP = {
    tables: g => ({ s: raw0(g('SCHEMA_NAME')), t: raw0(g('TABLE_NAME')), ty: /VIEW/i.test(g('TABLE_TYPE')) ? (/MAT|MVIEW/i.test(g('TABLE_TYPE')) ? 'MVIEW' : 'VIEW') : 'TABLE', cm: tx(g('COMMENTS')), rows: num(g('NUM_ROWS')), an: tx(g('LAST_ANALYZED')).slice(0, 10), pt: /^Y/i.test(tx(g('PARTITIONED'))) ? 'Y' : 'N' }),
    columns: g => ({ s: raw0(g('SCHEMA_NAME')), t: raw0(g('TABLE_NAME')), i: num(g('COLUMN_ID')), c: raw0(g('COLUMN_NAME')), dt: up(g('DATA_TYPE')), len: num(g('DATA_LENGTH')), cu: up(g('CHAR_USED')).slice(0, 1), p: num(g('DATA_PRECISION')), sc: num(g('DATA_SCALE')), nl: tx(g('NULLABLE')) === '' ? 'Y' : yn(g('NULLABLE')), df: tx(g('DATA_DEFAULT')), cm: tx(g('COMMENTS')) }),
    cons: g => ({ s: raw0(g('SCHEMA_NAME')), t: raw0(g('TABLE_NAME')), k: raw0(g('CONSTRAINT_NAME')), ty: tyOf(g('CONSTRAINT_TYPE')), c: raw0(g('COLUMN_NAME')), pos: num(g('POSITION')) || 1, rs: raw0(g('R_SCHEMA_NAME')), rt: raw0(g('R_TABLE_NAME')), rc: raw0(g('R_COLUMN_NAME')), dr: tx(g('DELETE_RULE')) })
  };
  const KEY = { tables: o => [o.s, o.t], columns: o => [o.s, o.t, o.c], cons: o => [o.s, o.t, o.k, o.c] };
  const REQF = { tables: ['s', 't'], columns: ['s', 't', 'c', 'dt'], cons: ['s', 't', 'k', 'ty', 'c'] };
  const KEYN = { tables: '테이블', columns: '컬럼', cons: '제약 · 컬럼' };
  const counts2 = d => ({ t: d.tables.length, c: d.columns.length, k: new Set(d.cons.map(x => [x.s, x.t, x.k].join(SEP))).size });

  /* 파일 읽기 · 검증 — 저장하지 않는다 (계약 §4). files = [{ name, size, text, err? }] (err = 화면이 파일을 읽지 못한 이유) */
  window.dbcatParse = (files, src) => {
    const blocks = [], W = {}, order = [];
    const warn = (k, n, samples) => { if (!W[k]) { W[k] = { n: 0, s: [], tot: 0 }; order.push(k); } const w = W[k]; w.n = n == null ? null : (w.n || 0) + n; (samples || []).forEach(x => { w.tot++; if (w.s.length < 5) w.s.push(x); }); };
    const dbms = src.dbms, schSet = new Set((src.schemas || []).map(x => schKey(dbms, x)));
    const bind = { src: src.id, sch: (src.schemas || []).join('|') };   // R-04: 이 미리보기는 이 원천 · 이 스키마에만 저장된다
    const empty = { tables: [], columns: [], cons: [] };
    const done = (data, kinds) => ({ ok: !blocks.length, blocks, warns: order.map(k => { const w = W[k]; return { k, n: w.n, sample: w.s.join(', ') + (w.tot > 5 ? ` 외 ${w.tot - 5}` : '') }; }), data, counts: counts2(data), kinds: kinds || {}, bind });
    const size = files.reduce((n, f) => n + (f.size || 0), 0);
    if (!files.length) { blocks.push('파일을 고르세요'); return done(empty); }
    if (size > DBCAT_LIMIT.bytes) { blocks.push(`파일 합계가 상한(100MB)을 넘어 읽지 않았습니다 — ${(size / 1048576).toFixed(1)}MB`); return done(empty); }   // R-08: 읽기 전에
    const raw = {}, met = new Set();
    files.forEach(f => {
      if (f.err) { blocks.push(`${f.name}: 읽지 못했습니다 — ${f.err}`); return; }
      const P = csvParse(f.text); if (P.err) { const h0 = P.rows[0] && P.rows[0].n === 1 ? kindOf(P.rows[0].v.map(up)) : {}; if (h0.kind) met.add(h0.kind); blocks.push(`${f.name}: CSV 형식 오류 — ${P.err}`); return; }   // 첫 줄로 종류를 알면 ‘파일 없음’을 겹쳐 내지 않는다
      if (!P.rows.length) { blocks.push(`${f.name}: 내용이 없습니다`); return; }
      const head = P.rows[0].v.map(up);
      const dupH = [...new Set(head.filter((c, i) => c && head.indexOf(c) !== i))]; if (dupH.length) { blocks.push(`${f.name}: 첫 줄에 같은 열 이름이 두 번 이상 있습니다 — ${dupH.join(', ')}`); return; }
      const K = kindOf(head); if (K.kind) met.add(K.kind);
      if (K.err) { blocks.push(`${f.name}: ${K.err}`); return; }
      const kind = K.kind;
      if (raw[kind]) { blocks.push(`${FMT[kind].n} 파일이 둘입니다 — ${raw[kind].name} · ${f.name}`); return; }
      const body = P.rows.slice(1).filter(r => !(r.v.length === 1 && !r.q && r.v[0].trim() === ''));   // 2회차 (V1-01)
      if (body.length > DBCAT_LIMIT.rows) { blocks.push(`${f.name}(${FMT[kind].n}): 데이터 행이 상한(50만 행)을 넘습니다 — ${body.length.toLocaleString()}행`); return; }   // R-08: 원본 행 수
      const bad = body.filter(r => r.v.length !== head.length);
      if (bad.length) { blocks.push(`${f.name}: 칸 수가 첫 줄(${head.length}칸)과 다른 행 ${bad.length}개 — ${bad.slice(0, 5).map(r => `${r.n}행(${r.v.length}칸)`).join(', ')}${bad.length > 5 ? ' 외' : ''}`); return; }
      if (!body.length && kind !== 'cons') { blocks.push(`${f.name}(${FMT[kind].n}): 데이터 행이 없습니다`); return; }
      const unk = head.filter(c => c && !FMT[kind].cols.includes(c)); if (unk.length) warn('모르는 열(무시)', unk.length, [`${f.name}: ${unk.join(' · ')}`]);
      raw[kind] = { name: f.name, head, body };
    });
    ['tables', 'columns', 'cons'].forEach(k => { if (!raw[k] && !met.has(k)) blocks.push(`${FMT[k].n} 파일이 없습니다 — 추출 SQL의 ${k === 'tables' ? '1)' : k === 'columns' ? '2)' : '3)'} 결과를 함께 올리세요`); });
    const pick = k => { if (!raw[k]) return []; const { head, body, name } = raw[k], ix = {}; head.forEach((c, i) => { ix[c] = i; });
      const out = [], seen = new Map(), E = [], U = [], O = [], D = [], X = [];
      body.forEach(r => { const g = c => ix[c] == null ? '' : r.v[ix[c]], o = MAP[k](g);
        if (REQF[k].some(f => o[f] == null || String(o[f]).trim() === '')) { E.push(r.n); return; }   // R-02
        if (!schSet.has(schKey(dbms, o.s))) { O.push(r.n); return; }
        const key = KEY[k](o).join(SEP), js = JSON.stringify(FMT[k].cols.map(c => ix[c] == null ? null : r.v[ix[c]])), prev = seen.get(key);   // 2회차 (V1-02)
        if (prev) { if (prev.js === js) D.push(r.n); else X.push(`${prev.n}행 ↔ ${r.n}행`); return; }   // R-03
        seen.set(key, { n: r.n, js }); if (k === 'cons' && o.ty === '?') { U.push(r.n); return; } out.push(o); });   // 3회차 (V1-02): 충돌 검사 뒤에 뺀다
      const ln = L => L.map(x => `${name} ${x}행`);
      if (E.length) warn('필수 값이 빈 행(빼고 저장)', E.length, ln(E));
      if (U.length) warn('모르는 제약 종류 행(빼고 저장 — P · U · R · C만)', U.length, ln(U));
      if (O.length) warn('원천 스키마 밖 행(빼고 저장)', O.length, ln(O));
      if (D.length) warn('똑같은 행 중복(하나만 저장)', D.length, ln(D));
      if (X.length) blocks.push(`${name}: 같은 ${KEYN[k]}에 내용이 다른 행 ${X.length}쌍 — ${X.slice(0, 5).join(', ')}${X.length > 5 ? ' 외' : ''} · 어느 쪽이 맞는지 정할 수 없어 저장하지 않습니다`);
      if (body.length && !out.length) blocks.push(`${name}: 저장할 행이 없습니다 — ${O.length && O.length === body.length ? `모든 행이 원천 스키마(${(src.schemas || []).join(', ')}) 밖입니다. 원천 또는 추출 SQL의 스키마를 확인하세요` : '모든 행을 뺐습니다(경고 참고)'}`);
      return out; };
    const tables = pick('tables');
    let columns = pick('columns'), cons = pick('cons');
    if (dbms === 'MySQL') { const sp = new Map(); [...tables, ...columns, ...cons].forEach(x => { const k = x.s.toLowerCase(); if (!sp.has(k)) sp.set(k, new Set()); sp.get(k).add(x.s); });   // 3회차: __proto__ 같은 이름도
      const mix = [...sp.values()].filter(v => v.size > 1).map(v => [...v].join(' · '));
      if (mix.length) blocks.push(`대소문자만 다른 스키마가 함께 들어왔습니다 — ${mix.join(', ')} · 서버가 대소문자를 구분하면(lower_case_table_names = 0) 서로 다른 스키마입니다. 원천에 맞는 스키마만 남겨 다시 추출하세요`); else { const exact = new Set(src.schemas || []), odd = [...sp.values()].map(v => [...v][0]).filter(x => !exact.has(x)); if (odd.length) warn('원천과 대소문자가 다른 스키마(서버가 대소문자를 구분하지 않을 때만 같은 스키마 — 확인 필요)', odd.length, odd.map(x => `${x} ↔ 원천 ${(src.schemas || []).find(y => y.toLowerCase() === x.toLowerCase())}`)); } }   // 2회차 (V1-06)
    const tk = new Set(tables.map(x => x.s + SEP + x.t));
    if (raw.tables && tables.length) {
      const oc = columns.filter(x => !tk.has(x.s + SEP + x.t)), ok = cons.filter(x => !tk.has(x.s + SEP + x.t));
      if (oc.length) { const L = [...new Set(oc.map(x => x.t))]; warn('테이블 목록에 없는 테이블의 컬럼(빼고 저장)', oc.length, [`${L.slice(0, 5).join(', ')}${L.length > 5 ? ` 외 ${L.length - 5}개 테이블` : ''}`]); columns = columns.filter(x => tk.has(x.s + SEP + x.t)); }
      if (ok.length) { const L = [...new Set(ok.map(x => x.t))]; warn('테이블 목록에 없는 테이블의 제약(빼고 저장)', ok.length, [`${L.slice(0, 5).join(', ')}${L.length > 5 ? ` 외 ${L.length - 5}개 테이블` : ''}`]); cons = cons.filter(x => tk.has(x.s + SEP + x.t)); }
      if (raw.columns && !columns.length && !blocks.some(b => b.startsWith(raw.columns.name + ':'))) blocks.push(`${raw.columns.name}: 남은 컬럼이 없습니다 — 모든 컬럼이 테이블 파일에 없는 테이블의 것입니다. 두 파일이 같은 추출에서 나왔는지 확인하세요`);   // R-07
    }
    if (raw.cons && !raw.cons.body.length) warn('제약이 하나도 없음 — PK · UK · FK가 없는 DB이거나 추출 계정이 제약을 보지 못했습니다(저장은 됩니다)', null, [raw.cons.name]);   // 계약 §4 변경(1회차)
    // 대소문자만 다른 이름(R-05) — 따로 보관하지만 모델 비교(대문자 키)에서는 구분되지 않는다
    const ciT = {}; tables.forEach(x => { const k = up(x.s) + '.' + up(x.t); (ciT[k] = ciT[k] || new Set()).add(x.s + '.' + x.t); });
    const ciC = {}; columns.forEach(x => { const k = up(x.s) + '.' + up(x.t) + '.' + up(x.c); (ciC[k] = ciC[k] || new Set()).add(x.t + '.' + x.c); });
    const ciL = [...Object.values(ciT), ...Object.values(ciC)].filter(s => s.size > 1).map(s => [...s].join(' / '));
    if (ciL.length) warn('대소문자만 다른 이름(따로 저장 — 모델 비교에서는 구분되지 않을 수 있음)', ciL.length, ciL);
    const pkT = new Set(cons.filter(x => x.ty === 'P').map(x => x.s + SEP + x.t));
    const noPk = tables.filter(x => x.ty === 'TABLE' && !pkT.has(x.s + SEP + x.t)).map(x => x.t); if (noPk.length) warn('PK 없는 테이블', noPk.length, noPk);
    const fks = cons.filter(x => x.ty === 'R');
    const fkNoT = [...new Set(fks.filter(x => !x.rt).map(x => x.k))]; if (fkNoT.length) warn('참조 테이블 이름이 빈 FK', fkNoT.length, fkNoT);
    const fkOut = [...new Set(fks.filter(x => x.rt && x.rs && !schSet.has(schKey(dbms, x.rs))).map(x => `${x.k} → ${x.rs}.${x.rt}`))]; if (fkOut.length) warn('다른 스키마를 참조하는 FK(확인만)', fkOut.length, fkOut);
    const fkBad = [...new Set(fks.filter(x => x.rt && !(x.rs && !schSet.has(schKey(dbms, x.rs))) && !tk.has((x.rs || x.s) + SEP + x.rt)).map(x => `${x.k} → ${x.rt}`))]; if (fkBad.length) warn('참조 테이블이 테이블 목록에 없는 FK', fkBad.length, fkBad);
    const noCm = tables.filter(x => !x.cm).map(x => x.t); if (noCm.length) warn('코멘트 없는 테이블', noCm.length, noCm);
    return done({ tables, columns, cons }, Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.name])));
  };
  window.dbcatWarnText = w => `${w.k}${w.n != null ? ` ${w.n}건` : ''} — ${w.sample}`;

  const hashOf = t => { let h = 2166136261; const s = String(t || ''); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); const x = (h >>> 0).toString(16).padStart(8, '0'); return x.slice(0, 4) + '…' + x.slice(4); };
  window.dbcatHash = hashOf;

  /* 판 저장 — 감사가 실패하면 되돌린다 (계약 §5). 1회차: 저장소의 지금 원천과 미리보기의 원천 · 스키마가 같은지(R-04),
     원천 수집 중지 · 시스템 사용 중지/삭제(R-14), 지금 권한(R-13)을 여기서 다시 본다 */
  window.dbcatSave = (src, parsed, files) => {
    if (!parsed || !parsed.ok) return { ok: false, why: '막는 문제가 있어 저장할 수 없습니다' };
    const fresh = allSrc().find(x => x.id === (src && src.id)); if (!fresh) return { ok: false, why: '원천을 찾지 못했습니다 — 화면을 새로 고치세요' };
    if (!parsed.bind || parsed.bind.src !== fresh.id || parsed.bind.sch !== fresh.schemas.join('|')) return { ok: false, why: '미리보기를 만든 뒤 원천이나 대상 스키마가 바뀌었습니다 — 파일을 다시 올려 미리보기를 새로 만드세요' };
    if (fresh.st === '중지') return { ok: false, why: '이 원천은 수집 중지 상태입니다 — 저장하지 않았습니다' };
    const off = dbcatSysOff(fresh.sys); if (off) return { ok: false, why: off };
    if (window.liveCan && !liveCan('dbcat.collect', { system: fresh.sys })) return { ok: false, why: LIVE_NO };
    const all = allSnap(), mine = all.filter(x => x.src === fresh.id), seq = mine.reduce((m, x) => Math.max(m, x.seq), 0) + 1;
    const now = window.isoToday ? isoToday() : ''; const d = new Date();
    const snap = { id: `CAT-${fresh.id.replace(/^SRC-/, '')}-${seq}`, src: fresh.id, seq, at: `${now} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, by: (window.ME || {}).id, method: 'file', fmt: 'v1',
      files: files.map(f => ({ name: f.name, size: f.size, hash: hashOf(f.text) })), counts: parsed.counts, warns: parsed.warns.map(dbcatWarnText), data: parsed.data };
    const prev = mine.sort((a, b) => b.seq - a.seq)[0] || null;
    const before = localStorage.getItem(K_SNAP);
    if (!S(K_SNAP, [snap].concat(all))) return { ok: false, why: '저장하지 못했습니다(저장 공간이 부족할 수 있음)' };
    if (window.pushAudit && !pushAudit({ act: 'DB 카탈로그 판 저장', target: snap.id, why: `${fresh.id} · 테이블 ${snap.counts.t} · 컬럼 ${snap.counts.c} · 제약 ${snap.counts.k} · 파일 ${snap.files.map(f => f.name).join(', ')}`, kind: '업무', sys: fresh.sys })) {
      if (before == null) localStorage.removeItem(K_SNAP); else localStorage.setItem(K_SNAP, before); return { ok: false, why: '감사 기록에 실패해 저장을 되돌렸습니다' }; }
    return { ok: true, snap, diff: prev ? dbcatDiff(prev, snap) : null };
  };

  window.dbcatTypeText = c => { const dt = c.dt || '';
    if (/NUMBER|NUMERIC|DECIMAL/.test(dt)) { if (c.p != null) return `${dt}(${c.p}${c.sc ? ',' + c.sc : ''})`; if (c.sc != null) return `${dt}(*,${c.sc})`; return dt; }
    if (/FLOAT/.test(dt) && c.p != null) return `${dt}(${c.p})`;
    if (c.len != null && /CHAR|BINARY|RAW|BIT/.test(dt)) return `${dt}(${c.len}${/^(VARCHAR2|CHAR|NVARCHAR2|NCHAR)$/.test(dt) ? (c.cu === 'C' ? ' CHAR' : c.cu === 'B' ? ' BYTE' : '') : ''})`;
    return dt; };

  /* 판 비교 a → b (계약 §5) — 1회차 (R-11): 타입 · 길이 · 단위 · 정밀도 · 소수점 · NULL을 필드별로 비교, 표시 글은 따로 */
  const CF = [['dt', '타입'], ['len', '길이'], ['cu', '단위'], ['p', '정밀도'], ['sc', '소수점'], ['nl', 'NULL']];
  window.dbcatDiff = (a, b) => {
    const K = (...x) => x.join(SEP), show = k => k.split(SEP).join('.'), tOf = k => k.split(SEP).slice(0, 2).join(SEP), v = x => x == null ? '' : String(x);
    const ta = new Map(a.data.tables.map(x => [K(x.s, x.t), x])), tb = new Map(b.data.tables.map(x => [K(x.s, x.t), x]));
    const ca = new Map(a.data.columns.map(x => [K(x.s, x.t, x.c), x])), cb = new Map(b.data.columns.map(x => [K(x.s, x.t, x.c), x]));
    const tAdd = [...tb.keys()].filter(k => !ta.has(k)), tDel = [...ta.keys()].filter(k => !tb.has(k)), tA = new Set(tAdd), tD = new Set(tDel);
    const cAdd = [...cb.keys()].filter(k => !ca.has(k) && !tA.has(tOf(k))), cDel = [...ca.keys()].filter(k => !cb.has(k) && !tD.has(tOf(k)));
    const sig = c => `${dbcatTypeText(c)} ${c.nl === 'N' ? 'NOT NULL' : 'NULL'}`;
    const cChg = [...cb.keys()].filter(k => ca.has(k)).map(k => { const x = ca.get(k), y = cb.get(k), fs = CF.filter(([f]) => v(x[f]) !== v(y[f])); if (!fs.length) return null;
      let from = sig(x), to = sig(y); if (from === to) { const det = c => fs.map(([f, l]) => `${l} ${v(c[f]) || '없음'}`).join(' · '); from += ` (${det(x)})`; to += ` (${det(y)})`; }
      return { key: show(k), from, to, fields: fs.map(f => f[1]) }; }).filter(Boolean);
    return { tAdd: tAdd.map(show), tDel: tDel.map(show), cAdd: cAdd.map(show), cDel: cDel.map(show), cChg, total: tAdd.length + tDel.length + cAdd.length + cDel.length + cChg.length };
  };
  window.dbcatDiffText = d => !d ? '' : d.total ? [d.tAdd.length && `테이블 +${d.tAdd.length}`, d.tDel.length && `테이블 −${d.tDel.length}`, d.cAdd.length && `컬럼 +${d.cAdd.length}`, d.cDel.length && `컬럼 −${d.cDel.length}`, d.cChg.length && `컬럼 변경 ${d.cChg.length}`].filter(Boolean).join(' · ') : '바뀐 것 없음';

  /* 예시 CSV — 목업에서 파일 없이 흐름을 볼 때 (최신 판 + 테이블 하나 더) */
  window.dbcatSampleFiles = src => {
    const base = (dbcatSnaps(src.id)[0] || { data: BASE() }).data, sc = (src.schemas[0] || 'RQMS');
    const q = v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const line = a => a.map(q).join(',');
    const tables = base.tables.map(x => Object.assign({}, x, { s: sc })).concat([{ s: sc, t: 'ISSUE_D', ty: 'TABLE', cm: '이슈', rows: 37, an: '', pt: 'N' }]);
    const columns = base.columns.map(x => Object.assign({}, x, { s: sc })).concat([{ s: sc, t: 'ISSUE_D', i: 1, c: 'ISSUE_ID', dt: 'VARCHAR2', len: 20, cu: 'B', nl: 'N', cm: '이슈ID' }, { s: sc, t: 'ISSUE_D', i: 2, c: 'ISSUE_CN', dt: 'VARCHAR2', len: 4000, cu: 'B', nl: 'Y', cm: '이슈내용' }]);
    const cons = base.cons.map(x => Object.assign({}, x, { s: sc, rs: x.ty === 'R' ? sc : '' })).concat([{ s: sc, t: 'ISSUE_D', k: 'ISSUE_D_PK', ty: 'P', c: 'ISSUE_ID', pos: 1 }]);
    const f = (name, head, rows) => { const text = [line(head)].concat(rows).join('\r\n') + '\r\n'; return { name, size: text.length, text }; };
    return [
      f('tables.csv', FMT.tables.cols, tables.map(x => line([x.s, x.t, x.ty, x.cm, x.rows, x.an, x.pt]))),
      f('columns.csv', FMT.columns.cols, columns.map(x => line([x.s, x.t, x.i, x.c, x.dt, x.len, x.cu, x.p, x.sc, x.nl, x.df, x.cm]))),
      f('constraints.csv', FMT.cons.cols, cons.map(x => line([x.s, x.t, x.k, x.ty, x.c, x.pos, x.rs, x.rt, x.rc, x.dr])))
    ];
  };
})();
