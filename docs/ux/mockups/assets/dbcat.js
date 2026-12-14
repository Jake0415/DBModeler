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
  /* C2 시드 조정 (05-c2-contract §8): 실제 RQMS 모델(rq · risk)과 거의 같게 — 다름 · 모델에만 · DB에만 · 제외가 모두 보이게 */
  const BASE = () => ({
    tables: [T('PRJ_M', 0, '프로젝트', 412), T('RQRM_D', 0, '요구사항', 15890), T('EMP_M', 0, '사원', 640), T('PRJ_MBR_D', 0, '프로젝트 참여자', 3021), T('CD_M', 0, '공통코드', 1288), T('RQRM_D_BAK', 0, '', 15022), T('V_PRJ_SUMM', 'VIEW', '프로젝트 요약 뷰', null)],
    columns: [
      C('PRJ_M', 1, 'PRJ_ID', 'VARCHAR2', 10, 'B', null, null, 'N', '프로젝트ID'), C('PRJ_M', 2, 'PRJ_NM', 'VARCHAR2', 100, 'B', null, null, 'N', '프로젝트명'), C('PRJ_M', 3, 'ORDR_OFC_NM', 'VARCHAR2', 100, 'B', null, null, 'Y', '발주기관명'), C('PRJ_M', 4, 'PRJ_ENDDD', 'CHAR', 8, 'B', null, null, 'Y', '프로젝트종료일'), C('PRJ_M', 5, 'WINCON_AMT', 'NUMBER', null, '', 12, 0, 'Y', '수주금액'), C('PRJ_M', 6, 'REG_DT', 'DATE', null, '', null, null, 'Y', '등록일시'), C('PRJ_M', 7, 'REGR_ID', 'VARCHAR2', 20, 'B', null, null, 'Y', '등록자ID'),
      C('RQRM_D', 1, 'DEMND_MATER_ID', 'VARCHAR2', 10, 'B', null, null, 'N', '요구사항ID'), C('RQRM_D', 2, 'DEMND_MATER_NM', 'VARCHAR2', 200, 'B', null, null, 'N', '요구사항명'), C('RQRM_D', 3, 'DEMND_MATER_CN', 'CLOB', null, '', null, null, 'Y', '요구사항내용'), C('RQRM_D', 4, 'PRJ_ID', 'VARCHAR2', 10, 'B', null, null, 'Y', '프로젝트ID'), C('RQRM_D', 5, 'REG_DT', 'DATE', null, '', null, null, 'Y', ''),
      C('EMP_M', 1, 'EMP_NO', 'NUMBER', null, '', 6, 0, 'N', '사원번호'), C('EMP_M', 2, 'EMP_NM', 'VARCHAR2', 100, 'B', null, null, 'N', '사원명'), C('EMP_M', 3, 'MBTL_NO', 'VARCHAR2', 20, 'B', null, null, 'Y', '휴대전화번호'), C('EMP_M', 4, 'DEPT_CD', 'VARCHAR2', 10, 'B', null, null, 'Y', '부서코드'),
      C('PRJ_MBR_D', 1, 'PRJ_ID', 'VARCHAR2', 10, 'B', null, null, 'N', '프로젝트ID'), C('PRJ_MBR_D', 2, 'TMBR_EMP_NO', 'NUMBER', null, '', 6, 0, 'N', '팀원사원번호'), C('PRJ_MBR_D', 3, 'INPT_BEGIN_YMD', 'CHAR', 8, 'B', null, null, 'Y', '투입시작일자'), C('PRJ_MBR_D', 4, 'ROLE_SE_CD', 'CHAR', 1, 'B', null, null, 'Y', '역할구분코드'),
      C('CD_M', 1, 'CD_GRP', 'VARCHAR2', 20, 'B', null, null, 'N', '코드그룹'), C('CD_M', 2, 'CD', 'VARCHAR2', 20, 'B', null, null, 'N', '코드'), C('CD_M', 3, 'CD_NM', 'VARCHAR2', 100, 'B', null, null, 'N', '코드명'),
      C('RQRM_D_BAK', 1, 'DEMND_MATER_ID', 'VARCHAR2', 10, 'B', null, null, 'Y', ''), C('RQRM_D_BAK', 2, 'DEMND_MATER_NM', 'VARCHAR2', 200, 'B', null, null, 'Y', ''),
      C('V_PRJ_SUMM', 1, 'PRJ_ID', 'VARCHAR2', 10, 'B', null, null, 'N', ''), C('V_PRJ_SUMM', 2, 'RQRM_CNT', 'NUMBER', null, '', null, null, 'Y', '')
    ],
    cons: [K('PRJ_M', 'PRJ_M_PK', 'P', 'PRJ_ID'), K('RQRM_D', 'RQRM_D_PK', 'P', 'DEMND_MATER_ID'), K('RQRM_D', 'RQRM_D_PRJ_M_FK', 'R', 'PRJ_ID', 1, 'PRJ_M', 'PRJ_ID'), K('EMP_M', 'EMP_M_PK', 'P', 'EMP_NO'),
      K('PRJ_MBR_D', 'PRJ_MBR_D_PK', 'P', 'PRJ_ID', 1), K('PRJ_MBR_D', 'PRJ_MBR_D_PK', 'P', 'TMBR_EMP_NO', 2), K('PRJ_MBR_D', 'PRJ_MBR_D_PRJ_M_FK', 'R', 'PRJ_ID', 1, 'PRJ_M', 'PRJ_ID'), K('PRJ_MBR_D', 'PRJ_MBR_D_EMP_M_FK', 'R', 'TMBR_EMP_NO', 1, 'EMP_M', 'EMP_NO'),
      K('CD_M', 'CD_M_PK', 'P', 'CD_GRP', 1), K('CD_M', 'CD_M_PK', 'P', 'CD', 2)]
  });
  /* C3 보관 시드 (12-c3-contract §4) — 영구 삭제한 ‘구 민원관리’의 마지막 판(DDL 파일로 수집했던 것) */
  const ARCH0 = () => { const s = 'CVPL', t = (n, cm) => ({ s, t: n, ty: 'TABLE', cm, rows: null, an: '', pt: 'N' }), c = (tb, i, n, dt, len, p, nl, cm) => ({ s, t: tb, i, c: n, dt, len: len == null ? null : len, cu: len == null ? '' : 'B', p: p == null ? null : p, sc: p == null ? null : 0, nl, df: '', cm });
    const d = { tables: [t('CVPL_RCPT_M', '민원접수'), t('CVPL_PRCS_D', '민원처리내역')],
      columns: [c('CVPL_RCPT_M', 1, 'RCPT_NO', 'VARCHAR2', 20, null, 'N', '접수번호'), c('CVPL_RCPT_M', 2, 'RCPT_YMD', 'CHAR', 8, null, 'N', '접수일자'), c('CVPL_RCPT_M', 3, 'CVPL_TTL', 'VARCHAR2', 300, null, 'N', '민원제목'),
        c('CVPL_PRCS_D', 1, 'RCPT_NO', 'VARCHAR2', 20, null, 'N', '접수번호'), c('CVPL_PRCS_D', 2, 'PRCS_SN', 'NUMBER', null, 5, 'N', '처리순번'), c('CVPL_PRCS_D', 3, 'PRCS_CN', 'VARCHAR2', 4000, null, 'Y', '처리내용')],
      cons: [{ s, t: 'CVPL_RCPT_M', k: 'CVPL_RCPT_M_PK', ty: 'P', c: 'RCPT_NO', pos: 1, rs: '', rt: '', rc: '', dr: '' }, { s, t: 'CVPL_PRCS_D', k: 'CVPL_PRCS_D_PK', ty: 'P', c: 'RCPT_NO', pos: 1, rs: '', rt: '', rc: '', dr: '' }, { s, t: 'CVPL_PRCS_D', k: 'CVPL_PRCS_D_PK', ty: 'P', c: 'PRCS_SN', pos: 2, rs: '', rt: '', rc: '', dr: '' },
        { s, t: 'CVPL_PRCS_D', k: 'CVPL_PRCS_D_FK1', ty: 'R', c: 'RCPT_NO', pos: 1, rs: s, rt: 'CVPL_RCPT_M', rc: 'RCPT_NO', dr: 'NO ACTION' }] };
    return { id: 'CAT-LEGACY-OP-1', src: 'SRC-LEGACY-OP', seq: 1, at: '2026-05-20 14:05', by: 'lee', method: 'ddl', fmt: 'ddl', files: [{ name: 'cvpl_schema.sql', size: 2140, hash: '6b0d…e3a1' }], counts: counts(d), warns: ['DDL에는 행 수 · 통계가 없습니다(행 수 칸은 비어 있음) — cvpl_schema.sql'], data: d }; };
  const counts = d => ({ t: d.tables.length, c: d.columns.length, k: new Set(d.cons.map(x => x.s + '.' + x.t + '.' + x.k)).size });
  const seedSnaps = () => {
    const a = BASE(), b = BASE();
    // 11/17 판: 산출물 테이블 추가 · 수주금액 NUMBER(12) → NUMBER(15) · 백업 테이블 그대로
    b.tables.push(T('DLVRBL_M', 0, '산출물', 88)); b.columns.push(C('DLVRBL_M', 1, 'DLVRBL_ID', 'VARCHAR2', 10, 'B', null, null, 'N', '산출물ID'), C('DLVRBL_M', 2, 'DLVRBL_NM', 'VARCHAR2', 100, 'B', null, null, 'N', '산출물명'), C('DLVRBL_M', 3, 'DEMND_MATER_ID', 'VARCHAR2', 10, 'B', null, null, 'Y', '요구사항ID'));
    b.cons.push(K('DLVRBL_M', 'DLVRBL_M_PK', 'P', 'DLVRBL_ID'), K('DLVRBL_M', 'DLVRBL_M_RQRM_D_FK', 'R', 'DEMND_MATER_ID', 1, 'RQRM_D', 'DEMND_MATER_ID'));
    b.columns.find(x => x.t === 'PRJ_M' && x.c === 'WINCON_AMT').p = 15;
    b.tables.forEach(x => { x.an = '2026-11-16'; });
    const w = ['PK 없는 테이블 1건 — RQRM_D_BAK', '코멘트 없는 테이블 1건 — RQRM_D_BAK'];
    return [
      { id: 'CAT-RQMS-OP-2', src: 'SRC-RQMS-OP', seq: 2, at: '2026-11-17 10:12', by: 'kim', method: 'file', fmt: 'v1', files: [{ name: 'rqms_tables_1117.csv', size: 1180, hash: '9c1e…a40b' }, { name: 'rqms_columns_1117.csv', size: 4210, hash: '51d2…77e0' }, { name: 'rqms_constraints_1117.csv', size: 1630, hash: 'e08a…19cc' }], counts: counts(b), warns: w, data: b },
      { id: 'CAT-RQMS-OP-1', src: 'SRC-RQMS-OP', seq: 1, at: '2026-11-05 16:40', by: 'lee', method: 'file', fmt: 'v1', files: [{ name: 'rqms_tables.csv', size: 1050, hash: '3f70…c2d1' }, { name: 'rqms_columns.csv', size: 3820, hash: 'a91b…0e5f' }, { name: 'rqms_constraints.csv', size: 1420, hash: '77c3…b812' }], counts: counts(a), warns: w, data: a },
      ARCH0()
    ];
  };
  const SRC0 = [
    { id: 'SRC-RQMS-OP', sys: 'RQMS', env: '운영', dbms: 'Oracle', schemas: ['RQMS'], st: '사용', by: 'lee', at: '2026-11-05' },
    { id: 'SRC-ERP-OP', sys: 'ERP', env: '운영', dbms: 'Oracle', schemas: ['ERP'], st: '사용', by: 'lee', at: '2026-11-05' },
    /* C3 (12-c3-contract §4 · CAT-9): 영구 삭제한 시스템 ‘구 민원관리(LEGACY)’의 원천 — 시스템 목록에 없고 보관만. arch = 영구 삭제 때 남긴 시스템 이름 · 날짜 */
    { id: 'SRC-LEGACY-OP', sys: 'LEGACY', env: '운영', dbms: 'Oracle', schemas: ['CVPL'], st: '중지', by: 'lee', at: '2025-03-04', arch: { name: '구 민원관리', at: '2026-06-30' } }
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
    const snap = { id: `CAT-${fresh.id.replace(/^SRC-/, '')}-${seq}`, src: fresh.id, seq, at: `${now} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, by: (window.ME || {}).id, method: parsed.method === 'ddl' ? 'ddl' : 'file', fmt: parsed.method === 'ddl' ? 'ddl' : 'v1',   // C3: DDL 파일 판도 같은 저장
      files: files.map(f => ({ name: f.name, size: f.size, hash: hashOf(f.text) })), counts: parsed.counts, warns: parsed.warns.map(dbcatWarnText), data: parsed.data };
    const prev = mine.sort((a, b) => b.seq - a.seq)[0] || null;
    const before = localStorage.getItem(K_SNAP);
    if (!S(K_SNAP, [snap].concat(all))) return { ok: false, why: '저장하지 못했습니다(저장 공간이 부족할 수 있음)' };
    if (window.pushAudit && !pushAudit({ act: 'DB 카탈로그 판 저장', target: snap.id, why: `${fresh.id}${snap.method === 'ddl' ? ' · DDL 파일' : ''} · 테이블 ${snap.counts.t} · 컬럼 ${snap.counts.c} · 제약 ${snap.counts.k} · 파일 ${snap.files.map(f => f.name).join(', ')}`, kind: '업무', sys: fresh.sys })) {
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

  /* ================= C2 — 모델 비교 · DB 기준 표준 준수 (05-c2-contract) =================
     1회차 (review-c2 C2X-01 ~ 13 · C2U-01 · 02): 작업본은 열람 제한을 따름(areaView) · DB 객체는 스키마까지 · 뷰 제외는 모델과 짝이어도 ·
     타입 인수 보존 · 도메인 매핑 없음은 표준 아님 · CSV 수식 무력화 · ALTER 식별자 인용 · 스키마 · 원래 타입 · LOB 실행문 없음 · 신규 테이블은 모델 전체 컬럼 ·
     원천 · 판 고르기 하나로(dbcatPickSrc) */
  const DEF_EX = { tables: ['*_BAK', '*_TMP', 'TMP_*', '*_YYYYMMDD'], cols: ['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID'], views: true };
  window.DBCAT_EX0 = DEF_EX;
  window.dbcatExRules = src => { const e = (src && src.ex) || {}; return { tables: Array.isArray(e.tables) ? e.tables.slice() : DEF_EX.tables.slice(), cols: Array.isArray(e.cols) ? e.cols.slice() : DEF_EX.cols.slice(), views: typeof e.views === 'boolean' ? e.views : DEF_EX.views }; };
  window.dbcatExIsDefault = ex => ex.tables.join('|') === DEF_EX.tables.join('|') && ex.cols.join('|') === DEF_EX.cols.join('|') && ex.views === DEF_EX.views;
  const patRe = p => new RegExp('^' + String(p).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/YYYYMMDD/gi, '\\d{8}').replace(/\*/g, '.*') + '$', 'i');
  const exMatcher = ex => { const tr = ex.tables.map(p => [p, patRe(p)]), cs = new Set(ex.cols.map(x => String(x).toUpperCase()));
    return { table: t => { const h = tr.find(([, r]) => r.test(t)); return h ? `테이블 패턴 ${h[0]}` : ''; }, col: c => cs.has(String(c).toUpperCase()) ? '시스템 컬럼' : '' }; };

  /* 비교 제외 규칙 — 검사만(저장 전에 화면이 먼저 부른다, C2X-11) */
  const exClean = ex => { const clean = a => [...new Set((a || []).map(x => String(x).trim().toUpperCase()).filter(Boolean))]; return { tables: clean(ex.tables), cols: clean(ex.cols), views: !!ex.views }; };
  window.dbcatExCheck = ex => { const e = exClean(ex);
    const badT = e.tables.filter(x => !/^[A-Z0-9_$#*]{1,128}$/.test(x)); if (badT.length) return { ok: false, why: `테이블 패턴은 영문 · 숫자 · _ $ # 와 * 만 씁니다 — ${badT.join(', ')}` };
    const badC = e.cols.filter(x => !/^[A-Z0-9_$#]{1,128}$/.test(x)); if (badC.length) return { ok: false, why: `시스템 컬럼은 이름을 그대로 씁니다(영문 · 숫자 · _ $ #) — ${badC.join(', ')}` };
    return { ok: true, ex: e }; };
  /* 비교 제외 규칙 저장 (§4) — Admin. 권한 · 시스템 상태 재확인, 감사 실패면 되돌림 */
  window.dbcatSourceExSave = (srcId, ex) => {
    if (window.liveCan && !liveCan('dbcat.source')) return { ok: false, why: LIVE_NO };
    const L = allSrc(), old = L.find(x => x.id === srcId); if (!old) return { ok: false, why: '원천을 찾지 못했습니다 — 화면을 새로 고치세요' };
    const off = dbcatSysOff(old.sys); if (off) return { ok: false, why: off };
    const chk = dbcatExCheck(ex); if (!chk.ok) return chk;
    const prev = dbcatExRules(old), rec = Object.assign({}, old, { ex: chk.ex });
    const before = J(K_SRC, null); if (!S(K_SRC, L.map(x => x.id === srcId ? rec : x))) return { ok: false, why: '저장하지 못했습니다(저장 공간)' };
    const txt = e => `테이블 ${e.tables.join(', ') || '없음'} · 컬럼 ${e.cols.join(', ') || '없음'} · 뷰 ${e.views ? '제외' : '포함'}`;
    if (window.pushAudit && !pushAudit({ act: 'DB 카탈로그 비교 제외 규칙 변경', target: srcId, why: `${txt(prev)} → ${txt(rec.ex)}`, kind: '관리', sys: old.sys })) { if (before == null) localStorage.removeItem(K_SRC); else S(K_SRC, before); return { ok: false, why: '감사 기록에 실패해 저장을 되돌렸습니다' }; }
    return { ok: true, src: rec };
  };

  /* 타입 (§3) — 비교 정규형과 원래 글을 따로 둔다(C2X-08). 인수는 타입마다 보존(C2X-04) */
  const ALIAS = { 'CHARACTER VARYING': 'VARCHAR', CHARACTER: 'CHAR', 'TIMESTAMP WITHOUT TIME ZONE': 'TIMESTAMP', NUMERIC: 'NUMBER', DECIMAL: 'NUMBER', INTEGER: 'INT', 'DOUBLE PRECISION': 'DOUBLE' };
  const normDt = dt => { const x = String(dt || '').trim().toUpperCase().replace(/\s+/g, ' '); return ALIAS[x] || x; };
  const isNumT = dt => /^(NUMBER|FLOAT|DOUBLE|REAL)$/.test(dt), isCharT = dt => /CHAR|BINARY|RAW|BIT/.test(dt);
  const parseType = s => { const m = /^\s*([A-Za-z][A-Za-z0-9 ]*?)\s*(?:\(\s*(\d+|\*)\s*(?:,\s*(-?\d+)\s*)?(?:BYTE|CHAR)?\s*\))?(\s+[A-Za-z][A-Za-z ]*)?\s*$/.exec(String(s || ''));
    if (!m) return { dt: normDt(s), len: null, sc: null };
    const tail = (m[4] || '').trim();   // TIMESTAMP(6) WITH TIME ZONE 같은 꼬리
    return { dt: normDt(m[1] + (tail ? ' ' + tail : '')), len: m[2] && m[2] !== '*' ? +m[2] : null, sc: m[3] != null ? +m[3] : null }; };
  /* 비교용 모양 { dt, len, sc } — 숫자 = 정밀도 · 소수점(정밀도가 있으면 소수점 없음 = 0), 그 밖 = 인수 그대로 */
  const shape = (dt, len, sc) => { dt = normDt(dt); const L = len == null ? null : +len, C = sc == null ? null : +sc;
    if (isNumT(dt)) return { dt, len: L, sc: L == null && C == null ? null : (C || 0) }; return { dt, len: L, sc: isCharT(dt) ? null : C }; };
  const shapeText = x => x.len == null ? x.dt : `${x.dt}(${x.len}${x.sc ? ',' + x.sc : ''})`;
  /* 판 컬럼 — DATA_TYPE에 인수가 들어 있으면(TIMESTAMP(6)) 그것을, 아니면 숫자 = 정밀도 · 소수점, 문자 = 길이. 날짜 등의 DATA_LENGTH(내부 바이트)는 쓰지 않는다 */
  const dbShape = c => { const pt = parseType(c.dt); if (pt.len != null || /\(/.test(String(c.dt || ''))) return shape(pt.dt, pt.len, pt.sc);
    return isNumT(pt.dt) ? shape(pt.dt, c.p, c.sc) : isCharT(pt.dt) ? shape(pt.dt, c.len, null) : shape(pt.dt, null, null); };

  /* 원천 · 판 고르기 — 시스템 홈 · ddl.html · 산출물 · 카탈로그 기본값이 같은 규칙(C2X-12): 판이 있는 운영 사용 → 판이 있는 사용 → 판이 있는 것 → 사용 → 첫 원천 */
  window.dbcatPickSrc = sys => { const L = dbcatSources(sys), has = x => dbcatSnaps(x.id).length > 0;
    return L.find(x => x.env === '운영' && x.st === '사용' && has(x)) || L.find(x => x.st === '사용' && has(x)) || L.find(has) || L.find(x => x.st === '사용') || L[0] || null; };

  /* 모델 테이블 (§3) — 사용 중인 업무 영역 · 확정본(기본) 또는 작업본. 작업본은 열람 제한을 따른다(areaView — 결재 중 열람 제한이면 확정본으로, C2X-01) */
  const modelTables = (sys, basis) => {
    const all = window.getAllModels ? getAllModels() : {}, ids = Object.keys(all).filter(id => all[id] && (all[id].system || 'RQMS') === sys && !all[id].off);
    const out = new Map(), dup = [], noConf = [], used = [], del = x => window.isDel && isDel(x);
    ids.forEach(id => { const m = all[id]; let doc = null, ver, label;
      if (basis === 'work') { const v = window.areaView ? areaView(id) : null; doc = v ? v.model : (window.modelOf ? modelOf(id, m.ver) : null); ver = v ? v.ver : m.ver; label = v && v.label ? v.label + (v.hidden ? ' — 결재 중 사본은 열람 제한이라 확정본으로 비교' : '') : `v${ver} ${v && v.hidden ? '확정본' : '작업본'}`; }   // C2X-01: 대체 사유
      else { doc = window.confirmedCopy ? confirmedCopy(id) : null; ver = m.base; label = `v${m.base} 확정본`; if (!doc) { noConf.push(m.name || id); return; } }
      if (!doc) return; used.push({ area: id, name: m.name || id, ver, label });
      (doc.E || []).forEach(e => { if (!e || del(e) || e.ref || e.refArea) return; const p = String(e.p || '').trim(); if (!p || p === '—') return; const key = p.toUpperCase();
        if (out.has(key)) { dup.push({ t: p, keep: out.get(key).areaName, skip: m.name || id }); return; }
        const cols = (e.a || []).filter(a => a && !del(a) && a.p && String(a.p).trim() !== '—').map(a => { const raw = window.typeStr ? typeStr(a) : a.t, ty = parseType(raw); return Object.assign({ c: String(a.p).trim(), n: a.n || '', raw: String(raw || '').trim(), nl: a.pk || a.nn ? 'N' : 'Y', pk: !!a.pk, fk: !!a.fk }, shape(ty.dt, ty.len, ty.sc)); });
        out.set(key, { area: id, areaName: m.name || id, ver, t: p, n: e.n || '', cols }); }); });
    return { tables: out, dup, noConf, used };
  };
  const colText = x => !x ? '' : `${x.raw || shapeText(x)}${x.nl === 'N' ? ' NOT NULL' : ''}${x.pk ? ' PK' : ''}${x.fk ? ' FK' : ''}`;

  /* 모델-DB 비교 (§3) — opt = { basis: 'conf' | 'work' } */
  window.dbcatMatch = (snap, sys, opt) => {
    opt = opt || {}; const src = allSrc().find(x => x.id === snap.src) || {}, ex = dbcatExRules(src), X = exMatcher(ex);
    const M = modelTables(sys, opt.basis === 'work' ? 'work' : 'conf'), D = snap.data, schOrder = (src.schemas || []).map(String);
    /* DB 객체는 스키마까지(C2X-02). 모델(스키마 없음)과 짝지을 때 같은 이름이 여러 스키마에 있으면 원천 스키마 순서의 첫 스키마와 짝짓고 나머지는 DB에만 */
    const tk = (s, t) => s + SEP + t, ck = (s, t, c) => s + SEP + t + SEP + String(c).toUpperCase();
    const pkS = new Set(), fkS = new Set(); D.cons.forEach(k => { if (k.ty === 'P') pkS.add(ck(k.s, k.t, k.c)); if (k.ty === 'R') fkS.add(ck(k.s, k.t, k.c)); });
    const dbCols = new Map(); D.columns.forEach(c => { const k = tk(c.s, c.t); if (!dbCols.has(k)) dbCols.set(k, []); dbCols.get(k).push(Object.assign({ c: c.c, cm: c.cm || '', raw: dbcatTypeText(c), nl: c.nl === 'N' ? 'N' : 'Y', pk: pkS.has(ck(c.s, c.t, c.c)), fk: fkS.has(ck(c.s, c.t, c.c)) }, dbShape(c))); });
    const byName = new Map(); D.tables.forEach(t => { const n = t.t.toUpperCase(); if (!byName.has(n)) byName.set(n, []); byName.get(n).push(t); });
    const rank = s => { const i = schOrder.indexOf(s); return i < 0 ? 999 : i; }, dbDup = [];
    const pairs = [];   // { mt, dt, multi }
    const names = [...new Set([...M.tables.keys(), ...byName.keys()])].sort();
    names.forEach(n => { const mt = M.tables.get(n), L = (byName.get(n) || []).slice().sort((a, b) => rank(a.s) - rank(b.s) || (a.s < b.s ? -1 : a.s > b.s ? 1 : 0) || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));   // C2 2회차: 같은 스키마의 T · t도 고정 순서
      if (L.length > 1) dbDup.push(`${n} — ${L.map(t => t.s).join(' · ')}`);
      if (mt) { pairs.push({ mt, dt: L[0] || null, multi: L.length > 1 }); L.slice(1).forEach(dt => pairs.push({ mt: null, dt, multi: true })); }
      else L.forEach(dt => pairs.push({ mt: null, dt, multi: L.length > 1 })); });
    const rows = [], tables = [], counts = { same: 0, diff: 0, model: 0, db: 0, ex: 0 }, exT = [], views = []; let exCols = 0;
    pairs.forEach(({ mt, dt, multi }) => { const name = mt ? mt.t : (multi ? `${dt.s}.${dt.t}` : dt.t), area = mt ? mt.area : null, areaName = mt ? mt.areaName : '영역 미배정';
      const tWhy = X.table(mt ? mt.t : dt.t) || (ex.views && dt && dt.ty !== 'TABLE' ? (dt.ty === 'VIEW' ? '뷰' : '구체화 뷰') : '');   // C2X-03: 모델과 짝이어도 뷰는 제외
      const side = mt && dt ? 'both' : mt ? 'model' : 'db', tr = { area, areaName, t: name, s: dt ? dt.s : (schOrder[0] || ''), dbt: dt ? dt.t : (mt ? mt.t : name), side, same: 0, total: 0, ex: tWhy, mcols: mt ? mt.cols : [] };
      const mc = new Map(((mt && mt.cols) || []).map(x => [x.c.toUpperCase(), x])), dc = new Map(((dt && dbCols.get(tk(dt.s, dt.t))) || []).map(x => [x.c.toUpperCase(), x]));
      [...new Set([...mc.keys(), ...dc.keys()])].forEach(c => { const m = mc.get(c), d = dc.get(c), col = m ? m.c : d.c, why = tWhy || X.col(col);
        const r = { area, areaName, t: name, s: tr.s, c: col, m: m || null, d: d || null, mt: colText(m), dt: colText(d), items: [], kind: '' };
        if (why) { r.kind = 'ex'; r.why = why; counts.ex++; exCols++; rows.push(r); return; }
        if (!m) r.kind = 'db'; else if (!d) r.kind = 'model';
        else { if (m.dt !== d.dt) r.items.push('타입'); else { if (m.len !== d.len) r.items.push(isNumT(m.dt) ? '정밀도' : '길이'); if (m.sc !== d.sc) r.items.push('소수점'); }
          if (m.nl !== d.nl) r.items.push('NULL'); if (m.pk !== d.pk) r.items.push('PK'); if (m.fk !== d.fk) r.items.push('FK'); r.kind = r.items.length ? 'diff' : 'same'; }
        counts[r.kind]++; tr.total++; if (r.kind === 'same') tr.same++; rows.push(r); });
      if (tWhy) { if (/뷰/.test(tWhy)) views.push(name); else exT.push(`${name}(${tWhy})`); }
      tr.rate = tr.total ? +(tr.same / tr.total * 100).toFixed(1) : null; tables.push(tr); });
    const areaMap = new Map(); M.used.forEach(u => areaMap.set(u.area, { area: u.area, name: u.name, ver: u.ver, label: u.label, tables: 0, same: 0, total: 0 }));
    const un = { area: null, name: '영역 미배정', tables: 0, same: 0, total: 0 };
    tables.forEach(t => { if (t.ex) return; const a = t.area ? areaMap.get(t.area) : un; if (!a) return; a.tables++; a.same += t.same; a.total += t.total; });
    const areas = [...areaMap.values(), ...(un.tables ? [un] : [])].map(a => Object.assign(a, { rate: a.total ? +(a.same / a.total * 100).toFixed(1) : null }));
    const same = counts.same, total = counts.same + counts.diff + counts.model + counts.db;
    return { rows, tables, areas, sys: { same, total, rate: total ? +(same / total * 100).toFixed(1) : null }, counts, ex: { tables: exT, cols: exCols, views, rules: ex, isDefault: dbcatExIsDefault(ex) }, noConf: M.noConf, dup: M.dup, dbDup, basis: opt.basis === 'work' ? 'work' : 'conf', used: M.used, snap: snap.id, src: src.id, dbms: src.dbms || 'Oracle' };
  };

  /* ALTER 초안 (§5) — 모델 기준. 식별자 인용 · 스키마 붙임(C2X-07), 모델 타입 글 그대로(C2X-08), 바꿀 수 없는 변환은 주석만(C2X-09), 신규 테이블은 모델 전체 컬럼(C2X-10) */
  const oneLine = v => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ');
  window.dbcatAlter = (res, dbms) => {
    const d = dbms || res.dbms || 'Oracle', ora = d === 'Oracle' || d === 'Tibero', now = (window.isoToday ? isoToday() : '');
    const plain = ora ? /^[A-Z][A-Z0-9_$#]{0,127}$/ : /^$/;   // C2 3회차 (C2V-03): PostgreSQL · MySQL은 늘 인용(판의 원래 철자 그대로 — 예약어 걱정 없음)   // C2 2회차: MySQL은 늘 백틱(예약어 목록 차이 C2X-07)
    const rsv = s => { if (!ora) return false; try { return !!(window.isReserved && isReserved(s.toUpperCase())); } catch (e) { return false; } };
    const q = x => { const s = String(x); return plain.test(s) && !rsv(s) ? s : d === 'MySQL' ? '`' + s.replace(/`/g, '``') + '`' : '"' + s.replace(/"/g, '""') + '"'; };
    const tn = t => (t.s ? q(t.s) + '.' : '') + q(t.dbt);   // C2 2회차 (C2V-01): 판의 원래 이름 그대로 — 자르거나 바꾸지 않음
    const ty = m => m.raw || shapeText(m), nn = m => m.nl === 'N' ? ' NOT NULL' : '';
    const L = [`-- NeoDB DB 카탈로그 ALTER 초안 — 모델 기준으로 DB를 맞추는 글 (실행 전 DBA 검토 필수)`, `-- 원천 ${oneLine(res.src)} · 판 ${oneLine(res.snap)} · 기준 모델 ${oneLine(res.used.map(u => `${u.name} ${u.label || 'v' + u.ver}`).join(', '))} · ${now}`, `-- DBMS ${d}${ora ? '' : ' — 모델 타입 글을 그대로 썼습니다. 이 DBMS의 타입인지 확인하세요'}`, `-- 지우는 문장(DROP)과 바로 바꿀 수 없는 변환은 만들지 않고 주석으로만 남깁니다.`, ''];
    const C = s => L.push('-- ' + oneLine(s));
    const byT = new Map(); res.rows.forEach(r => { if (r.kind === 'ex' || r.kind === 'same') return; const k = r.t; if (!byT.has(k)) byT.set(k, []); byT.get(k).push(r); });
    res.tables.filter(t => !t.ex && (byT.has(t.t) || t.side === 'model')).forEach(t => { const R = byT.get(t.t) || [], T = tn(t);   // C2 2회차 (C2X-10): 컬럼이 모두 제외여도 신규 테이블은 만든다
      if (t.side === 'model') { const cols = t.mcols, pk = cols.filter(c => c.pk).map(c => q(c.c));
        C(`모델에만 있는 테이블 (${t.areaName}) — 제외 규칙과 상관없이 모델의 모든 컬럼`);
        L.push(`CREATE TABLE ${T} (`, cols.map((c, i) => `  ${q(c.c)} ${ty(c)}${nn(c)}${i < cols.length - 1 || pk.length ? ',' : ''}`).join('\n') + (pk.length ? `\n  CONSTRAINT ${q(String(t.t).split('.').pop() + '_PK')} PRIMARY KEY (${pk.join(', ')})` : ''), ');', ''); return; }
      if (t.side === 'db') { C(`검토: DB에만 있는 테이블 ${t.t}(영역 미배정) — 모델로 가져오거나 쓰지 않으면 DROP을 검토`); C(`DROP TABLE ${T};`); L.push(''); return; }
      C(`${t.t} (${t.areaName})`);
      R.forEach(r => { const m = r.m, dd = r.d, c = q(dd ? dd.c : m.c);   // C2V-01: 기존 컬럼은 판의 이름
        if (r.kind === 'model') { L.push(ora ? `ALTER TABLE ${T} ADD (${c} ${ty(m)}${nn(m)});` : `ALTER TABLE ${T} ADD COLUMN ${c} ${ty(m)}${nn(m)};`); return; }
        if (r.kind === 'db') { C(`검토: DB에만 있는 컬럼 ${r.c} — ALTER TABLE ${T} DROP COLUMN ${c};`); return; }
        const tyCh = r.items.some(x => /타입|길이|정밀도|소수점/.test(x)), nlCh = r.items.includes('NULL');
        const isL = x => /LOB$|^LONG/.test(x), lob = ora && tyCh && isL(dd.dt) !== isL(m.dt);   // C2 2회차: Oracle · Tibero만, 양쪽 방향(PostgreSQL TEXT ↔ VARCHAR는 바로 바뀜 — C2V-02)
        if (lob) C(`주의: ${r.c} ${dd.raw} → ${ty(m)} — LOB · LONG과 다른 타입 사이는 MODIFY로 바꿀 수 없습니다. 새 컬럼을 만들어 옮긴 뒤 바꾸세요(실행문을 만들지 않음)`);
        else {
          if (tyCh && m.dt !== dd.dt) C(`주의: ${r.c} 타입을 ${dd.raw} → ${ty(m)}로 바꿈 — 기존 데이터가 바뀌는지 먼저 확인하세요`);
          else if (tyCh && ((m.len != null && dd.len != null && m.len < dd.len) || (m.sc != null && dd.sc != null && m.sc < dd.sc))) C(`주의: ${r.c} 길이 · 정밀도 · 소수점을 줄임(${dd.raw} → ${ty(m)}) — 기존 데이터가 들어가는지 먼저 확인하세요`);
          if (tyCh || nlCh) { if (ora) L.push(`ALTER TABLE ${T} MODIFY (${c}${tyCh ? ' ' + ty(m) : ''}${nlCh ? (m.nl === 'N' ? ' NOT NULL' : ' NULL') : ''});`);
            else if (d === 'PostgreSQL') { if (tyCh) L.push(`ALTER TABLE ${T} ALTER COLUMN ${c} TYPE ${ty(m)};`); if (nlCh) L.push(`ALTER TABLE ${T} ALTER COLUMN ${c} ${m.nl === 'N' ? 'SET' : 'DROP'} NOT NULL;`); }
            else L.push(`ALTER TABLE ${T} MODIFY COLUMN ${c} ${ty(m)}${nn(m)};`); } }
        r.items.filter(x => x === 'PK' || x === 'FK').forEach(x => C(`검토: ${r.c}의 ${x}가 모델(${m[x.toLowerCase()] ? '있음' : '없음'})과 DB(${dd[x.toLowerCase()] ? '있음' : '없음'})에서 다름 — 제약을 손으로 맞추세요`)); });
      L.push(''); });
    if (byT.size === 0) C('모델과 DB가 같습니다(제외 빼고). 바꿀 것이 없습니다.');
    return L.join('\n') + '\n';
  };

  /* DB 기준 표준 준수 (§6) */
  const dictIdx = () => { const D = (window.getDict ? getDict() : []).filter(x => x && x.ver > 0 && x.st === '사용'), terms = new Map(), words = new Set();
    D.filter(x => x.k === 'term').sort((a, b) => (a.src === '기관' ? 0 : 1) - (b.src === '기관' ? 0 : 1)).forEach(x => { const a = String(x.abbr || '').toUpperCase(); if (a && !terms.has(a)) terms.set(a, x); });
    D.forEach(x => { if (x.k === 'word' && x.abbr) words.add(String(x.abbr).toUpperCase()); }); return { terms, words }; };
  window.dbcatConform = (snap, sys) => {
    const src = allSrc().find(x => x.id === snap.src) || {}, ex = dbcatExRules(src), X = exMatcher(ex), I = dictIdx(), D = snap.data;
    const tty = new Map(D.tables.map(t => [t.s + SEP + t.t, t.ty])), rows = [], counts = { ok: 0, dom: 0, term: 0, word: 0, ex: 0 }, tab = new Map();
    D.columns.forEach(c => { const ty = tty.get(c.s + SEP + c.t) || 'TABLE', C = String(c.c).toUpperCase(), r = { s: c.s, t: c.t, c: c.c, type: dbcatTypeText(c), cm: c.cm || '', st: '' };
      const why = X.table(c.t) || (ex.views && ty !== 'TABLE' ? (ty === 'VIEW' ? '뷰' : '구체화 뷰') : '') || X.col(c.c);
      if (why) { r.st = 'ex'; r.why = why; }
      else { const term = I.terms.get(C);
        if (term) { const ph = window.domPhys ? domPhys(term.dom, sys) : null, want = ph && ph.t ? parseType(ph.t) : null, ws = want ? shape(want.dt, want.len, want.sc) : null, have = dbShape(c);
          r.term = { name: term.name, abbr: term.abbr, src: term.src, dom: term.dom }; r.termType = ws ? shapeText(ws) : '';
          if (!ws) { r.st = 'dom'; r.nomap = true; r.termType = '도메인 타입을 알 수 없음'; }   // C2X-05: 매핑을 못 구하면 표준으로 세지 않는다
          else r.st = ws.dt === have.dt && ws.len === have.len && ws.sc === have.sc ? 'ok' : 'dom';
          r.cmHit = !!r.cm && r.cm.replace(/\s/g, '') === String(term.name).replace(/\s/g, ''); }
        else { const parts = C.split('_').filter(Boolean), miss = parts.filter(p => !I.words.has(p)); r.st = miss.length ? 'word' : 'term'; if (miss.length) r.miss = miss; } }
      counts[r.st]++; rows.push(r);
      if (r.st !== 'ex') { const k = r.s + SEP + r.t; if (!tab.has(k)) tab.set(k, { s: r.s, t: r.t, ok: 0, n: 0 }); const tb = tab.get(k); tb.n++; if (r.st === 'ok') tb.ok++; } });
    const judged = counts.ok + counts.dom + counts.term + counts.word, okC = rows.filter(r => r.st === 'ok' && r.term && r.term.src === '공통').length;
    const pct = (a, b) => b ? +(a / b * 100).toFixed(1) : null;
    return { rows, counts, judged, okCommon: okC, rate: { org: pct(counts.ok, judged), common: pct(okC, judged) }, tables: [...tab.values()].map(t => Object.assign(t, { rate: pct(t.ok, t.n) })), rules: ex, snap: snap.id, src: src.id };
  };

  /* 내려받기 글 — CSV(엑셀용 BOM). 수식으로 읽힐 수 있는 칸(= + - @ 탭 · CR로 시작)은 앞에 ' 를 붙여 글자로 둔다(C2X-06) */
  window.dbcatCsv = (head, rows) => '\uFEFF' + [head].concat(rows).map(r => r.map(v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n') + '\r\n';

  /* 시스템 요약 (§7) — dbcatPickSrc 와 같은 원천의 최신 판 */
  window.dbcatSysSummary = sys => { const src = dbcatPickSrc(sys);
    if (!src) return { src: null }; const snap = dbcatSnaps(src.id)[0]; if (!snap) return { src, snap: null };
    const day = String(snap.at).slice(0, 10), today = window.isoToday ? isoToday() : day, days = Math.round((new Date(today) - new Date(day)) / 86400000);
    let match = null, conf = null; try { match = dbcatMatch(snap, sys, { basis: 'conf' }); } catch (e) {} try { conf = dbcatConform(snap, sys); } catch (e) {}
    return { src, snap, day, days, match, conf }; };

  /* ================= C3 — DDL 파일 수집 · DB에만 있는 테이블 → 업무 영역 · 삭제한 시스템 보관 (12-c3-contract) ================= */
  const hasPerm = id => (window.PERMS || []).some(p => p && p.id === id);
  const canNow = (id, ctx) => typeof window.liveCan === 'function' ? liveCan(id, ctx) : (typeof window.can === 'function' ? can(id, ctx) : false);

  /* DDL 파일 읽기 (§2) — 제품은 T-P5-101 자체 파서(packages/rules)를 공유한다. 목업은 같은 범위(CREATE TABLE · 제약 · COMMENT · CREATE INDEX)의 작은 판.
     결과는 CSV 읽기(dbcatParse)와 같은 모양 → 같은 미리보기 · 판 저장(dbcatSave). 판의 방식 = 'ddl', 형식 = 'ddl' */
  const ddlSplit = text => {   // 주석을 빈칸으로(줄 번호 유지) · 따옴표 안 ; 무시 · 바깥 ; 또는 한 줄의 / 로 문장을 나눈다
    const out = [], s = String(text || ''); let buf = '', line = 1, start = 1, i = 0, q = '', qLine = 0;
    const push = () => { if (buf.trim()) out.push({ n: start + (buf.match(/^\s*/)[0].match(/\n/g) || []).length, t: buf }); buf = ''; start = line; };
    while (i < s.length) { const c = s[i], d = s[i + 1];
      if (q) { buf += c; if (c === '\n') line++; if (c === q) { if (q === "'" && d === "'") { buf += d; i += 2; continue; } q = ''; } i++; continue; }
      if (c === "'" || c === '"' || c === '`') { q = c; qLine = line; buf += c; i++; continue; }
      if (c === '-' && d === '-') { while (i < s.length && s[i] !== '\n') { buf += ' '; i++; } continue; }
      if (c === '/' && d === '*') { const e = s.indexOf('*/', i + 2), end = e < 0 ? s.length : e + 2; for (; i < end; i++) { if (s[i] === '\n') { line++; buf += '\n'; } else buf += ' '; } if (e < 0) return { err: `${qLine || line}행: 닫히지 않은 주석(/* … */)` }; continue; }
      if (c === ';') { push(); i++; continue; }
      if (c === '\n') { line++; buf += c; i++; if (/^[ \t]*\/[ \t]*(\r?\n|$)/.test(s.slice(i))) { push(); const nl = s.indexOf('\n', i); i = nl < 0 ? s.length : nl; } continue; }
      buf += c; i++; }
    if (q) return { err: `${qLine}행: 닫히지 않은 따옴표(${q})` };
    push(); return { stmts: out };
  };
  const ID = '(?:"[^"]+"|`[^`]+`|[A-Za-z_][\\w$#]*)', QN = `(${ID}(?:\\s*\\.\\s*${ID})?)`;
  /* 따옴표('' 이스케이프 포함) 밖 · 괄호 밖의 sep로 나눈다. keep = 빈 칸도 남김(타입 인수 NUMBER(10,) 검사 — 수정 2 TP5201-06) */
  const splitTop = (s, sep, keep) => { const out = []; let dep = 0, q = '', cur = ''; for (let i = 0; i < s.length; i++) { const c = s[i];
      if (q) { cur += c; if (c === q) q = ''; continue; } if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue; }
      if (c === '(') dep++; if (c === ')') dep--; if (c === sep && dep === 0) { out.push(cur); cur = ''; continue; } cur += c; }
    out.push(cur); const t = out.map(x => x.trim()); return keep ? t : t.filter(Boolean); };
  const closeAt = (s, open) => { let dep = 0, q = ''; for (let i = open; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = ''; continue; } if (c === "'" || c === '"' || c === '`') { q = c; continue; } if (c === '(') dep++; if (c === ')') { dep--; if (!dep) return i; } } return -1; };
  /* 문장 전체의 괄호(따옴표 밖) — 닫는 괄호가 먼저 나오거나 남으면 줄 번호(문장 안 상대 줄)와 함께 막는다 (§2-4) */
  const parenBad = s => { let dep = 0, q = '', ln = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '\n') ln++; if (q) { if (c === q) q = ''; continue; } if (c === "'" || c === '"' || c === '`') { q = c; continue; }
      if (c === '(') dep++; else if (c === ')') { dep--; if (dep < 0) return { ln, why: '닫는 괄호 )가 더 많습니다' }; } } return dep > 0 ? { ln: 0, why: `여는 괄호 (가 ${dep}개 닫히지 않았습니다` } : null; };
  const INT = /^[+-]?\d+$/;
  const strLit = v => { const m = /^'((?:[^']|'')*)'$/.exec(String(v || '').trim()); return m ? m[1].replace(/''/g, "'") : null; };
  window.dbcatDdlParse = (files, src) => {
    const blocks = [], W = {}, order = [], dbms = src.dbms, sch0 = (src.schemas || [])[0] || '', schSet = new Set((src.schemas || []).map(x => schKey(dbms, x)));
    const warn = (k, n, samples) => { if (!W[k]) { W[k] = { n: 0, s: [], tot: 0 }; order.push(k); } const w = W[k]; w.n = n == null ? null : (w.n || 0) + n; (samples || []).forEach(x => { w.tot++; if (w.s.length < 5) w.s.push(x); }); };
    const bind = { src: src.id, sch: (src.schemas || []).join('|') }, empty = { tables: [], columns: [], cons: [] };
    const done = data => ({ ok: !blocks.length, blocks, warns: order.map(k => { const w = W[k]; return { k, n: w.n, sample: w.s.join(', ') + (w.tot > 5 ? ` 외 ${w.tot - 5}` : '') }; }), data, counts: counts2(data), kinds: { ddl: files.map(f => f.name).join(', ') }, bind, method: 'ddl' });
    if (!files.length) { blocks.push('파일을 고르세요'); return done(empty); }
    const size = files.reduce((n, f) => n + (f.size || 0), 0);
    if (size > DBCAT_LIMIT.bytes) { blocks.push(`파일 합계가 상한(100MB)을 넘어 읽지 않았습니다 — ${(size / 1048576).toFixed(1)}MB`); return done(empty); }
    /* 이름 (§2-3): 따옴표 이름은 그대로, 따옴표 없는 이름은 DBMS가 접는 대로 — Oracle · Tibero 대문자, PostgreSQL 소문자, MySQL 그대로 */
    const fold = x => { const t = String(x).trim(); if (/^".*"$|^`.*`$/.test(t)) return t.slice(1, -1); return dbms === 'PostgreSQL' ? t.toLowerCase() : dbms === 'MySQL' ? t : t.toUpperCase(); };
    let noSch = 0; const qn = raw => { const p = String(raw).match(new RegExp(ID, 'g')) || []; if (p.length > 1) return { s: fold(p[0]), t: fold(p[1]) }; noSch++; return { s: sch0, t: fold(p[0] || '') }; };
    const T = new Map(), C = [], K = [], CM = [], FKX = [], unk = [], idx = [], chk = [], anon = [];
    const tk = (s, t) => s + SEP + t;
    const addCons = (tb, name, spec, at) => { const ty = /^PRIMARY\s+KEY/i.test(spec) ? 'P' : /^UNIQUE/i.test(spec) ? 'U' : /^FOREIGN\s+KEY/i.test(spec) ? 'R' : /^CHECK/i.test(spec) ? 'C' : '';
      if (!ty) { unk.push(`${at}행 ${spec.slice(0, 24)}`); return; }
      if (ty === 'C') { chk.push(`${tb.t} ${at}행`); return; }   // CHECK — 컬럼을 정할 수 없어 넣지 않음(경고)
      const cols = (/\(([^)]*)\)/.exec(spec) || [])[1]; if (!cols) { blocks.push(`${at}행: ${tb.t}의 제약에 컬럼 목록이 없습니다`); return; }
      const cl = splitTop(cols, ',').map(fold), n = tb.nk[ty] = (tb.nk[ty] || 0) + 1, k = name ? fold(name) : `${tb.t}_${ty === 'P' ? 'PK' : ty === 'U' ? 'UK' + n : 'FK' + n}`; if (!name) anon.push(`${tb.t}.${k}`);
      if (ty === 'R') { const m = new RegExp(`REFERENCES\\s+${QN}\\s*(?:\\(([^)]*)\\))?(?:[\\s\\S]*?ON\\s+DELETE\\s+(CASCADE|SET\\s+NULL|NO\\s+ACTION|RESTRICT))?`, 'i').exec(spec); if (!m) { blocks.push(`${at}행: ${tb.t}의 FK에 REFERENCES가 없습니다`); return; }
        const r = qn(m[1]); FKX.push({ tb, k, cl, r, rc: m[2] ? splitTop(m[2], ',').map(fold) : null, dr: m[3] ? m[3].toUpperCase().replace(/\s+/g, ' ') : 'NO ACTION', at }); return; }
      cl.forEach((c, i) => K.push({ s: tb.s, t: tb.t, k, ty, c, pos: i + 1, rs: '', rt: '', rc: '', dr: '' })); };
    const NUMT = /^(NUMBER|NUMERIC|DECIMAL|DEC)$/i, CHART = /^(VARCHAR2|NVARCHAR2|VARCHAR|NVARCHAR|CHAR|NCHAR|CHARACTER VARYING|CHARACTER|RAW|VARBINARY|BINARY|BIT VARYING|BIT)$/i;
    /* 컬럼 정의 — 타입 인수는 정규식이 아니라 closeAt으로 짝 괄호까지 읽는다: ENUM('a)', 'b')처럼 따옴표 안 괄호 · 쉼표는 건너뜀(수정 2 TP5201-11) */
    const colRe = (() => { const r = new RegExp(`^(${ID})\\s+([A-Za-z][A-Za-z0-9_]*(?:\\s+(?:VARYING|PRECISION|UNSIGNED))?)([\\s\\S]*)$`, 'i');
      return def => { const h = r.exec(def); if (!h) return null; let after = h[3], m3 = null, m4 = null; const lead = /^\s*/.exec(after)[0].length;
        if (after[lead] === '(') { const e = closeAt(after, lead); if (e < 0) return null; m4 = after.slice(lead + 1, e); m3 = `(${m4})`; after = after.slice(e + 1); }
        const tz = /^((?:\s+WITH(?:OUT)?(?:\s+LOCAL)?\s+TIME\s+ZONE)?)([\s\S]*)$/i.exec(after);
        return [h[0], h[1], h[2], m3, m4, tz[1], tz[2]]; }; })();
    const colOf = (tb, def, i, at) => { const m = colRe(def);
      if (!m) { blocks.push(`${at}행: ${tb.t}의 컬럼 정의를 읽을 수 없습니다 — ${def.slice(0, 40)}`); return; }
      const c = fold(m[1]), nm = m[2].toUpperCase().replace(/\s+/g, ' '), args = m[4] != null ? splitTop(m[4], ',', true) : [], tail = (m[5] || '').toUpperCase().replace(/\s+/g, ' ').trim(), rest = m[6] || '';
      if (/^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK)$/i.test(m[2])) { blocks.push(`${at}행: ${tb.t}의 ${m[2]} 정의를 읽을 수 없습니다`); return; }
      if (C.some(x => x.s === tb.s && x.t === tb.t && x.c === c)) { blocks.push(`${at}행: ${tb.t}에 같은 컬럼 ${c}가 두 번 있습니다`); return; }
      const o = { s: tb.s, t: tb.t, i, c, dt: nm + (tail ? ' ' + tail : ''), len: null, cu: '', p: null, sc: null, nl: /NOT\s+NULL/i.test(rest) || /PRIMARY\s+KEY/i.test(rest) ? 'N' : 'Y', df: '', cm: '' };
      const a0 = args[0] != null ? args[0].trim() : null, badT = w => blocks.push(`${at}행: ${tb.t}.${c}의 타입을 읽을 수 없습니다 — ${m[2]}(${m[4]})${w ? ' · ' + w : ''}`);   // §2-4: 타입 인수 검증
      if (m[3] != null && args.length === 1 && !args[0]) { badT('괄호 안이 비었습니다'); return; }
      if (args.some(x => !x)) { badT('빈 인수가 있습니다'); return; }
      if (NUMT.test(nm) && (args.length > 2 || (a0 != null && a0 !== '*' && !INT.test(a0)) || (args[1] != null && !INT.test(args[1].trim())))) { badT('정밀도 · 소수점은 정수여야 합니다'); return; }
      if (CHART.test(nm) && a0 != null && (args.length > 1 || !/^\d+\s*(BYTE|CHAR)?$/i.test(a0))) { badT('길이는 정수(필요하면 BYTE · CHAR)여야 합니다'); return; }
      if (!NUMT.test(nm) && !CHART.test(nm) && args.some(x => !INT.test(x.trim()) && strLit(x) == null)) { badT('인수는 정수나 따옴표 글이어야 합니다'); return; }
      if (NUMT.test(nm)) { o.dt = 'NUMBER'; if (dbms !== 'Oracle' && dbms !== 'Tibero') o.dt = nm === 'DEC' ? 'DECIMAL' : nm; if (a0 && a0 !== '*') o.p = +a0; if (args[1] != null) o.sc = +args[1]; }
      else if (CHART.test(nm)) { const mm = /^(\d+)\s*(BYTE|CHAR)?$/i.exec(a0 || ''); if (mm) { o.len = +mm[1]; o.cu = mm[2] ? (mm[2].toUpperCase() === 'CHAR' ? 'C' : 'B') : (/CHAR/.test(nm) && dbms !== 'PostgreSQL' && dbms !== 'MySQL' ? 'B' : ''); } }
      else if (args.length) o.dt = `${nm}(${args.join(',')})${tail ? ' ' + tail : ''}`;
      const df = /DEFAULT\s+('(?:[^']|'')*'|[^\s,]+(?:\([^)]*\))?)/i.exec(rest); if (df) o.df = df[1];
      const cmm = /COMMENT\s+('(?:[^']|'')*')/i.exec(rest); if (cmm) o.cm = strLit(cmm[1]) || '';   // MySQL 컬럼 COMMENT
      C.push(o);
      if (/PRIMARY\s+KEY/i.test(rest)) addCons(tb, null, `PRIMARY KEY (${m[1]})`, at);
      if (/\bUNIQUE\b/i.test(rest)) addCons(tb, null, `UNIQUE (${m[1]})`, at);
      const ref = new RegExp(`REFERENCES\\s+${QN}\\s*(\\([^)]*\\))?`, 'i').exec(rest); if (ref) addCons(tb, null, `FOREIGN KEY (${m[1]}) REFERENCES ${ref[1]} ${ref[2] || ''}`, at); };
    files.forEach(f => {
      if (f.err) { blocks.push(`${f.name}: 읽지 못했습니다 — ${f.err}`); return; }
      const sp = ddlSplit(f.text); if (sp.err) { blocks.push(`${f.name}: ${sp.err}`); return; }
      sp.stmts.forEach(st => { const s = st.t.trim(), at = `${f.name} ${st.n}`, flat = s.replace(/\s+/g, ' ');
        let m; const pb = parenBad(s); if (pb) { blocks.push(`${f.name} ${st.n + pb.ln}행: 괄호가 맞지 않습니다(${pb.why}) — ${flat.slice(0, 40)}`); return; }
        if ((m = new RegExp(`^CREATE\\s+(?:GLOBAL\\s+TEMPORARY\\s+|UNLOGGED\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${QN}\\s*\\(`, 'i').exec(s))) {
          const o = s.indexOf('(', m[0].length - 1), e = closeAt(s, o); if (e < 0) { blocks.push(`${at}행: 괄호가 맞지 않습니다 — ${flat.slice(0, 40)}`); return; }
          const nm = qn(m[1]), key = tk(nm.s, nm.t); if (T.has(key)) { blocks.push(`${at}행: 같은 테이블 ${nm.t}을(를) 두 번 만듭니다 — ${T.get(key).at}행`); return; }
          const tb = { s: nm.s, t: nm.t, ty: 'TABLE', cm: '', rows: null, an: '', pt: /PARTITION\s+BY/i.test(s.slice(e)) ? 'Y' : 'N', at, nk: {} }; T.set(key, tb);
          const tcm = /COMMENT\s*=?\s*('(?:[^']|'')*')/i.exec(s.slice(e)); if (tcm) tb.cm = strLit(tcm[1]) || '';   // MySQL 테이블 COMMENT
          const items = splitTop(s.slice(o + 1, e), ','); if (!items.length) { blocks.push(`${at}행: ${tb.t}에 컬럼이 없습니다`); return; }
          /* 줄 번호는 문장 첫 줄이 아니라 그 컬럼 · 제약이 있는 줄(수정 2 TP5201-06) — 항목은 문장 안에 순서대로 있으므로 앞에서부터 찾는다 */
          let ci = 0, cur = o + 1; items.forEach(it0 => { const p = s.indexOf(it0, cur); if (p >= 0) cur = p + it0.length;
            const at = `${f.name} ${st.n + ((p >= 0 ? s.slice(0, p) : '').match(/\n/g) || []).length}`, it = it0;
            const cn = new RegExp(`^CONSTRAINT\\s+(${ID})\\s+([\\s\\S]+)$`, 'i').exec(it);
            if (cn) addCons(tb, cn[1], cn[2].trim(), at); else if (/^(PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b/i.test(it)) addCons(tb, null, it.replace(/^UNIQUE\s+(KEY|INDEX)\s+\S+\s*/i, 'UNIQUE '), at);
            else if (/^(KEY|INDEX|FULLTEXT|SPATIAL)\b/i.test(it)) idx.push(`${tb.t}`); else colOf(tb, it, ++ci, at); });
          return; }
        if ((m = new RegExp(`^ALTER\\s+TABLE\\s+(?:ONLY\\s+)?${QN}\\s+ADD\\s+(?:CONSTRAINT\\s+(${ID})\\s+)?((?:PRIMARY\\s+KEY|UNIQUE|FOREIGN\\s+KEY|CHECK)[\\s\\S]*)$`, 'i').exec(s))) {
          const nm = qn(m[1]), tb = T.get(tk(nm.s, nm.t)); if (!tb) { warn('없는 테이블에 대한 ALTER(넣지 않음)', 1, [`${at}행 ${nm.t}`]); return; }
          addCons(tb, m[2] || null, m[3].trim(), at); return; }
        if ((m = new RegExp(`^COMMENT\\s+ON\\s+(TABLE|COLUMN)\\s+(${ID}(?:\\s*\\.\\s*${ID}){0,2})\\s+IS\\s+('(?:[^']|'')*')\\s*$`, 'i').exec(s))) { CM.push({ kind: m[1].toUpperCase(), name: m[2], v: strLit(m[3]) || '', at }); return; }
        if (/^CREATE\s+(UNIQUE\s+)?(BITMAP\s+)?INDEX\b/i.test(s)) { idx.push(`${at}행`); return; }
        unk.push(`${at}행 ${flat.split(' ').slice(0, 3).join(' ')}`); });
    });
    /* COMMENT ON — 대상이 없으면 경고 */
    CM.forEach(x => { const p = (x.name.match(new RegExp(ID, 'g')) || []).map(fold), miss = () => warn('대상이 없는 COMMENT(넣지 않음)', 1, [`${x.at}행 ${p.join('.')}`]);
      if (x.kind === 'TABLE') { const nm = p.length > 1 ? { s: p[0], t: p[1] } : { s: sch0, t: p[0] }, tb = T.get(tk(nm.s, nm.t)); if (tb) tb.cm = x.v; else miss(); return; }
      const nm = p.length > 2 ? { s: p[0], t: p[1], c: p[2] } : { s: sch0, t: p[0], c: p[1] }, c = C.find(y => y.s === nm.s && y.t === nm.t && y.c === nm.c); if (c) c.cm = x.v; else miss(); });
    /* FK — 참조 컬럼이 없으면 부모의 PK 컬럼 */
    FKX.forEach(f => { const rc = f.rc || K.filter(k => k.s === f.r.s && k.t === f.r.t && k.ty === 'P').sort((a, b) => a.pos - b.pos).map(k => k.c);
      f.cl.forEach((c, i) => K.push({ s: f.tb.s, t: f.tb.t, k: f.k, ty: 'R', c, pos: i + 1, rs: f.r.s, rt: f.r.t, rc: rc[i] || '', dr: f.dr })); });
    if (!T.size && !blocks.length) blocks.push('CREATE TABLE 문이 없습니다 — 테이블 정의(DDL) 파일인지 확인하세요');
    /* 원천 스키마 밖(CSV와 같은 규칙) */
    const inS = x => schSet.has(schKey(dbms, x.s)); let tables = [...T.values()];
    const outT = tables.filter(x => !inS(x)); if (outT.length) warn('원천 스키마 밖 테이블(빼고 저장)', outT.length, outT.map(x => `${x.s}.${x.t}`));
    tables = tables.filter(inS); const keep = new Set(tables.map(x => tk(x.s, x.t)));
    const columns = C.filter(x => keep.has(tk(x.s, x.t))), cons = K.filter(x => keep.has(tk(x.s, x.t)));
    if (T.size && !tables.length && !blocks.length) blocks.push(`저장할 테이블이 없습니다 — 모든 테이블이 원천 스키마(${(src.schemas || []).join(', ')}) 밖입니다`);
    if (noSch) warn(`스키마 없는 이름 — 원천 첫 스키마 ${sch0}(으)로 봄`, noSch, []);
    if (anon.length) warn('이름 없는 제약 — 이름을 붙여 저장(<테이블>_PK · _UK n · _FK n)', anon.length, anon);
    if (idx.length) warn('CREATE INDEX · 인덱스 정의(카탈로그 형식에 인덱스가 없어 넣지 않음)', idx.length, idx);
    if (chk.length) warn('CHECK 제약(컬럼을 정할 수 없어 넣지 않음)', chk.length, chk);
    if (unk.length) warn('읽지 않은 문장(넣지 않음 — 뷰 · 시퀀스 · 권한 등)', unk.length, unk);
    warn('DDL에는 행 수 · 통계가 없습니다(행 수 칸은 비어 있음)', null, [files.map(f => f.name).join(', ')]);
    const pkT = new Set(cons.filter(x => x.ty === 'P').map(x => tk(x.s, x.t)));
    const noPk = tables.filter(x => !pkT.has(tk(x.s, x.t))).map(x => x.t); if (noPk.length) warn('PK 없는 테이블', noPk.length, noPk);
    const fkBad = [...new Set(cons.filter(x => x.ty === 'R' && schSet.has(schKey(dbms, x.rs)) && !keep.has(tk(x.rs, x.rt))).map(x => `${x.k} → ${x.rt}`))]; if (fkBad.length) warn('참조 테이블이 이 DDL에 없는 FK', fkBad.length, fkBad);
    const noCm = tables.filter(x => !x.cm).map(x => x.t); if (noCm.length) warn('코멘트 없는 테이블', noCm.length, noCm);
    return done({ tables: tables.map(({ at, nk, ...x }) => x), columns, cons });
  };
  window.dbcatIsDdl = f => /\.(sql|ddl)$/i.test(f.name || '');
  window.dbcatMethodText = m => m === 'ddl' ? 'DDL 파일' : m === 'file' ? '파일' : String(m || '');
  /* 예시 DDL — 목업에서 파일 없이 DDL 미리보기를 볼 때(제품에는 없음) */
  window.dbcatSampleDdl = src => { const s = (src.schemas || [])[0] || 'RQMS';
    return [{ name: `${s.toLowerCase()}_schema.sql`, size: 1480, text: `-- ${s} 운영 DDL (DBA 제공)
CREATE TABLE ${s}.PRJ_M (
  PRJ_ID       VARCHAR2(10 BYTE) NOT NULL,
  PRJ_NM       VARCHAR2(100) NOT NULL,
  ORDR_OFC_NM  VARCHAR2(100),
  WINCON_AMT   NUMBER(15),
  CONSTRAINT PRJ_M_PK PRIMARY KEY (PRJ_ID)
);
CREATE TABLE ${s}.CD_M (
  CD_GRP  VARCHAR2(20) NOT NULL,
  CD      VARCHAR2(20) NOT NULL,
  CD_NM   VARCHAR2(100) NOT NULL,
  USE_YN  CHAR(1) DEFAULT 'Y',
  PRIMARY KEY (CD_GRP, CD)
);
CREATE TABLE ${s}.CD_HIST_D (
  CD_GRP  VARCHAR2(20) NOT NULL,
  CD      VARCHAR2(20) NOT NULL,
  CHG_DT  DATE NOT NULL,
  CHG_CN  VARCHAR2(4000)
);
ALTER TABLE ${s}.CD_HIST_D ADD CONSTRAINT CD_HIST_D_CD_M_FK FOREIGN KEY (CD_GRP, CD) REFERENCES ${s}.CD_M (CD_GRP, CD);
COMMENT ON TABLE ${s}.PRJ_M IS '프로젝트';
COMMENT ON TABLE ${s}.CD_M IS '공통코드';
COMMENT ON COLUMN ${s}.CD_M.CD_NM IS '코드명';
CREATE INDEX CD_M_IX1 ON ${s}.CD_M (CD_NM);
CREATE SEQUENCE ${s}.PRJ_SEQ;
` }]; };

  /* DB에만 있는 테이블 → 업무 영역 (§3) — RV-R01 DDL 가져오기와 같은 경로(제품: model-imports 출처 dbcat). 추가만 · 같은 시스템에 같은 물리명이 있으면 건너뜀 */
  /* 표시 규칙(§1, D-159 ②): dbcat.import(대상 영역에 model.edit가 있는 역할, scope sys). 목업 PERMS에 아직 없으면(T-P5-208이 넣음) model.edit로 본다
     3단(15-rbac §2 · 29-rbac F-541): 편집 역할이 아예 없으면 숨김(dbcatImportRole = false) / 역할은 있으나 담당 밖 시스템이면 흐리게 + 이유(dbcatImportScopeWhy) / 서버 403 */
  window.dbcatImportRole = () => typeof window.can === 'function' && (hasPerm('dbcat.import') ? can('dbcat.import') : true) && can('model.edit');   // 범위 없이 — 역할이 있는지만
  const inSysNow = (sys, live) => { const ctx = { system: sys }, f = live ? canNow : (id, c) => can(id, c); return (hasPerm('dbcat.import') ? f('dbcat.import', ctx) : true) && f('model.edit', ctx); };
  window.DBCAT_IMPORT_SCOPE_NO = '담당 시스템이 아니어서 가져올 수 없습니다 — 모델로 가져오기는 담당 시스템의 업무 영역에서만 합니다';
  window.dbcatImportScopeWhy = sys => !dbcatImportRole() ? '' : inSysNow(sys) ? '' : DBCAT_IMPORT_SCOPE_NO;
  const sysAreas = sys => { const all = window.getAllModels ? getAllModels() : {}; return Object.keys(all).filter(id => all[id] && (all[id].system || 'RQMS') === sys && !all[id].off && !all[id].del); };
  /* 가져올 수 있는 업무 영역 — 영역마다 못 하는 이유(권한 · 결재 · 확정 등). 이유가 없으면 가져올 수 있다 */
  window.dbcatImportAreas = sys => { const all = getAllModels(); return sysAreas(sys).map(id => { const m = all[id];
    const why = !can('model.edit', { area: id }) ? '이 업무 영역의 편집 권한이 없습니다' : (window.modelWriteWhy ? (modelWriteWhy(id, m.ver) || '') : '');
    return { id, name: m.name || id, ver: m.ver, why }; }); };
  const sysPhys = (sys, area) => { const out = new Map(), del = x => window.isDel && isDel(x);   // 같은 시스템 안 물리명(대문자) → 영역 이름 — 작업본 · 확정본 모두
    sysAreas(sys).forEach(id => { const m = getAllModels()[id]; let hid = false; try { hid = id !== area && !!(window.areaView && areaView(id).hidden); } catch (e) { hid = true; }
      const docs = []; try { docs.push(getModelData(id, m.ver)); } catch (e) {} try { if (m.base) docs.push(confirmedCopy(id)); } catch (e) {}
      docs.forEach(d => ((d && d.E) || []).forEach(e => { if (!e || del(e) || e.ref || e.refArea) return; const p = String(e.p || '').trim().toUpperCase(); if (p && p !== '—' && !out.has(p)) out.set(p, { area: id, name: hid ? '열람 권한 밖의 업무 영역' : (m.name || id), ent: id === area && d === docs[0] ? e : null }); })); });
    return out; };
  const clsOf = p => /_M$/.test(p) ? 'M' : /_D$/.test(p) ? 'A' : /_R$/.test(p) ? 'R' : 'K';
  /* 스키마 우선순위 — C2(dbcatMatch)와 같이 원천 스키마 순서(앞이 먼저), 원천 밖은 맨 뒤 */
  const schRank = (src, s) => { const L = (src.schemas || []).map(x => schKey(src.dbms, x)), i = L.indexOf(schKey(src.dbms, s)); return i < 0 ? 1e6 : i; };
  /* 가져올 수 있는 테이블(§3-1) — C2 화면의 기준 모델(확정본 · 작업본) · 뷰 제외 설정과 상관없이 판 전체로 판정:
     종류 TABLE(뷰 · 구체화 뷰는 늘 뺌) · 제외 규칙(테이블)에 안 걸림 · 같은 시스템 어느 영역의 작업본 · 확정본에도 같은 물리명이 없음.
     같은 물리명이 여러 스키마에 있으면 스키마 우선순위가 가장 앞인 하나만 후보(나머지는 dup — 이유와 함께 보임) */
  window.dbcatImportCands = snapId => {
    const snap = dbcatSnap(snapId); if (!snap) return [];
    const src = allSrc().find(x => x.id === snap.src) || {}, X = exMatcher(dbcatExRules(src)), P = sysPhys(src.sys, ''), D = snap.data, first = new Map();
    const T = D.tables.filter(t => t.ty === 'TABLE' && !X.table(t.t) && !P.has(String(t.t).toUpperCase()))
      .sort((a, b) => schRank(src, a.s) - schRank(src, b.s) || String(a.t).localeCompare(String(b.t)));
    return T.map(t => { const u = String(t.t).toUpperCase(), d = first.get(u); if (!d) first.set(u, t.s);
      return { key: t.s + '.' + t.t, s: t.s, t: t.t, cm: t.cm || '', total: D.columns.filter(c => c.s === t.s && c.t === t.t).length, dup: d ? `같은 이름이 앞 스키마 ${d}에 있어 그 테이블만 가져옵니다` : '' }; }); };
  /* 가져오기 계획 — 저장하지 않는다. keys = ['스키마.테이블']. 시스템은 요청이 아니라 **판의 원천에서** 정한다(§3-4 · §5):
     요청의 sys가 판의 시스템과 다르거나 대상 영역이 그 시스템 소속이 아니면 막음. 미리보기 때도 권한 · 범위를 다시 본다(서버 403) */
  window.dbcatImportPlan = (snapId, sys, keys, area) => {
    const snap = dbcatSnap(snapId); if (!snap) return { ok: false, why: '판을 찾지 못했습니다 — 화면을 새로 고치세요' };
    const src = allSrc().find(x => x.id === snap.src) || {}, ssys = src.sys;
    if (!ssys || (sys && sys !== ssys)) return { ok: false, why: '판의 시스템과 요청한 시스템이 다릅니다 — 가져오지 않았습니다', code: 'DBCAT_IMPORT_FORBIDDEN' };
    if (!dbcatImportRole()) return { ok: false, why: '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다', code: 'DBCAT_IMPORT_FORBIDDEN' };
    if (!inSysNow(ssys)) return { ok: false, why: DBCAT_IMPORT_SCOPE_NO, code: 'DBCAT_IMPORT_FORBIDDEN' };
    if (!inSysNow(ssys, true)) return { ok: false, why: LIVE_NO, code: 'DBCAT_IMPORT_FORBIDDEN' };   // 미리보기도 지금 권한(liveCan)으로 다시 — 저장과 같은 403 문구(수정 2 TP5201-02)
    if ((dbcatSnaps(snap.src)[0] || {}).id !== snap.id) return { ok: false, why: '최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요' };
    const X = exMatcher(dbcatExRules(src)), m = getAllModels()[area];
    if (!m || (m.system || 'RQMS') !== ssys || m.off || m.del) return { ok: false, why: '대상 업무 영역이 판의 시스템에 없습니다 — 같은 시스템의 업무 영역을 고르세요', code: 'DBCAT_AREA_MISMATCH' };
    if (!can('model.edit', { area })) return { ok: false, why: '이 업무 영역의 편집 권한이 없습니다', code: 'DBCAT_IMPORT_FORBIDDEN' };
    if (!canNow('model.edit', { area })) return { ok: false, why: LIVE_NO, code: 'DBCAT_IMPORT_FORBIDDEN' };
    const ver = m.ver, rev = ((window.getModelData && getModelData(area, ver)) || {}).rev || 0, P = sysPhys(ssys, area), D = snap.data;
    const kk = [...new Set(keys)].map(k => ({ k, t: D.tables.find(x => x.s + '.' + x.t === k) })).sort((a, b) => (a.t ? schRank(src, a.t.s) : 1e7) - (b.t ? schRank(src, b.t.s) : 1e7));
    const taken = new Map();   // 이번 계획에서 추가로 판정한 물리명(대문자) → 스키마 — 스키마가 달라도 같은 물리명은 하나만
    const rows = kk.map(({ k, t }) => { if (!t) return { key: k, t: k, st: 'out', why: '판에 없는 테이블' };
      const cols = D.columns.filter(c => c.s === t.s && c.t === t.t).sort((a, b) => (a.i || 0) - (b.i || 0)), pk = D.cons.filter(c => c.s === t.s && c.t === t.t && c.ty === 'P').map(c => c.c);
      const u = String(t.t).toUpperCase(), r = { key: k, s: t.s, t: t.t, n: t.cm || t.t, cols, pk, st: 'add', why: '' }, hit = P.get(u);
      if (t.ty !== 'TABLE') Object.assign(r, { st: 'out', why: '뷰 · 구체화 뷰는 가져오지 않습니다' });
      else if (X.table(t.t)) Object.assign(r, { st: 'out', why: `비교 제외 규칙(${X.table(t.t)})` });
      else if (hit) Object.assign(r, { st: 'skip', why: `이미 ‘${hit.name}’에 같은 물리명이 있습니다` });
      else if (taken.has(u)) Object.assign(r, { st: 'skip', why: `같은 물리명을 앞 스키마 ${taken.get(u)}에서 가져옵니다` });
      if (r.st === 'add') taken.set(u, t.s);
      return r; });
    const add = rows.filter(r => r.st === 'add'), addK = new Set(add.map(r => r.key)), rels = [];
    add.forEach(r => { const fks = {}; D.cons.filter(c => c.s === r.s && c.t === r.t && c.ty === 'R').forEach(c => { (fks[c.k] = fks[c.k] || { k: c.k, cols: [], rs: c.rs || c.s, rt: c.rt, rc: [] }).cols.push(c.c); fks[c.k].rc.push(c.rc); });
      Object.values(fks).forEach(f => { const pk2 = f.rs + '.' + f.rt, hit = P.get(String(f.rt).toUpperCase());   // 부모는 스키마까지 같아야 함께 가져오는 테이블로 본다
        rels.push({ child: r.key, k: f.k, cols: f.cols, rc: f.rc, par: addK.has(pk2) ? { kind: 'add', key: pk2, t: f.rt } : hit && hit.ent ? { kind: 'link', id: hit.ent.id, t: f.rt } : { kind: 'none', t: f.rt } }); }); });
    const sig = JSON.stringify([src.id, snap.id, ssys, area, ver, rev, rows.map(r => [r.key, r.st]), rels.map(x => [x.child, x.k, x.par.kind, x.par.key || x.par.id || ''])]);
    return { ok: true, snap: snap.id, src: src.id, sys: ssys, area, areaName: m.name || area, ver, rev, rows, rels, sig, counts: { add: add.length, skip: rows.filter(r => r.st === 'skip').length, out: rows.filter(r => r.st === 'out').length, rel: rels.filter(x => x.par.kind !== 'none').length, cand: rels.filter(x => x.par.kind === 'none').length } };
  };
  /* 가져오기 (§3-4) — 쓰기 직전 다시 본다: 권한(dbcat.import + 대상 영역 model.edit) · 시스템 상태 · 영역 편집 가능 · 계획이 그대로인지. 감사 실패면 되돌림 */
  window.dbcatImportSave = plan => {
    if (!plan || !plan.ok) return { ok: false, why: '가져올 계획이 없습니다' };
    const snap0 = dbcatSnap(plan.snap), src0 = snap0 && allSrc().find(x => x.id === snap0.src);   // 시스템은 판의 원천에서(§3-4) — 계획에 적힌 sys를 믿지 않는다
    if (!src0 || src0.sys !== plan.sys || src0.id !== plan.src) return { ok: false, why: '그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요', stale: true };
    if ((hasPerm('dbcat.import') && !canNow('dbcat.import', { system: src0.sys })) || !canNow('model.edit', { area: plan.area }) || !inSysNow(src0.sys, true)) return { ok: false, why: LIVE_NO };
    const off = dbcatSysOff(src0.sys); if (off) return { ok: false, why: off };
    const ww = window.modelWriteWhy ? modelWriteWhy(plan.area, plan.ver) : ''; if (ww) return { ok: false, why: `그 업무 영역은 지금 편집할 수 없습니다(${ww}) — 가져오지 않았습니다` };
    const again = dbcatImportPlan(plan.snap, src0.sys, plan.rows.map(r => r.key), plan.area);
    if (!again.ok || again.sig !== plan.sig) return { ok: false, why: again.code === 'DBCAT_IMPORT_FORBIDDEN' ? LIVE_NO : '그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요', stale: again.code !== 'DBCAT_IMPORT_FORBIDDEN' };
    if (!plan.counts.add) return { ok: false, why: '가져올 테이블이 없습니다(모두 건너뜀 · 뺌)' };
    const area = plan.area, ver = plan.ver, nid = p => (window.newId ? newId(p) : p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const raw = getModelData(area, ver, { del: 1 }) || (window.modelOf ? modelOf(area, ver) : null) || { E: [], R: [], M: [], V: [] }, st = JSON.parse(JSON.stringify(raw));
    ['E', 'R', 'M', 'V'].forEach(k => { st[k] = st[k] || []; });
    /* §3-4 되돌림: 모델 · 가져오기 이력 · ‘가져오기 직전’ 시점을 쓰기 전 그대로 적어 두고, 이력 · 감사 중 하나라도 실패하면 셋을 함께 되돌린다(완료 전) */
    const keysRb = [`dbm-mdata-${area}-v${ver}`, `dbm-imports-${area}-v${ver}`, `dbm-cps-${area}-v${ver}`], saved = keysRb.map(k => { try { return localStorage.getItem(k); } catch (e) { return null; } });
    const rollback = () => keysRb.forEach((k, i) => { try { if (saved[i] == null) localStorage.removeItem(k); else localStorage.setItem(k, saved[i]); } catch (e) {} });
    const file = `DB 카탈로그 ${plan.snap}`, imp = window.importStart ? importStart(area, ver, { kind: 'ddl', file }) : nid('imp');   // 제품: 출처 dbcat (§3-5)
    const top = Math.max(0, ...st.E.filter(e => e && e.y != null && !(window.isDel && isDel(e))).map(e => e.y + 260)) || 0, idOf = {}, ents = [], rels = [], linked = [];
    plan.rows.filter(r => r.st === 'add').forEach((r, i) => { const id = nid('e');
      const a = r.cols.map(c => ({ id: nid('a'), n: c.cm || c.c, p: c.c, t: String(c.dt || '').replace(/\(.*$/, ''), len: c.len != null ? c.len : c.p != null ? c.p : undefined, scale: c.sc != null && c.sc !== 0 ? c.sc : undefined, pk: r.pk.includes(c.c) ? 1 : 0, nn: c.nl === 'N' || r.pk.includes(c.c) ? 1 : 0, imp }));
      st.E.push({ id, n: r.n, p: r.t, c: clsOf(r.t), a, imp, x: 60 + (i % 4) * 380, y: (top ? top + 40 : 60) + Math.floor(i / 4) * 300 }); idOf[r.key] = id; ents.push(id); });
    let gi = 0; plan.rels.forEach(x => { const child = st.E.find(e => e.id === idOf[x.child]); if (!child) return;
      const pid = x.par.kind === 'add' ? idOf[x.par.key] : x.par.kind === 'link' ? x.par.id : null;
      x.cols.forEach((c, i) => { const at = child.a.find(y => y.p === c); if (!at) return; if (pid) { at.fk = 1; at.fkp = x.rc[i] || ''; } else at.fkCand = 1; });
      if (!pid) return; const g = 'gd' + Date.now().toString(36) + (gi++), allPk = x.cols.every(c => (child.a.find(y => y.p === c) || {}).pk);
      child.a.forEach(y => { if (x.cols.includes(y.p) && pid) y.fkg = g; });
      const rel = { id: nid('r'), name: '', f: pid, t: child.id, k: allPk ? 'id' : 'nonid', g, card: '0n', opt: x.cols.every(c => (child.a.find(y => y.p === c) || {}).nn) ? 'must' : 'may', imp }; st.R.push(rel); rels.push(rel.id); if (x.par.kind === 'link') linked.push(rel.id); });
    if (!st.V.some(v => v.id === 'all')) st.V.unshift({ id: 'all', n: '전체' });
    const vid = nid('v'); st.V.push({ id: vid, n: `가져온 테이블 (${file})`, ents: ents.slice(), imp });
    if (setModelData(area, ver, Object.assign(st, { rev: (st.rev || 0) + 1 }), { full: 1 }) === false) { rollback(); return { ok: false, why: '저장하지 못했습니다(브라우저 저장 공간 등) — 가져오지 않았습니다' }; }
    const skip = plan.rows.filter(r => r.st === 'skip').map(r => r.t), out = plan.rows.filter(r => r.st === 'out').map(r => ({ p: r.t, why: r.why }));
    if (window.importDone) { let rec = null; try { rec = importDone(area, ver, imp, { ents, rels, views: [vid], linked, kind: 'ddl', file, out, skip }); } catch (e) {}
      if (!rec) { rollback(); return { ok: false, why: '가져오기 이력을 저장하지 못해 가져오기를 되돌렸습니다(브라우저 저장 공간 등)' }; } }
    const why = `${plan.snap}(${plan.src}) → ${plan.areaName} v${ver} 작업 중 · 테이블 ${ents.length}${skip.length ? ` · 건너뜀 ${skip.length}` : ''}${out.length ? ` · 뺌 ${out.length}` : ''} · 관계 ${rels.length}`;
    if (window.pushAudit && pushAudit({ act: 'DB 카탈로그에서 모델로 가져오기', target: `${plan.areaName} (${area})`, why, sys: plan.sys }) === false) {
      rollback(); return { ok: false, why: '감사 기록에 실패해 가져오기를 되돌렸습니다' }; }
    try { (window.dbmStore || { set: (k, v) => localStorage.setItem(k, v) }).set('dbm-import-last', JSON.stringify({ id: imp, at: new Date().toISOString(), src: 'dbcat', area, dst: 'cur', tables: ents.length, cols: plan.rows.filter(r => r.st === 'add').reduce((n, r) => n + r.cols.length, 0) })); } catch (e) {}
    return { ok: true, imp, area, ver, ents, rels, skip, out }; };

  /* 삭제한 시스템 카탈로그 보관 (§4, F-036 · CAT-9) — 영구 삭제로 시스템 목록에 없는 코드의 원천 · 판. Admin · 감리 읽기 전용 */
  window.dbcatArchiveCan = () => { if (typeof window.can !== 'function') return false; if (hasPerm('dbcat.archive')) return can('dbcat.archive');
    const me = window.ME || {}; return (me.roles || []).some(r => r === 'admin' || r === 'auditor'); };
  window.dbcatArchived = () => { const L = J('dbm-systems', null) || window.SYSLIST || [], live = new Set(L.filter(x => x && x.code).map(x => x.code));
    return allSrc().filter(x => !live.has(x.sys)).map(x => Object.assign({}, x, { archName: (x.arch && x.arch.name) || x.sys, archAt: (x.arch && x.arch.at) || '' })); };
})();
