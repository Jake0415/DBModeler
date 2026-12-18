/* NeoDB mockup shell & interactions (static, no backend) — v4 */
(function () {
  window.__errs = []; window.addEventListener('error', e => window.__errs.push(e.message));   // mockup self-check (review scripts read this)
  // 행정표준코드 seed (generated from the 공통표준 2025.11 workbook) — loaded synchronously while the page is parsed
  if (!window.STD_CODES && document.readyState === 'loading') { const me = document.currentScript; document.write(`<script src="${me ? me.src.replace(/app\.js(\?.*)?$/, 'std-codes.js') : 'assets/std-codes.js'}"><\/script>`); }
  // the full common standard (words · terms · domains) — same way, kept in memory only (see commonAll)
  if (!window.STD_COMMON && document.readyState === 'loading') { const me = document.currentScript; document.write(`<script src="${me ? me.src.replace(/app\.js(\?.*)?$/, 'std-common.js') : 'assets/std-common.js'}"><\/script>`); }
  const store = {
    get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },   /* true = written (false: store full / blocked) */
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  window.dbmStore = store;
  const root = document.documentElement;
  const qs = new URLSearchParams(location.search);
  // frame: 'fit' (default — the product fills the window, min 1600px, narrower → horizontal scroll) · '1920' / '1600' fixed preview frames
  if (!store.get('dbm-frame-v2', '')) { store.set('dbm-frame', 'fit'); store.set('dbm-frame-v2', '1'); }   // one-time move to the product default
  const frame = qs.get('w') || store.get('dbm-frame', 'fit');
  const themePref = qs.get('theme') || store.get('dbm-theme', 'light');
  const applyTheme = t => root.setAttribute('data-theme', t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t); window.applyTheme = applyTheme;   /* mypage applies the theme without a reload (R-02) */
  if (frame === '1600') root.classList.add('frame-1600');
  if (frame === 'fit') root.classList.add('frame-fit');
  applyTheme(themePref);

  /* ---- product / users / roles ---- */
  const PRODUCT = { name: 'NeoDB', version: '1.0.0', build: '20261117.a1b2c3', env: '운영', released: '2026-11-17', dict: '공통표준 2025.11 (적재 11/03) · 기관 사전 제정 12차' };
  window.PRODUCT = PRODUCT;
  const USERS = {
    kim: { id: 'kim', name: '김모델', company: '한국데이터진흥원', org: '데이터정책팀', phone: '010-2345-1101', mail: 'kim@kda.go.kr', roles: ['modeler', 'da'], systems: ['요구사항관리', '통합ERP'] },
    park: { id: 'park', name: '박설계', company: '(주)한빛정보', org: '정보화사업팀', phone: '010-3456-2202', mail: 'park@hanbit.co.kr', roles: ['modeler'], systems: ['요구사항관리', '통합ERP'], kind: 'out', project: 'PJ-01', until: '2026-12-31', viewScope: 'org', viewWhy: '요구사항관리 · 통합ERP 연계 설계 — 두 시스템 모두 담당' },
    lee: { id: 'lee', name: '이데이터', company: '한국데이터진흥원', org: '데이터정책팀', phone: '010-4567-3303', mail: 'lee@kda.go.kr', roles: ['da', 'admin'], systems: ['전체'] },
    hyun: { id: 'hyun', name: '이현업', company: '한국데이터진흥원', org: '기획조정실', phone: '010-5678-4404', mail: 'hyun@kda.go.kr', roles: ['owner'], systems: ['전체'] },
    jung: { id: 'jung', name: '정업무', company: '한국데이터진흥원', org: '인사팀', phone: '010-7890-6606', mail: 'jung@kda.go.kr', roles: ['biz'], systems: ['통합ERP'], areas: ['e_hr'] },   /* FB-7: 업무 담당자 — 통합ERP 담당(수정 범위), 인사관리(e_hr) 할당(업무 검토 결재 범위) */
    choi: { id: 'choi', name: '최담당', company: '한국데이터진흥원', org: '재무회계팀', phone: '010-6789-5505', mail: 'choi@kda.go.kr', roles: ['owner', 'modeler'], systems: ['통합ERP'] }
  };
  /* accounts (14): the intranet runs its own ID/PW accounts; SSO is an option. Passwords are never kept as text —
     the mock keeps a salted hash only (a real server uses a slow password hash such as bcrypt/argon2). */
  window.pwHash = (id, pw) => { let h = 2166136261; const s = String(id).toLowerCase() + ':' + pw + ':neodb-mock-salt'; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return 'm1$' + (h >>> 0).toString(16); };
  const SEED_PW = 'Neodb!2026';   // mock only — every seeded account uses it; new accounts get the password the admin types
  Object.values(USERS).forEach(u => Object.assign(u, { status: 'active', auth: 'local', pwHash: pwHash(u.id, SEED_PW), pwAt: '2026-10-01', pwTemp: false, fails: 0, created: '2026-09-01', last: '' }));
  const ROLE_NAME = { modeler: '모델러', biz: '업무 담당자', da: 'DA', owner: '기관 담당자', admin: 'Admin', auditor: '감리' };   /* FB-7 (사용자 2026-12-01): 업무 담당자 = 할당 업무 영역의 업무 검토 결재 + 담당 시스템 안 모든 업무 영역 모델 수정 · 사전 신청(모델러와 같게) */
  /* FB-5 (사용자 2026-12-01): 사전 항목 생애 상태 표시 이름 — 저장 값(사용 · 미사용)은 그대로, 화면은 ‘유효 · 사용 중지’. 모델에서 쓰는지는 ‘사용 여부’로 따로 */
  window.ST_LABEL = { 사용: '유효', 미사용: '사용 중지', '신청 중': '신청 중', '보완 필요': '보완 필요', '삭제 보관': 'V0 삭제 보관' };
  window.stLabel = st => ST_LABEL[st] || st || '';
  window.ACT_LABEL = { 미사용: '사용 중지' };   /* 신청 종류 표시 — 저장 값 ‘미사용’ */
  window.actLabel = a => ACT_LABEL[a] || a;
  window.docTitle = d => String((d && d.title) || '').replace(/ 미사용$/, ' 사용 중지');   /* F5-08 */
  window.LIVE_STEPS = ['da', 'biz', 'final'];   /* 결재 진행 중 단계 — FB-7로 업무 검토(biz) 단계가 생김 */
  window.STEP_ROLE = { da: 'DA', biz: '업무 담당자', final: '기관 담당자' };   /* 단계 → 처리 역할 이름 */
  const STEP_ROLE_ID = { da: 'da', biz: 'biz', final: 'owner' };   /* 단계 → 대리할 수 있는 같은 역할 */   /* R-12: 감리 = 조회 전용 + 끝난 결재 · 감사 로그 · 산출물 */
  window.HIGH_ROLES = ['biz', 'da', 'owner', 'admin', 'auditor'];   /* FB-7: 업무 담당자도 결재 권한이라 부여 · 담당 넓히기에 기관 담당자 확인 */   /* R-03: giving these needs 기관 담당자 확인 */
  window.USERS = USERS; window.ROLE_NAME = ROLE_NAME;
  // roles changed in settings (SC-42) apply to everyone — the mock "server" copy of user roles
  try { const ov = JSON.parse(store.get('dbm-user-roles', 'null')); if (ov) Object.entries(ov).forEach(([id, r]) => { if (USERS[id]) USERS[id].roles = r; }); } catch (e) {}
  // the user directory saved by the admin screen (registered · edited · stopped · deleted accounts) is the source once it exists
  try { const db = JSON.parse(store.get('dbm-users', 'null')); if (db) { Object.keys(USERS).forEach(k => { if (!db[k]) delete USERS[k]; }); Object.entries(db).forEach(([k, u]) => { USERS[k] = Object.assign(USERS[k] || {}, u); }); } } catch (e) {}
  window.saveUsers = () => store.set('dbm-users', JSON.stringify(USERS));   /* → true = 기록됨 (false: 저장 공간 등) */
  const AUTH0 = { mode: 'local', ssoProto: 'SAML 2.0', ssoUrl: '', ssoAuto: false, pwMin: 9, pwDays: 90, lockFails: 5, lockMin: 10, idle: 30 };
  window.getAuth = () => { try { return Object.assign({}, AUTH0, JSON.parse(store.get('dbm-auth', '{}'))); } catch (e) { return Object.assign({}, AUTH0); } };
  window.saveAuth = a => store.set('dbm-auth', JSON.stringify(a));
  window.AUTH_MODE = { local: 'ID · 비밀번호', both: 'ID · 비밀번호 + SSO(선택)', sso: 'SSO만 (관리자 비상 로그인 허용)' };
  // password rules — one function for registration, reset and self-change
  window.pwProblems = (id, pw, name) => { const a = getAuth(), p = []; if ((pw || '').length < a.pwMin) p.push(`${a.pwMin}자 이상`); if (!/[A-Za-z]/.test(pw)) p.push('영문 포함'); if (!/[0-9]/.test(pw)) p.push('숫자 포함'); if (!/[!-\/:-@\[-`{-~]/.test(pw || '')) p.push('특수문자(!@#$ 등) 포함'); if (/\s/.test(pw || '')) p.push('공백 불가'); if (id && pw && pw.toLowerCase().includes(String(id).toLowerCase())) p.push('ID를 포함하면 안 됨'); if (/(.)\1\1/.test(pw || '')) p.push('같은 문자 3번 연속 금지'); return p; };
  window.tempPassword = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ', a = 'abcdefghijkmnpqrstuvwxyz', d = '23456789', s = '!@#$%*?'; const rnd = n => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % n; }; const pick = x => x[rnd(x.length)]; let out = pick(A) + pick(a) + pick(d) + pick(s); while (out.length < 12) out += pick(A + a + d + s); const c = out.split(''); for (let i = c.length - 1; i > 0; i--) { const j = rnd(i + 1); [c[i], c[j]] = [c[j], c[i]]; } return c.join(''); };
  // deleted IDs stay reserved forever — notifications, read marks, audit subjects keyed by ID must never pass to a new person
  window.reservedIds = () => { try { return JSON.parse(store.get('dbm-users-deleted', '[]')); } catch (e) { return []; } };
  window.reserveId = id => { const r = reservedIds(); if (!r.includes(id)) { r.push(id); store.set('dbm-users-deleted', JSON.stringify(r)); } };
  window.revokeSessions = u => { u.sessRev = Date.now(); };   // the mock "server" marks old sessions invalid
  window.USER_STATUS = { active: '사용', stopped: '사용 중지', locked: '잠김' };
  // ?as=role from a scenario/shortcut link becomes the selected demo user (kept while moving between screens — CL12-01)
  const AUDIT_RUN = qs.has('audit');   // the publishing audit's own frames: the role in the address is used, never saved
  if (!AUDIT_RUN && qs.get('as') && USERS[qs.get('as')] && store.get('dbm-role', 'kim') !== qs.get('as')) store.set('dbm-role', qs.get('as'));
  const meId = AUDIT_RUN && USERS[qs.get('as')] ? qs.get('as') : store.get('dbm-role', 'kim');
  const ME = Object.assign({}, USERS[meId] || USERS.kim || Object.values(USERS)[0], { has(r) { return (this.roles || []).includes(r); } });
  window.ME = ME;
  { const pg = (document.body && document.body.dataset.page) || location.pathname; const signedOut = /login|error/.test(pg) || /login\.html|error\.html/.test(location.pathname); const sessAt = +store.get('dbm-sess-at', '0'); const me0 = USERS[meId];
    if (!signedOut && me0 && (me0.status === 'stopped' || (me0.sessRev && sessAt && me0.sessRev > sessAt))) { location.replace('login.html?revoked=1'); } }
  /* RBAC (15): role × permission × scope. scope 'sys' = only the systems the user is in charge of (담당 시스템, '전체' = all),
     'org' = the whole agency (기관 사전 · 설정), 'own' = what the user made. Viewers (no role) only read. */
  const PERMS = [
    { id: 'model.view', g: '모델', n: '모델 · DDL · 산출물 보기', roles: ['*'], scope: 'view', note: '계정의 조회 범위대로 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만 (R-11)' },
    { id: 'model.edit', g: '모델', n: '모델 편집 · 표준 맞추기 · DDL 가져오기', roles: ['modeler', 'biz'], scope: 'sys', note: '업무 담당자는 담당 시스템 안 모든 업무 영역(할당 밖 포함) — FB-7a' },
    { id: 'area.create', g: '모델', n: '업무 영역 만들기', roles: ['modeler', 'da', 'admin'], scope: 'sys', adminAll: true, note: 'DA는 주제 영역 체계를 먼저 잡는다 (R-19)' },
    { id: 'area.info', g: '모델', n: '업무 영역 이름 · 설명 · 담당 바꾸기', roles: ['modeler', 'admin'], scope: 'sys', adminAll: true, note: '결재 없이 감사 로그 (25)' },
    { id: 'area.manage', g: '모델', n: '업무 영역 옮기기 · 복제 · 사용 중지 · 삭제', roles: ['admin'], scope: 'org', note: '결재 중인 영역은 회수 뒤 (25)' },
    { id: 'model.submit', g: '모델', n: '모델 확정 신청', roles: ['modeler'], scope: 'sys', note: '회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA' },
    { id: 'out.export', g: '모델', n: 'DDL · ERD · 산출물 내려받기', roles: ['modeler', 'da', 'owner', 'auditor'], scope: 'view', note: '모델러는 담당 시스템 · 내려받을 때마다 감사 로그 · 개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만, 사유 (R-14)' },
    { id: 'dbcat.view', g: 'DB 카탈로그', n: 'DB 카탈로그 보기', roles: ['modeler', 'biz', 'da', 'owner', 'admin', 'auditor'], scope: 'view', note: '계정의 조회 범위대로 · 구조 정보만 (사용자 승인 2026-12-01, 고객 피드백 FB-8)' },
    { id: 'dbcat.collect', g: 'DB 카탈로그', n: '추출 SQL 내려받기 · 카탈로그 파일 올리기 · 판 저장', roles: ['modeler', 'da', 'admin'], scope: 'sys', adminAll: true, note: 'DA · Admin · 그 시스템 담당 모델러 (CAT-4)' },
    { id: 'dbcat.source', g: 'DB 카탈로그', n: 'DB 카탈로그 수집 원천 관리', roles: ['admin'], scope: 'org', note: '접속 정보(C4)도 Admin만' },
    { id: 'dbcat.import', g: 'DB 카탈로그', n: 'DB에만 있는 테이블을 업무 영역으로 가져오기', roles: ['modeler', 'biz'], scope: 'sys', note: '담당 시스템의 업무 영역에만 · 대상 업무 영역 편집 권한도 함께 — 결재 중 영역은 흐리게 (C3)' },
    { id: 'dbcat.archive', g: 'DB 카탈로그', n: '삭제한 시스템의 카탈로그 보관 보기', roles: ['admin', 'auditor'], scope: 'org', note: '영구 삭제한 시스템의 원천 · 판 · 테이블 · 컬럼만 — 고치기 · 지우기 없음 (CAT-9 · C3-1)' },
    { id: 'dict.view', g: '표준 사전', n: '표준 사전 · 변경 내역 보기', roles: ['*'], scope: 'org' },
    { id: 'dict.request', g: '표준 사전', n: '사전 신청 · 사전 엑셀 일괄 · 후보 등록', roles: ['modeler', 'biz', 'da'], scope: 'org' },
    { id: 'cand.decide', g: '표준 사전', n: '후보 큐 판단', roles: ['da'], scope: 'org' },
    { id: 'dict.publish', g: '표준 사전', n: '사전 공표', roles: ['da'], scope: 'org' },
    { id: 'dict.purge', g: '표준 사전', n: '삭제 보관 항목 영구 삭제', roles: ['da'], scope: 'org', note: 'Admin은 표준 내용을 바꾸지 않는다 (R-04)' },
    { id: 'dict.group', g: '표준 사전', n: '도메인 그룹 직접 관리', roles: ['da'], scope: 'org', note: '결재 없이 기록 · 감사 로그. 분류는 신청' },
    { id: 'dict.common', g: '표준 사전', n: '공통표준 새 판 올리기(신청)', roles: ['da', 'admin'], scope: 'org', note: '반영은 일반 품의(DA → 최종 승인)' },
    { id: 'excel.viewall', g: '표준 사전', n: '다른 사람의 엑셀 업로드 묶음 보기', roles: ['da'], scope: 'org', note: '나머지는 자기 묶음만' },
    { id: 'type.std', g: '표준 사전', n: '표준 논리 타입 추가 · 수정 · 사용 중지', roles: ['da'], scope: 'org', note: '결재 없이 바로 — 영향 확인 · 감사 로그 · 되돌리기 (27)' },
    { id: 'type.add', g: '표준 사전', n: '추가 · DBMS 전용 타입과 축약명 등록', roles: ['da'], scope: 'org', note: '공통 또는 시스템 전용 · 축약명 2~3자' },
    { id: 'type.map', g: '표준 사전', n: '시스템별 데이터타입 매핑 수정', roles: ['da'], scope: 'sys', note: '담당 시스템만 · 시스템을 등록하면 기본 매핑이 자동으로 생긴다' },
    { id: 'type.request', g: '표준 사전', n: '타입 추가 요청', roles: ['modeler'], scope: 'sys', note: '등록은 DA' },
    { id: 'appr.da', g: '결재', n: '1단계(DA) 승인 · 반려', roles: ['da'], scope: 'sys', note: '사전 신청은 기관 전체, 모델 확정은 담당 시스템만' },
    { id: 'appr.biz', g: '결재', n: '업무 검토 승인 · 반려', roles: ['biz'], scope: 'area', note: '할당된 업무 영역의 모델 확정 문서만 — 할당 밖 영역은 수정만, 승인 불가(FB-7a) · 신청자 · DA 승인자는 할 수 없음' },
    { id: 'appr.final', g: '결재', n: '최종 승인 · 반려', roles: ['owner'], scope: 'sys', note: '사전 신청은 기관 전체, 모델 확정은 담당 시스템만 · 신청자와 1단계 승인자는 최종 승인할 수 없다' },
    { id: 'appr.viewall', g: '결재', n: '끝난 결재 문서 보기', roles: ['da', 'owner', 'auditor'], scope: 'view', note: '결재 중 문서는 신청자 · 결재선만 · 감리는 조회 범위 안 · 나머지는 자기 신청 · 참조 문서만' },
    { id: 'admin.confirm', g: '결재', n: '관리 변경 확인 — 느슨해지는 결재 정책 · 높은 역할 부여', roles: ['owner'], scope: 'org', note: '신청자 · 역할을 받는 사람은 확인할 수 없다 · 7일 지나면 자동 취소 (R-01 · R-03)' },
    { id: 'audit.view', g: '관리', n: '감사 로그 보기', roles: ['da', 'admin', 'owner', 'auditor'], scope: 'org', note: '감리는 기관 관리 기록(설정 · 계정) 빼고 조회 범위 안 (R-12 · R-15)' },
    { id: 'settings', g: '관리', n: '기관 · 시스템 · 사업 설정', roles: ['admin'], scope: 'org', note: '느슨해지는 결재 정책은 기관 담당자 확인 뒤 적용 (R-01)' },
    { id: 'rules.edit', g: '관리', n: '검수 기준 수정', roles: ['da', 'admin'], scope: 'org', note: '표준 사전 › 검수 기준 — 모두 조회 (R-19)' },
    { id: 'users', g: '관리', n: '사용자 · 역할 · 인증 관리', roles: ['admin'], scope: 'org', note: '자기 역할 · 상태는 바꿀 수 없다 · DA · 기관 담당자 · Admin · 감리 부여는 기관 담당자 확인 (R-03)' }
  ];
  window.PERMS = PERMS;
  window.sysOfArea = area => { const m = getAllModels()[area]; if (!m) return null; const s = SYSLIST.find(x => x.code === (m.system || 'RQMS')); return s ? s.name : (m.sys || null); };
  // Korean particle after a word (받침 → 은/이, 없으면 는/가)
  // F-016: the particle by the word's last sound — a word that does not end in Hangul (물리명 · 숫자 · 영문) keeps the paired form ‘이(가)’, since its reading is not known
  window.josaAlt = (w, pair) => { const s = String(w == null ? '' : w), [a, b] = pair.split('/'); return /[가-힣]$/.test(s) ? josa(s, pair) : `${s}${a}(${b})`; };
  window.josa = (w, pair) => { const c = String(w).charCodeAt(String(w).length - 1); const has = c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 > 0; const [a, b] = pair.split('/'); return w + (has ? a : b); };
  /* R-09 · R-11: 소속(내부 · 외주 · 감리) · 사용 기한 · 조회 범위 — 범위는 소속에서 정하고 예외만 사유와 함께 */
  window.ACCT_KIND = { in: '내부', out: '외주', aud: '감리' };
  window.viewScopeOf = u => (u && u.viewScope) || (u && ['out', 'aud'].includes(u.kind) ? 'sys' : 'org');
  window.isoToday = () => { const t = window.MOCK_TODAY || new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  window.expiredUser = u => !!(u && u.until && u.until < isoToday());
  window.daysLeft = u => u && u.until ? Math.round((new Date(u.until) - new Date(isoToday())) / 86400000) : null;
  const APPR_PERMS = ['appr.da', 'appr.biz', 'appr.final', 'admin.confirm', 'cand.decide', 'dict.publish'];   // R-05: opened only after the person changed the temporary password
  { const me1 = USERS[ME.id], pgx = location.pathname; if (me1 && expiredUser(me1) && !/login\.html|error\.html/.test(pgx)) location.replace('login.html?expired=1'); }
  window.inScope = (u, sys) => { const s = u.systems || []; if (s.includes('전체')) return true; const c = sysCodeOf(sys);
    // WR3-02: a stored assignment that is a code of a permanently deleted system (dbm-sys-del) is never read again as a system NAME — a new system that happens to carry that name does not inherit the old assignee
    const own = x => (SYSLIST.some(y => y.code === x) ? x : (typeof window.sysCodeReserved === 'function' && sysCodeReserved(x)) ? null : sysCodeOf(x)); return s.some(x => own(x) === c); };   /* 25 §7: compared by system code */
  // can(user, permission, { system | area | doc }) — the only question every screen asks
  window.canUser = (u, pid, ctx) => {
    const p = PERMS.find(x => x.id === pid); if (!p || !u || u.status === 'stopped' || expiredUser(u)) return false;
    if (u.pwTemp && APPR_PERMS.includes(pid)) return false;
    const roles = u.roles || [];
    const roleOk = p.roles.includes('*') || p.roles.some(r => roles.includes(r)) || (p.extra || []).some(r => roles.includes(r));
    if (!roleOk) return false;
    if (p.scope === 'view') { if (pid === 'out.export' && ctx && !roles.some(r => ['da', 'owner', 'auditor'].includes(r))) return !!(ctx.system || ctx.area) && inScope(u, ctx.system ? sysCodeOf(ctx.system) : sysCodeOfArea(ctx.area));
      if (!ctx || viewScopeOf(u) === 'org' || (ctx.doc && ctx.doc.type === 'dict')) return true; const sk = ctx.system ? sysCodeOf(ctx.system) : ctx.area ? sysCodeOfArea(ctx.area) : ctx.doc ? ((ctx.doc.sysAt && ctx.doc.sysAt.code) || sysCodeOfArea(ctx.doc.area) || (ctx.doc.sys && sysCodeOf(ctx.doc.sys))) : null; return !!sk && inScope(u, sk); }   /* R-11: 사전 문서는 기관 전체 · 시스템을 모르면 막는다 */
    if (p.scope === 'area') { if (!ctx) return true; if (ctx.doc && ctx.doc.type !== 'model') return false; const ar = ctx.area || (ctx.doc && ctx.doc.area); const sk = ar ? ((ctx.doc && ctx.doc.sysAt && ctx.doc.sysAt.code) || sysCodeOfArea(ar)) : null; return !!ar && (u.areas || []).includes(ar) && !!sk && inScope(u, sk); }   /* FB-7: 할당 업무 영역 · 담당 시스템 안(영역 이동 뒤 남은 할당 무효, F7-04) · 모델 문서만(F7-10) */
    if (p.scope !== 'sys' || !ctx) return true;
    if (p.adminAll && roles.includes('admin')) return true;
    const d = ctx.doc; if (d && d.type === 'dict') return true;   // dictionary requests are agency-wide
    const sysKey = ctx.system ? sysCodeOf(ctx.system) : ctx.area ? sysCodeOfArea(ctx.area) : d ? ((d.sysAt && d.sysAt.code) || sysCodeOfArea(d.area) || (d.sys && sysCodeOf(d.sys))) : null;   /* Y-01: by code */
    return !!sysKey && inScope(u, sysKey);
  };
  window.can = (pid, ctx) => canUser(USERS[ME.id] || ME, pid, ctx);
  // whose turn: the document's step, the role for that step, and (model documents) the system in charge
  const daApprover = d => { const h = (d.hist || []).filter(x => x.step === 'da' && /승인/.test(x.act || '') && !/취소|실패/.test(x.act || '')).slice(-1)[0]; return h ? (h.whoId || (Object.values(USERS).find(u => u.name === h.who) || {}).id) : null; };
  const daIds = d => { const h = (d.hist || []).filter(x => x.step === 'da' && /승인/.test(x.act || '') && !/취소|실패/.test(x.act || '')).slice(-1)[0]; return h ? [h.whoId || (Object.values(USERS).find(u => u.name === h.who) || {}).id, h.forId].filter(Boolean) : []; };   /* the DA step's actual approver and whom they stood in for */
  window.daIds = daIds;
  const bizIds = d => { const h = (d.hist || []).filter(x => x.step === 'biz' && /승인/.test(x.act || '') && !/취소|실패/.test(x.act || '')).slice(-1)[0]; return h ? [h.whoId || (Object.values(USERS).find(u => u.name === h.who) || {}).id, h.forId].filter(Boolean) : []; };   /* FB-7: 업무 검토 실제 승인자(대리면 원 담당자도) */
  window.bizIds = bizIds;
  const actSelf = (u, d, step) => { if (!u || !d) return false; if (step === 'da') return canUser(u, 'appr.da', { doc: d }) && (d.req !== u.id || getOrg().selfAppr !== false); if (step === 'biz') return canUser(u, 'appr.biz', { doc: d }) && d.req !== u.id && !daIds(d).includes(u.id); if (step === 'final') return canUser(u, 'appr.final', { doc: d }) && d.req !== u.id && !daIds(d).includes(u.id) && !bizIds(d).includes(u.id); return false; };   /* R-06: 자기 승인 비허용이면 자기 신청은 내 차례가 아니다 */
  // R-08: 결재 위임 — someone away names a stand-in for a period; checked at run time, no re-delegation, the stand-in never approves their own request
  window.delegActive = x => !!(x && x.deleg && x.deleg.to && x.deleg.from <= isoToday() && isoToday() <= x.deleg.until && x.status !== 'stopped' && !expiredUser(x));
  window.delegFor = u => Object.values(USERS).filter(x => x.id !== u.id && delegActive(x) && x.deleg.to === u.id);
  window.canUserAct = (u, d, step) => { if (!u || !d || u.status === 'stopped' || expiredUser(u)) return false; if (actSelf(u, d, step)) return true;
    if (u.pwTemp || !(u.roles || []).includes(STEP_ROLE_ID[step])) return false;   // R-08: the stand-in has the same role
    if (step === 'biz' && !canUser(u, 'appr.biz', { doc: d })) return false;   /* F7-02: 업무 검토는 대리인도 그 영역 할당이 있어야 */
    return delegFor(u).some(x => actSelf(x, d, step) && d.req !== u.id && (step === 'da' || !daIds(d).includes(u.id)) && (step !== 'final' || !bizIds(d).includes(u.id))); };
  window.actingFor = (u, d, step) => actSelf(u, d, step) ? null : (canUserAct(u, d, step) ? delegFor(u).find(x => actSelf(x, d, step)) || null : null);
  window.delegCandidates = me => Object.values(USERS).filter(u => u.id !== me.id && u.status !== 'stopped' && !expiredUser(u) && !u.pwTemp && (u.kind || 'in') === 'in' && (me.roles || []).filter(r => ['da', 'biz', 'owner'].includes(r)).some(r => (u.roles || []).includes(r)));
  window.canActOn = d => !!d && LIVE_STEPS.includes(d.step) && canUserAct(USERS[ME.id] || ME, d, d.step);
  /* FB-7: 결재선 다음 단계 · 지난 단계 — 단계가 셋(DA → 업무 검토 → 최종)이 될 수 있다 */
  window.nextStep = d => { const L = d.line || ['da', 'final'], i = L.indexOf(d.step); return i >= 0 && i < L.length - 1 ? L[i + 1] : 'done'; };
  window.stepPassed = (d, s) => { const O = ['da', 'biz', 'final', 'done'], a = O.indexOf(d.step), b = O.indexOf(s); return a >= 0 && b >= 0 && a > b; };
  // who can take a step (active accounts only) — also the notification list
  window.approversFor = (d, step) => Object.values(USERS).filter(u => u.status !== 'stopped' && canUserAct(u, d, step));
  // steps of the line nobody could take (checked before submitting and after account changes)
  window.lineGaps = d => { const line = d.line || lineFor(d.type, d.area), d0 = Object.assign({ hist: [] }, d); const das = approversFor(d0, 'da'); if (!das.length) return line.slice();
    const needFinal = c => line.includes('final') || c.id === d.req;   // 자기 승인 adds a final step
    const bizOf = c => line.includes('biz') ? approversFor(Object.assign({}, d0, { step: 'biz', hist: [{ step: 'da', act: 'DA 승인', whoId: c.id }] }), 'biz').filter(b => b.id !== d.req && b.id !== c.id) : [null];   /* F7-07: 세 단계를 서로 다른 사람이 끝까지 */
    const finOK = (c, b) => approversFor(Object.assign({}, d0, { line: line.includes('final') ? line : line.concat(['final']), hist: [{ step: 'da', act: 'DA 승인', whoId: c.id }].concat(b ? [{ step: 'biz', act: '업무 검토 승인', whoId: b.id }] : []) }), 'final').some(f => f.id !== d.req && f.id !== c.id && (!b || f.id !== b.id));
    const ok = das.some(c => bizOf(c).some(b => !needFinal(c) || finOK(c, b)));
    if (ok) return []; return line.includes('biz') && !das.some(c => bizOf(c).length) ? ['biz'] : ['final']; };   /* R-06: a working DA → final pair, not just a head count per step */
  window.roleBadges = u => u.roles.map(r => `<span class="badge">${ROLE_NAME[r]}</span>`).join(' ');

  /* ================= v5 shared state layer =================
     One source of truth for documents, model versions/locks, upload batches,
     dictionary changes and notifications. Screens only read/write through these. */
  const J = (k, d) => { try { const v = JSON.parse(store.get(k, 'null')); return v == null ? d : v; } catch (e) { return d; } };
  const S = (k, v) => store.set(k, JSON.stringify(v));
  const clone = o => JSON.parse(JSON.stringify(o));
  const now = () => { const t = new Date(), d0 = window.MOCK_TODAY || t; return `${d0.getMonth() + 1}/${d0.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
  window.nowStr = now;

  /* ---- approval documents: new ID per request, history is append-only ---- */
  const DOCS0 = [
    // seed sample: the 120-row upload keeps only 3 representative rows (sample: true) — the UI says so instead of pretending 120 were applied
    { id: 'REQ-2026-0016', type: 'dict', title: '엑셀 일괄 — 용어 120건 (UP-2026-0007)', req: 'kim', step: 'da', n: 120, sample: true, date: '11/16 09:20', cc: [], reason: '요구사항관리 용어 1차 적재(엑셀 가져오기)', kind: 'excel', batch: 'UP-2026-0007', key: 'batch:UP-2026-0007:0', hist: [], sub: { new: 112, chg: 4, pick: 4, conflict: 0, unuse: 0, hold: 0, ex: 8 }, items: [{ k: 'term', name: '요구사항우선순위', abbr: 'DEMND_MATER_PRIOR', dom: '순위N3', act: '추가', row: 2 }, { k: 'term', name: '요구사항완료일자', abbr: 'DEMND_MATER_CMPTN_YMD', dom: '연월일C8', act: '추가', row: 3 }, { k: 'term', id: 'T-0411', name: '산출물명', act: '변경', chg: { 설명: ['산출물의 이름', '산출물의 공식 명칭'] }, row: 4 }] },
    { id: 'REQ-2026-0014', type: 'dict', title: '산출물제출일자 외 1건 등록', req: 'kim', step: 'da', n: 2, date: '11/17 15:02', cc: ['hyun'], reason: '요구사항관리 산출물 제출 관리 기능 추가', hist: [], items: [{ k: 'term', name: '산출물제출일자', abbr: 'DLVRBL_SBMSN_YMD', dom: '연월일C8', desc: '산출물을 발주처에 제출한 날짜', from: '구성 단어: 산출물 · 제출(공통 SBMSN) · 일자' }, { k: 'word', name: '품질검토', abbr: 'QLTRVW', eng: 'quality review', why: '업무 고유 복합어 — 품질 · 검토를 따로 쓰지 않고 감리 산출물의 품질검토를 한 단어로 관리' }] },
    { id: 'REQ-2026-0013', type: 'dict', title: "엔터티 용어 '산출물기본' 등록", req: 'kim', step: 'da', n: 1, date: '11/17 14:20', cc: [], reason: '산출물 관리 엔터티 추가', hist: [], items: [{ id: 'T-0430', name: '산출물기본', act: '추가', ent: 'rq:dlv' }] },   /* TP3019-R3-01: 신청한 엔터티의 식별자(영역:엔터티 id) */
    { id: 'REQ-2026-0012', type: 'dict', title: "단어 '수령자' 등록 (후보 전환)", req: 'lee', step: 'da', n: 1, date: '11/17 11:05', cc: ['kim'], reason: '후보 큐 4건 발생 — 수령자 RCPNT', key: 'cand:수령자', hist: [], items: [{ k: 'word', name: '수령자', abbr: 'RCPNT', eng: 'recipient', act: '추가', from: '후보 · 발생 위치 4곳' }] },
    { id: 'REQ-2026-0011', type: 'model', area: 'risk', ver: 2, title: '요구사항관리 › 리스크 v2 확정', req: 'park', step: 'da', n: 2, date: '11/16 18:02', cc: ['hyun'], reason: '리스크 등급 코드 추가', hist: [] },
    { id: 'REQ-2026-0010', type: 'dict', title: "도메인 '코드C2' 규격 변경", req: 'lee', step: 'final', n: 1, date: '11/16 17:05', cc: [], reason: '2자리 코드 허용 문자 확대', hist: [{ at: '11/16 17:40', who: '김모델', act: 'DA 승인', why: '', step: 'da' }], items: [{ id: 'D-0031', name: '코드C2', act: '변경', chg: { '허용 값': ['[A-Z]{2}', '[A-Z0-9]{2}'] } }] },
    { id: 'REQ-2026-0009', type: 'dict', title: '단어 3건 등록', req: 'park', step: 'da', n: 3, date: '11/16 09:12', cc: ['kim'], reason: '인사시스템 신규 화면', hist: [], items: [{ k: 'word', name: '교재', abbr: 'TXTBK' }, { k: 'word', name: '배부', abbr: 'DSTRB' }, { k: 'word', name: '수강', abbr: 'ATND' }] },
    { id: 'REQ-2026-0005', type: 'dict', title: '엑셀 일괄 — 단어 86건 (UP-2026-0006)', req: 'kim', step: 'done', n: 86, date: '11/14 17:45', cc: [], reason: '기관 단어 초기 적재', kind: 'excel', batch: 'UP-2026-0006', hist: [{ at: '11/14 18:00', who: '이데이터', act: 'DA 승인', step: 'da' }, { at: '11/15 09:10', who: '이현업', act: '최종 승인', step: 'final' }] },
    { id: 'REQ-2026-0003', type: 'model', area: 'rq', ver: 4, title: '요구사항관리 › 요구사항·프로젝트 v4 확정', req: 'park', step: 'done', n: 6, date: '11/03 10:00', cc: [], reason: 'v4 확정', hist: [{ at: '11/03 10:05', who: '이데이터', act: 'DA 승인', step: 'da' }, { at: '11/03 10:20', who: '최관리', act: '최종 승인', step: 'final' }] },
    // past documents referenced by dictionary history (so every history link opens a real document)
    { id: 'REQ-2026-0008', type: 'dict', title: "용어 '수주금액' 설명 변경", req: 'lee', step: 'done', n: 1, date: '11/16 14:40', cc: [], reason: '부가세 포함 명시', applied: { applied: 1, failed: [] }, hist: [{ at: '11/16 15:00', who: '김모델', act: 'DA 승인', step: 'da' }, { at: '11/16 15:10', who: '이현업', act: '최종 승인', step: 'final' }], items: [{ k: 'term', id: 'T-0201', name: '수주금액', act: '변경', chg: { 설명: ['수주한 금액', '계약 수주 금액(부가세 포함)'] } }] },
    { id: 'REQ-2026-0007', type: 'dict', title: "단어 '산출물' 외 용어 2건 등록", req: 'kim', step: 'done', n: 3, date: '11/17 11:40', cc: [], reason: '산출물 테이블 표준화', applied: { applied: 3, failed: [] }, hist: [{ at: '11/17 11:58', who: '김모델', act: 'DA 승인', step: 'da', self: true, why: '겸임 DA — 산출물 테이블 착수 일정' }, { at: '11/17 11:58', who: '시스템', act: '최종 승인 생략(기관 설정: 사전 최종 승인 끔 당시)', step: 'final' }], items: [{ k: 'word', name: '산출물', abbr: 'DLVRBL', act: '추가' }, { k: 'term', name: '산출물ID', abbr: 'DLVRBL_ID', dom: 'ID V10', act: '추가' }, { k: 'term', name: '산출물명', abbr: 'DLVRBL_NM', dom: '명V100', act: '추가' }] },
    { id: 'REQ-2026-0001', type: 'dict', title: "단어 '산출서' 사용 중지", req: 'lee', step: 'done', n: 1, date: '10/02 13:50', cc: [], reason: '산출물로 통합', applied: { applied: 1, failed: [] }, hist: [{ at: '10/02 14:00', who: '이데이터', act: 'DA 승인', step: 'da', self: true, why: '통합 결정 회의(10/01) 반영' }, { at: '10/02 14:20', who: '이현업', act: '최종 승인', step: 'final' }], items: [{ k: 'word', id: 'W-0099', name: '산출서', act: '미사용', why: '산출물로 통합' }] }
  ];
  // seed documents written before the full common standard: an open REQ-2026-0014 is brought in line with it (제출 = SBMSN; 검수 is a common word)
  const fixDocs = L => { (L || []).forEach(d => {
    // F-1238 · TP4010-03: 예전에 저장된 엑셀 일괄 결재 문서 제목의 ‘(파일 이름.xlsx)’를 묶음 ID로 — 원본 열람 권한이 없는 결재 열람자에게 파일 이름을 보이지 않는다(표시 · 검색 모두 이 제목을 씀)
    if (d.kind === 'excel' && d.batch && /\([^()]*\.(xlsx|xls|csv)\)\s*$/i.test(d.title || '')) d.title = d.title.replace(/\([^()]*\.(xlsx|xls|csv)\)\s*$/i, `(${d.batch})`);
    if (d.id === 'REQ-2026-0014' && !['done', 'rejected'].includes(d.step)) (d.items || []).forEach(it => { if (it.abbr === 'DLVRBL_SBMT_DATE') { it.abbr = 'DLVRBL_SBMSN_YMD'; it.from = '구성 단어: 산출물 · 제출(공통 SBMSN) · 일자'; } if (it.k === 'word' && it.name === '검수' && it.abbr === 'INSPCT') Object.assign(it, { name: '품질검토', abbr: 'QLTRVW', eng: 'quality review', why: '업무 고유 복합어 — 품질 · 검토를 따로 쓰지 않고 감리 산출물의 품질검토를 한 단어로 관리' }); }); }); return L; };
  window.getDocs = () => fixDocs(J('dbm-docs', clone(DOCS0)));
  window.saveDocs = d => { S('dbm-docs', d); if (window.refreshTop) window.refreshTop(); };
  window.myQueue = (docs) => docs.filter(d => canActOn(d));
  window.STEP_NAME = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인', done: '완료', withdrawn: '회수됨', rejected: '반려됨' };
  window.nextDocId = docs => 'REQ-2026-' + String(Math.max(...docs.map(d => +d.id.slice(-4))) + 1).padStart(4, '0');
  /* createDoc: requester = current user, fresh ID; same `key` while still in progress returns the existing doc (idempotent submit) */
  window.createDoc = o => {
    const docs = getDocs();
    if (o.key) { const ex = docs.find(d => d.key === o.key && LIVE_STEPS.includes(d.step)); if (ex) return { doc: ex, dup: true }; }
    // MD-10: an item already in an open request cannot be requested again (checked at write time, not only on screen)
    if (o.items) {
      const dict = getDict(), live = id => docs.some(x => x.id === id && LIVE_STEPS.includes(x.step));
      const busy = o.items.map(it => it.id && dict.find(x => x.id === it.id)).filter(d => d && d.pending && live(d.pending));
      const openNames = openItems().filter(x => opOf(x.it) === '추가');
      const nameBusy = o.items.filter(it => opOf(it) === '추가').map(it => openNames.find(x => x.it.name === it.name)).filter(Boolean);
      if (busy.length || nameBusy.length) return { doc: null, conflict: busy.map(d => `${d.name}(${d.pending})`).concat(nameBusy.map(x => `${x.it.name}(${x.doc})`)) };
      if (o.type === 'dict' && o.items.some(it => opOf(it) === '삭제')) { let bad = []; try { bad = checkDictDoc({ id: '(작성 중)', items: o.items, kind: o.kind }).filter(r => r.op === '삭제' && r.problems.length); } catch (er) { return { doc: null, conflict: ['신청 검사 중 오류 — 항목을 확인한 뒤 다시 신청하세요'], why: 'delete' }; }   /* F4-09 */ if (bad.length) return { doc: null, conflict: bad.map(r => `${r.name}(${r.problems[0]})`), why: 'delete' }; }   // F4-09: 삭제 규칙은 문서를 만들기 전에
    }
    // the approval line and the validation-policy version are frozen into the document when it is created
    const doc = Object.assign({ id: nextDocId(docs), req: ME.id, step: 'da', date: now(), cc: [], hist: [], n: 1, line: lineFor(o.type, o.area), policyVer: getPolicy().ver, submittedAt: today() + ' ' + now().split(' ')[1] }, o.type === 'model' ? { sys: sysOfArea(o.area) } : {}, o);
    docs.unshift(doc); saveDocs(docs);
    // items with an existing id become "pending" in the dictionary (MD-10: one open request per item)
    if (doc.items) { const dict = getDict(); doc.items.forEach(it => { const d = it.id && dict.find(x => x.id === it.id); if (d) d.pending = doc.id; }); saveDict(dict); }
    pushNotif({ to: approversFor(doc, 'da').filter(u => u.id !== ME.id).map(u => u.id), k: 'appr', t: `${doc.id} ${doc.type === 'model' ? '모델 확정' : '사전 신청'} — DA 승인 차례`, m: `${ME.name} · ${doc.title}`, href: `approvals.html?doc=${doc.id}` });
    return { doc, dup: false };
  };
  window.addHist = (doc, e) => { doc.hist = (doc.hist || []).concat([Object.assign({ at: now(), who: ME.name, whoId: ME.id }, e)]); };

  /* ---- model versions & locks: computed from documents, never from the URL ---- */
  const MODEL0 = { rq: { ver: 5, base: 4, name: '요구사항 · 프로젝트' }, risk: { ver: 2, base: 1, name: '리스크' } };
  /* systems (13): 요구사항관리 (original sample) and 통합ERP (business sample). Areas carry system; screens see the selected system's areas. */
  const SYS0 = [{ code: 'RQMS', name: '요구사항관리', db: 'Oracle 19c', schema: 'RQMS', desc: '요구사항 · 프로젝트 관리 시스템' }, { code: 'ERP', name: '통합ERP', db: 'Oracle 19c', schema: 'ERP', desc: '영업 · 구매 · 재고 · 생산 · 회계 · 인사 통합 시스템' }];
  const SYSLIST = J('dbm-systems', null) || clone(SYS0);   /* 25 C-3: registered systems are stored; DBMS is fixed at registration */
  window.SYSLIST = SYSLIST;
  window.saveSystems = () => S('dbm-systems', SYSLIST);
  /* 25 §7: 담당 시스템 is stored as system codes — accounts saved with names are converted once here */
  window.sysCodeOf = v => v === '전체' ? v : ((SYSLIST.find(s => s.code === v) || SYSLIST.find(s => s.name === v) || {}).code || v);
  window.sysNameOf = v => v === '전체' ? '전체' : ((SYSLIST.find(s => s.code === v) || SYSLIST.find(s => s.name === v) || {}).name || v);
  window.sysNames = list => (list || []).map(sysNameOf).join(', ');
  window.sysCodeOfArea = a => { const m = getAllModels()[a]; return m ? (m.system || 'RQMS') : null; };
  { let changed = false, resv = []; try { const L = JSON.parse(store.get('dbm-sys-del', '[]')); if (Array.isArray(L)) resv = L; } catch (er) { resv = []; }
    // WR3-02 (4회차): a stored value that is already a code — or the code of a permanently deleted system (dbm-sys-del) — is never read as a system NAME and rewritten to another system's code
    const toCode = v => (SYSLIST.some(s => s.code === v) || resv.includes(v) ? v : sysCodeOf(v));
    Object.values(USERS).forEach(u => { if (!Array.isArray(u.systems)) return; const c = [...new Set(u.systems.map(toCode))]; if (c.join() !== u.systems.join()) { u.systems = c; changed = true; } });
    if (Array.isArray(ME.systems)) ME.systems = [...new Set(ME.systems.map(toCode))];
    if (changed && store.get('dbm-users', null)) saveUsers(); }
  window.activeSystems = () => SYSLIST.filter(x => !x.off);
  window.curSys = () => { const c = store.get('dbm-sys', 'ERP'); const s0 = SYSLIST.find(s => s.code === c) || SYSLIST.find(s => !s.off) || SYSLIST[0];
    if (window.can && window.USERS && window.ME) { const pick = () => SYSLIST.find(s => !s.off && can('model.view', { system: s.code }));
      if (!can('model.view', { system: s0.code })) { const v = pick(); if (v) return v; }   /* R-11: 담당 시스템만 보는 계정은 담당 시스템으로 */
      if (s0.off && !can('settings')) { const v = pick(); if (v) return v; } }   /* UX4-02: 삭제(30일 보관) · 사용 중지한 시스템 — 되살릴 수 있는 사람(설정 권한)만 그대로 연다. 그 밖에는 볼 수 있는 다른 시스템으로 */
    return s0; };
  window.getAllModels = () => { const all = J('dbm-model', clone(MODEL0)), del = J('dbm-area-del', []); Object.keys(MODEL0).forEach(k => { if (!all[k] && !del.includes(k)) all[k] = clone(MODEL0[k]); }); del.forEach(k => { delete all[k]; }); return all; };
  const AREA_ORDER = ['e_hr', 'e_tr', 'e_fi', 'e_sd', 'e_mm', 'e_wm', 'e_pp'];
  window.getModels = () => { const c = curSys().code; const ent = Object.entries(getAllModels()).filter(([, m]) => (m.system || 'RQMS') === c && !m.off); ent.sort((a, b) => { const x = AREA_ORDER.indexOf(a[0]), y = AREA_ORDER.indexOf(b[0]); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); }); return Object.fromEntries(ent); };
  window.defArea = () => { const ks = Object.keys(getModels()); return ks.find(a => can('model.edit', { area: a })) || ks[0] || 'rq'; };   /* R-18: the first area I can work on */
  window.getModel = area => getAllModels()[area] || MODEL0.rq;
  /* new business area (system home [+ 업무 영역], DDL import): id, name, v1 working version, optional imported structure */
  window.addArea = (name, structure, meta) => {
    const all = getAllModels(), gone = J('dbm-area-del', []); let n = 1; while (all['a' + n] || gone.includes('a' + n)) n++; const id = 'a' + n;   // 영구 삭제한 영역의 id는 다시 쓰지 않는다(dbm-area-del에 남은 id를 쓰면 getAllModels가 새 영역을 지운다)
    all[id] = Object.assign({ ver: 1, base: 0, name, system: curSys().code, createdAt: new Date().toISOString() }, meta || {}); S('dbm-model', all);   // createdAt: 표준 맞추기가 이 영역 id로 남은 옛 가져오기 기록을 생성 시각과 비교해 무시한다(F-017 · id 재사용)
    if (structure) { S('dbm-area-seed-' + id, structure); setModelData(id, 1, Object.assign({}, structure, { rev: 0 })); }
    return id;
  };
  window.setModel = (area, m) => { const all = getAllModels(); if (m && m.purging && !m.del) { m = Object.assign({}, m); delete m.purging; }   // 되살린 영역에는 영구 삭제 표식을 남기지 않는다(WR4-02)
    all[area] = m; const ok = S('dbm-model', all);
    try { if (ok && m && !m.del) { const jr = todoGet().find(x => x.kind === 'area' && x.id === area); if (jr) areaTodoDrop(jr); } } catch (er) {}   // 삭제 상태가 풀렸으면 그 영역의 예전 영구 삭제 기록을 그 자리에서 걷는다
    return ok; };
  /* ---- 25 바로잡기: what an area has — decides delete (nothing) vs archive (history) and move (no confirmed copy) vs copy ---- */
  const sysNm = c => (SYSLIST.find(x => x.code === c) || {}).name || c;
  window.areaUse = id => {
    const all = getAllModels(), m = all[id] || {};
    const docs = getDocs().filter(d => d.type === 'model' && d.area === id);
    const refBy = Object.keys(all).filter(a => a !== id).filter(a => { try { return (modelOf(a, all[a].ver).E || []).some(e => e.ref && e.refArea === id); } catch (er) { return false; } });   /* archived areas count too (X-05) */
    let st = { E: [] }; try { st = modelOf(id, m.ver); } catch (er) {}
    const refsTo = [...new Set((st.E || []).filter(e => e.ref && e.refArea && e.refArea !== id).map(e => e.refArea))];
    return { confirmed: (m.base || 0) > 0, docs: docs.length, review: modelLock(id).state === 'review', refs: refBy.map(a => all[a].name + (all[a].off ? '(보관)' : '')), refBy, refsTo, ents: (st.E || []).filter(e => !e.ref).length };
  };
  window.areaHasHistory = u => u.confirmed || u.docs > 0 || u.refs.length > 0;
  /* X-04: every area action checks again at run time — permission, approval in progress */
  window.areaActWhy = (id, kind) => {
    const m = getAllModels()[id]; if (!m) return '업무 영역을 찾지 못했습니다 — 다른 곳에서 지웠을 수 있습니다';
    if (liveRoleChanged()) return '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요';
    if (kind === 'info') return liveCan('area.info', { area: id }) ? '' : '이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)';
    if (!liveCan('area.manage')) return '업무 영역 옮기기 · 복제 · 사용 중지 · 삭제는 Admin만 할 수 있습니다';
    if (kind !== 'restore' && modelLock(id).state === 'review') return '결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요';
    if (kind === 'restore') return areaSysOffWhy(id);   // F-1904 · D-196: 권한 다음에 시스템 상태 — 꺼진 시스템 아래 영역은 다시 사용 · 되살리기를 막는다(시스템을 함께 켜지 않음)
    return '';
  };
  /* F-1904 · D-196: 영역이 속한 시스템이 사용 중지(또는 삭제 30일 보관)면 [다시 사용] · [되살리기]의 이유. 동사는 영역 상태로 — 삭제됨이면 '되살릴', 사용 중지면 '다시 사용할' */
  window.areaSysOffWhy = id => {
    const m = getAllModels()[id]; if (!m) return '';
    const s = SYSLIST.find(x => x.code === (m.system || 'RQMS')); if (!s || !s.off) return '';
    const can0 = m.del ? '되살릴' : '다시 사용할';
    return s.del ? `시스템 ‘${s.name}’이(가) 삭제(30일 보관)돼 있어 이 영역을 ${can0} 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 되살리세요`
      : `시스템 ‘${s.name}’이(가) 사용 중지돼 있어 이 영역을 ${can0} 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요`;
  };
  /* X-10: one name per system, archived areas included */
  window.areaNameTaken = (name, code, except) => Object.entries(getAllModels()).some(([k, m]) => k !== except && (m.system || 'RQMS') === code && m.name === name);
  window.saveAreaInfo = (id, info) => {
    if (areaActWhy(id, 'info')) return 0;
    const all = getAllModels(), m = all[id];
    const un = v => (USERS[v] || {}).name || '—', LB = { name: '이름', desc: '설명', owner: '담당' };
    const ch = ['name', 'desc', 'owner'].filter(k => (m[k] || '') !== (info[k] || '')).map(k => `${LB[k]} ${k === 'owner' ? un(m[k]) : m[k] || '—'} → ${k === 'owner' ? un(info[k]) : info[k] || '—'}`);
    Object.assign(m, info); S('dbm-model', all);
    if (ch.length) pushAudit({ act: '업무 영역 정보 수정', target: `${m.name} (${id})`, why: ch.join(' · ') });
    return ch.length;
  };
  window.archiveArea = (id, why) => { if (areaActWhy(id, 'off')) return false; const all = getAllModels(), m = all[id]; m.off = true; m.offAt = now(); m.offBy = ME.name; m.offWhy = why; S('dbm-model', all); pushAudit({ act: '업무 영역 사용 중지', target: `${m.name} (${id})`, why }); return true; };
  window.restoreArea = id => { if (areaActWhy(id, 'restore')) return false; const all = getAllModels(), m = all[id]; if (Object.entries(all).some(([k, x]) => k !== id && !x.off && (x.system || 'RQMS') === (m.system || 'RQMS') && x.name === m.name)) return false;
    delete m.off; delete m.offAt; delete m.offBy; delete m.offWhy; S('dbm-model', all); pushAudit({ act: '업무 영역 다시 사용', target: `${m.name} (${id})` }); return true; };
  /* deleteArea(id, log?) — 영구 삭제. log = 감사 기록 이름(문자열) 또는 { act, why } — 30일 보관 뒤의 영구 삭제는 '업무 영역 영구 삭제'로 남긴다(W-6) */
  /* WR2-06: liveCan(perm, ctx?) — 실행 직전의 권한 판정. 열린 탭의 ME가 아니라 **저장소의 지금 계정 · 역할**로 다시 본다(다른 탭에서 계정을 바꿨거나 역할 · 담당을 회수했으면 false).
     영역 · 시스템의 정리 · 되살리기 · 영구 삭제처럼 되돌리기 어려운 일을 하는 함수와 화면이 실행 직전에 부른다 */
  window.liveCan = (pid, ctx) => { try { if (liveRoleChanged()) return false; const u = freshUser(); return !!u && can(pid, ctx) && canUser(u, pid, ctx); } catch (er) { return false; } };
  const areaDataKeys = id => { const out = []; try { Object.keys(localStorage).forEach(k => { if (['dbm-mdata-', 'dbm-imports-', 'dbm-cps-', 'dbm-who-'].some(p => k.startsWith(`${p}${id}-v`)) || k === 'dbm-area-seed-' + id) out.push(k); }); } catch (er) {} return out; };
  /* 수정 3회차 — 여러 키에 걸친 쓰기의 원칙: **쓰기마다 성공을 확인하고, 실패하면 되돌리고 성공 처리(목록 · 감사 · 안내)를 하지 않는다.**
     중간에 멈출 수 있는 영구 삭제는 ‘할 일 기록’(키 dbm-purge-todo = [{ kind: 'area' | 'sys', id, name, act, target, why, sys, who, audited? }])에 **먼저** 적고, 끝까지 마친 뒤에 지운다.
     다음에 페이지를 열 때 그 기록을 보고 남은 단계(감사가 아직이면 감사부터)를 이어서 한다 — 감사 없이 작업본이 지워지는 일이 없다(WR2-07) */
  const PURGE_TODO = 'dbm-purge-todo', todoGet = () => { const L = J(PURGE_TODO, []); return Array.isArray(L) ? L.filter(x => x && typeof x === 'object') : []; };
  const todoPut = L => { try { if (L.length) return S(PURGE_TODO, L); localStorage.removeItem(PURGE_TODO); return localStorage.getItem(PURGE_TODO) === null; } catch (er) { return false; } };
  const todoOff = (kind, id) => todoPut(todoGet().filter(x => !(x.kind === kind && x.id === id)));
  const todoMark = (kind, id, f) => todoPut(todoGet().map(x => (x.kind === kind && x.id === id ? Object.assign({}, x, f) : x)));
  const rawModels = () => { const r = J('dbm-model', null); return r && typeof r === 'object' ? r : {}; };
  const audOf = jr => Object.assign(jr.sys ? { who: '시스템', whoId: 'system' } : jr.who ? { who: jr.who.name, whoId: jr.who.id } : {}, { act: jr.act, target: jr.target, why: jr.why });
  /* 영역 영구 삭제의 순서 — ⓪ 할 일 기록 ① 지운 id 예약(dbm-area-del) ② 영역 정보에서 뺌 ③ 감사 — 모두 **쓰기가 확인된 뒤에만** ④ 작업본 · 가져오기 이력 · 작업본 시점 · 변경자 기록 키를 지우고 ⑤ 할 일 기록을 지운다.
     처음 시도에서 ① ~ ③이 실패하면 되돌리고 false(아무것도 지우지 않는다) — 되돌린 것이 확인돼야 할 일 기록을 지운다. 이어서 하던 것(기록이 있음)은 되돌리지 않고 멈춘다 — 다음에 다시.
     수정 4회차 (WR4-02): 이어서 하기 전에 **영역의 지금 상태**를 본다 — 영역 정보가 남아 있는데 더는 삭제(30일 보관) 상태가 아니면(Admin이 되살렸다 · 자동 정리인데 보관 기간이 남았다) 지우지 않고,
       이 정리가 넣은 id 예약을 걷고 할 일 기록만 지운다(되살리기와 영구 삭제 재개가 겹쳐도 한쪽만 끝난다) */
  /* 수정 5회차 (WR4-02): 할 일 기록은 **그 삭제 건**의 것이다 — 기록을 만들 때 영역 정보에 표식(purging = 기록의 tok)을 함께 적고, 이어서 할 때는 영역 정보의 표식이 기록의 tok과 같을 때만 이어 간다.
     되살리면(setModel로 삭제 상태가 풀리면) 표식과 기록을 그 자리에서 걷는다. 되살린 뒤 다시 30일 보관으로 보낸 영역은 새 삭제 건이라 표식이 없다 → 예전 기록은 지우기만 한다(새 만료일 전에 지우지 않는다) */
  const areaTodoValid = jr => { const m = rawModels()[jr.id] || getAllModels()[jr.id]; if (!m) return true;   // 영역 정보가 이미 지워졌다 — 남은 단계(감사 · 작업본 키)만 한다
    return !!m.del && !!jr.tok && m.purging === jr.tok && (!jr.sys || (!!m.purgeAt && String(m.purgeAt) < isoToday())); };
  const areaUnreserve = id => { try { const g0 = J('dbm-area-del', []), g1 = Array.isArray(g0) ? g0 : []; if (!g1.includes(id)) return true; const g = g1.filter(x => x !== id); if (g.length) return S('dbm-area-del', g); localStorage.removeItem('dbm-area-del'); return localStorage.getItem('dbm-area-del') === null; } catch (er) { return false; } };
  const areaUnmark = (id, tok) => { try { const raw = rawModels(); if (!raw[id] || !raw[id].purging || (tok && raw[id].purging !== tok)) return true; const all = getAllModels(); if (!all[id]) all[id] = raw[id]; all[id] = Object.assign({}, all[id]); delete all[id].purging; return S('dbm-model', all); } catch (er) { return false; } };
  const areaTodoDrop = jr => { let ok = true; if (rawModels()[jr.id]) { if (!areaUnreserve(jr.id)) ok = false; if (!areaUnmark(jr.id, jr.tok)) ok = false; } return ok && todoOff('area', jr.id); };   // 살아 있는 영역의 id가 예약 목록에 남으면 영역이 가려진다 — 예약 · 표식부터 걷는다
  const dropAreaData = (id, m, lg, sys) => { let mod0 = null, del0 = null; try { mod0 = localStorage.getItem('dbm-model'); del0 = localStorage.getItem('dbm-area-del'); } catch (er) { return false; }
    let jr = todoGet().find(x => x.kind === 'area' && x.id === id); const resume = !!jr;
    if (resume && !areaTodoValid(jr)) { areaTodoDrop(jr); return false; }
    if (!jr) { jr = { kind: 'area', id, name: m.name, tok: 'pg_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), sys: !!sys, who: sys ? null : { name: ME.name, id: ME.id }, act: lg.act || '업무 영역 삭제', target: `${m.name} (${id})`, why: lg.why || '이력 없음 — 엔터티와 함께 삭제', at: Date.now() };
      if (!todoPut(todoGet().concat([jr]))) return false;
      { const a0 = getAllModels(); if (a0[id]) { a0[id] = Object.assign({}, a0[id], { purging: jr.tok }); if (!S('dbm-model', a0) || (rawModels()[id] || {}).purging !== jr.tok) { try { if (mod0 == null) localStorage.removeItem('dbm-model'); else localStorage.setItem('dbm-model', mod0); } catch (er) {} todoOff('area', id); return false; } } } }   // 이 삭제 건의 표식
    const back = () => { if (resume) return false; let same = true;
      try { if (del0 == null) localStorage.removeItem('dbm-area-del'); else localStorage.setItem('dbm-area-del', del0); } catch (er) {} try { if (mod0 == null) localStorage.removeItem('dbm-model'); else localStorage.setItem('dbm-model', mod0); } catch (er) {}
      try { same = localStorage.getItem('dbm-area-del') === del0 && localStorage.getItem('dbm-model') === mod0; } catch (er) { same = false; }
      if (same) todoOff('area', id);   // 되돌린 것이 확인됐을 때만 할 일 기록을 지운다 — 아니면 남겨 두고 다음에 (지금 상태를 보고) 이어서 한다
      return false; };
    const gone0 = J('dbm-area-del', []), gone = Array.isArray(gone0) ? gone0 : [];
    if (!gone.includes(id) && !S('dbm-area-del', gone.concat([id]))) return back();   /* X-05: recorded so seed data never brings it back */
    if (rawModels()[id] || getAllModels()[id]) { const all = getAllModels(); delete all[id]; if (!S('dbm-model', all) || rawModels()[id] || getAllModels()[id]) return back(); }
    if (!jr.audited) { if (pushAudit(audOf(jr)) === false) return back(); todoMark('area', id, { audited: 1 }); }
    areaDataKeys(id).forEach(k => { try { localStorage.removeItem(k); } catch (er) {} });
    if (!areaDataKeys(id).length) todoOff('area', id);   // 키가 남았으면 기록을 두고 다음에 마저 지운다(감사는 이미 남았다)
    return true; };
  window.deleteArea = (id, log) => {
    if (areaActWhy(id, 'off')) return false; const all = getAllModels(), m = all[id]; if (areaHasHistory(areaUse(id))) return false;
    return dropAreaData(id, m, typeof log === 'string' ? { act: log } : (log || {}));
  };
  /* WR-08 (W-6): 삭제(30일 보관) 기간이 끝난 업무 영역의 자동 영구 삭제 — 누가 열든(역할과 무관) 페이지를 열 때 한 번 돈다(구현은 서버 예약 작업).
     기준: m.del && m.purgeAt < isoToday(). 감사 로그의 한 사람 = ‘시스템’, act ‘업무 영역 자동 영구 삭제’. 결재 중이거나 확정본 · 결재 이력 · 참조가 생긴 영역은 건드리지 않는다(Admin이 처리).
     먼저 지난번에 멈춘 영구 삭제(할 일 기록)를 이어서 한다 — 그 영역이 아직 삭제(30일 보관) 상태일 때만. purgeExpiredAreas() → 끝까지 마친 영역 이름 목록 */
  window.purgeExpiredAreas = () => { const day = isoToday(), out = [], seen = new Set();
    todoGet().filter(x => x.kind === 'area').forEach(jr => { seen.add(jr.id); try { if (dropAreaData(jr.id, { name: jr.name }, jr, jr.sys)) out.push(jr.name); } catch (er) {} });
    let all = {}; try { all = Object.assign({}, getAllModels(), rawModels()); } catch (er) { return out; }
    Object.entries(all).forEach(([id, m]) => { if (seen.has(id) || !m || !m.del || !m.purgeAt || !(String(m.purgeAt) < day)) return;
      try { const u = areaUse(id); if (u.review || areaHasHistory(u)) return;
        if (dropAreaData(id, m, { act: '업무 영역 자동 영구 삭제', why: `삭제(30일 보관) 기간 만료 · 예정일 ${m.purgeAt} · 엔터티 ${u.ents || 0}개와 작업 내용 영구 삭제(자동)` }, true)) out.push(m.name); } catch (er) {} });
    return out; };
  /* 시스템 영구 삭제 — 자동 정리(purgeExpiredSystems)와 설정 화면의 수동 영구 삭제가 **같은 절차 하나**(sysPurge)를 쓴다(WR3-02 · WR3-03 · WR2-05).
     sysCodeReserved(code) — 영구 삭제한 시스템 코드(키 dbm-sys-del = [코드])는 다시 등록하지 못한다(등록 화면이 읽는다). 권한 범위 판정(inScope) · 담당 값 정리도 예약된 코드를 시스템 ‘이름’으로 다시 해석하지 않는다.
     sysRefsClean(s, dry?) → { ok, users, projects, text, removed } — 그 시스템을 가리키던 담당 배정(사용자 systems) · 사업 대상 시스템을 지운다. **저장소의 지금 목록**을 읽어 거기 있는 계정 · 사업만 고치고
       (다른 탭에서 지운 계정을 되살리지 않는다 — WR3-04), 쓴 뒤 다시 읽어 확인한다(ok). 쓰기가 안 된 쪽은 이 탭의 값도 그대로 둔다. removed = 실제로 뺀 것 { users: { <id>: [값] }, projects: [{ i, name, vals }] }. dry = 세기만.
     sysRefsUndo(removed) → true | false — 뺀 배정을 지금 목록에 도로 넣는다(그사이의 다른 변경은 그대로). sysDropRefs(s, dry?) = 글만(2회차 이름)
     sysPurge(code, { auto?, act?, why? }) → { ok, why?, name, refs } — ⓪ 할 일 기록 ① 코드 예약 ② 담당 배정 정리(저장 확인) ③ 목록에서 뺌(저장 확인) ④ 감사(who = 자동이면 ‘시스템’) — 앞 단계가 확인돼야 다음으로.
       수정 4회차 (WR4-01): 어느 단계든 실패하면 **이미 한 것을 모두 되돌린다**(목록 · 담당 배정 · 사업 대상 시스템 · 코드 예약 — 무엇을 했는지는 할 일 기록의 done에 적혀 있다) → ok: false.
         되돌린 것이 모두 확인돼야 할 일 기록을 지운다. 아니면 기록에 ‘되돌리는 중’(phase: 'undo')을 남겨 다음에 페이지를 열 때 이어서 되돌린다. 끝까지 성공한 뒤에만 기록을 지운다.
       (WR4-02) 이어서 하기 전에 시스템의 지금 상태를 본다 — 되살렸거나(삭제 상태가 아님) 자동 정리인데 보관 기간이 남았으면 지우지 않고, 이 절차가 한 것을 되돌린 뒤 기록을 지운다.
       그 시스템에 업무 영역이 남아 있으면 하지 않는다. 수동일 때 권한은 부르는 화면이 liveCan('settings')로 먼저 본다
     purgeExpiredSystems() → 끝까지 마친 시스템 이름 목록(s.del && s.purgeAt < isoToday() + 지난번에 멈춘 것) — 페이지를 열 때 영역 정리 바로 뒤에 한 번 */
  window.sysCodeReserved = code => { const L = J('dbm-sys-del', []); return Array.isArray(L) && L.includes(code); };
  /* F-032 (사람 확인 2026-12-01 — 권장안): 영구 삭제한 시스템 코드는 기본으로 예약(다시 등록 불가)이지만, Admin이 확인하면 예약을 풀 수 있다.
     sysCodeRelease(code) → { ok, why? } — 실행 직전 다시 본다: ① 예약돼 있나 ② 같은 코드의 시스템이 목록에 없나 ③ 그 코드의 영구 삭제가 끝났나(할 일 기록 dbm-purge-todo에 없음)
       ④ 그 코드를 가리키는 담당 배정(사용자 담당 시스템 · 사업 대상 시스템)이 하나도 없나 — 남아 있으면 풀지 않는다(옛 담당자 권한이 새 시스템으로 넘어가지 않게).
     예약을 지우고 다시 읽어 확인 → 감사(시스템 코드 예약 해제). 감사를 남기지 못하면 예약을 도로 넣고 ok: false. 권한(settings)은 부르는 화면이 liveCan으로 먼저 본다 */
  window.sysCodeRelease = code => { if (!sysCodeReserved(code)) return { why: '이미 예약이 풀렸습니다 — 새로고침하세요' };
    if (sysInList(code)) return { why: '같은 코드의 시스템이 목록에 있습니다 — 영구 삭제가 끝난 코드만 풀 수 있습니다' };
    if (todoGet().some(x => x.kind === 'sys' && x.id === code)) return { why: '이 코드의 영구 삭제가 아직 끝나지 않았습니다 — 페이지를 다시 연 뒤 시도하세요' };
    const d = sysRefsClean({ code, name: code }, true); if (d.users || d.projects) return { why: `이 코드를 가리키는 담당 배정이 남아 있습니다(사용자 ${d.users}명 · 사업 ${d.projects}건) — 배정을 먼저 정리하세요` };
    /* DB 카탈로그 1회차 (R-15 · CAT-9 사람 확인 2026-12-01 — 권장안): 영구 삭제한 시스템의 카탈로그 원천 · 판은 지우지 않고 보관한다. 그 코드의 원천이 남아 있으면 예약을 풀지 않는다
       (옛 판이 같은 코드의 새 시스템에 붙지 않게). 키가 없으면 dbcat.js의 시드 원천(RQMS · ERP 운영)으로 본다 */
    { let cs = null; try { cs = JSON.parse(store.get('dbm-dbcat-src', 'null')); } catch (er) { cs = null; } const n = (Array.isArray(cs) ? cs : [{ sys: 'RQMS' }, { sys: 'ERP' }]).filter(x => x && x.sys === code).length;
      if (n) return { why: `이 코드의 DB 카탈로그 원천 ${n}개가 남아 있습니다 — 영구 삭제한 시스템의 카탈로그는 보관하므로 이 코드는 다시 쓸 수 없습니다` }; }
    if (!sysResvOff(code)) return { why: '예약을 풀지 못했습니다(저장 실패) — 아무것도 바꾸지 않았습니다' };
    if (pushAudit({ act: '시스템 코드 예약 해제', target: code, why: '영구 삭제한 시스템의 코드를 다시 쓸 수 있게 함(Admin 확인) · 남은 담당 배정 없음 확인' }) === false) { sysResvPut(code); return { why: '감사 로그를 남기지 못해 예약을 되돌렸습니다 — 저장 공간을 확인하세요' }; }
    return { ok: true }; };
  window.sysRefsClean = (s, dry) => { const hit = x => x === s.code || x === s.name, who = [], removed = { users: {}, projects: [] }; let ok = true, pj = 0, db = null;
    try { reloadUsers(); } catch (er) {} try { db = JSON.parse(store.get('dbm-users', 'null')); } catch (er) { db = null; }
    const stored = !!(db && typeof db === 'object'), src = stored ? db : clone(USERS), ch = {};   // 저장된 목록(다른 탭의 삭제 · 변경까지) — 없으면 지금 목록의 사본
    Object.keys(src).forEach(k => { const u = src[k]; if (!u || !Array.isArray(u.systems) || !u.systems.some(hit)) return; who.push(u.name || k); ch[k] = u.systems.filter(hit); if (dry) return; u.systems = u.systems.filter(x => !hit(x)); });
    if (dry) removed.users = ch;   // dry = 무엇을 뺄지(계획) — sysPurge가 하기 전에 할 일 기록에 적어 둔다
    else if (who.length) { let chk = null, wrote = store.set('dbm-users', JSON.stringify(src)); if (wrote) { try { chk = JSON.parse(store.get('dbm-users', 'null')); } catch (er) { chk = null; } wrote = !!chk && !Object.values(chk).some(u => u && Array.isArray(u.systems) && u.systems.some(hit)); }
      if (wrote) { removed.users = ch; Object.keys(ch).forEach(k => { if (USERS[k]) USERS[k].systems = src[k].systems.slice(); }); if (window.ME && ch[ME.id] && Array.isArray(ME.systems)) ME.systems = ME.systems.filter(x => !hit(x)); } else ok = false; }
    try { const P = getProjects(), pc = []; P.forEach((p, i) => { if (p && Array.isArray(p.systems) && p.systems.some(hit)) { pj++; pc.push({ i, name: p.name || '', vals: p.systems.filter(hit) }); if (!dry) p.systems = p.systems.filter(x => !hit(x)); } });
      if (dry) removed.projects = pc; else if (pj) { if (saveProjects(P) && !getProjects().some(p => p && Array.isArray(p.systems) && p.systems.some(hit))) removed.projects = pc; else ok = false; } } catch (er) { ok = false; }
    return { ok, users: who.length, projects: pj, removed, text: `코드 ${s.code} 예약(다시 등록 불가)${who.length ? ` · 담당 배정 정리 ${who.length}명(${who.join(', ')})` : ''}${pj ? ` · 사업 대상 시스템 정리 ${pj}건` : ''}` }; };
  window.sysRefsUndo = removed => { let ok = true; const ru = (removed && removed.users) || {}, rp = (removed && removed.projects) || [], ids = Object.keys(ru);
    if (ids.length) { let db = null; try { reloadUsers(); db = JSON.parse(store.get('dbm-users', 'null')); } catch (er) { db = null; } const src = db && typeof db === 'object' ? db : clone(USERS), back = {};
      ids.forEach(k => { const u = src[k]; if (!u) return; const cur = Array.isArray(u.systems) ? u.systems : []; if (cur.includes('전체')) return; const add = ru[k].filter(v => !cur.includes(v)); if (!add.length) return; u.systems = cur.concat(add); back[k] = u.systems; });
      if (Object.keys(back).length) { let chk = null, wrote = store.set('dbm-users', JSON.stringify(src)); if (wrote) { try { chk = JSON.parse(store.get('dbm-users', 'null')); } catch (er) { chk = null; } wrote = !!chk && Object.keys(back).every(k => chk[k] && ru[k].every(v => (chk[k].systems || []).includes(v))); }
        if (wrote) Object.keys(back).forEach(k => { if (USERS[k]) USERS[k].systems = back[k].slice(); if (window.ME && ME.id === k) ME.systems = back[k].slice(); }); else ok = false; } }
    if (rp.length) { try { const P = getProjects(); let n = 0; rp.forEach(r => { const p = P[r.i] && (P[r.i].name || '') === r.name ? P[r.i] : P.find(x => x && (x.name || '') === r.name); if (!p) return; const cur = Array.isArray(p.systems) ? p.systems : [], add = r.vals.filter(v => !cur.includes(v)); if (add.length) { p.systems = cur.concat(add); n++; } }); if (n && !saveProjects(P)) ok = false; } catch (er) { ok = false; } }
    return ok; };
  window.sysDropRefs = (s, dry) => sysRefsClean(s, dry).text;
  /* 수정 5회차 (WR4-01 · WR4-02) — sysPurge의 순서와 이어서 하기:
       · 할 일 기록에 **하려는 것을 먼저** 적는다: 뺄 담당 배정(plan.refs) · 시스템 사본(sysObj) · 지금 단계(step). 그다음 실행하고, 저장소를 다시 읽어 확인한다.
       · 이어서 할 때 · 되돌릴 때는 기록의 ‘했다’ 표시가 아니라 **저장소의 실제 상태**(목록에 있나 · 예약에 있나 · 배정이 남았나)를 보고 판단한다.
           목록에 없다 = 목록에서 빼는 단계까지 갔다 → 남은 단계(예약 · 배정 정리 · 감사)를 마저 한다. 되돌려야 하면 시스템 사본을 목록에 **도로 넣은 뒤에만** 배정 · 예약을 푼다(시스템은 사라졌는데 배정만 돌아오고 예약이 풀리는 일이 없다).
       · 기록은 **그 삭제 건**의 것이다: 시스템 정보에 표식(purging = 기록의 tok)을 적고, 목록에 있는 시스템의 표식이 기록과 같을 때만 이어 간다. 되살리면(updateSystems로 삭제 상태가 풀리면) 표식 · 기록 · 예약을 걷고 뺀 배정을 돌려놓는다.
         되살린 뒤 다시 삭제한 시스템은 새 삭제 건이다 → 예전 기록은 되돌리고 지우기만 한다 */
  const sysResvHas = code => sysCodeReserved(code);
  const sysResvPut = code => { if (sysResvHas(code)) return true; const L0 = J('dbm-sys-del', []); return S('dbm-sys-del', (Array.isArray(L0) ? L0 : []).concat([code])) && sysResvHas(code); };
  const sysResvOff = code => { try { if (!sysResvHas(code)) return true; const L = J('dbm-sys-del', []).filter(y => y !== code); if (L.length) S('dbm-sys-del', L); else localStorage.removeItem('dbm-sys-del'); } catch (er) {} return !sysResvHas(code); };
  const sysInList = code => { try { return (J('dbm-systems', null) || clone(SYS0)).find(y => y && y.code === code) || null; } catch (er) { return null; } };
  // 살아 있는(삭제 상태가 아닌 · 다른 삭제 건의) 시스템에 걸린 예전 기록을 걷는다: 뺀 배정을 돌려놓고, 예약을 풀고, 기록을 지운다
  const sysTodoCancel = jr => { let ok = true; if (!sysInList(jr.id)) return false; if (jr.plan && jr.plan.refs && !sysRefsUndo(jr.plan.refs)) ok = false; if (!sysResvOff(jr.id)) ok = false; if (ok) ok = todoOff('sys', jr.id); else todoMark('sys', jr.id, { phase: 'undo' }); return ok; };
  window.sysPurge = (code, opt) => { const o = opt || {}, day = isoToday(), inList = () => sysInList(code), syncMem = () => { try { const fr = J('dbm-systems', null) || clone(SYS0); SYSLIST.splice(0, SYSLIST.length, ...fr); } catch (er) {} };
    let jr = todoGet().find(x => x.kind === 'sys' && x.id === code); const resume = !!jr;
    const mark = f => { Object.assign(jr, f); return todoMark('sys', code, f); };
    const merge = (a, b) => { const out = { users: Object.assign({}, (a && a.users) || {}), projects: ((a && a.projects) || []).slice() }; Object.keys((b && b.users) || {}).forEach(k => { out.users[k] = [...new Set((out.users[k] || []).concat(b.users[k]))]; }); ((b && b.projects) || []).forEach(p => { if (!out.projects.some(q => q.name === p.name && q.i === p.i)) out.projects.push(p); }); return out; };
    // 되돌린다(저장소의 실제 상태를 보고): 목록에 없으면 시스템 사본을 도로 넣고 → 뺀 배정을 돌려놓고 → 목록에 있을 때만 예약을 푼다. 모두 확인되면 기록을 지우고, 아니면 ‘되돌리는 중’으로 남긴다
    const undo = why => { let ok = true;
      if (!inList() && jr.sysObj) { updateSystems(ls => { if (!ls.some(y => y && y.code === code)) ls.push(clone(jr.sysObj)); }); if (!inList()) ok = false; }
      else if (inList() && inList().purging === jr.tok) updateSystems(ls => { const y = ls.find(z => z && z.code === code); if (!y) return false; delete y.purging; });
      syncMem();
      if (inList()) { if (jr.plan && jr.plan.refs && !sysRefsUndo(jr.plan.refs)) ok = false; if (!sysResvOff(code)) ok = false; } else ok = false;   // 목록에 도로 넣지 못했으면 배정 · 예약은 그대로 둔다(옛 코드가 다시 쓰이지 않게)
      if (ok) ok = todoOff('sys', code); else todoMark('sys', code, { phase: 'undo' });
      return { ok: false, why, undone: ok }; };
    if (resume && jr.phase === 'undo') return undo('지난번에 멈춘 영구 삭제를 되돌렸습니다');
    const x = inList();
    if (!resume) { if (!x || !x.del) return { ok: false, why: '삭제(30일 보관)한 시스템이 아닙니다 — 이미 되살렸거나 영구 삭제했습니다' }; }
    else if (x && !(x.del && !!jr.tok && x.purging === jr.tok && (!jr.sys || (!!x.purgeAt && String(x.purgeAt) < day)))) return undo('되살렸거나 다시 삭제한 시스템입니다 — 예전 영구 삭제 기록은 걷었습니다(지우지 않았습니다)');
    const sx = x || jr.sysObj || { code, name: jr.name };   // (이어서 하는데 목록에 없다 = 목록에서 빼는 단계까지 갔다 — 남은 단계를 마저 한다)
    if (Object.values(Object.assign({}, getAllModels(), rawModels())).some(m => m && (m.system || 'RQMS') === code)) return resume ? undo('이 시스템에 업무 영역이 남아 있습니다 — 영역부터 정리하세요') : { ok: false, why: '이 시스템에 업무 영역이 남아 있습니다 — 영역부터 정리하세요' };
    if (!resume) { const dry = sysRefsClean(sx, true), obj = clone(sx); delete obj.purging;
      jr = { kind: 'sys', id: code, name: sx.name, purgeAt: sx.purgeAt || '', tok: 'pg_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), sysObj: obj, plan: { refs: dry.removed }, step: 'start', sys: !!o.auto, who: o.auto ? null : { name: ME.name, id: ME.id }, act: o.act || (o.auto ? '시스템 자동 영구 삭제' : '시스템 영구 삭제'), target: `${sx.name} (${code})`,
        why: `${o.why || (o.auto ? `삭제(30일 보관) 기간 만료 · 예정일 ${sx.purgeAt} · 시스템 정보 영구 삭제(자동)` : `삭제(30일 보관) 중 즉시 영구 삭제 · 예정일 ${sx.purgeAt}`)} · ${dry.text}`, at: Date.now() };
      if (!todoPut(todoGet().concat([jr]))) { jr = null; return { ok: false, why: '기록하지 못했습니다(저장 공간 등) — 지우지 않았습니다' }; }
      updateSystems(ls => { const y = ls.find(z => z && z.code === code); if (!y) return false; y.purging = jr.tok; }); if ((inList() || {}).purging !== jr.tok) { syncMem(); todoOff('sys', code); return { ok: false, why: '기록하지 못했습니다(저장 공간 등) — 지우지 않았습니다' }; } }
    if (!sysResvHas(code)) { if (!mark({ step: 'resv' }) || !sysResvPut(code)) return undo('코드 예약을 기록하지 못했습니다 — 지우지 않았습니다'); }
    { const d2 = sysRefsClean(sx, true); if (!mark({ step: 'refs', plan: { refs: merge(jr.plan && jr.plan.refs, d2.removed) } })) return undo('기록하지 못했습니다(저장 공간 등) — 지우지 않았습니다(원래대로 되돌렸습니다)');
      if (!sysRefsClean(sx).ok) return undo('담당 배정 정리를 저장하지 못했습니다 — 지우지 않았습니다(원래대로 되돌렸습니다)'); }
    if (inList()) { if (!mark({ step: 'list' })) return undo('기록하지 못했습니다(저장 공간 등) — 지우지 않았습니다(원래대로 되돌렸습니다)');
      updateSystems(ls => { const i = ls.findIndex(y => y && y.code === code); if (i < 0) return false; ls.splice(i, 1); }); if (inList()) { syncMem(); return undo('시스템 목록을 저장하지 못했습니다 — 지우지 않았습니다(원래대로 되돌렸습니다)'); } }
    if (!jr.audited) { mark({ step: 'audit' }); if (pushAudit(audOf(jr)) === false) return undo('감사 로그를 남기지 못했습니다 — 지우지 않았습니다(원래대로 되돌렸습니다)'); mark({ audited: 1 }); }
    todoOff('sys', code); return { ok: true, name: sx.name, refs: jr.why }; };
  window.purgeExpiredSystems = () => { const day = isoToday(), out = [], codes = new Set(todoGet().filter(x => x.kind === 'sys').map(x => x.id)); let list = []; try { list = J('dbm-systems', null) || clone(SYS0); } catch (er) { return out; }
    list.forEach(x => { if (x && x.del && x.purgeAt && String(x.purgeAt) < day) codes.add(x.code); });
    codes.forEach(code => { try { const r = sysPurge(code, { auto: true }); if (r.ok) out.push(r.name); } catch (er) {} }); return out; };
  /* X-07: column types follow the target DBMS when an area changes system (Oracle · Tibero ↔ PostgreSQL ↔ MySQL) */
  const dbmsOfSys = c => { const s = SYSLIST.find(x => x.code === c) || {}; return (s.dbms || String(s.db || 'Oracle').split(' ')[0]).split(' ')[0]; };
  const TO_ORA = [[/^VARCHAR\(/i, 'VARCHAR2('], [/^(NUMERIC|DECIMAL)\b/i, 'NUMBER'], [/^(TIMESTAMP|DATETIME)\b/i, 'DATE'], [/^(TEXT|LONGTEXT)\b/i, 'CLOB'], [/^(BYTEA|LONGBLOB)\b/i, 'BLOB']];
  const FROM_ORA = { PostgreSQL: [[/^VARCHAR2\(/i, 'VARCHAR('], [/^NUMBER\b/i, 'NUMERIC'], [/^DATE$/i, 'TIMESTAMP'], [/^CLOB$/i, 'TEXT'], [/^BLOB$/i, 'BYTEA']], MySQL: [[/^VARCHAR2\(/i, 'VARCHAR('], [/^NUMBER\b/i, 'DECIMAL'], [/^DATE$/i, 'DATETIME'], [/^CLOB$/i, 'LONGTEXT'], [/^BLOB$/i, 'LONGBLOB']] };
  /* 27: logical types · abbreviations (agency-wide, Admin · DA) + per-system physical rules (length range → physical type).
     abbreviation: standard = 1 capital letter · added / DBMS-only = 2~3 capital letters (no digits — the domain name is class + abbr + length).
     arg: 'n' length · 'p,s' precision,scale · 'f' digits below the second (0~9, 일시) · '' none */
  const DBMS_LIST = ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'];
  window.DBMS_LIST = DBMS_LIST;
  const TYPES0 = [
    { ab: 'C', n: '문자(고정)', arg: 'n', kind: 'std', scope: '공통', desc: '길이가 정해진 코드 · 여부 · 번호' },
    { ab: 'V', n: '문자(가변)', arg: 'n', kind: 'std', scope: '공통', desc: '이름 · 내용처럼 길이가 바뀌는 글자' },
    { ab: 'N', n: '숫자', arg: 'p,s', kind: 'std', scope: '공통', desc: '금액 · 수량 · 일련번호' },
    { ab: 'D', n: '날짜시각(DATE)', arg: '', kind: 'std', scope: '공통', desc: '공통표준의 DATE형(예: 연월일시분초D). 연월일 8자리는 C8(연월일C8)' },
    { ab: 'T', n: '일시', arg: 'f', kind: 'std', scope: '공통', desc: '날짜와 시각. 길이 = 초 아래 자릿수(0이면 초 단위)' },
    { ab: 'L', n: '대용량 문자', arg: '', kind: 'std', scope: '공통', desc: '길이 제한 없이 긴 글' },
    { ab: 'B', n: '이진 대용량', arg: '', kind: 'std', scope: '공통', desc: '파일 · 이미지 같은 이진 데이터' },
    { ab: 'XML', n: 'XML 문서', arg: '', kind: 'dbms', dbms: 'Oracle', scope: '공통', phys: { Oracle: 'XMLTYPE' }, desc: '연계 전문 원문 보관', by: '이데이터', at: '2026-11-20', why: '대외 연계 전문 원문을 그대로 보관' }
  ].map(t => Object.assign({ st: '사용', by: '시스템', at: '2026-11-01' }, t));
  const TR = (lo, hi, t) => ({ lo, hi, t }), TR1 = t => [{ lo: null, hi: null, t }];
  const RULES0 = {
    Oracle: { C: [TR(1, 2000, 'CHAR(n)')], V: [TR(1, 4000, 'VARCHAR2(n)'), TR(4001, null, 'CLOB')], N: [TR(1, 38, 'NUMBER(p,s)')], D: TR1('DATE'), T: [TR(0, 0, 'DATE'), TR(1, 9, 'TIMESTAMP(n)')], L: TR1('CLOB'), B: TR1('BLOB') },
    PostgreSQL: { C: [TR(1, 10485760, 'CHAR(n)')], V: [TR(1, 10485760, 'VARCHAR(n)')], N: [TR(1, 1000, 'NUMERIC(p,s)')], D: TR1('TIMESTAMP(0)'), T: [TR(0, 6, 'TIMESTAMP(n)')], L: TR1('TEXT'), B: TR1('BYTEA') },
    MySQL: { C: [TR(1, 255, 'CHAR(n)')], V: [TR(1, 16383, 'VARCHAR(n)'), TR(16384, null, 'LONGTEXT')], N: [TR(1, 65, 'DECIMAL(p,s)')], D: TR1('DATETIME'), T: [TR(0, 0, 'DATETIME'), TR(1, 6, 'DATETIME(n)')], L: TR1('LONGTEXT'), B: TR1('LONGBLOB') }
  };
  RULES0.Tibero = RULES0.Oracle;
  const dbmsKey = d => { const k = String(d || 'Oracle').split(' ')[0]; return DBMS_LIST.includes(k) ? k : k === 'MariaDB' ? 'MySQL' : 'Oracle'; };
  window.dbmsKey = dbmsKey;
  window.dbmsOfSys = c => dbmsKey(dbmsOfSys(c));
  window.getTypes = () => J('dbm-types', clone(TYPES0));
  window.saveTypes = list => S('dbm-types', list);
  window.typeOf = ab => getTypes().find(t => t.ab === ab) || null;
  window.TYPE_KIND = { std: '표준', add: '추가', dbms: 'DBMS 전용' };
  window.TYPE_ARG = { n: '길이 (n)', 'p,s': '정밀도 · 소수점 (p,s)', f: '초 아래 자릿수 (0~9)', '': '없음' };
  // a type applies to a system when it is in use, common or that system's own, and (DBMS-only) the system runs that DBMS
  const typeFits = (t, code) => (t.scope === '공통' || t.scope === code) && (t.kind !== 'dbms' || dbmsKey(t.dbms) === dbmsKey(dbmsOfSys(code)));
  window.typeFits = typeFits;
  window.typesFor = (code, all) => getTypes().filter(t => (all || t.st === '사용') && typeFits(t, code));
  const clone2 = x => JSON.parse(JSON.stringify(x));
  window.typeRulesDefault = (dbms, ab, t) => { const d = dbmsKey(dbms), base = RULES0[d] && RULES0[d][ab]; if (base) return clone2(base); t = t || typeOf(ab); const p = t && t.phys && (t.phys[d] || (d === 'Tibero' && t.phys.Oracle)); return p ? TR1(p) : []; };
  // the old 5-row array (C · V · N · T · L) is read once as rules
  const OLD_ROWS = ['C', 'V', 'N', 'T', 'L'];
  const tmBase = x => String(x || '').replace(/\(.*$/, '').trim().toUpperCase();
  window.typeMapDefault = (dbms, code) => { const out = {}; getTypes().filter(t => t.st === '사용' && (code ? typeFits(t, code) : t.scope === '공통' && (t.kind !== 'dbms' || dbmsKey(t.dbms) === dbmsKey(dbms)))).forEach(t => { out[t.ab] = typeRulesDefault(dbms, t.ab, t); }); return out; };
  window.typeMapOf = code => { const dbms = dbmsOfSys(code); let v = J('dbm-typemap-' + code, null);
    if (Array.isArray(v)) { const o = {}; OLD_ROWS.forEach((ab, i) => { const d = typeRulesDefault(dbms, ab); if (v[i] && d.length && tmBase(v[i]) !== tmBase(d[0].t)) d[0].t = String(v[i]).trim(); o[ab] = d; }); v = o; }
    const out = {}; typesFor(code).forEach(t => { out[t.ab] = v && Array.isArray(v[t.ab]) ? v[t.ab] : typeRulesDefault(dbms, t.ab, t); }); return out; };
  window.saveTypeMap = (code, map) => S('dbm-typemap-' + code, map);
  const PH_RE = /^[A-Za-z][A-Za-z0-9_ ]*(\((n|p|p,s|\d+)\))?$/;
  // one rule list checked: type format · ranges (integers, from ≤ to, sorted, no overlap, no gap) — '' when fine
  window.typeRulesErr = (rules, t) => { if (!rules || !rules.length) return ''; const arg = t ? t.arg : '';
    for (const r of rules) { const s = String(r.t || '').trim(); if (!s) return '물리 타입을 입력하세요'; if (!PH_RE.test(s)) return '형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)'; if (arg === '' && /\((n|p|p,s)\)/.test(s)) return '이 논리 타입은 길이를 쓰지 않습니다 — 괄호를 빼세요'; }
    if (arg === '') return rules.length > 1 ? '길이가 없는 타입은 규칙을 하나만 둡니다' : '';
    for (let i = 0; i < rules.length; i++) { const r = rules[i], lo = r.lo, hi = r.hi;
      if (!Number.isInteger(lo) || lo < 0) return `${i + 1}번째 범위: 시작 값을 0 이상 정수로 입력하세요`;
      if (hi != null && (!Number.isInteger(hi) || hi < lo)) return `${i + 1}번째 범위: 끝 값은 시작 값 이상 정수(비우면 끝없음)`;
      if (i > 0) { const p = rules[i - 1]; if (p.hi == null) return `${i}번째 범위가 끝없음이라 뒤 범위와 겹칩니다`; if (lo <= p.hi) return `${i}~${i + 1}번째 범위가 겹칩니다(${p.hi} · ${lo})`; if (lo > p.hi + 1) return `${p.hi + 1}~${lo - 1} 구간에 규칙이 없습니다`; } }
    return ''; };
  // physical type for (system, abbr, length, scale): { t, warn } — t null when the system has no rule
  const tyFill = (tpl, L, sc) => String(tpl).replace(/\(p,s\)/, sc !== '' && sc != null ? `(${L},${sc})` : `(${L})`).replace(/\((n|p)\)/, `(${L})`);
  const physBy = (rules, t, len, sc) => { if (!rules || !rules.length) return { t: null, warn: '매핑 없음' };
    if (!t || t.arg === '') return { t: rules[0].t, warn: '' };
    let L = len === '' || len == null ? (t.arg === 'f' ? 0 : NaN) : +len; if (!Number.isFinite(L)) return { t: rules[0].t.replace(/\(.*$/, ''), warn: '길이 없음' };
    let r = rules.find(x => L >= x.lo && (x.hi == null || L <= x.hi)), warn = '';
    if (!r) { const last = rules[rules.length - 1]; if (last.hi != null && L > last.hi) { warn = `DBMS 상한 ${last.hi}(으)로 줄임`; L = last.hi; r = last; } else { r = rules[0]; warn = `범위 밖(${L})`; } }
    return { t: tyFill(r.t, L, sc), warn }; };
  window.physOf = (code, ab, len, sc) => physBy(typeMapOf(code)[ab], typeOf(ab), len, sc);
  window.physOfDbms = (dbms, ab, len, sc) => physBy(typeRulesDefault(dbms, ab), typeOf(ab), len, sc);
  // domain name → { cls, ab, len, sc }: the trailing capitals are matched against registered abbreviations, longest first ('ID V10', '내용XML', '일시T3')
  window.parseDomName = n => { const m = String(n || '').trim().match(/^(.*?)([A-Z]+)(\d*)(?:[,_](\d+))?$/);   /* 31: the scale separator may be ',' or '_' (naming.scaleSep); both read */ if (!m) return null; const run = m[2], abs = new Set(getTypes().map(t => t.ab)); let ab = '';
    for (let k = Math.min(3, run.length); k >= 1; k--) if (abs.has(run.slice(-k))) { ab = run.slice(-k); break; }
    if (!ab) return null; const cls = (m[1] + run.slice(0, run.length - ab.length)).trim(); return cls ? { cls, ab, len: m[3] || '', sc: m[4] || '' } : null; };
  window.domName = (cls, ab, len, sc) => { const t = typeOf(ab); const a = t ? t.arg : ''; return cls + ab + (a === 'n' ? len : a === 'p,s' ? len + (sc ? getPolicy().naming.scaleSep + sc : '') : a === 'f' ? (+len > 0 ? len : '') : ''); };
  window.domPhys = (dom, code) => { const p = parseDomName(dom); if (!p) return { t: null, warn: '도메인 이름을 해석할 수 없음' }; return Object.assign({ ab: p.ab }, physOf(code, p.ab, p.len, p.sc)); };
  /* M-8 (고객 모델 요청 2026-11-25): an attribute's type is read in three parts — type name · length · scale (테이블 ERD 6칸 · 제출 사본 항목 표).
     typeParts reads both shapes: new { t:'NUMBER', len:15, scale:2 } and old { t:'NUMBER(15,2)' } — when t still carries '(…)' the string wins (an older writer changed it).
     typeStr joins the parts back into the one string DDL · 정의서 · 비교 use. Screens read a type through these two, never by cutting a.t themselves. */
  window.typeParts = a => { const o = a && typeof a === 'object' ? a : { t: a }; const s0 = String(o.t == null ? '' : o.t).trim(), m = /^([^()]+?)\s*\(\s*([^,()]*?)\s*(?:,\s*([^()]*?)\s*)?\)\s*(.*)$/.exec(s0);
    if (m) return { t: (m[1] + (m[4] ? ' ' + m[4] : '')).trim(), len: m[2], scale: m[3] == null ? '' : m[3] };
    return { t: s0, len: o.len == null ? '' : String(o.len), scale: o.scale == null ? '' : String(o.scale) }; };
  window.typeStr = a => { const p = typeParts(a); if (!p.t || p.t === '—' || p.len === '') return p.t; const arg = `(${p.len}${p.scale !== '' ? ',' + p.scale : ''})`, m = /^(\S+)(\s+(?:WITH|WITHOUT)\b.*)$/i.exec(p.t); return m ? m[1] + arg + m[2] : p.t + arg; };   /* the precision goes right after the first word of a multi-word type — TIMESTAMP(6) WITHOUT TIME ZONE (R2-12) */
  /* the mockup keeps a.t as the joined string (other screens still read it) and len · scale beside it — typeSync refreshes the two from the string after a.t changed */
  window.typeSync = a => { if (!a) return a; const p = typeParts(a.t); if (p.len !== '') a.len = p.len; else delete a.len; if (p.scale !== '') a.scale = p.scale; else delete a.scale; return a; };
  /* R2-12 (계약): a stored attribute keeps t = the type NAME only, len · scale apart. typeSplit turns either shape into that one; every stored copy goes through it (typeNorm).
     Screens put the pieces back together with typeStr(a) — never a.t on its own. (The model screen edits the joined string in memory and splits on save.) */
  window.typeSplit = a => { if (!a || a.t == null) return a; const p = typeParts(a); a.t = p.t; if (p.len !== '') a.len = p.len; else delete a.len; if (p.scale !== '') a.scale = p.scale; else delete a.scale; return a; };
  /* R2-13 안정 ID: every entity · attribute keeps an id that is never used again (seed = a fixed id per seed position, new ones = newId). Kept through edits and submitted copies */
  let idSeq = 0;
  window.newId = prefix => `${prefix || 'id'}_${Date.now().toString(36)}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  /* 반복 작업 흐름 P1 (docs/ux/review/work-cycle/02-contract.md §1): 안정 id는 엔터티 · 속성 · 관계 · 메모 · 보기 모두 필수.
     relId(r) → 관계의 id(없으면 옛 키 — FK 묶음 또는 부모>자식>이름) · ensureIds(doc, area?) → id 없는 항목에 id를 채워 같은 doc을 돌려준다.
     읽을 때마다 같은 값이 나오도록 내용에서 만든다(읽기는 저장하지 않으므로): 관계 r_<부모>_<자식>_<이름 해시>, 속성 a_<엔터티>_<물리명 해시>(시드와 같은 속성이면 시드 id), 엔터티 e_<물리명 해시>.
     새로 만드는 항목은 newId('e' | 'a' | 'r' | 'm' | 'v') — 화면이 만들 때 한 번 발급하고 다시 쓰지 않는다. */
  const hash36 = s => { let h = 5381; s = String(s == null ? '' : s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
  window.relId = r => (r && (r.id || r.g || `${r.f}>${r.t}>${r.name || ''}`)) || '';
  /* 지움 표시 판정은 이것 하나: del이 ‘객체’일 때만 지운 항목이다(null 제외). 관계의 r.del은 원래 ON DELETE 규칙 문자열('none' · 'cascade' · 'setnull')이라
     !x.del로 거르면 CASCADE · SET NULL 관계가 사라진다 — 지운 관계는 그 규칙을 del.rule에 들고 있다가 되살릴 때 문자열로 돌려놓는다(02-contract §3) */
  const isDel = x => !!x && x.del != null && typeof x.del === 'object';
  window.isDel = isDel;
  const unDel = x => { const d = x && x.del; if (!d || typeof d !== 'object') return; if (d.rule !== undefined) x.del = d.rule; else delete x.del; };
  /* WR-15: 관계 r의 자식 FK 컬럼(자식 엔터티 c) — FK 묶음(r.g ↔ a.fkg)이 기준이라 역할명으로 물리명을 바꾼 FK(출발_ID …)도 잡는다.
     묶음이 없던 예전 사본만 부모 키 짝(fkp) → 같은 물리명 → UPR_ · ORG_ 역할 접두어로 찾는다. pkP = 부모 PK 물리명 Set. 삭제 확인 창 · 실제 삭제 · delImpact가 이것 하나를 쓴다 */
  const relFkCols = (r, c, pkP) => (c && !c.ref ? (c.a || []) : []).filter(a => a && !isDel(a) && a.fk && (r.g ? a.fkg === r.g : !a.fkg && !!pkP && (a.fkp ? pkP.has(a.fkp) : pkP.has(a.p) || pkP.has(String(a.p || '').replace(/^(UPR|ORG)_/, '')))));
  window.relFkCols = relFkCols;
  window.ensureIds = (doc, area) => { if (!doc || typeof doc !== 'object') return doc;
    let seed = null; try { seed = area && MODEL_SEED[area] ? new Map((MODEL_SEED[area].E || []).map(e => [e.id, e])) : null; } catch (er) { seed = null; }
    const uniq = (seen, base) => { let id = base, k = 1; while (seen.has(id)) id = `${base}_${++k}`; seen.add(id); return id; };
    const fix = (d, twinR) => { if (!d) return;
      const seenE = new Set((d.E || []).map(e => e && e.id).filter(Boolean));
      (d.E || []).forEach(e => { if (!e || typeof e !== 'object') return; if (!e.id) e.id = uniq(seenE, 'e_' + hash36(e.p && e.p !== '—' ? e.p : e.n));
        if (!Array.isArray(e.a)) return; const seen = new Set(e.a.map(a => a && a.id).filter(Boolean)), o = seed && seed.get(e.id);
        e.a.forEach(a => { if (!a || typeof a !== 'object' || a.id || (a.edit && !a.orig)) return; const y = o && ((o.a || []).find(z => z.n === a.n) || (o.a || []).find(z => a.p && a.p !== '—' && z.p === a.p));
          if (y && y.id && !seen.has(y.id)) { a.id = y.id; seen.add(y.id); } else a.id = uniq(seen, `a_${e.id}_${hash36(a.p && a.p !== '—' ? a.p : a.n)}`); }); });
      const seenR = new Set((d.R || []).map(r => r && r.id).filter(Boolean));
      (d.R || []).forEach(r => { if (!r || typeof r !== 'object' || r.id) return; const tw = twinR && r.g ? twinR.find(x => x && x.id && x.g === r.g) : null; r.id = tw && !seenR.has(tw.id) ? (seenR.add(tw.id), tw.id) : uniq(seenR, `r_${r.f}_${r.t}_${hash36(r.name || r.k || '')}`); });
      (d.M || []).forEach((m, i) => { if (m && typeof m === 'object' && !m.id) m.id = 'm_' + i; }); (d.V || []).forEach((v, i) => { if (v && typeof v === 'object' && !v.id) v.id = 'v_' + i; }); };
    fix(doc); if (doc.pm && typeof doc.pm === 'object' && Array.isArray(doc.pm.E)) fix(doc.pm, doc.R || []); return doc; };
  /* R2-15 스냅숏 해시: a synchronous SHA-256 (UTF-8) and the hash of a model copy — its normalised JSON (keys sorted, types split, no transient edit marks).
     sha256Hex(str) → 64 hex · snapHash(model) → 'sha256:' + 64 hex. 확정 신청이 문서에 저장하고 DDL · 결재 · 산출물이 같은 값을 쓴다 */
  window.sha256Hex = str => { const pw = Math.pow, mw = pw(2, 32), h = [], k = [], comp = {}; let pc = 0;
    for (let c = 2; pc < 64; c++) if (!comp[c]) { for (let i = 0; i < 313; i += c) comp[i] = c; h[pc] = (pw(c, .5) * mw) | 0; k[pc++] = (pw(c, 1 / 3) * mw) | 0; }
    const bytes = Array.from(new TextEncoder().encode(String(str))), bl = bytes.length * 8; bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
    const words = []; for (let i = 0; i < bytes.length; i += 4) words.push((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]); words.push((bl / mw) | 0); words.push(bl | 0);
    const rr = (v, n) => (v >>> n) | (v << (32 - n)); let H = h.slice(0, 8);
    for (let j = 0; j < words.length; j += 16) { const w = words.slice(j, j + 16), o = H.slice(0);
      for (let i = 0; i < 64; i++) { if (i >= 16) { const a15 = w[i - 15], a2 = w[i - 2]; w[i] = (w[i - 16] + (rr(a15, 7) ^ rr(a15, 18) ^ (a15 >>> 3)) + w[i - 7] + (rr(a2, 17) ^ rr(a2, 19) ^ (a2 >>> 10))) | 0; }
        const a = H[0], e = H[4], t1 = (H[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & H[5]) ^ (~e & H[6])) + k[i] + w[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & H[1]) ^ (a & H[2]) ^ (H[1] & H[2]))) | 0;
        H = [(t1 + t2) | 0, a, H[1], H[2], (H[3] + t1) | 0, e, H[5], H[6]]; }
      H = H.map((v, i) => (v + o[i]) | 0); }
    return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join(''); };
  window.snapHash = model => { const DROP = { edit: 1, orig: 1, rev: 1, seedCopy: 1, fresh: 1 };
    const norm = v => Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' ? Object.keys(v).filter(x => !DROP[x] && v[x] !== undefined).sort().reduce((o, x) => { o[x] = norm(v[x]); return o; }, {}) : v;
    const m = liveModel(JSON.parse(JSON.stringify(model || {}))); (m.E || []).forEach(e => (e.a || []).forEach(typeSplit));   // 지운 항목(del)은 해시에 넣지 않는다 (02-contract §3)
    return 'sha256:' + sha256Hex(JSON.stringify(norm({ E: m.E || [], R: m.R || [], M: m.M || [], V: m.V || [], moves: m.moves || [] }))); };
  // usage: domains named with the abbreviation, attributes that picked the type directly (표준 외 타입)
  window.typeUsage = ab => { const doms = [...knownDomains()].filter(n => { const p = parseDomName(n); return p && p.ab === ab; }); let attrs = 0, direct = [];
    Object.entries(getAllModels()).forEach(([id, m]) => { const d = getModelData(id, m.ver) || {}; (d.E || []).forEach(e => (e.a || []).forEach(a => { const p = parseDomName(a.dom || a.d || ''); if (a.xt === ab) { attrs++; direct.push(`${m.name} · ${e.n}.${a.n}`); } else if (p && p.ab === ab) attrs++; })); });
    return { doms, attrs, direct }; };
  window.typeAbbrErr = (ab, kind, except) => { const s = String(ab || '').trim(); if (!s) return '축약명을 입력하세요'; if (/\d/.test(s)) return '숫자는 쓸 수 없습니다 — 도메인 이름의 길이 숫자와 섞입니다';
    if (!/^[A-Z]+$/.test(s)) return '영문 대문자만 씁니다'; if (kind === 'std' && s.length !== 1) return '표준 축약명은 영문 대문자 1자입니다'; if (kind !== 'std' && (s.length < 2 || s.length > 3)) return '추가 · DBMS 전용 축약명은 영문 대문자 2~3자입니다(1자는 표준 전용)';
    const dup = getTypes().find(t => t.ab === s && t.ab !== except); if (dup) return `‘${s}’는 이미 있습니다 — ${dup.n}${dup.st !== '사용' ? '(사용 중지)' : ''}${dup.scope !== '공통' ? ' · ' + sysNameOf(dup.scope) + ' 전용' : ''}`; return ''; };
  window.typeVer = () => +store.get('dbm-type-ver', '1') || 1;
  window.bumpTypeVer = () => { const v = typeVer() + 1; store.set('dbm-type-ver', String(v)); return v; };
  window.getTypeReqs = () => J('dbm-type-reqs', [{ id: 'TR-2026-0001', by: 'park', byName: '박설계', sys: 'ERP', phys: 'JSON', where: '통합ERP · 영업 · 주문연계내역.연계원문', why: '외부 쇼핑몰 주문을 JSON 원문 그대로 보관해야 함', at: '2026-11-22 10:12', st: '대기' }]);
  window.saveTypeReqs = l => S('dbm-type-reqs', l);
  // type conversion between two systems: literal templates first (CHAR(8) · CLOB · DATE), then by base name with the length kept
  const matchType = (t, code) => { const map = typeMapOf(code), s = String(t).trim().toUpperCase(), b = tmBase(t), args = (String(t).match(/\(([^)]*)\)$/) || [])[1];
    for (const [ab, rules] of Object.entries(map)) for (const r of rules) if (!/\((n|p|p,s)\)/.test(r.t) && String(r.t).trim().toUpperCase() === s) return { ab, len: r.lo != null ? r.lo : '', sc: '' };
    for (const [ab, rules] of Object.entries(map)) for (const r of rules) if (/\((n|p|p,s)\)/.test(r.t) && tmBase(r.t) === b) { const [l, sc] = String(args || '').split(','); return { ab, len: l || '', sc: sc || '' }; }
    return null; };
  window.convertTypeByMap = (t, fromCode, toCode) => { if (!t || t === '—' || fromCode === toCode) return t; const m = matchType(t, fromCode);
    if (!m) return convertType(t, dbmsOfSys(fromCode), dbmsOfSys(toCode)); const r = physOf(toCode, m.ab, m.len, m.sc); return r.t || t; };
  // types the target system cannot take (DBMS-only · system-only · no rule) — the move preview lists them as 변환 불가
  window.typeConvBlocked = (t, fromCode, toCode) => { if (!t || t === '—' || fromCode === toCode) return null; const m = matchType(t, fromCode); if (!m) return null; const r = physOf(toCode, m.ab, m.len, m.sc); return r.t ? null : { ab: m.ab, t }; };
  window.convertType = (t, from, to) => { if (!t || t === '—' || from === to) return t; let x = String(t); TO_ORA.forEach(([re, r]) => { x = x.replace(re, r); }); (FROM_ORA[to] || []).forEach(([re, r]) => { x = x.replace(re, r); }); return x; };
  window.convertStructure = (st, fromCode, toCode) => { let n = 0; if (fromCode === toCode) return 0; (st.E || []).forEach(e => (e.a || []).forEach(a => { const t0 = typeStr(a), v = convertTypeByMap(t0, fromCode, toCode); if (v !== t0) { a.t = v; delete a.len; delete a.scale; typeSplit(a); n++; } })); return n; };   /* by the two systems' type maps (25 §7) */
  window.areaTypeBlocked = (id, toCode) => { const m = getModel(id), from = m.system || 'RQMS', out = []; try { (modelOf(id, m.ver).E || []).forEach(e => (e.a || []).forEach(a => { const b = typeConvBlocked(typeStr(a), from, toCode); if (b) out.push(`${e.n}.${a.n} ${a.t}`); })); } catch (er) {} return out; };   /* 27: 변환 불가 */
  window.areaTypeChanges = (id, toCode) => { const m = getModel(id); try { return convertStructure(clone(modelOf(id, m.ver)), m.system || 'RQMS', toCode); } catch (er) { return 0; } };
  /* move: only without a confirmed copy or documents; the working structure's types follow the target DBMS */
  window.moveAreaToSystem = (id, code) => {
    if (areaActWhy(id, 'move')) return false;
    const all = getAllModels(), m = all[id], from = m.system || 'RQMS', u = areaUse(id); if (u.confirmed || u.docs || areaNameTaken(m.name, code, id)) return false;
    { let ch = 0; Object.values(USERS).forEach(x => { if (Array.isArray(x.areas) && x.areas.includes(id)) { x.areas = x.areas.filter(a => a !== id); ch++; } }); if (ch) { saveUsers(); pushAudit({ act: '업무 담당자 할당 정리', target: m.name, why: `영역을 다른 시스템으로 옮겨 할당 ${ch}건을 지움(FB-7, F7-04)` }); } }
    const st = modelOf(id, m.ver), n = convertStructure(st, from, code);
    const copies = Object.fromEntries(Object.entries(all).filter(([, x]) => (x.system || 'RQMS') === code && x.copiedFrom && !x.off).map(([k, x]) => [x.copiedFrom, k])); let relinked = 0;
    (st.E || []).forEach(e => { if (e.ref && copies[e.refArea]) { e.refArea = copies[e.refArea]; e.refName = (all[e.refArea] || {}).name || e.refName; e.refVer = 0; e.refWait = 1; relinked++; } });   /* Y-03: the copy has no confirmed version yet */
    if ((n || relinked) && setModelData(id, m.ver, Object.assign(st, { rev: (st.rev || 0) + 1 })) === false) return false;   /* Y-02: a failed write stops here */
    m.system = code; if (S('dbm-model', all) === false) return false;
    pushAudit({ act: '업무 영역 시스템 이동', target: `${m.name} (${id})`, why: `${sysNm(from)} → ${sysNm(code)}${n ? ` · 컬럼 타입 ${n}개 변환` : ''}${relinked ? ` · 참조 ${relinked}개 다시 이음` : ''}` }); return { converted: n, relinked };
  };
  /* copy: a new v1 working area in the target system; references to areas already copied there are re-linked to those copies, the rest are left out */
  window.copyAreaToSystem = (id, code, name, pending) => {   /* pending: areas copied in the same run — their references are kept and re-linked afterwards (cycles) */
    if (areaActWhy(id, 'move')) return false;
    const m = getModel(id), st = clone(modelOf(id, m.ver)); const nm = name || m.name; if (areaNameTaken(nm, code)) return false;
    const copies = Object.fromEntries(Object.entries(getAllModels()).filter(([, x]) => (x.system || 'RQMS') === code && x.copiedFrom && !x.off).map(([k, x]) => [x.copiedFrom, k]));
    const drop = new Set(); let relinked = 0, waiting = 0;
    (st.E || []).forEach(e => { if (!e.ref) return; if (copies[e.refArea]) { e.refArea = copies[e.refArea]; e.refName = (getAllModels()[e.refArea] || {}).name || e.refName; e.refVer = 0; e.refWait = 1; relinked++; } else if (((getAllModels()[e.refArea] || {}).system || 'RQMS') === code) { /* that area was moved there — the reference stays valid */ } else if (pending && pending.has(e.refArea)) { waiting++; /* re-linked by relinkRefsIn after the run */ } else drop.add(e.id); });
    const n = convertStructure(st, m.system || 'RQMS', code);
    const nid = addArea(nm, { E: (st.E || []).filter(e => !drop.has(e.id)), R: (st.R || []).filter(r => !drop.has(r.f) && !drop.has(r.t)), M: st.M || [], V: (st.V || []).map(v => Object.assign({}, v, { ents: (v.ents || []).filter(x => !drop.has(x)) })) }, { system: code, desc: m.desc || '', owner: m.owner || '', copiedFrom: id });
    // Y-02: the copy counts only when both its entry and its structure landed — otherwise it is removed again
    if (!getAllModels()[nid] || !getModelData(nid, 1)) { const all2 = getAllModels(); delete all2[nid]; S('dbm-model', all2); try { localStorage.removeItem(`dbm-mdata-${nid}-v1`); localStorage.removeItem('dbm-area-seed-' + nid); } catch (er) {} return false; }
    pushAudit({ act: '업무 영역 다른 시스템으로 복제', target: `${m.name} (${id}) → ${nm} (${nid})`, why: `대상 ${sysNm(code)} · v1 작업 중${n ? ` · 컬럼 타입 ${n}개 변환` : ''}${relinked ? ` · 참조 ${relinked}개 다시 이음` : ''}${drop.size ? ` · 참조 ${drop.size}개 제외` : ''}` });
    return { nid, converted: n, relinked, dropped: drop.size, waiting };
  };
  /* Y-03: after a bulk run — only the areas this run created or moved (map: original → area now in the target), only while they are editable;
     references still pointing at an original are re-linked to its new area and marked as waiting for its first confirmation */
  window.relinkRefsIn = (code, map) => { const all = getAllModels(); let n = 0, left = 0; const ids = new Set(Object.values(map || {}));
    ids.forEach(k => { const x = all[k]; if (!x || (x.system || 'RQMS') !== code || modelLock(k).state !== 'edit') return; let st = null; try { st = modelOf(k, x.ver); } catch (er) {} if (!st) return; let c = 0;
      (st.E || []).forEach(e => { if (!e.ref) return; const t = map[e.refArea]; if (t && t !== k) { e.refArea = t; e.refName = (all[t] || {}).name || e.refName; e.refVer = 0; e.refWait = 1; c++; } else if (((all[e.refArea] || {}).system || 'RQMS') !== code) left++; });
      if (c && setModelData(k, x.ver, Object.assign(st, { rev: (st.rev || 0) + 1 })) !== false) n += c; });
    return { relinked: n, left }; };
  /* how a copy would treat this area's references in the target system (shown before copying); pending = areas handled in the same run */
  window.copyRefPlan = (id, code, pending) => { const m = getModel(id); let st = { E: [] }; try { st = modelOf(id, m.ver); } catch (er) {}
    const copies = new Set(Object.values(getAllModels()).filter(x => (x.system || 'RQMS') === code && x.copiedFrom && !x.off).map(x => x.copiedFrom));
    const refs = (st.E || []).filter(e => e.ref); const inT = e => copies.has(e.refArea) || ((getAllModels()[e.refArea] || {}).system || 'RQMS') === code || !!(pending && pending.has(e.refArea)); const keep = refs.filter(inT); const lost = refs.filter(e => !inT(e));
    return { keep: keep.length, lost: lost.length, lostAreas: [...new Set(lost.map(e => (getAllModels()[e.refArea] || {}).name || e.refArea))] }; };
  /* entity moves between areas (25 §3-4) are logged so the version diff of both areas can say '이동' */
  window.moveLog = () => J('dbm-moves', []);
  window.pushMove = mv => { const l = moveLog(); l.unshift(Object.assign({ at: now(), by: ME.name }, mv)); S('dbm-moves', l.slice(0, 200)); };
  /* X-06: systems are re-read just before a write — two settings tabs never drop each other's registration */
  window.updateSystems = fn => { const fresh = J('dbm-systems', null) || clone(SYS0); const r = fn(fresh); if (r === false) return false;
    fresh.forEach(s => { if (s && s.purging && !s.del) delete s.purging; });   // WR4-02: 되살린 시스템에는 영구 삭제 표식을 남기지 않는다
    S('dbm-systems', fresh); SYSLIST.splice(0, SYSLIST.length, ...fresh);
    try { todoGet().filter(x => x.kind === 'sys' && x.phase !== 'undo').forEach(jr => { const y = sysInList(jr.id); if (y && !y.del) sysTodoCancel(jr); }); } catch (er) {}   // 삭제 상태가 풀린 시스템의 예전 영구 삭제 기록 — 뺀 배정을 돌려놓고 예약 · 기록을 걷는다
    return true; };
  window.modelLock = area => {
    const m = getModel(area);
    const d = getDocs().filter(x => x.type === 'model' && x.area === area && x.ver === m.ver).sort((a, b) => b.id.localeCompare(a.id))[0];
    if (d && LIVE_STEPS.includes(d.step)) return { state: 'review', doc: d, model: m };
    if (d && d.step === 'done') return { state: 'confirmed', doc: d, model: m };
    return { state: 'edit', doc: d || null, model: m };
  };
  /* FB-3 (사용자 2026-12-01, 01-plan §A1-3): 작성 상태 — 모델러가 표시하는 축(작업 전 · 작업 중 · 작업 완료)과 결재 상태(modelLock, 계산)를 나눈다.
     저장: 영역 기록 m.work = { ver, st: 'doing'|'done', startAt, doneAt, by } — 지금 작업 버전(m.ver)의 기록만 유효(새 버전이면 다시 작업 전).
     작업 전 = 기록 없음 + 엔터티 0 · 작업 중 = 첫 저장 때 자동(시작일) · 작업 완료 = [작업 완료 표시]. 강제하지 않음 — 확정 신청하면 작업 완료로 친다(자동). 권한 = model.edit(새 권한 없음) */
  /* FB-4 (사용자 2026-12-01, 01-plan §A2-2 · 계약 09): 삭제 규칙 · 용어 삭제 영향 · 연결 끊김 판정
     goneTerms(): 삭제 보관(V0)된 용어 이름 중 같은 이름의 유효 용어가 없는 것 — 그 이름의 표준 속성(s: ok)은 읽을 때 ‘표준 연결 끊김(재검토)’(미준수).
     저장된 작업본은 일괄로 고치지 않는다(충돌 없음). 확정본 · 제출 사본은 그대로(조회 화면에 ‘당시 표준 · 지금 삭제됨’) */
  let GONE = null, GONE_AT = 0;
  window.goneTerms = () => { const t = Date.now(); if (GONE && t - GONE_AT < 500) return GONE; const D = getDict(), live = new Set(D.filter(x => (x.k === 'term') && x.ver > 0 && x.st !== '삭제 보관').map(x => x.name));
    GONE = new Set(D.filter(x => x.k === 'term' && x.st === '삭제 보관' && !live.has(x.name)).map(x => x.name)); J('dbm-purge', []).forEach(p => { if (/용어/.test(p.kind || '') && p.name && !live.has(p.name)) GONE.add(p.name); }); GONE_AT = t; return GONE; };   // 영구 삭제한 용어도(삭제 로그)
  /* 삭제 담기를 막는 이유(없으면 ''): 용어는 막지 않음 · 단어 · 도메인은 사전 안 참조 · 코드는 모델 사용처 */
  window.delBlock = d => { if (!d) return ''; if (d.k === 'term') return ''; if (d.k === 'code') { const u = usageOf(d, { fresh: 1 }).n; return u ? `모델 ${u}곳에서 쓰는 중 — 삭제할 수 없습니다(사용 중지를 쓰세요)` : ''; } const dp = dictDeps(d); return dp.n ? `${dp.text}가 이 ${d.kn}${josa(d.kn, '을/를').slice(-1)} 써서 삭제할 수 없습니다(사용 중지를 쓰세요)` : ''; };
  window.goneReset = () => { GONE = null; };   // F4-N02: 확정 신청 직전 · 다른 탭 사전 변경 때 최신으로
  window.termGone = (a, G) => !!a && a.s === 'ok' && (G || goneTerms()).has(a.n);
  /* 삭제를 막는 사전 안 참조: 단어 → 그 단어를 쓰는 용어 · 도메인(분류어), 도메인 → 그 도메인의 용어 · 코드 */
  window.dictDeps = d => { const out = { terms: [], doms: [], codes: [] }; if (!d) return out; const D = getDict().filter(x => x.ver > 0 && x.st !== '삭제 보관' && x.id !== d.id);
    if (d.k === 'word') { out.terms = D.filter(x => x.k === 'term' && String(x.name).includes(d.name) && decompose(x.name).parts.some(p => p.w === d.name)); out.doms = D.filter(x => x.k === 'domain' && (parseDomName(x.name) || {}).cls === d.name); }
    if (d.k === 'domain') { out.terms = D.filter(x => x.k === 'term' && x.dom === d.name); out.codes = D.filter(x => x.k === 'code' && x.dom === d.name); }
    out.n = out.terms.length + out.doms.length + out.codes.length; out.text = [out.terms.length ? `용어 ${out.terms.length}개` : '', out.doms.length ? `도메인 ${out.doms.length}개` : '', out.codes.length ? `코드 ${out.codes.length}개` : ''].filter(Boolean).join(' · '); return out; };
  /* 용어 삭제 영향: 작업본(편집 중 버전) n곳 · 결재 중 모델 문서 n건 · 확정본 n버전 — 이름 기준(속성 id 연결은 구현 때 MD-50/51 attr_idx) */
  window.termImpact = d => { const r = { work: [], review: [], conf: [] }; if (!d) return r; const has = md => ((md && md.E) || []).some(e => e && !e.del && !e.ref && (e.a || []).some(a => a && !a.del && a.n === d.name));
    const ms = getAllModels(); Object.keys(ms).filter(a => ms[a] && !ms[a].del).forEach(a => { if (modelLock(a).state !== 'edit') return; let md = null; try { md = modelOf(a, ms[a].ver); } catch (er) {} ((md && md.E) || []).forEach(e => { if (!e || e.del || e.ref) return; (e.a || []).forEach(x => { if (x && !x.del && x.n === d.name) r.work.push({ area: a, name: ms[a].name, ent: e.n, attr: x.n }); }); }); });
    getDocs().filter(x => x.type === 'model' && x.model).forEach(x => { if (!has(x.model)) return; if (LIVE_STEPS.includes(x.step)) r.review.push(x.id); else if (x.step === 'done') r.conf.push(`${(ms[x.area] || {}).name || x.area} v${x.ver}`); });
    r.text = `작업본 ${r.work.length}곳 · 결재 중 ${r.review.length}건 · 확정본 ${r.conf.length}버전`; return r; };
  /* FB-11 (사용자 2026-12-01, 01-plan §U1): 이름 · 부서는 본인이 [수정 요청] → Admin 승인. 요청은 한 사람당 하나(dbm-profreq-<id>), 처리하면 지움.
     승인 직전 지금 값이 요청 때 값(before)과 같은지 본다(그사이 Admin이 바꿨으면 적용하지 않음). 초기 비밀번호는 지금처럼 자동 생성(바꾸지 않음) */
  window.profReqOf = id => { try { return JSON.parse(dbmStore.get('dbm-profreq-' + id, 'null')); } catch (e) { return null; } };
  window.profReqText = r => !r ? '' : [r.name !== r.before.name ? `이름 ${r.before.name || '—'} → ${r.name}` : '', r.org !== r.before.org ? `부서 ${r.before.org || '—'} → ${r.org}` : ''].filter(Boolean).join(' · ');
  window.WORK_NAME = { todo: '작업 전', doing: '작업 중', done: '작업 완료' };
  /* F3-08: 문서의 신청일 → YYYY-MM-DD (새 문서 submittedAt, 시드 date ‘MM/DD hh:mm’) */
  const docDay = d => { if (!d) return ''; const s = String(d.submittedAt || d.date || d.at || ''); const m1 = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m1) return m1[0]; const m2 = s.match(/^(\d{1,2})\/(\d{1,2})/); return m2 ? `${isoToday().slice(0, 4)}-${m2[1].padStart(2, '0')}-${m2[2].padStart(2, '0')}` : ''; };
  /* F3-10: 영역 담당 — 기록(m.owner)이 없으면 시드 담당 이름 → 사용자 id. 시스템 홈 표시와 작업 완료 알림이 같은 판정을 쓴다 */
  const AREA_OWNER_SEED = { rq: '김모델', risk: '박설계', e_tr: '한재무', e_sd: '정영업', e_mm: '한구매', e_wm: '김모델', e_pp: '오생산', e_fi: '최회계', e_hr: '박설계' };
  window.areaOwnerName = a => { const m = getAllModels()[a] || {}; return (m.owner && USERS[m.owner] ? USERS[m.owner].name : null) || AREA_OWNER_SEED[a] || '—'; };
  window.areaOwnerId = a => { const m = getAllModels()[a] || {}; if (m.owner && USERS[m.owner]) return m.owner; const nm = AREA_OWNER_SEED[a]; const u = nm && Object.values(USERS).find(x => x.name === nm); return u ? u.id : null; };
  window.workState = area => {
    const m = getAllModels()[area]; if (!m) return { st: 'todo', lock: 'edit' };
    const L = modelLock(area), w = m.work && m.work.ver === m.ver ? m.work : null;
    if (L.state !== 'edit') return { st: 'done', auto: !(w && w.st === 'done'), startAt: (w && w.startAt) || '', doneAt: (w && w.st === 'done' && w.doneAt) || docDay(L.doc), by: w && w.by, lock: L.state, doc: L.doc };
    if (w && (w.st === 'done' || w.st === 'doing')) return Object.assign({}, w, { lock: 'edit' });
    let ents = 0; try { ents = ((modelOf(area, m.ver) || {}).E || []).filter(e => !e.ref && !e.del).length; } catch (er) {}
    return { st: ents ? 'doing' : 'todo', startAt: '', lock: 'edit', seed: !!ents };   // 기록 없이 엔터티가 있으면(가져오기 · 시드) 작업 중
  };
  /* 한 배지로 합친 이름: 작업 전 · 작업 중 · 작업 완료 · 결재 전 · 검토 중(DA 승인 단계) · 확정 v3 */
  window.workLabel = area => { const w = workState(area), m = getAllModels()[area] || {};
    if (w.lock === 'review') return { t: `검토 중(${STEP_NAME[w.doc.step] || ''})`, cls: 'b-info', st: 'review' };
    if (w.lock === 'confirmed') return { t: `확정 v${m.ver}`, cls: 'b-success', st: 'confirmed' };
    return w.st === 'done' ? { t: '작업 완료 · 결재 전', cls: 'b-violet', st: 'done' } : w.st === 'doing' ? { t: '작업 중', cls: '', st: 'doing' } : { t: '작업 전', cls: 'b-warning', st: 'todo' }; };
  window.workSet = (area, st) => { const all = getAllModels(), m = all[area]; if (!m || m.off || m.del || modelLock(area).state !== 'edit') return false;   // F3-01: 보관 · 삭제 · 잠긴 영역은 바꾸지 않음
    const w0 = m.work && m.work.ver === m.ver ? m.work : { ver: m.ver }, today = isoToday(), w = Object.assign({}, w0, { ver: m.ver, st, rev: (w0.rev || 0) + 1 });   // F3-06: 바뀔 때마다 리비전
    if (!w.startAt) w.startAt = today; if (st === 'done') { w.doneAt = today; w.by = ME.id; } else { delete w.doneAt; delete w.by; }
    return !!setModel(area, Object.assign({}, m, { work: w })); };   // F3-05: 저장 실패면 false
  /* 저장이 끝날 때마다(model.html saveData): 기록이 없으면 작업 중 + 시작일. 작업 완료는 편집 전에 확인을 거쳐 이미 작업 중으로 돌아와 있다 */
  window.workTouch = area => { const m = getAllModels()[area]; if (!m || modelLock(area).state !== 'edit') return; const w = m.work && m.work.ver === m.ver ? m.work : null; return !w && workSet(area, 'doing'); };   // F3-04: 새로 기록했으면 true
  /* expectVer: the confirmed version the user was looking at — a second click (another tab, double click) must not start yet another version */
  window.startNextVersion = (area, expectVer) => {
    const m = getModel(area);
    if (expectVer != null && (m.ver !== expectVer || modelLock(area).state !== 'confirmed')) return { ok: false, ver: m.ver };
    // the next working version starts from the confirmed version's structure
    const lk = modelLock(area); const base = (lk.doc && lk.doc.model) || getModelData(area, m.ver);
    if (base) setModelData(area, m.ver + 1, Object.assign({}, base, { rev: 0, moves: [] }));
    setModel(area, Object.assign({}, m, { ver: m.ver + 1, base: m.ver }));
    return { ok: true, ver: m.ver + 1 };
  };

  /* ---- model seed per business area (v7.3): model, standardize, DDL, system home and import read the same structure ---- */
  const MODEL_SEED = {
    rq: { E: [
    { id: 'prj', n: '프로젝트기본', p: 'PRJ_M', c: 'M', x: 60, y: 60, px: 60, py: 60, a: [
      { n: '프로젝트ID', p: 'PRJ_ID', t: 'VARCHAR2(10)', pk: 1, nn: 1, s: 'ok' }, { n: '프로젝트명', p: 'PRJ_NM', t: 'VARCHAR2(100)', nn: 1, s: 'ok' }, { n: '발주처명', p: 'ORDR_OFC_NM', t: 'VARCHAR2(100)', s: 'ok' }, { n: '프로젝트종료일', p: 'PRJ_ENDDD', t: 'CHAR(8)', s: 'ex', exReason: '운영 DB 컬럼 · 배치 영향' }, { n: '수주금액', p: 'WINCON_AMT', t: 'NUMBER(15)', s: 'ok' }] },
    { id: 'emp', n: '사원기본', p: 'EMP_M', c: 'K', x: 420, y: 40, px: 460, py: 40, a: [
      { n: '사원번호', p: 'EMP_NO', t: 'NUMBER(6)', pk: 1, nn: 1, s: 'ok' }, { n: '사원명', p: 'EMP_NM', t: 'VARCHAR2(100)', nn: 1, s: 'ok', sec: '개인정보', enc: '없음' }, { n: '휴대전화번호', p: 'MBTL_NO', t: 'VARCHAR2(20)', s: 'ok', sec: '개인정보', enc: '양방향(ARIA)' }] },
    { id: 'mbr', n: '프로젝트팀원구성내역', p: 'PRJ_MBR_D', c: 'A', x: 400, y: 220, px: 440, py: 240, a: [
      { n: '프로젝트ID', p: 'PRJ_ID', t: 'VARCHAR2(10)', pk: 1, fk: 1, nn: 1, s: 'ok' }, { n: '팀원사원번호', p: 'TMBR_EMP_NO', t: 'NUMBER(6)', pk: 1, fk: 1, nn: 1, s: 'ok' }, { n: '투입시작일자', p: 'INPT_BEGIN_YMD', t: 'CHAR(8)', s: 'ok' }, { n: '역할구분코드', p: 'ROLE_SE_CD', t: 'CHAR(1)', s: 'ok' }] },
    { id: 'rqrm', n: '요구사항내역', p: 'RQRM_D', c: 'A', x: 60, y: 340, px: 60, py: 380, ix: [{ n: 'RQRM_D_IX90', c: 'REQ_CUST_NM' }], a: [
      { n: '요구사항ID', p: 'DEMND_MATER_ID', t: 'VARCHAR2(10)', pk: 1, nn: 1, s: 'ok' }, { n: '요구사항명', p: 'DEMND_MATER_NM', t: 'VARCHAR2(100)', nn: 1, s: 'ok' }, { n: '요구사항내용', p: 'DEMND_MATER_CN', t: 'VARCHAR2(1000)', s: 'ok' }, { n: '요청고객명', p: 'REQ_CUST_NM', t: 'VARCHAR2(100)', s: 'ex', exReason: '대외 연계 컬럼명 유지', sec: '개인정보', enc: '없음', secSrc: '직접 지정 · 사유 있음' }, { n: '프로젝트ID', p: 'PRJ_ID', t: 'VARCHAR2(10)', fk: 1, s: 'ok' }] },
    { id: 'dlv', n: '산출물기본', p: 'DLVRBL_M', c: 'M', x: 420, y: 450, px: 460, py: 500, st: 1, reqDoc: 'REQ-2026-0013', uk: ['DLVRBL_NM'], sub: { disc: '산출물유형코드', kind: '배타', kids: ['문서산출물', '모델산출물'] }, a: [
      { n: '산출물ID', p: 'DLVRBL_ID', t: 'VARCHAR2(10)', pk: 1, nn: 1, s: 'ok' }, { n: '산출물명', p: 'DLVRBL_NM', t: 'VARCHAR2(100)', nn: 1, s: 'ok' }, { n: '산출물제출일', p: '—', t: '—', s: 'comb' }, { n: '산출물수령자명', p: '—', t: '—', s: 'unreg', cand: 1 }, { n: '요구사항ID', p: 'DEMND_MATER_ID', t: 'VARCHAR2(10)', fk: 1, s: 'ok' }] },
    { id: 'hist', n: '산출물이력', p: '—', c: 'H', x: 800, y: 470, px: 860, py: 520, a: [
      { n: '산출물ID', p: 'DLVRBL_ID', t: 'VARCHAR2(10)', pk: 1, fk: 1, nn: 1, s: 'ok' }, { n: '이력순번', p: '—', t: '—', pk: 1, nn: 1, s: 'unreg' }, { n: '수령자ID', p: '—', t: '—', s: 'unreg' }] },
    { id: 'risk', n: '리스크기본', p: 'RISK_M', c: 'M', x: 60, y: 640, px: 60, py: 700, a: [
      { n: '리스크ID', p: 'RISK_ID', t: 'VARCHAR2(10)', pk: 1, nn: 1, s: 'ok' }, { n: '리스크명', p: 'RISK_NM', t: 'VARCHAR2(100)', s: 'ok' }, { n: '리스크등급코드', p: 'RISK_GRD_CD', t: 'CHAR(1)', s: 'ok' }] }
  ], R: [
    { f: 'prj', t: 'rqrm', k: 'nonid', name: '수행' },
    { f: 'prj', t: 'mbr', k: 'id', name: '구성' },
    { f: 'emp', t: 'mbr', k: 'id', name: '참여' },
    { f: 'rqrm', t: 'dlv', k: 'nonid', name: '산출' },
    { f: 'dlv', t: 'hist', k: 'id', name: '기록', noFk: '이력 테이블 · 운영 DB에서 FK를 쓰지 않음(대량 적재)' },
    { f: 'rqrm', t: 'risk', k: 'mn', name: '관련' }
  ], M: [{ id: 'm1', mode: 'L', x: 820, y: 330, text: '산출물이력 순번 체계는 DA 확인 후 확정 (11/18 회의)', by: '박설계' }] },
    risk: { E: [{ id: 'risk', n: '리스크기본', p: 'RISK_M', c: 'M', x: 60, y: 60, px: 60, py: 60, a: [{ n: '리스크ID', p: 'RISK_ID', t: 'VARCHAR2(10)', pk: 1, nn: 1, s: 'ok' }, { n: '리스크명', p: 'RISK_NM', t: 'VARCHAR2(100)', s: 'ok' }, { n: '리스크등급코드', p: 'RISK_GRD_CD', t: 'CHAR(1)', s: 'ok' }] },
      { id: 'rsp', n: '리스크대응내역', p: 'RISK_RSPNS_D', c: 'A', x: 420, y: 60, px: 460, py: 60, a: [{ n: '리스크ID', p: 'RISK_ID', t: 'VARCHAR2(10)', pk: 1, fk: 1, nn: 1, s: 'ok' }, { n: '대응순번', p: 'RSPNS_SN', t: 'NUMBER(5)', pk: 1, nn: 1, s: 'ok' }, { n: '대응내용', p: 'RSPNS_CN', t: 'VARCHAR2(1000)', s: 'ok' }] }], R: [{ f: 'risk', t: 'rsp', k: 'id', name: '대응' }], M: [] }
  };
  /* FK of a relation: ok (constraint made) · ex (left out with a reason) · miss (no FK column / table name) · mn (resolve first) */
  window.fkOf = (r, E) => {
    const p = E.find(x => x.id === r.f), c = E.find(x => x.id === r.t);
    if (!p || !c) return { st: 'none' };
    if (r.k === 'mn') return { st: 'mn', why: 'M:N 관계 — 해소한 뒤 FK가 생깁니다' };
    if (r.noFk) return { st: 'ex', why: r.noFk };
    if (p.p === '—' || c.p === '—') return { st: 'miss', why: (c.p === '—' ? c.n : p.n) + ' 테이블 물리명 없음' };
    const pk = p.a.filter(a => a.pk);
    if (!pk.length) return { st: 'miss', why: p.n + ' PK 없음' };
    if (pk.some(a => a.p === '—')) return { st: 'miss', why: p.n + ' PK 물리명 없음' };
    // relation group (made by drawing the relation) first; otherwise each parent PK column must have a child FK column of the same name
    // each child column is matched to ITS parent column (fkp = the parent column it carries; else same name or ORG_ role name) — never by position
    const pick = (k, list) => list.find(x => x.fkp === k.p) || list.find(x => !x.fkp && (x.p === k.p || x.p === 'ORG_' + k.p));
    let cc;
    if (r.g) { const g = c.a.filter(a => a.fk && a.fkg === r.g);
      if (g.length !== pk.length) cc = null;
      else { const m = pk.map(k => pick(k, g)); cc = m.every(Boolean) && new Set(m).size === m.length ? m : (g.some(x => x.fkp) ? null : g); } }   // older role-named groups without fkp keep their drawn order
    else if (r.f === r.t) cc = null;   // a recursive relation always needs role-named columns
    else cc = pk.map(k => pick(k, c.a.filter(a => a.fk)));
    if (!cc || cc.some(x => !x || x.p === '—')) {
      const have = cc ? cc.filter(x => x && x.p !== '—').length : 0;
      return { st: 'miss', why: r.f === r.t ? '재귀 관계 — 역할명 FK 컬럼 지정 필요' : !c.a.some(a => a.fk) ? 'FK 컬럼 없음' : have ? `부모 PK ${pk.length}개 중 ${have}개만 대응 — 나머지 컬럼 지정 필요` : 'FK 컬럼 이름이 부모 PK와 다름(역할명) — 대응 컬럼 지정 필요' };
    }
    return { st: 'ok', cols: cc.map(a => a.p), pcols: pk.map(a => a.p), ca: cc, pa: pk, /* ca · pa = the very column objects paired (흐름 리뷰2 F-03 — never looked up again by name) */ ref: !!p.ref, name: `${c.p}_${p.p}_FK${r.g && !r.gAuto && cc.some((a, i) => a.p !== pk[i].p) ? '_' + String(r.g).slice(-2).toUpperCase() : ''}` };   // only a role-named FK (a second relation into the same child) needs a suffix · a tidy-up group (gAuto) never renames
  };
  /* constraints and indexes of a table (PK · UK · FK · FK index · explicit index) */
  window.consOf = (e, E, R) => {
    if (e.ref) return { pk: null, uk: [], fk: [], ix: [] };
    const pkc = e.a.filter(a => a.pk).map(a => a.p);
    const fk = R.filter(r => r.t === e.id && r.k !== 'mn').map(r => Object.assign({ r }, fkOf(r, E))).filter(f => f.st === 'ok');
    return { pk: pkc.length && e.p !== '—' ? { n: e.p + '_PK', c: pkc.join(', ') } : null, uk: (e.uk || []).map((c, i) => ({ n: `${e.p}_UK${i + 1}`, c })), fk: fk.map(f => ({ n: f.name, c: f.cols.join(', ') })), ix: fk.map((f, i) => ({ n: `${e.p}_IX${String(i + 1).padStart(2, '0')}`, c: f.cols.join(', '), auto: 1 })).concat((e.ix || []).map(x => ({ n: x.n, c: x.c }))) };
  };
  /* diagram views of a business area (12 §3.1): placement only, "전체" always first */
  const VIEWS0 = { rq: [{ id: 'all', n: '전체' }, { id: 'dlv', n: '산출물 흐름', ents: ['rqrm', 'dlv', 'hist'] }] };
  /* ---- 통합ERP sample system (13): six business modules, generated from a word list so physical names, types and FK columns stay consistent.
     Attribute marks: * PK · ! 조합 가능(단어는 모두 있지만 용어 미등록) · # 예외(사유). A name with a word that is not in the list is 미등록 by itself.
     Relations: [parent, child, kind, name, noFk reason, role] — role = [Korean prefix, physical prefix] makes role-named FK columns (BOM 모/자품목, 출발/도착 창고, 상위 계정). ---- */
  const ERP_WORDS = { 고객: 'CUST', 거래처: 'BCNC', 공급사: 'SPLR', 담당자: 'PIC', 견적: 'QUOT', 주문: 'ORD', 출하: 'SHIP', 매출: 'SLS', 반품: 'RTGD', 매입: 'PRCH', 구매: 'PUR', 발주: 'PO', 요청: 'REQ', 입고: 'WRHS', 출고: 'RLS', 이동: 'MVMT', 실사: 'ACTL', 수불: 'RCDS', 품목: 'ITEM', 분류: 'CL', 창고: 'WH', 위치: 'LOC', 재고: 'STCK', 로트: 'LOT', 제품: 'PRDT', 구성: 'CMPS', 공정: 'PRCS', 설비: 'EQP', 생산: 'PRDCT', 계획: 'PLAN', 작업지시: 'WORDR', 작업: 'WORK', 실적: 'PRFMNC', 투입: 'INPT', 검사: 'INSP', 품질: 'QLTY', 가동: 'OPRT', 비가동: 'NOPRT', 계정: 'ACNT', 과목: 'SBJT', 원가센터: 'CCTR', 전표: 'SLIP', 세금계산서: 'TXINV', 채권: 'RCVB', 채무: 'PYBL', 회계: 'ACNTG', 은행: 'BANK', 계좌번호: 'ACTNO', 계좌: 'BACNT', 예금주: 'DPSTR', 예산: 'BDGT', 집행: 'EXCN', 마감: 'CLSG', 차변: 'DBT', 대변: 'CRDT', 차대: 'DC', 적요: 'SMRY', 사원: 'EMP', 부서: 'DEPT', 직급: 'JBGD', 발령: 'APNT', 근태: 'DCLZ', 근무: 'WRK', 출근: 'ATDN', 퇴근: 'LVWK', 초과근무: 'OVTM', 휴가: 'VCTN', 신청: 'APLCN', 급여: 'SLRY', 기본급: 'BSSLRY', 수당: 'ALWNC', 공제: 'DDCT', 실지급: 'RLPAY', 가족: 'FMLY', 부양: 'SPRT', 교육: 'EDU', 과정: 'CRS', 이수: 'CMPTN', 자격증: 'CRTFCT', 자격: 'QLFC', 발급: 'ISSU', 기관: 'INST', 취득: 'ACQS', 입사: 'JNCMP', 퇴사: 'RSGN', 재직: 'HFFC', 성별: 'SEX', 생년월일: 'BRDT', 영문: 'ENG', 상위: 'UP', 레벨: 'LVL', 사업자등록번호: 'BRNO', 대표자: 'RPRSV', 업종: 'TPBIZ', 등급: 'GRD', 여신한도: 'CRLMT', 거래: 'DLNG', 시작: 'BGNG', 종료: 'END', 유효: 'VLD', 사용: 'USE', 대표: 'RPRS', 판매: 'SALE', 단가: 'UPRC', 가격: 'PRC', 할인: 'DSCNT', 공급가액: 'SPLY_AMT', 부가세: 'VAT', 총: 'TOT', 결제: 'STLM', 조건: 'CND', 납기: 'DUDT', 배송: 'DLVY', 운송장: 'WAYBL', 업체: 'ENT', 완료: 'CMPL', 사유: 'RSN', 변경: 'CHG', 이전: 'BFR', 값: 'VL', 항목: 'ARTCL', 적용: 'APLY', 통화: 'CRNCY', 희망: 'HOPE', 승인: 'APRV', 합격: 'PASS', 불량: 'DFCT', 양품: 'GDS', 결과: 'RSLT', 지급: 'PAY', 예정: 'PRNMNT', 최소: 'MIN', 규격: 'SPEC', 단위: 'UNIT', 안전: 'SAFE', 표준: 'STD', 관리: 'MNG', 적재: 'LDNG', 가능: 'PSBLTY', 할당: 'ALOC', 가용: 'AVL', 최종: 'LAST', 제조: 'MNFCT', 출발: 'DPRT', 도착: 'ARVL', 장부: 'BOOK', 차이: 'DIFF', 조정: 'ADJ', 기말: 'TRMEND', 소요: 'RQRD', 손실: 'LOSS', 시간: 'HR', 도입: 'INTRCN', 년월: 'YM', 년도: 'YR', 발행: 'PBLCN', 발생: 'OCRN', 만기: 'MTRY', 입금: 'RCPT', 잔액: 'BLNC', 용도: 'PRPS', 관계: 'REL', 일수: 'DCNT', 저장: 'STRG', 자재: 'MTRL', 지시: 'INSTR', 모: 'PRNT', 자: 'CHLD', 수주: 'ORDR',
    자금: 'FUND', 수입: 'INCM', 지출: 'EXPN', 입출금: 'DPWD', 이체: 'TRSF', 출금: 'WDRW', 차입: 'BRWG', 차입금: 'LOAN', 상환: 'RPMT', 원금: 'PRIN', 이자: 'INTR', 방식: 'MTHD', 투자: 'INVT', 자산: 'AST', 어음: 'BILL', 매매: 'TRD', 기준: 'STDR', 환율: 'EXRT', 일별: 'DAY', 평가: 'EVL', 등록: 'REG',
    번호: 'NO', 코드: 'CD', 명: 'NM', 일자: 'YMD', 일시: 'DT', 금액: 'AMT', 액: 'AMT', 수량: 'QTY', 율: 'RT', 여부: 'YN', 구분: 'SE', 상태: 'STTS', 유형: 'TYPE', 순번: 'SN', 내용: 'CN', 주소: 'ADDR', 전화번호: 'TELNO', 이메일: 'EML', 기본: 'M', 내역: 'D', 이력: 'H', 상세: 'DTL' };
  const ERP_TYPE = { NO: 'VARCHAR2(20)', CD: 'VARCHAR2(10)', NM: 'VARCHAR2(100)', YMD: 'CHAR(8)', DT: 'DATE', AMT: 'NUMBER(18,2)', UPRC: 'NUMBER(18,2)', QTY: 'NUMBER(15,3)', RT: 'NUMBER(5,2)', YN: 'CHAR(1)', SE: 'VARCHAR2(2)', STTS: 'VARCHAR2(2)', TYPE: 'VARCHAR2(2)', SN: 'NUMBER(5)', CN: 'VARCHAR2(4000)', ADDR: 'VARCHAR2(200)', TELNO: 'VARCHAR2(20)', EML: 'VARCHAR2(100)', BRNO: 'CHAR(10)', ACTNO: 'VARCHAR2(30)', BRDT: 'CHAR(8)', HR: 'NUMBER(7,2)', YM: 'CHAR(6)', YR: 'CHAR(4)', DCNT: 'NUMBER(5,1)' };
  const ERP_DOM = { NO: '번호V20', CD: '코드V10', NM: '명V100', YMD: '연월일C8', DT: '일시T', AMT: '금액N18', UPRC: '금액N18', QTY: '수량N15', RT: '율N5', YN: '여부C1', SE: '구분V2', STTS: '상태V2', TYPE: '유형V2', SN: '순번N5', CN: '내용V4000', ADDR: '주소V200', TELNO: '전화번호V20', EML: '이메일V100', BRNO: '사업자번호C10', ACTNO: '계좌번호V30', BRDT: '연월일C8', HR: '시간N7', YM: '연월C6', YR: '연도C4', DCNT: '일수N5' };
  const ERP_SECRET = { 전화번호: '양방향(ARIA)', 이메일: '없음', 주소: '없음', 생년월일: '양방향(ARIA)', 계좌번호: '양방향(ARIA)', 가족명: '없음', 사원명: '없음' };
  const erpSplit = name => { const out = []; let s = name; while (s.length) { let hit = null; for (let l = Math.min(7, s.length); l >= 1; l--) { const w = s.slice(0, l); if (ERP_WORDS[w]) { hit = w; break; } } if (!hit) return null; out.push(ERP_WORDS[hit]); s = s.slice(hit.length); } return out; };
  const ERP = {
    e_sd: { name: '영업관리', ver: 3, base: 2, desc: '고객 · 견적 · 주문 · 출하 · 매출 · 반품',
      ents: [['cust', '고객기본', '고객번호*,고객명,사업자등록번호,대표자명,업종명,고객등급코드,주소,전화번호,이메일,여신한도금액,거래시작일자,사용여부', 'M'],
        ['custpic', '고객담당자내역', '담당자순번*,담당자명,부서명,전화번호,이메일,대표여부', 'M'],
        ['price', '판매가격기본', '적용시작일자*,판매단가,통화코드,적용종료일자', 'M'],
        ['quot', '견적기본', '견적번호*,견적일자,유효종료일자,견적금액,견적상태코드,견적특기사항'],
        ['quotd', '견적상세내역', '견적순번*,견적수량,판매단가,할인율,견적금액'],
        ['ord', '주문기본', '주문번호*,주문일자,납기일자,주문상태코드,결제조건코드,공급가액,부가세액,주문총금액,배송주소,배송요청사항'],
        ['ordd', '주문상세내역', '주문순번*,주문수량,판매단가,할인금액,공급가액,출하완료여부'],
        ['ship', '출하기본', '출하번호*,출하일자,출하상태코드,운송장번호,배송업체명'],
        ['shipd', '출하상세내역', '출하순번*,출하수량'],
        ['sls', '매출기본', '매출번호*,매출일자,공급가액,부가세액,매출총금액,세금계산서번호'],
        ['slsd', '매출상세내역', '매출순번*,매출수량,공급가액,부가세액'],
        ['rtn', '반품기본', '반품번호*,반품일자,반품수량,반품사유내용,반품상태코드'],
        ['ordh', '주문상태이력', '이력순번*,변경일시,이전상태코드,변경상태코드!', 'H']],
      refs: [['bcnc', 'e_fi'], ['item', 'e_wm'], ['lot', 'e_wm'], ['wh', 'e_wm'], ['emp', 'e_hr']],
      rels: [['bcnc', 'cust', 'nonid', '회계 거래처이다'], ['cust', 'custpic', 'id', '담당한다'], ['cust', 'quot', 'nonid', '요청한다'], ['quot', 'quotd', 'id', '포함한다'], ['item', 'quotd', 'nonid', '견적된다'], ['cust', 'ord', 'nonid', '주문한다'], ['quot', 'ord', 'nonid', '전환된다'], ['emp', 'ord', 'nonid', '영업 담당한다'], ['ord', 'ordd', 'id', '포함한다'], ['item', 'ordd', 'nonid', '주문된다'], ['item', 'price', 'id', '가격을 가진다'], ['ord', 'ship', 'nonid', '출하된다'], ['wh', 'ship', 'nonid', '출고한다'], ['ship', 'shipd', 'id', '포함한다'], ['ordd', 'shipd', 'nonid', '출하된다'], ['lot', 'shipd', 'nonid', '추적된다'], ['ship', 'sls', 'nonid', '매출된다'], ['sls', 'slsd', 'id', '포함한다'], ['shipd', 'slsd', 'nonid', '청구된다'], ['shipd', 'rtn', 'nonid', '반품된다'], ['ord', 'ordh', 'id', '기록된다']],
      views: [['flow', '주문 → 출하 → 매출', ['ord', 'ordd', 'ship', 'shipd', 'sls', 'slsd', 'rtn']], ['cust', '고객 · 견적', ['cust', 'custpic', 'quot', 'quotd', 'price']]] },
    e_mm: { name: '구매관리', ver: 2, base: 1, desc: '공급사 · 구매요청 · 발주 · 구매입고 · 입고검사 · 매입',
      ents: [['splr', '공급사기본', '공급사번호*,공급사명,사업자등록번호,대표자명,주소,전화번호,결제조건코드,거래상태코드!', 'M'],
        ['sprice', '공급사단가기본', '적용시작일자*,구매단가!,최소주문수량,적용종료일자', 'M'],
        ['preq', '구매요청기본', '구매요청번호*,요청일자,요청부서코드,요청사유내용,승인상태코드'],
        ['preqd', '구매요청상세내역', '요청순번*,요청수량,희망납기일자'],
        ['po', '발주기본', '발주번호*,발주일자,납기일자,발주상태코드,발주총금액,통화코드'],
        ['pod', '발주상세내역', '발주순번*,발주수량,구매단가!,발주금액,입고완료여부'],
        ['grcpt', '구매입고내역', '입고번호*,입고일자,입고수량'],
        ['qc', '입고검사기본', '검사번호*,검사일자,합격수량,불량수량,검사결과코드'],
        ['pur', '매입기본', '매입번호*,매입일자,공급가액,부가세액,세금계산서번호,지급예정일자'],
        ['purd', '매입상세내역', '매입순번*,매입수량,공급가액'],
        ['poh', '발주변경이력', '이력순번*,변경일시,변경항목명,변경이전값내용', 'H']],
      refs: [['bcnc', 'e_fi'], ['item', 'e_wm'], ['wh', 'e_wm']],
      rels: [['bcnc', 'splr', 'nonid', '회계 거래처이다'], ['splr', 'sprice', 'id', '단가를 가진다'], ['item', 'sprice', 'id', '구매단가가 있다'], ['preq', 'preqd', 'id', '포함한다'], ['item', 'preqd', 'nonid', '요청된다'], ['splr', 'po', 'nonid', '발주받는다'], ['preq', 'po', 'nonid', '전환된다'], ['po', 'pod', 'id', '포함한다'], ['item', 'pod', 'nonid', '발주된다'], ['pod', 'grcpt', 'nonid', '입고된다'], ['wh', 'grcpt', 'nonid', '받는다'], ['grcpt', 'qc', 'nonid', '검사된다'], ['splr', 'pur', 'nonid', '청구한다'], ['pur', 'purd', 'id', '포함한다'], ['grcpt', 'purd', 'nonid', '대사된다'], ['po', 'poh', 'id', '기록된다']],
      views: [['flow', '요청 → 발주 → 입고 → 매입', ['preq', 'preqd', 'po', 'pod', 'grcpt', 'qc', 'pur', 'purd']]] },
    e_wm: { name: '재고관리', ver: 6, base: 5, desc: '품목 · 창고 · 재고 · 입출고 · 이동 · 실사',
      ents: [['icat', '품목분류기본', '분류코드*,분류명,분류레벨순번', 'K'],
        ['item', '품목기본', '품목코드*,품목명,규격명,품목유형코드,재고단위코드,안전재고수량,표준단가,로트관리여부,사용여부', 'M'],
        ['wh', '창고기본', '창고코드*,창고명,창고유형코드,주소,관리부서코드', 'M'],
        ['loc', '저장위치기본', '위치코드*,위치명,적재가능수량', 'M'],
        ['lot', '로트기본', '로트번호*,제조일자,유효종료일자,로트상태코드', 'M'],
        ['stck', '재고기본', '재고수량,할당수량,가용수량,최종입고일자'],
        ['wrhs', '입고기본', '입고번호*,입고일자,입고유형코드,입고수량,결과물품'],
        ['rls', '출고기본', '출고번호*,출고일자,출고유형코드,출고수량'],
        ['mv', '재고이동내역', '이동번호*,이동일자,이동수량'],
        ['cnt', '재고실사기본', '실사번호*,실사일자,장부수량,실사수량,차이수량,조정여부'],
        ['sth', '재고수불이력', '수불순번*,수불일시,수불구분코드,수불수량,기말수량', 'H']],
      rels: [['icat', 'icat', 'nonid', '상위 분류'], ['icat', 'item', 'nonid', '분류한다'], ['wh', 'loc', 'id', '나뉜다'], ['item', 'stck', 'id', '보관된다'], ['wh', 'stck', 'id', '보관한다'], ['item', 'lot', 'id', '생산된다'], ['item', 'wrhs', 'nonid', '입고된다'], ['wh', 'wrhs', 'nonid', '받는다'], ['lot', 'wrhs', 'nonid', '추적된다'], ['item', 'rls', 'nonid', '출고된다'], ['wh', 'rls', 'nonid', '내보낸다'], ['lot', 'rls', 'nonid', '추적된다'], ['item', 'mv', 'nonid', '이동된다'], ['wh', 'mv', 'nonid', '내보낸다', null, ['출발', 'DPRT']], ['wh', 'mv', 'nonid', '받는다', null, ['도착', 'ARVL']], ['item', 'cnt', 'nonid', '실사된다'], ['wh', 'cnt', 'nonid', '실사한다'], ['stck', 'sth', 'id', '기록된다', '이력 테이블 · 대량 적재라 운영 DB에서 FK를 쓰지 않음']],
      views: [['flow', '재고 수불', ['stck', 'wrhs', 'rls', 'mv', 'sth', 'cnt']]] },
    e_pp: { name: '생산관리', ver: 1, base: 0, desc: '제품 구성(BOM) · 공정 · 설비 · 작업지시 · 실적 · 품질',
      ents: [['bom', '제품구성기본', '소요수량,손실율!', 'M'],
        ['prcs', '공정기본', '공정코드*,공정명,표준작업시간,공정순번', 'M'],
        ['eqp', '설비기본', '설비코드*,설비명,설비유형코드,도입일자,가동상태코드', 'M'],
        ['plan', '생산계획기본', '계획번호*,계획년월,계획수량,계획상태코드'],
        ['wo', '작업지시기본', '작업지시번호*,지시일자!,작업지시수량,시작예정일자,완료예정일자,작업상태코드'],
        ['wor', '작업실적내역', '실적순번*,실적일자,양품수량,불량수량,작업시간'],
        ['inpt', '자재투입내역', '투입순번*,투입일자,투입수량'],
        ['qcp', '품질검사기본', '검사번호*,검사일자,검사수량,합격여부,불량유형코드'],
        ['eqh', '설비가동이력', '가동순번*,시작일시,종료일시,비가동사유코드', 'H']],
      refs: [['item', 'e_wm'], ['lot', 'e_wm'], ['wh', 'e_wm']],
      rels: [['item', 'bom', 'id', '구성한다(제품)', null, ['모', 'PRNT']], ['item', 'bom', 'id', '구성된다(부품)', null, ['자', 'CHLD']], ['item', 'plan', 'nonid', '계획된다'], ['plan', 'wo', 'nonid', '지시된다'], ['prcs', 'wo', 'nonid', '수행한다'], ['item', 'wo', 'nonid', '생산된다'], ['wo', 'wor', 'id', '실적을 낸다'], ['eqp', 'wor', 'nonid', '가동한다'], ['wo', 'inpt', 'id', '투입한다'], ['lot', 'inpt', 'nonid', '투입된다'], ['wh', 'inpt', 'nonid', '불출한다'], ['wo', 'qcp', 'nonid', '검사된다'], ['eqp', 'eqh', 'id', '기록된다']],
      views: [['flow', '계획 → 작업지시 → 실적', ['plan', 'wo', 'wor', 'inpt', 'qcp']], ['bom', '제품 구성(BOM)', ['bom', 'prcs']]] },
    e_tr: { name: '재무관리', ver: 2, base: 1, desc: '자금 계획 · 입출금 · 이체 · 차입금 · 투자 자산 · 어음 · 환율',
      ents: [['fplan', '자금계획기본', '계획번호*,계획년월,수입예정금액,지출예정금액,계획상태코드'],
        ['fplanD', '자금계획상세내역', '계획순번*,자금구분코드,예정일자,예정금액,실적금액'],
        ['dpwd', '입출금내역', '거래번호*,거래일시,입출금구분코드,거래금액,잔액금액,적요내용'],
        ['trns', '자금이체내역', '이체번호*,이체일자,이체금액,수수료금액,이체상태코드'],
        ['brwg', '차입금기본', '차입번호*,차입기관명,차입일자,만기일자,원금금액,이자율!,상환방식코드', 'M'],
        ['rpmt', '차입금상환내역', '상환순번*,상환일자,원금상환금액,이자금액'],
        ['invt', '투자자산기본', '자산번호*,자산명,자산유형코드,취득일자,취득금액,평가금액', 'M'],
        ['note', '어음기본', '어음번호*,어음구분코드,발행일자,만기일자,어음금액,어음상태코드'],
        ['exrt', '환율이력', '통화코드*,적용일자*,매매기준율,등록일시', 'H'],
        ['dfund', '일별자금이력', '기준일자*,총수입금액,총지출금액,기말잔액금액', 'H']],
      refs: [['bank', 'e_fi', 1], ['bcnc', 'e_fi']],
      rels: [['fplan', 'fplanD', 'id', '포함한다'], ['bank', 'dpwd', 'nonid', '거래된다'], ['bank', 'trns', 'nonid', '돈이 나간다', null, ['출금', 'WDRW']], ['bank', 'trns', 'nonid', '돈이 들어온다', null, ['입금', 'RCPT']], ['brwg', 'rpmt', 'id', '상환된다'], ['bank', 'rpmt', 'nonid', '지급한다'], ['bcnc', 'note', 'nonid', '발행 · 수취한다']],
      views: [['cash', '자금 흐름', ['fplan', 'fplanD', 'dpwd', 'trns', 'dfund']], ['loan', '차입 · 투자', ['brwg', 'rpmt', 'invt', 'note']]] },
    e_fi: { name: '회계관리', ver: 4, base: 3, desc: '계정과목 · 전표 · 세금계산서 · 매출채권 · 매입채무 · 예산',
      ents: [['acnt', '계정과목기본', '계정코드*,계정명,계정구분코드,차대구분코드,사용여부', 'M'],
        ['cc', '원가센터기본', '원가센터코드*,원가센터명,관리부서코드', 'M'],
        ['bcnc', '거래처기본', '거래처코드*,거래처명,사업자등록번호#,거래처구분코드', 'M'],
        ['bank', '은행계좌기본', '계좌번호*,은행코드,예금주명,계좌용도코드', 'M'],
        ['slip', '전표기본', '전표번호*,전표일자,전표유형코드,적요내용,승인상태코드'],
        ['slipd', '전표상세내역', '전표순번*,차변금액,대변금액,적요내용'],
        ['txinv', '세금계산서기본', '세금계산서번호*,발행일자,공급가액,부가세액,발행구분코드'],
        ['ar', '매출채권기본', '채권번호*,발생일자,채권금액,입금금액,잔액금액,만기일자'],
        ['ap', '매입채무기본', '채무번호*,발생일자,채무금액,지급금액,잔액금액,지급예정일자'],
        ['bdgt', '예산기본', '예산년도*,예산금액,집행금액'],
        ['close', '회계마감이력', '마감년월*,마감일시,마감상태코드', 'H']],
      refs: [['sls', 'e_sd'], ['pur', 'e_mm']],
      rels: [['acnt', 'acnt', 'nonid', '상위 계정', null, ['상위', 'UP']], ['slip', 'slipd', 'id', '포함한다'], ['acnt', 'slipd', 'nonid', '기표된다'], ['cc', 'slipd', 'nonid', '귀속된다'], ['bcnc', 'slipd', 'nonid', '거래한다'], ['bcnc', 'txinv', 'nonid', '발행받는다'], ['sls', 'ar', 'nonid', '채권이 생긴다'], ['bcnc', 'ar', 'nonid', '받을 돈'], ['txinv', 'ar', 'nonid', '근거가 된다'], ['pur', 'ap', 'nonid', '채무가 생긴다'], ['bcnc', 'ap', 'nonid', '줄 돈'], ['bank', 'ap', 'nonid', '지급한다'], ['acnt', 'bdgt', 'id', '편성된다'], ['cc', 'bdgt', 'id', '배정된다']],
      views: [['slip', '전표', ['slip', 'slipd', 'acnt', 'cc', 'bcnc']], ['arap', '채권 · 채무', ['bcnc', 'txinv', 'ar', 'ap', 'bank']]] },
    e_hr: { name: '인사관리', ver: 5, base: 4, desc: '사원 · 부서 · 발령 · 근태 · 휴가 · 급여 · 교육',
      ents: [['dept', '부서기본', '부서코드*,부서명,사용여부', 'M'],
        ['jbgd', '직급기본', '직급코드*,직급명,직급순번', 'K'],
        ['emp', '사원기본', '사원번호*,사원명,영문명,생년월일,성별코드,입사일자,퇴사일자,재직상태코드,전화번호,이메일,주소', 'M'],
        ['fam', '가족내역', '가족순번*,가족명,관계코드,생년월일,부양여부', 'M'],
        ['edu', '교육이수내역', '교육순번*,교육과정명,이수일자,이수시간', 'M'],
        ['crtf', '자격증내역', '자격순번*,자격증명,취득일자,발급기관명', 'M'],
        ['appt', '발령이력', '발령순번*,발령일자,발령구분코드', 'H'],
        ['dclz', '근태내역', '근무일자*,출근일시,퇴근일시,근태구분코드,초과근무시간'],
        ['vctn', '휴가신청내역', '휴가신청번호*,휴가구분코드,시작일자,종료일자,휴가일수,승인상태코드'],
        ['slry', '급여기본', '급여년월*,지급일자,기본급금액,수당금액,공제금액,실지급금액,계좌번호'],
        ['slryd', '급여상세내역', '항목순번*,급여항목코드,지급금액']],
      rels: [['dept', 'dept', 'nonid', '상위 부서', null, ['상위', 'UP']], ['dept', 'emp', 'nonid', '소속된다'], ['jbgd', 'emp', 'nonid', '부여된다'], ['emp', 'appt', 'id', '발령받는다'], ['dept', 'appt', 'nonid', '이전 부서', null, ['이전', 'BFR']], ['dept', 'appt', 'nonid', '발령 부서'], ['emp', 'dclz', 'id', '근무한다'], ['emp', 'vctn', 'id', '신청한다'], ['emp', 'slry', 'id', '받는다'], ['slry', 'slryd', 'id', '포함한다'], ['emp', 'fam', 'id', '부양한다'], ['emp', 'edu', 'id', '이수한다'], ['emp', 'crtf', 'id', '보유한다']],
      views: [['pay', '급여', ['emp', 'slry', 'slryd', 'dept']], ['att', '근태 · 휴가', ['emp', 'dclz', 'vctn']]] }
  };
  // build one attribute from "이름" + marks; the type comes from the last word (분류어) of the physical name
  const erpAttr = raw => {
    const pk = raw.includes('*'), comb = raw.includes('!'), ex = raw.includes('#');
    const n = raw.replace(/[*!#]/g, ''); const ws = erpSplit(n);
    const tail = ws ? ws[ws.length - 1].split('_').pop() : null;
    const a = { n, p: ws ? ws.join('_') : '—', t: ws ? (ERP_TYPE[tail] || 'VARCHAR2(50)') : '—', dom: ws ? (ERP_DOM[tail] || '') : '', s: !ws ? 'unreg' : comb ? 'comb' : ex ? 'ex' : 'ok' };
    if (comb) { a.p = '—'; a.t = '—'; }
    if (ex) { a.p = 'BIZ_NO'; a.exReason = '외부 회계 연계 컬럼명 유지(BIZ_NO)'; }
    if (pk) { a.pk = 1; a.nn = 1; }
    const sk = Object.keys(ERP_SECRET).find(k => n.endsWith(k)); if (sk) { a.sec = '개인정보'; a.enc = ERP_SECRET[sk]; }
    return a;
  };
  const ERP_CLASS = n => n.endsWith('이력') ? 'H' : 'A';
  function buildErp() {
    const seeds = {}, meta = {}, views = {};
    const base = {};
    Object.entries(ERP).forEach(([area, d]) => d.ents.forEach(([id, n, attrs, c]) => { const ws = erpSplit(n); base[area + ':' + id] = { id, n, p: ws ? ws.join('_') : '—', c: c || ERP_CLASS(n), a: attrs.split(',').map(erpAttr) }; }));
    const order = e => { if (e.ref) return; const fkpk = e.a.filter(a => a.pk && a.fk), own = e.a.filter(a => a.pk && !a.fk), rest = e.a.filter(a => !a.pk); e.a = fkpk.concat(own, rest); };
    // relations in order; each child's keys are put in order right away so a later child copies the parent key in the parent's order
    const relate = (E, rels) => { const R = []; rels.forEach(([f, t, k, name, noFk, role], i) => {
      const p = E.find(e => e.id === f), c = E.find(e => e.id === t); if (!p || !c) return;
      const r = { f, t, k, name }; if (noFk) r.noFk = noFk; R.push(r);
      const pk = p.a.filter(a => a.pk);
      if (role) { r.g = 'g' + (i + 1); pk.forEach(k0 => c.a.push({ n: role[0] + k0.n, p: role[1] + '_' + k0.p, t: k0.t, dom: k0.dom, s: 'ok', fk: 1, fkg: r.g, pk: k === 'id' ? 1 : undefined, nn: k === 'id' ? 1 : undefined })); order(c); return; }
      if (f === t) { r.g = 'gs' + (i + 1); pk.forEach(k0 => c.a.push({ n: '상위' + k0.n, p: 'UPR_' + k0.p, t: k0.t, dom: k0.dom, s: 'ok', fk: 1, fkg: r.g, fkp: k0.p })); return; }   // recursive without a role: 상위○○ · UPR_ columns paired to the key (the FK 누락 sample is the 요구사항 area's 사원 → 팀원구성 — one is enough, 2026-11-26)
      pk.forEach(k0 => { const ex0 = c.a.find(a => a.p === k0.p && a.p !== '—' && !a.fkg); if (ex0) { ex0.fk = 1; if (k === 'id') { ex0.pk = 1; ex0.nn = 1; } return; } c.a.push({ n: k0.n, p: k0.p, t: k0.t, dom: k0.dom, s: k0.s === 'ex' ? 'ok' : k0.s, fk: 1, pk: k === 'id' ? 1 : undefined, nn: k === 'id' ? 1 : undefined }); });
      order(c);
    }); return R; };
    // a module's own entities relate first (references copy the original's keys after that)
    Object.entries(ERP).forEach(([area, d]) => { const E = d.ents.map(([id]) => base[area + ':' + id]); relate(E, d.rels.filter(([f, t]) => d.ents.some(x => x[0] === f) && d.ents.some(x => x[0] === t))); E.forEach(order); });
    Object.entries(ERP).forEach(([area, d]) => {
      const E = d.ents.map(([id]) => JSON.parse(JSON.stringify(base[area + ':' + id])));
      // rebuild FK columns of this module from scratch (the shared base above already holds the in-module ones)
      (d.refs || []).forEach(([id, from, behind]) => { const o = base[from + ':' + id]; E.push({ id, n: o.n, p: o.p, c: o.c, ref: 1, refId: id, refArea: from, refName: ERP[from].name, refVer: ERP[from].base - (behind || 0), /* behind: a sample reference still on an older confirmed copy (shows "갱신") */ a: o.a.filter(a => a.pk || /명$/.test(a.n)).slice(0, 4).map(a => Object.assign({}, a, { fk: undefined, fkg: undefined })) }); });
      const R = [];
      d.rels.forEach(([f, t, k, name, noFk, role], i) => {
        const inner = d.ents.some(x => x[0] === f) && d.ents.some(x => x[0] === t);
        const r = { f, t, k, name }; if (noFk) r.noFk = noFk;
        if (role) r.g = 'g' + (i + 1);
        if (inner) {   // FK columns already made in the shared pass — recover the role group number from the made columns
          const c = E.find(e => e.id === t); if (role) { const g = c.a.find(a => a.fkg && a.p.startsWith(role[1] + '_')); if (g) r.g = g.fkg; }
          else if (f === t) { const g = c.a.find(a => a.fk && a.fkg && a.fkp && a.p === 'UPR_' + a.fkp); if (g) r.g = g.fkg; }   // the recursive relation's own group
          R.push(r); return;
        }
        R.push(r); const p = E.find(e => e.id === f), c = E.find(e => e.id === t); if (!p || !c) return;
        if (role) { p.a.filter(a => a.pk).forEach(k0 => c.a.push({ n: role[0] + k0.n, p: role[1] + '_' + k0.p, t: k0.t, dom: k0.dom, s: 'ok', fk: 1, fkg: r.g, pk: k === 'id' ? 1 : undefined, nn: k === 'id' ? 1 : undefined })); order(c); return; }
        p.a.filter(a => a.pk).forEach(k0 => { const ex0 = c.a.find(a => a.p === k0.p && a.p !== '—' && !a.fkg); if (ex0) { ex0.fk = 1; if (k === 'id') { ex0.pk = 1; ex0.nn = 1; } return; } c.a.push({ n: k0.n, p: k0.p, t: k0.t, dom: k0.dom, s: k0.s === 'ex' ? 'ok' : k0.s, fk: 1, pk: k === 'id' ? 1 : undefined, nn: k === 'id' ? 1 : undefined }); });
        order(c);
      });
      E.forEach(e => e.a.forEach(a => { Object.keys(a).forEach(k => { if (a[k] === undefined) delete a[k]; }); }));
      const ord = ['K', 'M', 'A', 'H']; const own = E.filter(e => !e.ref).sort((a, b) => ord.indexOf(a.c) - ord.indexOf(b.c));
      own.forEach((e, i) => { e.x = 60 + (i % 4) * 330; e.y = 60 + Math.floor(i / 4) * 300; e.px = e.x + 20; e.py = e.y + 40; });
      E.filter(e => e.ref).forEach((e, i) => { e.x = 60 + 4 * 330; e.y = 60 + i * 200; e.px = e.x + 40; e.py = e.y + 40; });
      seeds[area] = { E, R, M: [] };
      meta[area] = { ver: d.ver, base: d.base, name: d.name, desc: d.desc, system: 'ERP', sys: '통합ERP', dbms: 'Oracle' };
      views[area] = [{ id: 'all', n: '전체' }].concat((d.views || []).map(([id, n, ents]) => ({ id, n, ents })));
    });
    return { seeds, meta, views };
  }
  const ERP_BUILT = buildErp();
  Object.assign(MODEL_SEED, ERP_BUILT.seeds);
  Object.assign(VIEWS0, ERP_BUILT.views);
  /* M-6 (고객 모델 요청 2026-11-25): seed definitions — 모델 검증 judges real data (엔터티 정의 · 속성 설명), no fixed id list.
     Every seeded entity · attribute gets a plain definition; a few are left empty or weak on purpose in the 요구사항 area so the check has something to show:
     막음 3건(산출물이력 정의 · 속성 설명 2개) · 경고 2건(리스크기본 정의 = 이름 · 발주처명 설명 5자 미만) */
  { const SUF = [['기본', '기본 정보'], ['내역', '내역'], ['이력', '변경 이력'], ['정보', '정보'], ['관계', '관계']];
    const NO_DEF = { rq: ['hist'] }, WEAK_DEF = { rq: { risk: '리스크기본' } }, NO_ATTR = { rq: ['dlv.산출물수령자명', 'hist.수령자ID'] }, WEAK_ATTR = { rq: { 'prj.발주처명': '발주처' } };
    Object.entries(MODEL_SEED).forEach(([area, sd]) => (sd.E || []).forEach(e => { if (e.ref) return; const hit = SUF.find(x => e.n.endsWith(x[0])), stem = (hit ? e.n.slice(0, -hit[0].length) : e.n) || e.n;
      if (!e.desc && !(NO_DEF[area] || []).includes(e.id)) e.desc = (WEAK_DEF[area] || {})[e.id] || `${stem}의 ${hit ? hit[1] : '정보'}를 관리한다`;
      (e.a || []).forEach(a => { const k = e.id + '.' + a.n; if (a.desc || (NO_ATTR[area] || []).includes(k)) return; a.desc = (WEAK_ATTR[area] || {})[k] || (a.fk ? `${a.n} — 부모 엔터티의 식별자를 받은 값` : `${stem}의 ${a.n}`); }); })); }
  Object.values(MODEL_SEED).forEach(sd => (sd.E || []).forEach(e => {
      (e.a || []).forEach((a, i) => { if (!a.id) a.id = `a_${e.id}_${i}`; typeSplit(a); });   // R2-13 · R2-12: a fixed id per seed position (never reassigned) · seeds keep the stored shape (t = type name, len · scale apart)
  }));
  Object.values(MODEL_SEED).forEach(sd => ensureIds(sd));   // 반복 작업 흐름 P1: 시드 관계 · 메모 · 보기에도 안정 id (관계 = r_<부모>_<자식>_<이름 해시> — 예전에 저장한 작업본의 같은 관계와 같은 값)

  ['e_hr', 'e_tr', 'e_fi', 'e_sd', 'e_mm', 'e_wm', 'e_pp'].forEach(k => { if (ERP_BUILT.meta[k]) MODEL0[k] = ERP_BUILT.meta[k]; });
  // the address decides the system: ?system=ERP, or an area / snapshot that belongs to another system
  { const sy = qs.get('system'), ar = qs.get('area'); if (ar && getAllModels()[ar]) store.set('dbm-sys', getAllModels()[ar].system || 'RQMS'); else if (sy && SYSLIST.some(s => s.code === sy && (!s.off || can('settings')))) store.set('dbm-sys', sy);   /* UX4-02: 삭제 · 사용 중지한 시스템 코드는 설정 권한이 있을 때만 지금 시스템으로 삼는다 */
    { const c0 = store.get('dbm-sys', 'ERP'), s0 = SYSLIST.find(s => s.code === c0); if (s0 && s0.off && !can('settings')) { const v = SYSLIST.find(s => !s.off && can('model.view', { system: s.code })); if (v) store.set('dbm-sys', v.code); } }
    /* 수정 5회차 (WR5-03): 주소가 **요청한 시스템**과 화면이 여는 **대체 시스템**을 구분한다 — ?system=<삭제 · 사용 중지한 코드>인데 설정 권한이 없어 다른 시스템으로 바뀌면
       window.SYS_REDIRECT = { from, fromName, to, toName, why: 'deleted' | 'stopped' }를 남기고(없으면 null), 화면을 연 뒤 토스트로 알린다. 쓰는 화면(가져오기 …)은 이 값이 있으면 **요청한 시스템이 아니다** — 쓰기를 막고 이유를 보여 준다 */
    window.SYS_REDIRECT = null; { const rq = sy && !ar ? SYSLIST.find(s => s.code === sy) : null; if (rq && rq.off && !can('settings')) { const to = curSys(); window.SYS_REDIRECT = { from: rq.code, fromName: rq.name, to: to.code, toName: to.name, why: rq.del ? 'deleted' : 'stopped' }; } } }
  /* R-11: an area or system outside my view scope opened by address → say so (never quietly show another area) */
  /* TP3019-05 (2026-12-10 변경 기록 15-rbac): ① 모델 화면(model.html)의 범위 밖 ?area=는 403이 아니라 모르는 영역과 같게 — 편집할 수 있는 첫 영역 + 안내(D-084 ① · D-070 3 · BH-model-001, 존재 숨김 F-469).
     model.html이 curSys()의 대체 시스템에서 첫 영역을 고르고 안내한다. ② 그 밖(DDL · 산출물 … · ?system=)은 403 + &scope=<시스템 코드> — error.html이 [담당 시스템 추가 요청]을 그 시스템으로 채운다(F-458 · BH-error-022) */
  { const ar = qs.get('area'), sy = qs.get('system'), pg0 = location.pathname;
    const arOut = !!(ar && getAllModels()[ar] && !can('model.view', { area: ar })), syOut = !!(sy && SYSLIST.some(s => s.code === sy) && !can('model.view', { system: sy }));
    if (!/error.html|login.html/.test(pg0) && (syOut || (arOut && !/(^|\/)model\.html$/.test(pg0)))) { location.replace('error.html?code=403&need=' + encodeURIComponent('이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만') + '&what=' + encodeURIComponent(syOut ? ((SYSLIST.find(s => s.code === sy) || {}).name || '이 시스템') : '이 화면') + '&scope=' + encodeURIComponent(syOut ? sy : '')); } }   /* F-502: ?area=로 연 범위 밖은 시스템 이름 · 코드 없이(존재 숨김, D-123 ⑤ — 코드는 사용자가 넣은 ?system= 값만 되돌린다) */
  /* R-18: with no system in the address, a modeler starts in a system they are in charge of */
  if (!qs.get('system') && !qs.get('area') && !qs.get('doc') && ME.has('modeler')) { const c0 = store.get('dbm-sys', 'ERP'); if (!inScope(USERS[ME.id] || ME, c0)) { const mine = SYSLIST.find(s => !s.off && inScope(USERS[ME.id] || ME, s.code)); if (mine) store.set('dbm-sys', mine.code); } }
  // views belong to the area's model data (they follow its version and approval); seed views until the area is saved
  window.viewsOf = area => { const m = getAllModels()[area]; const d = m && getModelData(area, m.ver); return clone((d && d.V && d.V.length && d.V) || J('dbm-views-' + area, null) || VIEWS0[area] || [{ id: 'all', n: '전체' }]); };
  // a reference is stale when its source area has a newer confirmed copy than the one it points at
  window.relKey = r => `${r.f}>${r.t}>${r.g || r.name || ''}`;   // a relation's name in a view's hidden-line list (positions change, ends don't)
  window.refStale = e => { if (!e || !e.ref || !e.refArea) return 0; const m = getAllModels()[e.refArea]; return m && m.base && m.base > (e.refVer || 0) ? m.base : 0; };
  window.modelSeed = area => { const s = clone(MODEL_SEED[area] || (J('dbm-area-seed-' + area, null)) || { E: [], R: [], M: [] }); if (!s.V) s.V = clone(VIEWS0[area] || [{ id: 'all', n: '전체' }]); return entTermSeedLink(ensureIds(s, area)); };   // seed views travel with the seed structure (approval comparison sees them)
  /* the structure of an area+version as the screens should see it: saved working data → seed */
  window.modelOf = (area, ver) => { const d = getModelData(area, ver); return d ? clone(d) : modelSeed(area); };
  window.getComp = area => J('dbm-comp-' + area, null);
  window.setComp = (area, c) => S('dbm-comp-' + area, c);

  /* ---- upload batches (one source for counts on every screen) ---- */
  const BATCH0 = [
    { id: 'UP-2026-0007', file: '요구사항_용어_1차.xlsx', kind: '용어', by: 'kim', at: '11/16 09:12', baseline: 'BL-20261116-0905', rows: 128, sample: true, counts: { new: 112, chg: 4, same: 4, waitSame: 0, waitDiff: 0, conflict: 0, dup: 0, pre: 0, err: 4, missing: 0, pick: 4 }, docs: ['REQ-2026-0016'], status: '신청됨' },
    { id: 'UP-2026-0006', file: '기관단어_초기.xlsx', kind: '단어', by: 'kim', at: '11/14 17:40', baseline: '—(초기 적재)', rows: 86, counts: { new: 86, chg: 0, same: 0, waitSame: 0, waitDiff: 0, conflict: 0, dup: 0, pre: 0, err: 0, missing: 0, pick: 0 }, docs: ['REQ-2026-0005'], status: '반영됨' },
    { id: 'UP-2026-0005', file: '기관단어_초기.xlsx', kind: '단어', by: 'kim', at: '11/14 17:05', baseline: '—', rows: 86, counts: null, docs: [], status: '취소', note: '머리글 오류(필수 열 ‘단어명’ 없음)' }
  ];
  window.getBatches = () => J('dbm-batches', clone(BATCH0));
  window.saveBatches = b => S('dbm-batches', b);
  window.batchOf = id => getBatches().find(b => b.id === id);
  window.submitCount = c => c ? c.new + c.chg + c.pick : 0;

  /* ---- dictionary change log & publication (제정차수) ---- */
  const CHG0 = [
    { at: '2026-11-17 11:58', item: '산출물', kind: '단어', act: '추가', ver: 'V1', doc: 'REQ-2026-0007', by: '김모델', diff: '' },
    { at: '2026-11-15 09:10', item: '기관 단어 86건', kind: '단어', act: '추가', ver: 'V1', doc: 'REQ-2026-0005', by: '이현업(최종)', diff: '엑셀 초기 적재 · UP-2026-0006' },
    { at: '2026-10-02 14:20', item: '산출서', kind: '단어', act: '미사용', ver: 'V2', doc: 'REQ-2026-0001', by: '이데이터', diff: '사용상태: 사용 → 미사용 · 산출물로 통합', pub: 12 }
  ];
  window.getChanges = () => J('dbm-changes', clone(CHG0));
  window.saveChanges = c => S('dbm-changes', c);
  window.getPub = () => J('dbm-pub', { cha: 12, at: '2026-11-03 10:00', by: '이데이터', why: '공통표준 2025.11 반영' });
  window.savePub = p => S('dbm-pub', p);

  /* ---- v6: dictionary items live in the state layer (S2) ---- */
  const DICT0 = [
    { id: 'W-0102', k: 'word', kn: '단어', src: '기관', st: '사용', name: '산출물', abbr: 'DLVRBL', dom: '—', eng: 'deliverable', desc: '사업 수행 결과로 제출하는 문서·코드·모델 등', ver: 2, cha: 12, dt: '2026-11-14', use: 5, syn: ['납품물', '결과물'], forbid: ['산출서'], old: ['산출물품'],
      hist: [{ v: 'V2', at: '2026-11-14 18:00', act: '변경', doc: 'REQ-2026-0005', by: '김모델 → 이데이터(DA) → 이현업', why: '영문명 정비', diff: [['영문명', 'output', 'deliverable'], ['단어명', '산출물품', '산출물']] }, { v: 'V1', at: '2026-11-03 10:00', act: '초기 적재', doc: '—', by: '이데이터', why: '기관 단어 초기 적재', diff: [] }] },
    { id: 'W-0001', k: 'word', kn: '단어', src: '공통', st: '사용', name: '산출', abbr: 'PRDC', dom: '—', eng: 'produce', desc: '', ver: 1, cha: 3, dt: '2025-11-30', use: 2, syn: [], forbid: [], old: [], hist: [{ v: 'V1', at: '2025-11-30', act: '공통표준 적재', doc: '—', by: '시스템', why: '공통표준 2025.11', diff: [] }] },
    { id: 'W-0002', k: 'word', kn: '단어', src: '공통', st: '사용', name: '산출근거', abbr: 'CALC_BASIS', dom: '—', eng: 'calculation basis', desc: '', ver: 1, cha: 3, dt: '2025-11-30', use: 0, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0410', k: 'term', kn: '용어', src: '기관', st: '사용', name: '산출물ID', abbr: 'DLVRBL_ID', dom: 'ID V10', dg: '번호', eng: '산출물 식별자', ver: 1, cha: 12, dt: '2026-11-17', use: 2, syn: [], forbid: [], old: [], hist: [{ v: 'V1', at: '2026-11-17 11:58', act: '추가', doc: 'REQ-2026-0007', by: '김모델(자기 승인)', why: '산출물 테이블 표준화', diff: [] }] },
    { id: 'T-0411', k: 'term', kn: '용어', src: '기관', st: '사용', name: '산출물명', abbr: 'DLVRBL_NM', dom: '명V100', dg: '명칭', eng: '산출물의 이름', desc: '산출물의 이름', ver: 1, cha: 12, dt: '2026-11-17', use: 1, syn: [], forbid: [], old: [], pending: 'REQ-2026-0016', hist: [] },
    // items the excel round-trip sample rows point at (so change / unuse rows resolve to real items)
    { id: 'T-0412', k: 'term', kn: '용어', src: '기관', st: '사용', name: '요청부서명', abbr: 'REQ_DEPT_NM', dom: '명V100', dg: '명칭', eng: 'request department name', desc: '요청 부서명', ver: 2, cha: 12, dt: '2026-11-10', use: 2, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0388', k: 'term', kn: '용어', src: '기관', st: '사용', name: '요구사항상태코드', abbr: 'DEMND_MATER_STTS_CD', dom: '코드C1', dg: '코드', eng: 'requirement status code', desc: '요구사항 진행 상태', ver: 1, cha: 12, dt: '2026-11-03', use: 3, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0101', k: 'term', kn: '용어', src: '기관', st: '사용', name: '요구사항ID', abbr: 'DEMND_MATER_ID', dom: 'ID V10', dg: '번호', eng: 'requirement id', desc: '요구사항 식별자', ver: 1, cha: 12, dt: '2026-11-03', use: 6, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0425', k: 'term', kn: '용어', src: '기관', st: '사용', name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', dg: '명칭', eng: 'submitter name', desc: '제출자 이름', ver: 1, cha: 12, dt: '2026-11-12', use: 1, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0201', k: 'term', kn: '용어', src: '기관', st: '사용', name: '수주금액', abbr: 'WINCON_AMT', dom: '금액N15', dg: '금액', eng: 'contract amount', desc: '계약 수주 금액(부가세 포함)', ver: 4, cha: 12, dt: '2026-11-16', use: 1, syn: [], forbid: [], old: [], hist: [{ v: 'V4', at: '2026-11-16 15:10', act: '변경', doc: 'REQ-2026-0008', by: '이데이터', why: '부가세 포함 명시', diff: [['설명', '수주한 금액', '계약 수주 금액(부가세 포함)']] }] },
    { id: 'T-0233', k: 'term', kn: '용어', src: '기관', st: '사용', name: '요청고객명', abbr: 'REQ_CUST_NM', dom: '명V100', dg: '명칭', eng: 'request customer name', desc: '요청 고객 이름', ver: 1, cha: 12, dt: '2026-11-03', use: 1, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0415', k: 'term', kn: '용어', src: '기관', st: '사용', name: '산출물유형코드', abbr: 'DLVRBL_TYPE_CD', dom: '코드C2', dg: '코드', eng: '산출물 유형 구분', ver: 2, cha: 12, dt: '2026-11-15', use: 1, syn: [], forbid: [], old: ['산출물구분코드'],
      hist: [{ v: 'V2', at: '2026-11-15 09:10', act: '변경', doc: 'REQ-2026-0005', by: '김모델 → 이현업', why: '구분 → 유형으로 통일', diff: [['용어명', '산출물구분코드', '산출물유형코드'], ['영문약어명', 'DLVRBL_SE_CD', 'DLVRBL_TYPE_CD']] }, { v: 'V1', at: '2026-11-03 10:00', act: '초기 적재', doc: '—', by: '이데이터', why: '', diff: [] }] },
    { id: 'T-0430', k: 'term', kn: '엔터티 용어', src: '기관', st: '신청 중', name: '산출물기본', abbr: 'DLVRBL_M', dom: '엔터티 용어', eng: '산출물 기본 정보 테이블', ver: 0, cha: null, dt: '2026-11-17', use: 1, syn: [], forbid: [], old: [], pending: 'REQ-2026-0013', hist: [] },
    { id: 'T-0021', k: 'term', kn: '용어', src: '공통', st: '사용', name: '산출근거내용', abbr: 'CALC_BASIS_CN', dom: '내용V1000', dg: '명칭', eng: '산출 근거 설명', ver: 1, cha: 3, dt: '2025-11-30', use: 0, syn: [], forbid: [], old: [], hist: [] },
    { id: 'T-0022', k: 'term', kn: '용어', src: '공통', st: '사용', name: '산출일자', abbr: 'PRDC_YMD', dom: '연월일C8', dg: '날짜/시간', eng: '산출한 날짜', ver: 1, cha: 3, dt: '2025-11-30', use: 0, syn: [], forbid: [], old: [], hist: [] },
    { id: 'D-0031', k: 'domain', kn: '도메인', src: '기관', st: '사용', name: '코드C2', abbr: 'CD_C2', dom: '코드 · CHAR(2)', dg: '코드', eng: '2자리 코드', allow: '[A-Z]{2}', ver: 1, cha: 12, dt: '2026-11-17', use: 9, syn: [], forbid: [], old: [], pending: 'REQ-2026-0010', hist: [] },
    { id: 'D-0002', k: 'domain', kn: '도메인', src: '공통', st: '사용', name: '금액N15', abbr: 'AMT_N15', dom: '금액 · NUMERIC(15)', dg: '금액', eng: '금액', ver: 1, cha: 3, dt: '2025-11-30', use: 4, syn: [], forbid: [], old: [], hist: [] },
    { id: 'W-0099', k: 'word', kn: '단어', src: '기관', st: '미사용', name: '산출서', abbr: 'CALC_DOC', dom: '—', eng: '산출물로 통합', ver: 2, cha: 12, dt: '2026-10-02', use: 0, syn: [], forbid: [], old: [], hist: [{ v: 'V2', at: '2026-10-02 14:20', act: '미사용', doc: 'REQ-2026-0001', by: '이데이터', why: '산출물로 통합', diff: [['사용상태', '사용', '미사용']] }] },
    { id: 'W-0003', k: 'word', kn: '단어', src: '공통', st: '사용', name: '산출내역', abbr: 'CALC_DTLS', dom: '—', eng: 'calculation details', ver: 1, cha: 3, dt: '2025-11-30', use: 0, syn: [], forbid: [], old: [], hist: [] },
    { id: 'C-0005', k: 'code', kn: '코드', src: '기관', st: '사용', name: '산출물유형', abbr: 'DLVRBL_TYPE', dom: '코드C2', dg: '코드', eng: '문서·코드·모델·기타', scope: '시스템', sys: 'RQMS', ctype: '자체', ver: 1, cha: 12, dt: '2026-11-17', use: 1, syn: [], forbid: [], old: [], hist: [],
      vals: [{ v: '01', nm: '문서', ord: 1, st: '사용' }, { v: '02', nm: '코드', ord: 2, st: '사용' }, { v: '03', nm: '모델', ord: 3, st: '사용' }, { v: '99', nm: '기타', ord: 4, st: '사용' }] },
    { id: 'C-0006', k: 'code', kn: '코드', src: '기관', st: '사용', name: '요구사항상태', abbr: 'DEMND_MATER_STTS', dom: '코드C1', dg: '코드', eng: '요구사항 진행 상태', scope: '공통', ctype: '자체', ver: 2, cha: 12, dt: '2026-11-10', use: 3, syn: [], forbid: [], old: [], hist: [],
      vals: [{ v: 'R', nm: '접수', ord: 1, st: '사용' }, { v: 'A', nm: '분석', ord: 2, st: '사용' }, { v: 'D', nm: '개발', ord: 3, st: '사용' }, { v: 'C', nm: '완료', ord: 4, st: '사용' }, { v: 'X', nm: '취소', ord: 5, st: '미사용' }] },
    { id: 'W-0210', k: 'word', kn: '단어', src: '공통', st: '사용', name: '수신자', abbr: 'RCVR', dom: '—', eng: 'receiver', ver: 1, cha: 3, dt: '2025-11-30', use: 3, syn: ['수취인'], forbid: ['수령인'], old: [], hist: [] },
    // V0 (삭제 보관) samples: one still referenced (permanent delete blocked), one free to purge
    { id: 'W-0097', k: 'word', kn: '단어', src: '기관', st: '삭제 보관', name: '산출근거문서', abbr: 'CALC_BSDC', dom: '—', eng: '산출근거로 통합', ver: 3, cha: 12, dt: '2026-11-05', use: 0, syn: [], forbid: [], old: [], delDoc: 'REQ-2026-0001', hist: [{ v: 'V0', at: '2026-11-05 10:00', act: '삭제 보관', doc: 'REQ-2026-0001', by: '이데이터', why: '산출근거로 통합', diff: [] }] },
    { id: 'W-0096', k: 'word', kn: '단어', src: '기관', st: '삭제 보관', name: '결과물품', abbr: 'RSLT_GDS', dom: '—', eng: '결과물로 통합', ver: 2, cha: 12, dt: '2026-11-05', use: 1, syn: [], forbid: [], old: [], delDoc: 'REQ-2026-0001', hist: [{ v: 'V0', at: '2026-11-05 10:00', act: '삭제 보관', doc: 'REQ-2026-0001', by: '이데이터', why: '결과물로 통합', diff: [] }] },
    { id: 'W-0211', k: 'word', kn: '단어', src: '공통', st: '사용', name: '검사', abbr: 'INSP', dom: '—', eng: 'inspection', ver: 1, cha: 3, dt: '2025-11-30', use: 6, syn: [], forbid: [], old: [], hist: [] }
  ];
  // the 59 행정표준코드 (common codes) join the dictionary once — also into a dictionary already saved by an older mockup version
  /* the full common standard (공통표준 2025.11: words 3,284 · terms 13,176 · domains 129, assets/std-common.js) is too big for localStorage (~5MB):
     it is expanded once per page and kept in memory. localStorage keeps the organisation items and only the common items that changed (same id = override). */
  const CHIST = why => [{ v: 'V1', at: '2025-11-30', act: '공통표준 적재', doc: '—', by: '시스템', why: why || '공공데이터 공통표준(2025.11)', diff: [] }];
  const pad = (n, w) => String(n).padStart(w, '0');
  const SC_ = () => window.STD_COMMON || { D: [], W: [], T: [] };
  const domGroup = () => { if (domGroup.m) return domGroup.m; const m = {}; SC_().D.forEach(r => { m[r[2]] = r[0]; }); return (domGroup.m = m); };
  // one compact row → one dictionary item (fresh objects every call: the pristine copy for overrides is rebuilt from the row)
  const expandCommon = (k, i) => { const S0 = SC_();
    if (k === 'W') { const r = S0.W[i]; return { id: 'W-C' + pad(i + 1, 4), k: 'word', kn: '단어', src: '공통', st: r[9] ? '미사용' : '사용', name: r[0], abbr: r[1] || '—', dom: '—', eng: r[2], desc: r[3], fmt: r[4] ? 'Y' : 'N', cls: r[5], ver: 1, cha: r[8], dt: '2025-11-30', use: 0, syn: r[6].slice(), forbid: r[7].slice(), old: [], disc: r[9] ? 1 : undefined, hist: CHIST() }; }
    if (k === 'T') { const r = S0.T[i]; return { id: 'T-C' + pad(i + 1, 5), k: 'term', kn: '용어', src: '공통', st: r[8] ? '미사용' : '사용', name: r[0], abbr: r[1] || '—', dom: r[3] || '—', dg: domGroup()[r[3]] || '', eng: '', desc: r[2], allow: r[4], codeRef: r[6], ver: 1, cha: r[7], dt: '2025-11-30', use: 0, syn: r[5].slice(), forbid: [], old: [], disc: r[8] ? 1 : undefined, hist: CHIST() }; }
    const r = S0.D[i]; return { id: 'D-C' + pad(i + 1, 3), k: 'domain', kn: '도메인', src: '공통', st: r[10] ? '미사용' : '사용', name: r[2], abbr: '—', dom: `${r[1]} · ${r[4]}${r[5] !== '' ? '(' + r[5] + (r[6] !== '' ? ',' + r[6] : '') + ')' : ''}`, dg: r[0], cls: r[1], type: r[4], len: r[5], scale: r[6], unit: r[7], allow: r[8], store: r[11], show: r[12], eng: '', desc: r[3], ver: 1, cha: r[9], dt: '2025-11-30', use: 0, syn: [], forbid: [], old: [], hist: CHIST() }; };
  const CREF = id => { const m = /^([WTD])-C(\d+)$/.exec(id || ''); return m ? [m[1], +m[2] - 1] : null; };
  let CMN = null;   // { list: every common item (shared objects), view: { raw, list } = the ones not overridden or shadowed by a stored item }
  const commonAll = () => { if (CMN) return CMN; const S0 = SC_(), list = [];
    ['W', 'T', 'D'].forEach(k => S0[k].forEach((r, i) => list.push(expandCommon(k, i)))); return (CMN = { list, view: null }); };
  window.getDict = () => { const d = J('dbm-dict', clone(DICT0)); const sc = window.STD_CODES || [];
    if (sc.length && !d.some(x => x.id === sc[0].id)) { d.push(...clone(sc)); try { localStorage.setItem('dbm-dict', JSON.stringify(d)); } catch (e) {} }
    const C = commonAll(); if (!C.list.length) return d;
    const raw = store.get('dbm-dict', '');
    if (!C.view || C.view.raw !== raw) { const ids = new Set(d.map(x => x.id)), names = new Set(d.map(x => x.k + '|' + x.name));
      C.view = { raw, list: C.list.filter(x => !ids.has(x.id) && !names.has(x.k + '|' + x.name)) }; }   // a stored item with the same name (older seed) wins
    return d.concat(C.view.list); };
  /* FB-6 (사용자 2026-12-01, 01-plan §A2-3): 판 = 제정 차수 표기 ‘8차(2025.11)’ · 반영 때 이전 판을 읽기 전용으로 보관(dbm-common-hist) */
  window.commonVerLabel = cv => cv ? (cv.round ? `${cv.round}차(${cv.ver})` : String(cv.ver || '')) : '';
  window.getCommonHist = () => J('dbm-common-hist', []);
  window.getCommonVer = () => J('dbm-common-ver', { ver: '2025.11', round: 8, at: '2025-11-30', words: SC_().W.length || 3284, terms: SC_().T.length || 13176, domains: SC_().D.length || 129, codes: (window.STD_CODES || []).length, doc: '—' });
  window.saveCommonVer = v => S('dbm-common-ver', v);
  // a common item is stored only when it differs from the workbook row (changed by a common-edition request, or used/flagged)
  window.saveDict = d => { GONE = null; return saveDict0(d); };   // FB-4: 사전 저장 때 연결 끊김 캐시 비움
  const saveDict0 = d => S('dbm-dict', d.filter(x => { const c = CREF(x.id); return !c || !SC_()[c[0]][c[1]] || JSON.stringify(x) !== JSON.stringify(expandCommon(c[0], c[1])); }));
  const today = () => { const t = window.MOCK_TODAY || new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };   // the mockup's "today", same as the home date
  /* ---- v7: dictionary apply is exact (S2) ----
     item operation is explicit: 추가 (new) · 변경 (existing id) · 미사용 (existing id).
     A change applies the changed FIELDS (not just the version); a missing target is a failure, never a new item. */
  const KIND_NAME = { word: '단어', term: '용어', domain: '도메인', code: '코드', entity: '엔터티 용어', class: '도메인분류' };
  window.KIND_NAME = KIND_NAME;
  const FIELD = { 단어명: 'name', 용어명: 'name', 도메인명: 'name', 코드명: 'name', 엔터티명: 'name', 이름: 'name', 영문약어명: 'abbr', 약어: 'abbr', 도메인: 'dom', 설명: 'desc', 영문명: 'eng', '허용 값': 'allow', 사용상태: 'st', 이음동의어: 'syn', 금칙어: 'forbid', 도메인그룹: 'dg', 코드값: 'vals', '적용 범위': 'scope', 형식단어: 'fmt', '보안 속성': 'sec', '물리 타입': 'dom', '대상 시스템': 'sys' };
  window.FIELD_KEY = FIELD;
  // editable fields per kind (DX-01 · G5: names too — the old name is kept as a past name; a domain's type/length is its name)
  window.EDIT_FIELDS = { word: ['단어명', '영문약어명', '영문명', '형식단어', '적용 범위', '설명', '이음동의어', '금칙어'], term: ['용어명', '영문약어명', '도메인', '영문명', '적용 범위', '설명'], entity: ['엔터티명', '영문약어명', '영문명', '적용 범위', '설명'], domain: ['도메인명', '물리 타입', '허용 값', '도메인그룹', '보안 속성', '적용 범위', '설명'], code: ['코드명', '영문명', '설명', '적용 범위', '대상 시스템', '코드값'] };
  /* decision Q3: one agency dictionary; each item says where it applies — '기관 공통' or a system code (SYSLIST) */
  window.SCOPES = () => [['공통', '기관 공통']].concat(SYSLIST.map(s => [s.code, s.name]));
  window.scopeName = v => !v || v === '공통' || v === '기관 공통' ? '기관 공통' : (SYSLIST.find(s => s.code === v || s.name === v) || {}).name || v;
  /* decision Q1: a word's new name / abbreviation travels to every term (and entity term) built from it — added to the SAME request as change rows */
  window.wordCascade = (d, chg) => {
    if (!d || d.k !== 'word' || !chg) return [];
    const nn = chg['단어명'] ? String(chg['단어명'][1]).trim() : d.name, na = chg['영문약어명'] ? String(chg['영문약어명'][1]).trim() : d.abbr;
    if (nn === d.name && na === d.abbr) return [];
    return getDict().filter(x => x.k === 'term' && x.ver > 0 && x.st !== '삭제 보관' && x.src !== '공통').map(t => {
      const ent = t.kn === '엔터티 용어', head = ent ? t.name.replace(entitySuffixRe(), '') : t.name, dc = decompose(head);
      if (!dc.parts.some(p => p.w === d.name)) return null;
      const name = dc.parts.map(p => p.w === d.name ? nn : p.w).join('') + (ent ? t.name.slice(head.length) : '');
      // 31 · Codex-5: the parts come from the word order (decompose), not from splitting the abbreviation — works for any separator, '' included
      const sep = polSep(), sfx = ent ? (entitySuffixes().find(x => t.name.endsWith(x.w)) || {}).a : '', mine = dc.parts.map(p => p.abbr || '?').join(sep) + (sfx ? sep + sfx : '');
      const abbr = mine === t.abbr ? dc.parts.map(p => p.w === d.name ? na : (p.abbr || '?')).join(sep) + (sfx ? sep + sfx : '') : t.abbr.split(d.abbr).join(na);   /* an abbreviation that is not the plain composition (old · hand-made) keeps the text replace — 직접 확인 */
      const c = {}; if (name !== t.name) c[ent ? '엔터티명' : '용어명'] = [t.name, name]; if (abbr !== t.abbr) c['영문약어명'] = [t.abbr, abbr];
      return Object.keys(c).length ? { k: ent ? 'entity' : 'term', id: t.id, name: t.name, act: '변경', chg: c, auto: d.id, from: `단어 ‘${d.name}’ 변경에 따름` } : null;
    }).filter(Boolean);
  };
  const opOf = it => it.act === '미사용' ? '미사용' : it.act === '삭제' ? '삭제' : (it.id && it.act !== '추가') ? '변경' : '추가';
  window.opOf = opOf;

  /* ---- DX-02·03·17: the request basket — one per user, kept across pages and reloads (a server draft in the product) ----
     the dictionary list, the detail panel, the model's dictionary panel and the excel import all add to it; the request panel submits it */
  const bKey = () => 'dbm-basket-' + (window.ME ? ME.id : 'kim');
  window.getBasket = () => J(bKey(), { items: [], reason: '', at: '' });
  window.saveBasket = b => { b.at = today() + ' ' + now().split(' ')[1]; S(bKey(), b); if (window.refreshTop) window.refreshTop(); basketBadge(); document.dispatchEvent(new CustomEvent('basket')); };
  // the top-bar basket badge follows every save (no reload needed)
  const basketBadge = () => { const a = document.getElementById('btn-basket'); if (!a) return; const n = getBasket().items.length; a.setAttribute('aria-label', `사전 바구니 ${n}건 — 열어서 신청하기`); a.title = `사전 바구니 ${n}건`; let d = a.querySelector('.dot'); if (!n) { if (d) d.remove(); return; } if (!d) { d = document.createElement('span'); d.className = 'dot'; a.appendChild(d); } d.textContent = n; };
  window.addEventListener('storage', e => { if (e.key === bKey()) basketBadge(); });   // another tab changed the basket
  // add items; an item already in the basket (same id, or same kind + name for new ones) is skipped — returns [added, skipped]
  // two changes of the same item merge field by field (the later value wins); a different action on the same item is skipped and reported
  window.addToBasket = list => { const b = getBasket(); let a = 0, s = 0, m = 0;
    [].concat(list).forEach(it => { const same = b.items.find(x => (it.id && x.id === it.id) || (!it.id && !x.id && x.k === it.k && x.name === it.name));
      if (same && it.id && opOf(same) === '변경' && opOf(it) === '변경') { same.chg = Object.assign({}, same.chg, it.chg); if (!it.auto) delete same.auto; m++; return; }
      if (same) { s++; return; } b.items.push(Object.assign({ key: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }, it)); a++; });
    syncCascade(b); saveBasket(b); const r = [a + m, s]; r.merged = m; return r; };
  // decision Q1: keep the automatic term rows in step with the word rows of a basket (added, updated, or dropped with their word)
  window.syncCascade = b => {
    const words = b.items.filter(x => x.k === 'word' && opOf(x) === '변경' && x.chg && (x.chg['단어명'] || x.chg['영문약어명']));
    b.items = b.items.filter(x => !x.auto || words.some(w => w.id === x.auto));   // the word row is gone → its automatic rows go too
    words.forEach(w => { const d = getDict().find(x => x.id === w.id); wordCascade(d, w.chg).forEach(t => {
      const ex = b.items.find(x => x.id === t.id);
      if (!ex) b.items.push(Object.assign({ key: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }, t));
      else if (ex.auto === w.id) ex.chg = t.chg;   // a row the user edited by hand (no auto) is left alone
    }); });
    return b; };
  /* ---- domain groups → classes (→ domains): groups are kept by the DA directly (recorded), classes go through the same request as domains (30 MD-02·03) ---- */
  const GROUPS0 = { groups: [
      { id: 'G1', name: '날짜/시간', desc: '연월일 · 연월 · 일시 등 날짜와 시각', st: '사용', src: '공통' }, { id: 'G2', name: '번호', desc: '식별자 · 번호 · 일련번호', st: '사용', src: '공통' },
      { id: 'G3', name: '명칭', desc: '이름 · 명 · 내용 등 문자 서술', st: '사용', src: '공통' }, { id: 'G4', name: '코드', desc: '코드 · 여부 · 구분 등 정해진 값', st: '사용', src: '공통' },
      { id: 'G5', name: '금액', desc: '금액 · 가격 · 비용 · 요금', st: '사용', src: '공통' }, { id: 'G6', name: '수량', desc: '수 · 순서 · 면적 · 좌표 등 숫자', st: '사용', src: '공통' }],
    classes: [
      { id: 'K01', name: '연월일', group: 'G1', fw: '일자', st: '사용', src: '공통' }, { id: 'K02', name: '일시', group: 'G1', fw: '일시', st: '사용', src: '공통' },
      { id: 'K03', name: 'ID', group: 'G2', fw: 'ID', st: '사용', src: '공통' }, { id: 'K04', name: '번호', group: 'G2', fw: '번호', st: '사용', src: '공통' }, { id: 'K05', name: '일련번호', group: 'G2', fw: '순번', st: '사용', src: '공통' },
      { id: 'K06', name: '명', group: 'G3', fw: '명', st: '사용', src: '공통' }, { id: 'K07', name: '내용', group: 'G3', fw: '내용', st: '사용', src: '공통' },
      { id: 'K08', name: '코드', group: 'G4', fw: '코드', st: '사용', src: '기관' }, { id: 'K09', name: '여부', group: 'G4', fw: '여부', st: '사용', src: '기관' }, { id: 'K10', name: '구분', group: 'G4', fw: '구분', st: '사용', src: '기관' },
      { id: 'K11', name: '금액', group: 'G5', fw: '금액', st: '사용', src: '기관' }, { id: 'K12', name: '수량', group: 'G6', fw: '수량', st: '사용', src: '기관' }],
    log: [{ at: '2026-11-03 10:00', who: '이데이터', act: '그룹 추가', target: '금액', why: '기관 사전 초기 구성' }] };
  // the common standard's own groups and classes (from the domain sheet) join once; existing groups · classes of the same name are kept
  window.getGroups = () => { const g = J('dbm-groups', clone(GROUPS0)); const D = SC_().D;
    if (D.length && g.common !== SC_().ver + '/g4') {
      // an older mockup state used its own group names: take the common standard's (날짜 → 날짜/시간, 금액·수량 → 금액 + 수량)
      const REN = { '날짜': '날짜/시간', '금액·수량': '금액' };
      Object.entries(REN).forEach(([o, n]) => { const og = g.groups.find(x => x.name === o); if (!og) return; const ng = g.groups.find(x => x.name === n);
        if (!ng) { og.name = n; return; } g.classes.forEach(c => { if (c.group === og.id) c.group = ng.id; }); g.groups = g.groups.filter(x => x !== og); });
      if (!g.groups.some(x => x.name === '수량')) g.groups.push({ id: 'G6', name: '수량', desc: '수 · 순서 · 면적 · 좌표 등 숫자', st: '사용', src: '공통' });
      const qg = g.groups.find(x => x.name === '수량'); g.classes.forEach(c => { if (c.name === '수량') c.group = qg.id; });
      try { const sd = JSON.parse(localStorage.getItem('dbm-dict') || 'null'); if (sd && sd.some(x => REN[x.dg])) { sd.forEach(x => { if (REN[x.dg]) x.dg = /^수량/.test(x.dom || x.name) ? '수량' : REN[x.dg]; }); localStorage.setItem('dbm-dict', JSON.stringify(sd)); } } catch (e) {}
      D.forEach(r => { let gr = g.groups.find(x => x.name === r[0]); if (!gr) { gr = { id: 'GC' + (g.groups.length + 1), name: r[0], desc: '공통표준 도메인그룹', st: '사용', src: '공통' }; g.groups.push(gr); } else gr.src = '공통';
        const same = g.classes.find(c => c.name === r[1]); if (same && same.src === '공통') same.group = gr.id;   // a common class sits in its common group
        if (!same) g.classes.push({ id: 'KC' + pad(g.classes.length + 1, 2), name: r[1], group: gr.id, fw: r[1], st: '사용', src: '공통' }); });
      g.common = SC_().ver + '/g4'; S('dbm-groups', g); }
    return g; };
  window.saveGroups = g => S('dbm-groups', g);
  // format words: the last word of a class decides which domains a term may use (형식단어 → 도메인분류)
  window.formatWords = () => { const g = getGroups(); return [...new Set(g.classes.filter(c => c.st === '사용').map(c => c.fw).concat(getDict().filter(x => x.k === 'word' && x.fmt === 'Y' && x.ver > 0 && x.st === '사용').map(x => x.name)))]; };
  // a format word's class: the class that names it, else the class the word itself points at (common words carry 도메인분류)
  window.classOfFw = fw => { const g = getGroups(), c = g.classes.find(x => x.fw === fw && x.st === '사용'); if (c) return c;
    const w = wordIndex().map[fw]; return w && w.cls ? g.classes.find(x => x.name === w.cls && x.st === '사용') : undefined; };
  /* ---- one item check for every screen (form, screen grid, excel, submit): problems = [{f: field, msg, lvl: 'block' | 'warn'}] ----
     ctx.batch = the other rows being written together (a new word in the same batch is a known word) */
  window.checkItem = (it, ctx = {}) => {
    const out = [], dict = getDict(), batch = (ctx.batch || []).filter(b => b !== it), pol = getPolicy(), B = (f, msg) => out.push({ f, msg, lvl: 'block' }), Wn = (f, msg) => out.push({ f, msg, lvl: 'warn' });
    const name = (it.name || '').trim(), k = it.k, live = x => x.ver > 0 && x.st !== '삭제 보관' && x.id !== ctx.self;   // ctx.self: a change is checked against everyone but itself
    const openNew = openItems().filter(x => opOf(x.it) === '추가');
    if (!name) { B('name', '이름이 비어 있음'); return out; }
    if (k !== 'class') { const RK = k === 'entity' ? 'term' : k; if (pol.fields[RK]) itemRuleProblems(Object.assign({}, it, { k: RK }), pol).forEach(p => out.push(p)); }   /* 31: field rules from the policy (length · letters · symbols · extra conditions) */
    const sameKind = x => x.k === k || (k === 'entity' && x.k === 'term');
    if (dict.some(x => sameKind(x) && x.name === name && live(x))) B('name', `같은 이름이 사전에 있음(${dict.find(x => sameKind(x) && x.name === name && live(x)).id}) — 변경으로`);
    else if (openNew.some(x => x.it.name === name && (!x.it.k || x.it.k === k))) B('name', `${openNew.find(x => x.it.name === name).doc}에서 같은 이름을 신청 중`);
    if (batch.some(b => b.k === k && (b.name || '').trim() === name)) B('name', '같이 작성 중인 행과 이름이 겹침');
    const forb = dict.find(x => x.k === 'word' && (x.forbid || []).includes(name)); if (forb) B('name', `금칙어 — '${forb.name}'을(를) 쓰세요`);
    const abbr = (it.abbr || '').trim();
    if (k === 'word') {
      if (!abbr) B('abbr', '영문약어명이 비어 있음');
      else {   /* format · length come from the field rule above (31) */
        const same = dict.find(x => x.k === 'word' && x.abbr === abbr && x.name !== name && live(x)) || batch.find(b => b.k === 'word' && b.abbr === abbr && b.name !== name);
        if (same) B('abbr', `약어 ${abbr}${josa(abbr, '을/를').slice(-1)} '${same.name}'${josa(same.name, '이/가').slice(-1)} 씀`);
        else { const sim = dict.find(x => x.k === 'word' && live(x) && x.abbr !== abbr && abbr.length >= 3 && (x.abbr.startsWith(abbr.slice(0, 4)) || abbr.startsWith(x.abbr.slice(0, 4)))); if (sim) Wn('abbr', `비슷한 약어 ${sim.name} ${sim.abbr} — 다르면 중복 허용 사유`); } }
      if (it.fmt === 'Y' && !it.cls && !classOfFw(name)) Wn('fmt', '형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다');
      [...(it.syn || []), ...(it.forbid || [])].forEach(s => { if (dict.some(x => x.k === 'word' && live(x) && (x.name === s || (x.syn || []).includes(s) || (x.forbid || []).includes(s)))) B('syn', `동의어 · 금칙어 '${s}'가 다른 단어와 겹침`); });
    }
    if (k === 'term' || k === 'entity') {
      const dc = decompose(k === 'entity' ? name.replace(entitySuffixRe(pol), '') : name, batch.filter(b => b.k === 'word'));
      const unk = dc.parts.filter(p => p.unknown).map(p => p.w), pend = dc.parts.filter(p => !p.unknown && !p.ok && !batch.some(b => b.k === 'word' && b.name === p.w)).map(p => p.w);
      if (unk.length) B('name', `미등록 단어: ${unk.join(', ')} — 단어를 같이 작성하세요`);
      if (pend.length) Wn('name', `승인 전 단어: ${pend.join(', ')}`);
      const NL = pol.naming, sep = NL.sep, LV = (lvl, f, msg, rule) => { if (lvl !== 'off') out.push({ f, msg, lvl, rule, ver: pol.ver }); };   /* 31: naming rules with their own level */
      if (dc.sus) LV(NL.splitSuspectLvl, 'name', '1음절 분해 의심 — 단어 구성을 확인하세요', 'naming.splitSuspect');
      const sfx = k === 'entity' ? (entitySuffixes(pol).find(x => name.endsWith(x.w)) || {}).a : '';
      const want = dc.parts.map(p => p.abbr || '?').join(sep) + (sfx ? sep + sfx : '');
      if (abbr && !unk.length && abbr !== want) LV(NL.composeLvl, 'abbr', `영문약어명은 단어 약어 조합 ${want}여야 함`, 'naming.compose');
      if (k === 'term') { const dom = (it.dom || '').trim(); if (!dom) B('dom', '도메인이 비어 있음'); else if (!knownDomains().has(dom) && !batch.some(b => b.k === 'domain' && b.name === dom)) B('dom', `도메인 '${dom}'이 사전에 없음`);
        const last = dc.parts.slice(-1)[0], fws = formatWords().concat(batch.filter(b => b.k === 'word' && b.fmt === 'Y').map(b => b.name)); if (last && !fws.includes(last.w)) LV(NL.endsWithFormatWordLvl, 'name', `형식단어로 끝나지 않음(끝 단어 '${last.w}')`, 'naming.endsWithFormatWord');
        else if (last && dom) { const c = classOfFw(last.w); if (c && !dom.startsWith(c.name) && !dom.startsWith(last.w)) Wn('dom', `끝 단어 '${last.w}'의 분류는 '${c.name}' — 도메인 ${dom}과 다름`); } }
      if (k === 'entity' && !entitySuffixRe(pol).test(name)) LV(pol.model.entitySuffixLvl, 'name', `엔터티 분류어(${entitySuffixes(pol).map(x => x.w).join(' · ')})로 끝나지 않음`, 'naming.entitySuffix');
    }
    if (k === 'domain') {
      const pd = parseDomName(name), m = pd && [name, pd.cls, pd.ab, pd.len, pd.sc];   /* 27: abbreviations come from the type registry */
      if (!m) B('name', '도메인명은 분류명 + 축약명(데이터 타입 · 축약명에 등록된 것) + 길이[,소수점] — 예: 금액N15, 금액N18,2, 일시T3');
      else { const [, cls, ty, len, sc] = m, tt = typeOf(ty) || {};
        if (tt.st && tt.st !== '사용') B('name', `축약명 ${ty}(${tt.n})는 사용 중지된 타입입니다`);
        if (['n', 'p,s'].includes(tt.arg) && !len) B('name', `${ty} 타입은 길이가 필요`); if (sc && tt.arg !== 'p,s') B('name', '소수점은 정밀도 · 소수점(p,s) 타입만');
        if (tt.arg === '' && len) B('name', `${ty} 타입은 길이를 쓰지 않음`); if (tt.arg === 'f' && len && +len > 9) B('name', `${ty} 타입의 길이는 초 아래 자릿수 0~9`);
        if (tt.scope && tt.scope !== '공통' && (it.scope || '공통') !== tt.scope) B('name', `${ty}는 ${sysNameOf(tt.scope)} 전용 타입 — 도메인도 같은 시스템 전용으로만 만들 수 있음`);
        const c = getGroups().classes.find(x => x.name === cls && x.st === '사용') || batch.find(b => b.k === 'class' && b.name === cls);
        if (!c) B('name', `도메인분류 '${cls}'가 없음 — 분류를 같이 작성하세요`);
        else if (it.dg && c.group && getGroups().groups.find(g => g.id === c.group) && getGroups().groups.find(g => g.id === c.group).name !== it.dg) B('dg', `분류 '${cls}'의 그룹은 '${getGroups().groups.find(g => g.id === c.group).name}'`); }
    }
    if (k === 'class') {
      if (getGroups().classes.some(x => x.name === name && x.st === '사용')) B('name', '같은 이름의 분류가 있음');
      if (!it.fw) B('fw', '연결 형식단어가 비어 있음'); else if (!formatWords().includes(it.fw) && !batch.some(b => b.k === 'word' && b.name === it.fw && b.fmt === 'Y')) B('fw', `'${it.fw}'은 형식단어가 아님`);
      if (!it.group || !getGroups().groups.some(g => g.id === it.group && g.st === '사용')) B('group', '도메인 그룹을 고르세요');
    }
    if (k === 'code') {
      const vals = it.vals || [], len = +(String(it.dom || '').match(/\d+$/) || [0])[0];
      if (!abbr) B('abbr', '영문 코드명이 비어 있음');
      if (!vals.length) B('vals', '코드값이 없음');
      const dup = vals.map(v => v.v).filter((v, i, a) => a.indexOf(v) !== i); if (dup.length) B('vals', `코드값 중복: ${[...new Set(dup)].join(', ')}`);
      if (len) { const bad = vals.filter(v => String(v.v).length !== len); if (bad.length) B('vals', `도메인 ${it.dom} 길이 ${len}자와 다른 값: ${bad.map(v => v.v).join(', ')}`); }
      if (it.scope === '시스템' && !it.sys) B('scope', '시스템 코드인데 대상 시스템이 없음');
    }
    return out;
  };
  // the item as it would be after a change (labels → fields; list fields from comma text)
  window.mergedOf = (d, it) => { const m = JSON.parse(JSON.stringify(d)); Object.entries(it.chg || {}).forEach(([l, v]) => { const key = FIELD[l] || l; m[key] = Array.isArray(d[key]) && typeof v[1] === 'string' ? v[1].split(/\s*,\s*/).filter(Boolean) : v[1]; }); return m; };
  /* one usage lookup for the detail panel, delete checks and rename warnings: columns of saved working models that carry the item (by name or abbreviation part) + the seeded count */
  /* F5-02 (FB-5 · 01-plan §A2-1): 사용처 = 저장된 작업 모델 계산값 하나 — 목록 · 필터 · 상세 · 삭제 판정이 모두 이 값(시드 숫자는 쓰지 않음).
     F5-N001: 기관 사전은 기관 공용 — 지금 시스템이 아니라 모든 시스템의 영역(영구 삭제 대기 del 제외)을 본다. 목록이 행마다 부르므로 속성 색인을 잠깐(0.5초) 재사용 */
  let USE_IDX = null, USE_AT = 0;
  const useIdx = fresh => { const t = Date.now(); if (!fresh && USE_IDX && t - USE_AT < 500) return USE_IDX; const out = []; try { const ms = getAllModels(); Object.keys(ms).filter(a => ms[a] && !ms[a].del).forEach(a => { let md = null; try { md = modelOf(a, ms[a].ver); } catch (er) {} ((md && md.E) || []).forEach(e => { if (!e || e.del) return; (e.a || []).forEach(x => { if (x && !x.del) out.push([a, ms[a].name, e, x]); }); }); }); } catch (er) {} USE_IDX = out; USE_AT = t; return out; };
  window.usageOf = (d, opt) => { const hits = []; if (!d) return { n: 0, hits };   // opt.fresh: 삭제 · 영구 삭제 판정은 캐시 없이 최신 모델로(F5-N003)
    useIdx(opt && opt.fresh).forEach(h => { const x = h[3]; const byName = x.n === d.name, byAbbr = d.k !== 'domain' && d.abbr && d.abbr !== '—' && x.p && (x.p === d.abbr || (d.k === 'word' && x.p.split('_').includes(d.abbr))), byDom = d.k === 'domain' && x.dom === d.name;
      if (byName || byAbbr || byDom) hits.push(h); });
    return { n: hits.length, hits, seed: d.use || 0 }; };
  /* named drafts: park a basket, start another, come back later (DX-03) */
  const dKey = () => 'dbm-drafts-' + (window.ME ? ME.id : 'kim');
  window.getDrafts = () => J(dKey(), [{ id: 'dr1', name: '리스크 영역 용어 정리(작성 중)', at: '2026-11-18 17:40', reason: '리스크 관리 화면 개편', items: [{ key: 'bs1', k: 'term', name: '리스크대응완료일자', abbr: 'RISK_RSPNS_CMPTN_YMD', dom: '연월일C8', act: '추가' }, { key: 'bs2', k: 'word', name: '완화', abbr: 'MTGT', eng: 'mitigation', act: '추가' }] }]);
  window.saveDrafts = d => S(dKey(), d);
  /* DX-09: dependency order inside one request — new words, then domains, then terms / entity terms / codes; a term that uses a word added in the same request says so */
  window.orderItems = items => { const rank = it => opOf(it) !== '추가' ? 4 : ({ word: 0, class: 0.5, domain: 1, term: 2, entity: 2, code: 3 })[it.k] ?? 2;
    const out = items.slice().sort((a, b) => rank(a) - rank(b));
    out.forEach(it => { delete it.dep; if (opOf(it) === '추가' && (it.k === 'term' || it.k === 'entity')) { const ws = decompose(it.name, out.filter(o => o.k === 'word' && opOf(o) === '추가')).parts.map(p => p.w); const dep = out.filter(o => o !== it && o.k === 'word' && opOf(o) === '추가' && ws.includes(o.name)).map(o => o.name);
      const dd = out.find(o => o.k === 'domain' && opOf(o) === '추가' && o.name === it.dom); if (dd) dep.push(dd.name); if (dep.length) it.dep = dep; } });
    return out; };
  const kindOf = it => it.k && it.k !== 'chg' ? it.k : null;
  /* items currently in an open (DA/final) document — used for duplicate checks before a doc exists in the dictionary */
  window.openItems = (exceptDoc) => getDocs().filter(d => d.type === 'dict' && LIVE_STEPS.includes(d.step) && d.id !== exceptDoc).flatMap(d => (d.items || []).filter(it => !it.rej).map(it => ({ doc: d.id, it })));   // an item the approver rejected (DX-12) went back to the basket and no longer blocks a new request
  /* checkDictDoc: the same judgement for the approval screen's check tab, the final-approval re-check, and submit */
  window.checkDictDoc = doc => {
    const dict = getDict(), out = [];
    const open = openItems(doc.id);
    (doc.items || []).forEach(it => {
      const op = opOf(it), k = kindOf(it), name = (it.name || '').trim();
      const res = { name: name || '(이름 없음)', op, problems: [] };
      if (!name) res.problems.push('이름이 비어 있음');
      // shared business rules — the same set the excel validation and the dictionary form use (CL12-26)
      const forbid = dict.find(x => x.k === 'word' && (x.forbid || []).some(f => f && name.includes(f)));
      if (forbid && op !== '미사용') res.problems.push(`금칙어 '${forbid.forbid.find(f => name.includes(f))}' 포함 — '${forbid.name}' 사용`);
      if (it.rej) { res.problems = []; res.skip = '항목 반려'; out.push(res); return; }   // DX-12: a rejected item is no longer judged
      // the shared item check (same rules as the form, the screen grid and the excel validation); the rest below adds doc-level checks
      if (op === '추가') checkItem(Object.assign({}, it, { k: k || it.k }), { batch: (doc.items || []).filter(o => o !== it && !o.rej && opOf(o) === '추가') }).filter(p => p.lvl === 'block' && !/신청 중|사전에 있음/.test(p.msg) && !(doc.kind === 'common' && p.rule)).forEach(p => res.problems.push(p.msg));   /* Q4: a common edition skips the organisation's rules (p.rule); duplicates · references stay */
      if (op === '추가' && k === 'code') {
        const vals = it.vals || [], len = +(String(it.dom || '').match(/\d+$/) || [0])[0];
        if (!vals.length) res.problems.push('코드값이 없음');
        const dup = vals.map(v => v.v).filter((v, i, a) => a.indexOf(v) !== i); if (dup.length) res.problems.push(`코드값 중복: ${[...new Set(dup)].join(', ')}`);
        if (len) { const bad = vals.filter(v => String(v.v).length !== len); if (bad.length) res.problems.push(`도메인 ${it.dom} 길이 ${len}자와 다른 코드값: ${bad.map(v => v.v).join(', ')}`); }
        if (it.scope === '시스템' && !it.sys) res.problems.push('시스템 코드인데 대상 시스템이 없음');
      }
      if (op === '추가' && (k === 'term' || k === 'entity')) {
        if (it.dom && !knownDomains().has(it.dom) && !(doc.items || []).some(o => o.k === 'domain' && o.name === it.dom && !o.rej && opOf(o) === '추가')) res.problems.push(`도메인 '${it.dom}'이 사전에 없음`);
        { const dc = decompose(name, (doc.items || []).filter(o => o.k === 'word' && !o.rej && opOf(o) === '추가')); const inDoc = w => (doc.items || []).some(o => o.k === 'word' && o.name === w && !o.rej);
          const pend = dc.pending.filter(p => !inDoc(p.w)); if (pend.length) res.problems.push(`구성 단어 미승인: ${pend.map(p => p.w + (p.doc ? `(${p.doc} 진행 중)` : '')).join(', ')}`);
          /* unknown words and the abbreviation rule come from checkItem above */ }
      }
      if (op === '추가') {
        if (doc.kind === 'common' && it.abbr && it.abbr !== '—') { const ab = dict.find(x => x.k === k && x.src !== '공통' && x.ver > 0 && x.st !== '삭제 보관' && x.abbr === it.abbr && x.name !== name); if (ab) res.problems.push(`같은 약어 ${it.abbr} — 기관 ${ab.kn} ‘${ab.name}’(${ab.id})에서 이미 씀(충돌 ②)`); }   // F6-05
        if (k === 'word' && !(it.abbr || '').trim()) res.problems.push('영문약어명이 비어 있음');
        const same = dict.find(x => x.name === name && (!k || x.k === k) && x.ver > 0 && !(x.k === 'term' && x.st === '삭제 보관'));   // F4-04: 삭제 보관 용어는 같은 이름으로 다시 등록 가능
        if (same) res.problems.push(`같은 이름의 ${same.kn}${josa(same.kn, '이/가').slice(-1)} 이미 있음(${same.id} · ${same.src}) — 변경 신청으로`);
        const o = open.find(x => x.it.name === name && (!x.it.k || !k || x.it.k === k) && opOf(x.it) === '추가');
        if (o) res.problems.push(`${o.doc}에서 같은 이름을 신청 중`);
      } else if (k === 'class') {
        // decision Q7: a class change / unuse goes through the request; unuse is blocked while a domain uses the class
        const g = getGroups(), c = g.classes.find(x => x.id === it.id);
        if (!c) res.problems.push(`대상 분류 ${it.id}가 없음`);
        else { if (c.src === '공통' && doc.kind !== 'common') res.problems.push('공통 분류는 기관에서 바꿀 수 없음');
          const doms = [...knownDomains()].filter(n => { const p = parseDomName(n); return p && p.cls === c.name; });   // 'ID V10' (a space in older names) counts too · 27: any registered abbreviation
          if (op === '미사용' && doms.length) res.problems.push(`도메인 ${doms.length}개(${doms.slice(0, 3).join(', ')})가 쓰는 분류 — 사용 중지로 바꿀 수 없음`);
          const nn = it.chg && it.chg['분류명']; if (nn && doms.length) res.problems.push('도메인이 쓰는 분류는 이름을 바꿀 수 없음(도메인명이 분류명으로 시작)');
          const fw = it.chg && it.chg['연결 형식단어']; if (fw && !formatWords().includes(String(fw[1])) && !(doc.items || []).some(o => o.k === 'word' && o.name === fw[1] && o.fmt === 'Y')) res.problems.push(`'${fw[1]}'은 형식단어가 아님`);
          const gr = it.chg && it.chg['도메인그룹']; if (gr && !g.groups.some(x => x.id === gr[1] && x.st === '사용')) res.problems.push('사용 중인 도메인 그룹을 고르세요'); }
      } else {
        const d = dict.find(x => x.id === it.id);
        if (!d) res.problems.push(`대상 항목 ${it.id}가 사전에 없음`);
        else {
          if (d.src === '공통' && doc.kind !== 'common') res.problems.push('공통 표준은 기관에서 바꿀 수 없음(공통표준 새 판은 공통표준 관리에서 신청)');
          if (d.pending && d.pending !== doc.id && getDocs().some(x => x.id === d.pending && LIVE_STEPS.includes(x.step))) res.problems.push(`${d.pending}에서 같은 항목을 신청 중`);
          if (op === '변경' && !Object.keys(it.chg || {}).length && !Object.keys(it.set || {}).length) res.problems.push('바뀌는 칸이 없음');
          if (op === '미사용' && d.st === '미사용') res.problems.push('이미 사용 중지');
          /* FB-4: 용어는 경고 후 삭제(막지 않음) · 단어는 쓰는 용어 · 도메인, 도메인은 쓰는 용어 · 코드가 있으면 막음 · 코드는 모델 사용처로 막음 */
          if (op === '삭제' && d.k === 'code') { const u = usageOf(d, { fresh: 1 }).n; if (u > 0) res.problems.push(`모델 ${u}곳에서 쓰는 중 — 삭제할 수 없음(사용 중지를 쓰세요)`); }
          if (op === '삭제' && (d.k === 'word' || d.k === 'domain')) { const finOf = (o, f, lbl) => { const e = o.chg && Object.entries(o.chg).find(([l]) => FIELD[l] === f && (!lbl || l === lbl)); return e ? String(e[1][1] == null ? '' : e[1][1]).trim() : String(o[f] || '').trim(); },   /* F4-01: 반영(applyDictDoc)과 같은 FIELD 매핑으로 최종 값 */
              kOf = o => kindOf(o) || ((dict.find(x => x.id === o.id) || {}).k) || '';
            const inDoc = (doc.items || []).filter(o => o !== it && !o.rej && !['삭제', '미사용'].includes(opOf(o)) && (d.k === 'domain' ? (['term', 'entity', 'code'].includes(kOf(o)) && finOf(o, 'dom', '도메인') === d.name) : (() => { const nm = finOf(o, 'name'), ko = kOf(o); return (['term', 'entity'].includes(ko) && nm.includes(d.name) && decompose(nm).parts.some(p => p.w === d.name)) || (ko === 'domain' && (parseDomName(nm) || {}).cls === d.name); })())).map(o => o.name);   /* F4-N03: 항목 반려(rej)는 참조로 세지 않음 */   /* F4-01: 최종 이름(변경 포함) 기준 */   /* F4-01: 단어 → 같은 신청의 용어 · 도메인 */ if (inDoc.length) res.problems.push(`같은 신청의 ${inDoc.slice(0, 3).join(', ')}${inDoc.length > 3 ? ` 외 ${inDoc.length - 3}` : ''}이(가) 이 ${d.kn}${josa(d.kn, '을/를').slice(-1)} 써서 삭제할 수 없음(F4-01)`);   /* F4-01: 같은 문서에서 새로 생기는 참조 */
            const dp = dictDeps(d); if (dp.n) res.problems.push(`이 ${d.kn}${josa(d.kn, '을/를').slice(-1)} 쓰는 ${dp.text}가 있어 삭제할 수 없음(사용 중지를 쓰세요)`); }
          if (op === '삭제' && d.st === '삭제 보관') res.problems.push('이미 삭제 보관');
          // G5: a renamed item must not collide; a domain rename re-checks the naming rule
          const nn = it.chg && Object.entries(it.chg).find(([l]) => FIELD[l] === 'name');
          if (op === '변경' && nn) { const nv = String(nn[1][1]).trim(); if (dict.some(x => x.id !== d.id && x.k === d.k && x.name === nv && x.ver > 0)) res.problems.push(`새 이름 '${nv}'이 이미 있음`); }
          // the FINAL values of a change pass the same item rules as a new item (only for the fields that change; the item itself is excluded from duplicate checks)
          if (op === '변경' && it.chg) { const merged = mergedOf(d, it), kk = d.kn === '엔터티 용어' ? 'entity' : d.k, fields = Object.keys(it.chg).map(l => FIELD[l] || l);
            if (fields.includes('name')) fields.push('abbr'); if (fields.includes('abbr') && (kk === 'term' || kk === 'entity')) fields.push('name');   // 31 · Codex-2: the fields a change drags along (a renamed term's composed abbreviation)
            // only problems the change INTRODUCES: a rule the stored item already broke (legacy abbreviation) is not blamed on this change
            const sig = p => p.f + '|' + p.msg.replace(/[A-Z0-9_]+/g, '#'), batchO = (doc.items || []).filter(o => o !== it && !o.rej);
            const before = new Set(checkItem(Object.assign({}, d, { k: kk }), { self: d.id }).filter(p => p.lvl === 'block').map(sig));
            checkItem(Object.assign({}, merged, { k: kk }), { self: d.id, batch: batchO }).filter(p => p.lvl === 'block' && fields.includes(p.f) && !before.has(sig(p))).forEach(p => res.problems.push(p.msg)); }
        }
      }
      res.problems = [...new Set(res.problems)];
      out.push(res);
    });
    return out;
  };
  /* F6-03: 공통표준 새 판 문서가 이미 반영됐거나 지난 차수면 이유(문자열), 아니면 null — 결재함은 승인 저장 전에, 반영 함수는 항목 반영 전에 같은 검사 */
  window.dictDocStale = doc => (doc.kind === 'common' && doc.commonVer && (getCommonVer().doc === doc.id || (doc.commonRound && doc.commonRound <= (getCommonVer().round || 8)))) ? `이미 반영했거나 지금(${commonVerLabel(getCommonVer())})보다 지난 차수 — 반영하지 않음` : null;
  window.applyDictDoc = doc => {
    { const st = dictDocStale(doc); if (st) return { applied: 0, failed: [[doc.title || doc.id, st]] }; }   // F6-03: 항목 반영 전에
    const dict = getDict(), ch = getChanges(), at = today() + ' ' + now().split(' ')[1];
    const items = doc.items || [], applied = [], failed = [];
    items.forEach(it => {
      if (it.rej) return;   // DX-12: items the approver rejected are not applied (they went back to the requester's basket)
      const op = opOf(it), k0 = kindOf(it) || 'term', k = k0 === 'entity' ? 'term' : k0;
      if (k0 === 'class' && op === '추가') {   // G3: a domain class lives in the group store (it travels with the domain request)
        const g = getGroups(); if (g.classes.some(c => c.name === it.name && c.st === '사용')) { failed.push([it.name, '같은 분류가 이미 있음']); return; }
        const id = 'K' + String(g.classes.length + 1).padStart(2, '0') + Date.now().toString(36).slice(-2); g.classes.push({ id, name: it.name, group: it.group, fw: it.fw, desc: it.desc || '', st: '사용', src: '기관', doc: doc.id, why: it.why || '' }); saveGroups(g);
        ch.unshift({ at, item: it.name, kind: '도메인분류', act: '추가', ver: 'V1', doc: doc.id, by: ME.name, diff: `그룹 ${(g.groups.find(x => x.id === it.group) || {}).name || it.group} · 형식단어 ${it.fw}`, itemId: id, firstVer: true });
        applied.push(id); return;
      }
      if (k0 === 'class') {   // decision Q7: class change (분류명 · 연결 형식단어 · 도메인 그룹 · 설명) / unuse through the request
        const g = getGroups(), c = g.classes.find(x => x.id === it.id); if (!c) { failed.push([it.name, `대상 분류 ${it.id} 없음`]); return; }
        const CF = { 분류명: 'name', '연결 형식단어': 'fw', 도메인그룹: 'group', 설명: 'desc' }, diff = [];
        if (op === '미사용') { diff.push(['사용상태', c.st, '미사용']); c.st = '미사용'; }
        else Object.entries(it.chg || {}).forEach(([l, v]) => { const key = CF[l] || l; diff.push([l, c[key] == null ? '' : c[key], v[1]]); c[key] = v[1]; });
        c.ver = (c.ver || 1) + 1; c.doc = doc.id; (c.hist = c.hist || []).unshift({ v: 'V' + c.ver, at, act: op, doc: doc.id, by: ME.name, why: it.why || doc.reason, diff }); saveGroups(g);
        ch.unshift({ at, item: c.name, kind: '도메인분류', act: op, ver: 'V' + c.ver, doc: doc.id, by: ME.name, diff: diff.map(x => `${x[0]}: ${x[1] || '(빈 값)'} → ${x[2]}`).join(' · '), fields: diff, itemId: c.id });
        applied.push(c.id); return;
      }
      let d = it.id ? dict.find(x => x.id === it.id) : null;
      let diff = [], act = op;
      if (op === '삭제') {
        if (!d) { failed.push([it.name, `대상 ${it.id} 없음`]); return; }
        diff = [['사용상태', d.st, '삭제 보관']]; d.st = '삭제 보관'; d.delDoc = doc.id; act = '삭제 보관';
        d.dt = today(); if (d.pending === doc.id) delete d.pending;
        d.hist = d.hist || []; d.hist.unshift({ v: 'V0', at, act, doc: doc.id, by: ME.name, why: it.why || doc.reason, diff });
        ch.unshift({ at, item: d.name, kind: d.kn, act, ver: 'V0', doc: doc.id, by: ME.name, diff: '사용상태 → 삭제 보관', fields: diff, itemId: d.id });
        applied.push(d.id); return;
      }
      if (op === '미사용') {
        if (!d) { failed.push([it.name, `대상 ${it.id} 없음`]); return; }
        diff = [['사용상태', d.st, '미사용']]; d.st = '미사용'; d.ver += 1;
      } else if (op === '변경') {
        if (!d) { failed.push([it.name, `대상 ${it.id} 없음`]); return; }
        const show = x => Array.isArray(x) ? x.map(y => typeof y === 'object' ? `${y.v} ${y.nm}${y.st === '미사용' ? '(미사용)' : ''}` : y).join(', ') : x == null ? '' : x;
        Object.entries(it.chg || {}).forEach(([label, v]) => { const key = FIELD[label] || label; const nv = Array.isArray(d[key]) && typeof v[1] === 'string' ? v[1].split(/\s*,\s*/).filter(Boolean) : v[1];
          diff.push([label, show(d[key]), show(nv)]); d[key] = nv; });
        Object.entries(it.set || {}).forEach(([key, v]) => { if (diff.some(x => (FIELD[x[0]] || x[0]) === key)) return; diff.push([key, d[key] == null ? '' : d[key], v]); d[key] = v; });
        { const nd = diff.find(x => FIELD[x[0]] === 'name'); if (nd && nd[1]) d.old = (d.old || []).concat([nd[1]]);   // the previous name stays searchable as a past name
          // a domain is referenced by name: its terms and codes follow the rename, each with its own history line (models are re-reviewed, never edited)
          if (nd && nd[1] && d.k === 'domain') dict.filter(x => (x.k === 'term' || x.k === 'code') && x.dom === nd[1]).forEach(x => { x.dom = nd[2]; x.ver += 1; x.dt = today(); x.review = `도메인 ${nd[1]} → ${nd[2]}`;
            x.hist = x.hist || []; x.hist.unshift({ v: 'V' + x.ver, at, act: '변경', doc: doc.id, by: ME.name, why: `도메인 이름 변경을 따라감`, diff: [['도메인', nd[1], nd[2]]] });
            ch.unshift({ at, item: x.name, kind: x.kn, act: '변경', ver: 'V' + x.ver, doc: doc.id, by: ME.name, diff: `도메인: ${nd[1]} → ${nd[2]} (도메인 이름 변경 따라감)`, fields: [['도메인', nd[1], nd[2]]], itemId: x.id }); }); }
        d.ver += 1;
      } else {
        // a placeholder created by the document itself (e.g. 엔터티 용어 '신청 중', ver 0) becomes V1; anything else with the same name is a conflict
        const ph = dict.find(x => x.name === it.name && x.k === k && x.ver === 0 && (!x.pending || x.pending === doc.id));
        const clash = dict.find(x => x.name === it.name && x.k === k && x.ver > 0 && !(x.k === 'term' && x.st === '삭제 보관'));   // F4-04
        if (clash) { failed.push([it.name, `같은 이름 ${clash.id} 이미 있음`]); return; }
        if (ph) { d = ph; d.ver = 1; d.st = '사용'; }
        else { d = { id: (() => { const pre = k === 'word' ? 'W-' : k === 'domain' ? 'D-' : k === 'code' ? 'C-' : 'T-'; const seq = Math.max(+store.get('dbm-idseq', '500'), ...dict.map(x => +String(x.id).slice(2) || 0)) + 1; store.set('dbm-idseq', String(seq)); return pre + (doc.kind === 'common' ? 'CN' : '') + String(seq).padStart(4, '0'); })(),   /* a common item added by a new edition: X-CN#### (X-C#### are the workbook rows) */ k, kn: KIND_NAME[k0] || '용어', src: doc.kind === 'common' ? '공통' : '기관', st: '사용', name: it.name, abbr: it.abbr || '—', scope: it.scope || '공통', dom: k0 === 'entity' ? '엔터티 용어' : it.dom || '—', dg: it.dg, allow: it.allow, sec: it.sec, fmt: it.fmt, eng: it.eng || '', desc: it.desc || '', ver: 1, cha: doc.kind === 'common' ? (doc.commonRound ? doc.commonRound + '차' : doc.commonVer) : null, edition: doc.kind === 'common' ? doc.commonVer : undefined,   /* F6-01: 제정차수 = 승인 차수, 판은 edition */ dt: today(), use: 0, syn: it.syn || [], forbid: it.forbid || [], old: [], hist: [] };
          if (k === 'code') Object.assign(d, { vals: (it.vals || []).map(v => Object.assign({ st: '사용' }, v)), scope: it.scope || '공통', sys: it.sys, ctype: it.ctype || '자체' });
          dict.push(d); }
      }
      d.dt = today(); if (d.pending === doc.id) delete d.pending;
      d.hist = d.hist || []; d.hist.unshift({ v: 'V' + d.ver, at, act, doc: doc.id, by: ME.name, why: it.why || doc.reason, diff });
      ch.unshift({ at, item: d.name, kind: d.kn, act, ver: 'V' + d.ver, doc: doc.id, by: ME.name, diff: diff.map(x => `${x[0]}: ${x[1] === '' ? '(빈 값)' : x[1]} → ${x[2]}`).join(' · ') + (doc.batch ? `${diff.length ? ' · ' : ''}업로드 ${doc.batch}` : ''), fields: diff, itemId: d.id, firstVer: op === '추가' });
      if (op === '추가' && (k0 === 'entity' || d.kn === '엔터티 용어')) it.termId = d.id;   /* TP3019-R3-01: 엔터티 용어 신청 항목에 사전에 추가된 용어 id — 엔터티 연결은 이것(항목의 ent)으로만(entReqSettle) · 호출한 쪽이 문서를 저장 */
      applied.push(d.id);
    });
    saveDict(dict); saveChanges(ch);
    // decision Q2: a new common-standard edition is applied through a normal request — the edition becomes current when it is approved
    if (doc.kind === 'common' && doc.commonVer && getCommonVer().doc !== doc.id && !(doc.commonRound && doc.commonRound <= (getCommonVer().round || 8))) { const cv = getCommonVer(), r0 = cv.round || 8;   /* F6-03: 이미 반영한 문서 · 지금보다 낮은 차수는 판을 바꾸지 않음 */ S('dbm-common-hist', [Object.assign({}, cv, { round: r0, until: at, next: doc.commonVer, nextDoc: doc.id })].concat(getCommonHist()).slice(0, 30));   // FB-6: 이전 판 보관(읽기 전용)
      saveCommonVer(Object.assign({}, cv, { ver: doc.commonVer, round: doc.commonRound || r0 + 1, at, doc: doc.id, prev: cv.ver, prevRound: r0 })); }
    return { applied: applied.length, failed };
  };
  /* reject / withdraw: release every pending marker that belongs to this document (MD-10 lifecycle) */
  window.releaseDoc = doc => {
    const dict = getDict(); let n = 0;
    dict.forEach(d => { if (d.pending === doc.id) { delete d.pending; if (d.ver === 0 && d.st === '신청 중') d.st = '보완 필요'; n++; } });
    saveDict(dict); return n;
  };
  /* the role that is CURRENTLY selected (another tab may have switched it after this page loaded) */
  // review mode (&audit=1) uses the role in the address and never saves it — compare against that, so actions work while reviewing (CL16)
  window.liveRoleChanged = () => (AUDIT_RUN && qs.get('as') ? qs.get('as') : store.get('dbm-role', 'kim')) !== ME.id;
  // the account as saved right now — another tab may have taken a role or a system away since this page loaded
  window.freshUser = () => { try { const db = JSON.parse(store.get('dbm-users', 'null')); if (db) return db[ME.id] || null; } catch (e) {} return USERS[ME.id] || null; };
  window.liveCanEdit = area => { const u = freshUser(); return !!u && u.status !== 'stopped' && canUser(u, 'model.edit', { area }); };
  window.staleRoleToast = () => toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${USERS[store.get('dbm-role', 'kim')] ? USERS[store.get('dbm-role', 'kim')].name : ''}) — 새로고침한 뒤 다시 처리하세요`, 'danger', { label: '새로고침', fn: () => location.reload() });
  /* one batch-state function for every screen (upload history, excel step 1) */
  window.batchState = b => {
    const docs = getDocs(); const d = (b.docs || []).map(id => docs.find(x => x.id === id)).filter(Boolean).slice(-1)[0];
    if (d && ['rejected', 'withdrawn'].includes(d.step)) return '보완';
    if (d && d.step === 'done') return '반영됨';
    if (d && LIVE_STEPS.includes(d.step)) return '신청됨';
    return b.status;
  };
  window.batchStateLabel = s => s === '보완' ? '반려·회수 — 보완 필요' : s;
  /* held rows still waiting on another request — not yet carried into a follow-up batch (shown next to the state everywhere) */
  window.batchHoldLeft = b => { const c = b.counts || {}; const n = (c.waitDiff || 0) + (c.pre || 0); return n && !b.holdNext && !['임시 저장', '취소'].includes(batchState(b)) ? n : 0; };
  window.batchHoldBadge = b => { const n = batchHoldLeft(b); return n ? ` <span class="badge b-warning" title="앞선 신청이 끝나면 업로드 이력에서 [보류 행 다시 검증]으로 이어서 신청">보류 ${n} 남음</span>` : ''; };
  /* one classification for "my requests" everywhere (user menu, mypage, approvals): live · fix (rejected/withdrawn) · done */
  window.docGroup = d => LIVE_STEPS.includes(d.step) ? 'live' : ['rejected', 'withdrawn'].includes(d.step) ? 'fix' : 'done';
  window.DOC_GROUP_NAME = { live: '진행 중', fix: '보완 필요', done: '완료' };

  /* ---- organisation settings (SC-40/41): approval line — the final (기관 담당자) step is a setting, snapshotted into each document ---- */
  window.getOrg = () => J('dbm-org', { finalDict: true, finalModel: {}, mail: '결재 요청은 지금 차례인 결재자에게, 결과는 신청자에게 앱 알림 · 메일은 결재선 담당자에게만' });
  window.saveOrg = o => S('dbm-org', o);
  /* T-P5-009 · F-1430 · D-159 ⑬: 모델 확정 최종 승인은 시스템 단위 — finalModel의 키는 시스템 코드(없으면 켬). 업무 영역은 자기 시스템의 설정을 따른다 */
  /* TP5009-01: sysOfArea(시스템 이름 · 114행)는 덮어쓰지 않는다 — 결재선은 시스템 코드(sysCodeOfArea)로 찾는다 */
  const finSysCode = a => a ? (sysCodeOfArea(a) || 'RQMS') : curSys().code;
  window.lineFor = (type, area) => { const o = getOrg(); const fin = type === 'model' ? ((o.finalModel || {})[finSysCode(area)] !== false) : o.finalDict;
    const biz = type === 'model' && !!area && Object.values(USERS).some(u => u.status !== 'stopped' && !expiredUser(u) && !u.pwTemp && canUser(u, 'appr.biz', { area }));   /* FB-7: 그 업무 영역에 지금 결재할 수 있는 업무 담당자가 있으면 업무 검토 단계(임시 비밀번호 · 담당 시스템 밖은 빼고 — F7-08 · F7-04) */
    return ['da'].concat(biz ? ['biz'] : [], fin ? ['final'] : []); };
  window.hasBiz = d => (d.line || []).includes('biz');
  window.hasFinal = d => (d.line || ['da', 'final']).includes('final');

  /* ---- audit events: one append-only source written by actions (settings, publish, purge, role change); audit screen merges it with document history ---- */
  const txt = v => typeof v === 'string' ? v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : v;
  window.pushAudit = e => { e = Object.assign({}, e, { target: txt(e.target), why: txt(e.why) }); const all = J('dbm-audit', []); all.unshift(Object.assign({ id: 'au' + Date.now() + Math.random().toString(36).slice(2, 5), at: today() + ' ' + now().split(' ')[1], who: ME.name, whoId: ME.id }, e)); return S('dbm-audit', all.slice(0, 300)); };   /* → true = 기록됨 (false: 저장 공간 등 — 지우는 일은 이 값이 true일 때만 이어 간다, WR2-07) */
  window.getAudit = () => J('dbm-audit', []);

  /* ---- R-01 · R-03: 관리 변경 확인 — loosening approval policy · giving a high role waits for a 기관 담당자 (not the requester, not the target) ---- */
  const AR_DAYS = 7;
  window.getAdminReqs = () => { const L = J('dbm-admin-reqs', []); let ch = false; L.forEach(r => { if (r.status === 'wait' && Date.now() > r.untilMs) { r.status = 'expired'; r.decidedAt = nowStr(); ch = true; } }); if (ch) S('dbm-admin-reqs', L); return L; };
  window.saveAdminReqs = L => { S('dbm-admin-reqs', L); if (window.refreshTop) window.refreshTop(); };
  window.ownersActive = () => Object.values(USERS).filter(u => u.status !== 'stopped' && !expiredUser(u) && (u.roles || []).includes('owner'));
  window.canConfirmAR = (u, r) => !!u && !!r && r.status === 'wait' && canUser(u, 'admin.confirm') && r.req !== u.id && r.target !== u.id;
  window.confirmersFor = r => Object.values(USERS).filter(u => canConfirmAR(u, r));
  window.pendingRolesOf = id => getAdminReqs().filter(r => r.status === 'wait' && r.kind === 'role' && r.target === id);
  window.createAdminReq = o => { const L = getAdminReqs(); const id = 'AR-' + String(L.length + 1).padStart(3, '0'); const r = Object.assign({ id, req: ME.id, at: nowStr(), status: 'wait', untilMs: Date.now() + AR_DAYS * 86400000 }, o); L.unshift(r); saveAdminReqs(L);
    pushAudit({ act: '관리 변경 확인 요청', target: r.title, why: r.why }); const to = confirmersFor(r).map(u => u.id); if (to.length) pushNotif({ to, k: 'appr', t: `${id} 확인 요청 — ${r.title}`, m: `${ME.name} · ${r.why}`, href: `approvals.html?box=confirm&ar=${id}` }); return r; };
  // re-checked just before it applies: the value it starts from must still be the current one (Codex R-01)
  window.arStale = r => { reloadUsers(); if (r.kind === 'policy') { const o = getOrg(); return Object.keys(r.after).some(k => k === 'finalModel' ? Object.keys(r.after.finalModel).filter(a => r.after.finalModel[a] === false).some(a => (o.finalModel || {})[a] === false) : k === 'selfAppr' ? (o.selfAppr !== false) !== (r.before.selfAppr !== false) : JSON.stringify(o[k]) !== JSON.stringify(r.before[k])); }
    const u = USERS[r.target], N = L => JSON.stringify((L || []).map(x => sysCodeOf(x)).sort()); return !u || u.status === 'stopped' || expiredUser(u) || JSON.stringify((u.roles || []).slice().sort()) !== JSON.stringify((r.before.roles || []).slice().sort()) || N(u.systems) !== N(r.before.systems) || (r.before.areas !== undefined && JSON.stringify((u.areas || []).slice().sort()) !== JSON.stringify((r.before.areas || []).slice().sort())); };   /* F7-N01: 할당 업무 영역도 신청 때와 같아야 적용 */
  window.askConfirm = (title, body, okLabel, danger) => new Promise(res => { const back = document.activeElement; const ov = document.createElement('div'); ov.className = 'overlay open'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'ac-t');
    ov.innerHTML = `<div class="modal"><div class="m-head"><h3 id="ac-t">${title}</h3></div><div class="m-body"><p class="u-mt-0">${body}</p></div><div class="m-foot"><button class="btn" id="ac-no">취소</button><span class="grow"></span><button class="btn ${danger ? 'danger' : 'primary'}" id="ac-ok">${okLabel}</button></div></div>`;
    document.body.appendChild(ov); const done = v => { ov.remove(); res(v); if (back && back.isConnected) back.focus(); }; ov.querySelector('#ac-no').onclick = () => done(false); ov.querySelector('#ac-ok').onclick = () => done(true); ov.addEventListener('keydown', e => { if (e.key === 'Escape') done(false); }); setTimeout(() => ov.querySelector('#ac-ok').focus(), 0); });   /* PC-10 · UX-28 */
  window.askReason = (title, label, hint) => new Promise(res => { const back = document.activeElement; const ov = document.createElement('div'); ov.className = 'overlay open'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="modal"><div class="m-head"><h3 id="ar-q-t">${title}</h3></div><div class="m-body">${hint ? `<p class="caption muted u-mt-0">${hint}</p>` : ''}<label for="ar-q-in">${label} <b>*</b></label><textarea class="input" id="ar-q-in" rows="3" aria-required="true"></textarea><div class="err" id="ar-q-e"></div></div><div class="m-foot"><button class="btn" id="ar-q-no">취소</button><span class="grow"></span><button class="btn primary" id="ar-q-ok">확인</button></div></div>`;
    ov.setAttribute('aria-labelledby', 'ar-q-t'); document.body.appendChild(ov); const inp = ov.querySelector('#ar-q-in'); setTimeout(() => inp.focus(), 0);
    const done = v => { ov.remove(); res(v); if (back && back.isConnected) back.focus(); };   /* PC-05 */ ov.querySelector('#ar-q-no').onclick = () => done(null); ov.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); });
    ov.querySelector('#ar-q-ok').onclick = () => { const v = inp.value.trim(); if (!v) { ov.querySelector('#ar-q-e').textContent = label + '을(를) 적어 주세요'; inp.setAttribute('aria-invalid', 'true'); inp.focus(); return; } done(v); }; });
  window.reloadUsers = () => { try { const db = JSON.parse(store.get('dbm-users', 'null')); if (db && typeof db === 'object') { Object.keys(USERS).forEach(k => { if (!db[k]) delete USERS[k]; });   // WR3-04: 다른 탭에서 지운 계정은 이 탭에서도 지운다 — 다음 saveUsers가 되살리지 않게(페이지를 열 때와 같은 규칙)
      Object.entries(db).forEach(([k, u]) => { USERS[k] = Object.assign(USERS[k] || {}, u); }); } } catch (e) {} };
  window.applyAdminReq = r => { if (r.kind === 'policy') { const o = getOrg(); Object.entries(r.after).forEach(([k, v]) => { if (k === 'finalModel') { o.finalModel = Object.assign({}, o.finalModel); Object.keys(v).filter(a => v[a] === false).forEach(a => { o.finalModel[a] = false; }); } else o[k] = v; }); saveOrg(o); return; } reloadUsers(); const u = USERS[r.target]; if (!u) return; u.roles = r.after.roles.slice(); if (r.after.systems) u.systems = r.after.systems.slice(); if (r.after.areas) u.areas = r.after.areas.slice(); saveUsers(); };

  /* ---- N-03: 사업 — the unit outside accounts belong to (기간 · 대상 시스템 · 용역사); 사업 종료 stops them together after a hand-over ---- */
  const PROJ0 = [
    { id: 'PJ-01', name: '통합ERP 고도화 2단계', vendor: '(주)한빛정보', kind: 'out', from: '2026-03-01', to: '2026-12-31', systems: ['ERP'] },
    { id: 'PJ-02', name: '2026 정보시스템 감리', vendor: '(주)바른감리', kind: 'aud', from: '2026-11-01', to: '2026-12-15', systems: ['ERP', 'RQMS'] }
  ];
  window.getProjects = () => J('dbm-projects', clone(PROJ0));
  window.saveProjects = L => S('dbm-projects', L);

  /* ---- validation policy (검수 기준) with a version number — documents and upload validations remember the version they were checked with ---- */
  /* 31 검수 기준 2차 — policy v2: per kind × field rules + naming rules + model name rules. schemaVersion (storage shape) is not ver (policy content).
     Rule = { lvl: block|warn|off, max|null, min|null, chars: [...]|null (null = any letter kind, [] = none), special: []|[chars]|'all', noLeadDigit, noDoubleSep, noReserved }
     fixed checks (required · duplicates · dictionary references · types · code value integrity) are not here and can't be switched off */
  const RULE = o => Object.assign({ lvl: 'block', max: null, min: null, chars: null, special: [], noLeadDigit: false, noDoubleSep: false, noReserved: false }, o);
  const PHYS = () => RULE({ max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true });
  window.POLICY_DEFAULT = () => ({
    schemaVersion: 2, dbms: 'oracle',
    fields: {
      word: { name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }), abbr: RULE({ max: 6, chars: ['upper', 'digit'], noLeadDigit: true }), eng: RULE({ lvl: 'warn', max: 100, chars: ['upper', 'lower', 'space'] }), desc: RULE({ lvl: 'warn', max: 1000, special: 'all' }) },
      domain: { name: RULE({ chars: ['hangul', 'upper', 'digit'], special: [','] }), desc: RULE({ lvl: 'warn', max: 1000, special: 'all' }) },
      term: { name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }), abbr: RULE({ max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true }), desc: RULE({ lvl: 'warn', max: 1000, special: 'all' }) },
      code: { abbr: RULE({ max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true }), name: RULE({ max: 100, chars: ['hangul', 'upper', 'lower', 'digit'] }), value: RULE({ lvl: 'warn', chars: ['upper', 'lower', 'digit'], special: ['_'] }), valueName: RULE({ max: 100, chars: ['hangul', 'upper', 'lower', 'digit', 'space'], special: ['(', ')'] }) }
    },
    model: { entity: { name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }), phys: PHYS() }, attr: { name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }), phys: PHYS() },
      entitySuffix: [{ w: '기본', a: 'M' }, { w: '내역', a: 'D' }, { w: '이력', a: 'H' }, { w: '관계', a: 'R' }, { w: '정보', a: 'I' }], entitySuffixLvl: 'warn' },
    naming: { sep: '_', composeLvl: 'block', endsWithFormatWordLvl: 'warn', splitSuspectLvl: 'warn', scaleSep: ',' },
    modelInput: { defEmpty: 'block', defShort: 'warn', minLen: 5 }   /* M-6 모델 입력 규칙: 정의 · 설명 비어 있음 / 이름과 같음 · minLen자 미만 — 모델 검증(modelCheck)의 등급 */
  });
  const POL_HIST0 = [{ ver: 3, at: '2026-11-10 09:00', by: '이데이터', what: '용어 영문약어명 상한 30자(Oracle 기준)' }, { ver: 2, at: '2026-10-20 14:00', by: '이데이터', what: '단어 영문약어명 6자 이내' }];
  // old stored values (v1 shape: { ver, wordAbbr?, hist }) are read into v2: no value → defaults · no wordAbbr → 6 · wordAbbr → fields.word.abbr.max
  const polMerge = (base, o) => { if (!o || typeof o !== 'object') return base; Object.keys(base).forEach(k => { if (!(k in o)) return; const b = base[k], v = o[k];
    base[k] = b && typeof b === 'object' && !Array.isArray(b) && v && typeof v === 'object' && !Array.isArray(v) ? polMerge(b, v) : v; }); return base; };
  window.policyFrom = raw => { raw = raw || {}; const p = POLICY_DEFAULT();
    if (raw.schemaVersion === 2) polMerge(p, raw); else if (raw.wordAbbr) p.fields.word.abbr.max = +raw.wordAbbr;
    // 모델 입력 규칙 — one source everywhere: the policy body; a policy saved before the body carried it takes the key rules.html also writes (neodb.modelInputRules); else the defaults
    if (!(raw.modelInput && typeof raw.modelInput === 'object')) { try { const k = JSON.parse(store.get('neodb.modelInputRules', 'null')); if (k && typeof k === 'object') ['defEmpty', 'defShort', 'minLen'].forEach(f => { if (k[f] != null) p.modelInput[f] = k[f]; }); } catch (e) {} }
    p.ver = raw.ver || 3; p.at = raw.at || '2026-11-10 09:00'; p.by = raw.by || '이데이터'; p.hist = raw.hist || POL_HIST0; p.bodies = raw.bodies || {}; p.props = raw.props || [];
    Object.defineProperty(p, 'wordAbbr', { get() { return p.fields.word.abbr.max || 0; }, enumerable: false });   // old readers
    return p; };
  window.getPolicy = () => policyFrom(J('dbm-policy', null));
  window.savePolicy = p => S('dbm-policy', p);
  // the policy a version was checked with: the stored body of that version, else (v2 · v3 before 31) the defaults with that version's word limit
  window.policyAt = ver => { const p = getPolicy(); if (!ver || ver === p.ver) return p; const b = p.bodies[ver]; if (b) return policyFrom(Object.assign({ schemaVersion: 2 }, b, { ver, hist: p.hist }));
    const h = p.hist.filter(x => x.ver <= ver).map(x => (String(x.what).match(/단어 영문약어명[^\d]*(\d+)자/) || [])[1]).find(Boolean);   // the last word limit the history names up to that version
    const r = policyFrom({ ver, wordAbbr: +h || 6, hist: p.hist }); r.restored = true; return r; };   /* Codex-impl-7: no stored body → rebuilt, shown as such */
  window.POL_KIND = { word: '단어', domain: '도메인', term: '용어', code: '코드', entity: '엔터티(모델)', attr: '속성(모델)' };
  window.POL_FIELD = { word: { name: '단어명', abbr: '단어 영문약어명', eng: '영문명', desc: '설명' }, domain: { name: '도메인명', desc: '설명' }, term: { name: '용어명', abbr: '용어 영문약어명', desc: '설명' },
    code: { abbr: '영문 코드명', name: '코드명', value: '코드값', valueName: '코드값명' }, entity: { name: '엔터티명', phys: '테이블명(물리)' }, attr: { name: '속성명', phys: '컬럼명(물리)' } };
  window.POL_CHARS = { hangul: ['한글', /^[가-힣ㄱ-ㅎㅏ-ㅣ]$/], upper: ['영문 대문자', /^[A-Z]$/], lower: ['영문 소문자', /^[a-z]$/], digit: ['숫자', /^[0-9]$/], space: ['공백', /^ $/] };
  window.POL_LVL = { block: '차단', warn: '경고', off: '미적용' };
  window.POL_SPECIAL_CHIPS = [['_', '밑줄'], ['-', '하이픈'], ['/', '빗금'], [',', '쉼표'], ['.', '마침표'], ['(', '여는 괄호'], [')', '닫는 괄호'], ['&', '앰퍼샌드']];
  const isSym = c => /^[\p{P}\p{S}]$/u.test(c);
  window.polRule = (pol, k, f) => k === 'entity' || k === 'attr' ? pol.model[k][f] : (pol.fields[k] || {})[f];
  // a rule as words: "영문 대문자 · 숫자 · 기호 _ -" (UX-03: null / [] / 'all' never shown as such)
  window.ruleCharsText = r => { const c = r.chars == null ? ['제한 없음'] : r.chars.map(x => POL_CHARS[x][0]);
    const s = r.special === 'all' ? '특수문자 전체' : r.special.length ? '특수문자 ' + r.special.join(' ') : '';
    return [...c, s].filter(Boolean).join(' · ') || '허용 문자 없음'; };
  window.ruleExtraText = r => [r.noLeadDigit && '숫자로 시작 금지', r.noDoubleSep && '같은 특수문자 반복 금지', r.noReserved && '예약어 금지', r.min && `최소 ${r.min}자`].filter(Boolean).join(' · ') || '—';
  const RESERVED = { oracle: 'ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COMMENT COMPRESS CONNECT CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE EXCLUSIVE EXISTS FILE FLOAT FOR FROM GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL LIKE LOCK LONG MAXEXTENTS MINUS MODE MODIFY NOT NULL NUMBER OF OFFLINE ON ONLINE OPTION OR ORDER PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION SET SHARE SIZE SMALLINT START SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE UPDATE USER VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH',
    postgresql: 'ALL ANALYSE ANALYZE AND ANY ARRAY AS ASC ASYMMETRIC BOTH CASE CAST CHECK COLLATE COLUMN CONSTRAINT CREATE CURRENT_DATE CURRENT_ROLE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER DEFAULT DEFERRABLE DESC DISTINCT DO ELSE END EXCEPT FALSE FETCH FOR FOREIGN FROM GRANT GROUP HAVING IN INITIALLY INTERSECT INTO LATERAL LEADING LIMIT LOCALTIME LOCALTIMESTAMP NOT NULL OFFSET ON ONLY OR ORDER PLACING PRIMARY REFERENCES RETURNING SELECT SESSION_USER SOME SYMMETRIC TABLE THEN TO TRAILING TRUE UNION UNIQUE USER USING VARIADIC WHEN WHERE WINDOW WITH' };
  window.isReserved = (v, dbms) => new Set(RESERVED[dbms || 'oracle'].split(' ')).has(String(v).toUpperCase());
  /* ONE field-rule judge for every screen: [{ f, rule, k, lvl, msg, ver }] — an 'off' rule says nothing (it neither passes nor fails, Q2) */
  window.ruleProblems = (k, f, value, pol, o = {}) => {
    pol = pol || getPolicy(); const r = polRule(pol, k, f), out = []; if (!r || r.lvl === 'off') return out;
    const v = String(value == null ? '' : value).trim().normalize('NFC'); if (!v || v === '—') return out;
    const L = (POL_FIELD[k] || {})[f] || f, tag = `(검수 기준 v${pol.ver})`, P = (rule, msg) => out.push({ f: o.f || f, rule: `${k}.${f}.${rule}`, k, field: f, lvl: r.lvl, msg: `${msg}${tag}`, ver: pol.ver });
    const len = Array.from(v).length;
    if (r.max && len > r.max) P('max', `${L} ${len}자 — ${r.max}자 초과`);
    if (r.min && len < r.min) P('min', `${L} ${len}자 — ${r.min}자 이상`);
    const chars = Array.from(v);
    if (/\s/.test(v) && !(r.chars == null || r.chars.includes('space'))) P('space', `${L}에 공백이 있음`);
    const bad = [...new Set(chars.filter(c => !/\s/.test(c) && (isSym(c) ? !(r.special === 'all' || r.special.includes(c)) : !(r.chars == null || r.chars.some(x => POL_CHARS[x][1].test(c))))))];
    if (bad.length) P('chars', `${L}에 허용되지 않은 문자 ${bad.slice(0, 5).join(' ')} — 허용: ${ruleCharsText(r)}`);
    if (r.noLeadDigit && /^[0-9]/.test(v)) P('lead', `${josa(L, '은/는')} 숫자로 시작할 수 없음`);
    if (r.noDoubleSep) { const m = v.match(/([\p{P}\p{S}])\1/u); if (m) P('double', `${L}에 특수문자 ${m[0]} 연속`); }
    if (r.noReserved && isReserved(v, o.dbms || pol.dbms)) P('reserved', `${L} '${v}'은(는) ${(o.dbms || pol.dbms) === 'postgresql' ? 'PostgreSQL' : 'Oracle'} 예약어`);
    return out; };
  // the field checks of a whole item (the fields the item kind has)
  window.itemRuleProblems = (it, pol) => { pol = pol || getPolicy(); const k = it.k === 'entity' ? 'term' : it.k; const F = { word: { name: it.name, abbr: it.abbr, eng: it.eng, desc: it.desc }, domain: { name: it.name, desc: it.desc }, term: { name: it.name, abbr: it.abbr, desc: it.desc }, code: { abbr: it.abbr, name: it.name } }[k];
    if (!F) return []; const out = Object.entries(F).flatMap(([f, v]) => ruleProblems(k, f, v, pol));
    if (k === 'code') (it.vals || []).forEach(x => { out.push(...ruleProblems('code', 'value', x.v, pol, { f: 'vals' }), ...ruleProblems('code', 'valueName', x.nm, pol, { f: 'vals' })); });
    return out; };
  // Q4: the imported common standard is not judged by the organisation's format rules (a grey "기관 기준 예외" badge instead)
  window.policyExempt = d => !!d && d.src === '공통';
  // naming helpers — term / entity abbreviations are joined with the policy separator; parts are split back by it (no separator → by the known word abbreviations)
  window.polSep = pol => (pol || getPolicy()).naming.sep;
  window.joinAbbr = (parts, pol) => parts.join(polSep(pol));
  window.splitAbbr = (abbr, n, pol) => { const s = polSep(pol); return s ? String(abbr).split(s) : null; };
  window.entitySuffixes = pol => (pol || getPolicy()).model.entitySuffix.filter(x => x.w);
  window.entitySuffixRe = pol => new RegExp(`(${entitySuffixes(pol).map(x => x.w).join('|') || '\\uFFFF'})$`);
  // an abbreviation as the policy keeps it: upper-cased only when the field does not allow lower case letters (no forced upper case otherwise)
  window.abbrCase = (v, k = 'word') => { const r = polRule(getPolicy(), k, 'abbr'); v = String(v == null ? '' : v); return r && r.chars && !r.chars.includes('lower') ? v.toUpperCase() : v; };
  /* settings that fight each other — caught before saving (UX-01). lvl block → the save button stays off */
  window.policyConflicts = pol => { const out = [], F = pol.fields, sep = pol.naming.sep, X = (lvl, msg, k, f) => out.push({ lvl, msg, k, f });
    const lacks = (r, c) => r.special !== 'all' && !r.special.includes(c);
    if (sep && F.term.abbr.lvl !== 'off' && lacks(F.term.abbr, sep)) X('block', `단어 구분자 ‘${sep}’를 용어 영문약어명이 허용하지 않습니다 — 모든 용어 영문약어명이 차단됩니다`, 'term', 'abbr');
    const quoted = c => !['_', '$', '#'].includes(c);   // DB identifiers without quotes take letters · digits · _ $ #
    ['entity', 'attr'].forEach(k => { const r = pol.model[k].phys; if (!sep || r.lvl === 'off' || !lacks(r, sep)) return;
      if (quoted(sep)) X('warn', `단어 구분자 ‘${sep}’는 DB에서 따옴표가 필요해 ${POL_FIELD[k].phys}에는 쓸 수 없습니다 — 용어 영문약어명에만 쓰이고, 물리명은 ‘_’로 이어야 표준 맞추기 · DDL을 통과합니다`, null, null);
      else X('block', `단어 구분자 ‘${sep}’를 ${POL_FIELD[k].phys}이 허용하지 않습니다`, k, 'phys'); });
    const wa = F.word.abbr, ta = F.term.abbr;
    if (ta.lvl !== 'off' && ta.chars) { const miss = (wa.chars || Object.keys(POL_CHARS)).filter(c => c !== 'space' && !ta.chars.includes(c)); if (miss.length) X('block', `단어 영문약어명은 ${miss.map(c => POL_CHARS[c][0]).join(' · ')}를 허용하지만 용어 영문약어명은 허용하지 않습니다 — 이 단어가 들어간 용어는 모두 차단됩니다`, 'term', 'abbr'); }
    if (ta.lvl !== 'off' && (wa.special === 'all' ? ta.special !== 'all' : wa.special.some(c => lacks(ta, c)))) X('block', `단어 영문약어명에서 허용한 특수문자를 용어 영문약어명이 허용하지 않습니다`, 'term', 'abbr');
    if (wa.max && ta.max && wa.max * 4 + 3 > ta.max) X('warn', `단어 영문약어명 ${wa.max}자 × 4개 + 구분자 3자 = ${wa.max * 4 + 3}자 — 용어 영문약어명 최대 길이 ${ta.max}자를 넘을 수 있습니다`, 'term', 'abbr');
    const dl = pol.dbms === 'postgresql' ? 63 : 30;
    ['entity', 'attr'].forEach(k => { const r = pol.model[k].phys, nm = POL_FIELD[k].phys; if (r.lvl === 'off') return;
      const q = r.special === 'all' ? ['특수문자 전체'] : r.special.filter(c => !['_', '$', '#'].includes(c)); if (q.length || (r.chars == null || r.chars.includes('space') || r.chars.includes('hangul'))) X('block', `${nm}에 따옴표가 필요한 문자(${[...q, ...(r.chars == null ? ['문자 제한 없음'] : r.chars.filter(c => ['space', 'hangul'].includes(c)).map(c => POL_CHARS[c][0]))].join(' · ')})를 허용했습니다 — 물리명에는 쓸 수 없습니다`, k, 'phys');
      if (r.max && r.max > dl) X('warn', `${nm} ${r.max}자는 ${pol.dbms === 'postgresql' ? 'PostgreSQL' : 'Oracle'} 상한 ${dl}자보다 깁니다`, k, 'phys'); });
    if (ta.max && ta.max > dl) X('warn', `용어 영문약어명 ${ta.max}자는 대상 DB 상한 ${dl}자보다 깁니다 — 컬럼명으로 쓸 때 잘립니다`, 'term', 'abbr');
    return out; };
  // rules switched off — shown next to every compliance rate (Q2)
  window.offRules = pol => { pol = pol || getPolicy(); const L = [];
    Object.entries(pol.fields).forEach(([k, fs]) => Object.entries(fs).forEach(([f, r]) => { if (r.lvl === 'off') L.push(`${POL_KIND[k]} ${POL_FIELD[k][f]}`); }));
    ['entity', 'attr'].forEach(k => Object.entries(pol.model[k]).forEach(([f, r]) => { if (r.lvl === 'off') L.push(`${POL_FIELD[k][f]}`); }));
    const N = { composeLvl: '용어 약어 조합 일치', endsWithFormatWordLvl: '형식단어 종결', splitSuspectLvl: '1음절 분해 의심' };
    Object.entries(N).forEach(([key, n]) => { if (pol.naming[key] === 'off') L.push(n); }); if (pol.model.entitySuffixLvl === 'off') L.push('엔터티 분류어 종결');
    return L; };
  window.offRulesHtml = pol => { const L = offRules(pol); return L.length ? `<a class="caption muted" href="rules.html?f=off" title="${L.join(' · ').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}">미적용 규칙 ${L.length}개</a>` : ''; };
  // model names judged again by the policy (P4) — a stored 'ok' is not trusted on its own
  window.attrRuleProblems = (a, pol, dbms) => { pol = pol || getPolicy(); if (!a || a.s === 'na' || a.edit) return [];
    return [...ruleProblems('attr', 'name', a.n, pol, { f: 'n', dbms }), ...ruleProblems('attr', 'phys', a.p, pol, { f: 'p', dbms })]; };
  window.entRuleProblems = (e, pol, dbms) => { pol = pol || getPolicy(); if (!e || e.ref) return [];
    const out = [...ruleProblems('entity', 'name', e.n, pol, { f: 'n', dbms }), ...ruleProblems('entity', 'phys', e.p, pol, { f: 'p', dbms })];
    const lvl = pol.model.entitySuffixLvl; if (lvl !== 'off' && e.n && !entitySuffixRe(pol).test(e.n)) out.push({ f: 'n', rule: 'naming.entitySuffix', k: 'entity', field: 'name', lvl, msg: `엔터티 분류어(${entitySuffixes(pol).map(x => x.w).join(' · ')})로 끝나지 않음(검수 기준 v${pol.ver})`, ver: pol.ver });
    return out; };
  // "기준: 필드 · 규칙 · 검수 기준 vN [기준 보기]" (UX-02) — the link opens the rule line (highlighted); an old version opens read-only
  window.ruleLink = (p, label = '기준 보기') => { if (!p || !p.rule) return ''; const [k, f] = p.rule.split('.'); const q = k === 'naming' ? 'sec=naming' : `k=${k}&f=${f}`;
    return `<a class="rule-ref" href="rules.html?${q}${p.ver && p.ver !== getPolicy().ver ? '&v=' + p.ver : ''}">${label}</a>`; };
  window.dictRev = () => getChanges().length;   // a cheap "dictionary changed" marker for validation tokens

  /* ---- word decomposition for analysis (term names → standard words). Common words are seeded here for the mockup ---- */
  const COMMON_WORDS = { 요구사항: 'DEMND_MATER', 프로젝트: 'PRJ', 제출: 'SBMT', 일자: 'YMD', 명: 'NM', ID: 'ID', 코드: 'CD', 결과: 'RSLT', 내용: 'CN', 이력: 'HIST', 순번: 'SN', 상태: 'STTS', 우선순위: 'PRIOR', 부서: 'DEPT', 요청: 'REQ', 고객: 'CUST', 금액: 'AMT', 수주: 'WINCON', 기본: 'M', 승인: 'APRV', 완료: 'CMPTN', 리스크: 'RISK', 등급: 'GRD', 대응: 'RSPNS', 발주처: 'ORDR_OFC', 종료: 'END', 유형: 'TYPE', 구분: 'SE', 번호: 'NO', 여부: 'YN', 일시: 'DT', 등록: 'REG', 수정: 'MDFCN', 자: 'R', 물품: 'GOODS', 사원: 'EMP', 팀원: 'TMBR', 투입: 'INPT', 시작: 'BEGIN', 역할: 'ROLE', 구성: 'CMPS', 내역: 'D', 날짜: 'DATE' };
  // extra = words being written together (basket · screen grid · same request): they count as known words for the split (MD-14)
  // stored words by name (+ longest-first keys), rebuilt only when the saved dictionary changes
  let WIX = null;
  function wordIndex() { const raw = store.get('dbm-dict', '') + '|' + (window.STD_COMMON ? 1 : 0); if (WIX && WIX.raw === raw) return WIX;
    const map = {}; Object.entries(COMMON_WORDS).forEach(([w, ab]) => { map[w] = { w, abbr: ab, src: '공통', ok: true }; });
    getDict().forEach(x => { if (x.k === 'word') map[x.name] = { w: x.name, abbr: x.abbr, src: x.src, ok: x.ver > 0 && x.st === '사용', id: x.id, cls: x.cls, fmt: x.fmt }; });
    return (WIX = { raw, map, keys: Object.keys(map).sort((a, b) => b.length - a.length) }); }
  // every name decompose() can return as one word (stored words + words in open requests) — a quick pre-check for callers that try many chunks
  window.wordNames = () => { const s = new Set(Object.keys(wordIndex().map)); openItems().forEach(o => { if (o.it.k === 'word' && (o.it.act || '추가') === '추가') s.add(o.it.name); }); return s; };
  window.decompose = (name, extra) => {
    const open = openItems();
    // stored words (3,300+ with the common standard) come from a cached index; requests in progress and the batch sit on top
    const base = wordIndex(), ov = {}, gone = new Set();
    const cur = n => Object.prototype.hasOwnProperty.call(ov, n) ? ov[n] : gone.has(n) ? undefined : base.map[n];
    open.filter(o => o.it.k === 'word' && (o.it.act || '추가') === '추가').forEach(o => { const c = cur(o.it.name); if (!c) ov[o.it.name] = { w: o.it.name, abbr: o.it.abbr, src: '신청 중', ok: false, doc: o.doc }; else if (!c.ok) ov[o.it.name] = Object.assign({}, c, { doc: o.doc }); });
    // words written together win over the stored ones: new words, and CHANGED words (their name / abbreviation after the change) — decision Q1
    (extra || []).forEach(x => { if (!x) return; let w = x;
      if (x.id && opOf(x) === '변경') { const d = getDict().find(y => y.id === x.id); if (!d) return; w = mergedOf(d, x); if (w.name !== d.name) { gone.add(d.name); delete ov[d.name]; } }
      if (w.name && w.abbr) ov[w.name] = { w: w.name, abbr: w.abbr, src: '작성 중', ok: true, batch: true }; });
    const okeys = Object.keys(ov).sort((a, b) => b.length - a.length);
    const parts = []; let i = 0, unknown = '';
    while (i < name.length) { const k1 = okeys.find(w => name.startsWith(w, i)), k2 = base.keys.find(w => !gone.has(w) && name.startsWith(w, i));
      const k = !k1 ? k2 : !k2 ? k1 : (k2.length > k1.length ? k2 : k1);
      if (k) { if (unknown) { parts.push({ w: unknown, unknown: true }); unknown = ''; } parts.push(cur(k)); i += k.length; } else { unknown += name[i]; i++; } }
    if (unknown) parts.push({ w: unknown, unknown: true });
    const unk = parts.filter(p => p.unknown), pend = parts.filter(p => !p.unknown && !p.ok);
    return { parts, unknown: unk, pending: pend, abbr: parts.map(p => p.abbr || '?').join(polSep()), ok: !unk.length && !pend.length, sus: parts.some(p => !p.unknown && p.w.length === 1 && !['명', '자'].includes(p.w)) };
  };
  window.knownDomains = () => new Set(getDict().filter(x => x.k === 'domain' && x.ver > 0 && x.st === '사용').map(x => x.name).concat(['연월일C8', '명V100', 'ID V10', '코드C1', '코드C2', '여부C1', '내용V1000', '금액N15', '일련번호N10', '일시T', '엔터티 용어', '엔터티']));

  /* ---- candidate queue lives in the state layer: model / standardize register, candidate queue / home / nav read (CX13-03) ---- */
  const CANDS0 = [
    { id: 'c1', t: '단어', name: '수령자', abbr: 'RCPNT', sim: ['수신자', 'RCVR', '공통'], doc: 'REQ-2026-0012', loc: [{ area: 'rq', e: 'dlv', ent: '산출물기본', attr: '산출물수령자명', by: 'kim' }, { area: 'rq', e: 'hist', ent: '산출물이력', attr: '수령자ID', by: 'kim' }, { area: 'hr', ent: '교재배부', attr: '수령자명', by: 'park', sys: '인사시스템' }, { area: 'hr', ent: '교재배부', attr: '수령일자', by: 'park', sys: '인사시스템' }] },
    { id: 'c2', t: '단어', name: '검수', abbr: 'INSPCT', sim: ['검사', 'INSP', '공통'], loc: [{ area: 'rq', e: 'dlv', ent: '산출물기본', attr: '산출물검수결과코드', by: 'park' }, { area: 'rq', e: 'hist', ent: '산출물이력', attr: '검수일자', by: 'park' }] },
    { id: 'c3', t: '용어', name: '요구사항변경사유내용', abbr: 'DEMND_MATER_CHG_RSN_CN', sim: null, loc: [{ area: 'rq', e: 'rqrm', ent: '요구사항내역', attr: '변경사유', by: 'kim' }] }
  ];
  /* linked term request state — model, standardize and approvals read the same rule (CX14-02/03) */
  // name (optional) = the term this link waits for: an item rejected inside a finished document ends the link for that term only (DX-12)
  window.linkState = (docId, name) => { const d = docId && getDocs().find(x => x.id === docId); if (!d) return { s: 'none', d: null };
    const it = name && (d.items || []).find(x => x.name === name); if (it && it.rej) return { s: 'ended', d, rej: it.rejWhy || '항목 반려' };
    return { s: d.step === 'done' ? 'done' : ['rejected', 'withdrawn'].includes(d.step) ? 'ended' : 'live', d }; };
  window.getCands = () => J('dbm-cand-list', clone(CANDS0));
  window.saveCands = c => S('dbm-cand-list', c);
  /* state follows the linked document: 대기 → 신청 전환(진행 중) → 등록 완료 / 반려(DA) / 기존 표준 안내; a rejected/withdrawn conversion re-opens */
  window.candState = c => {
    if (c.closed) return c.closed;   // 반려 · 기존 표준어 안내 (DA decision on the candidate itself)
    const d = c.doc && getDocs().find(x => x.id === c.doc);
    if (!d) return '대기';
    if (LIVE_STEPS.includes(d.step)) return '신청 전환';
    if (d.step === 'done') return '등록 완료';
    return '대기';   // conversion rejected/withdrawn → open again
  };
  window.candOpenCount = () => getCands().filter(c => candState(c) === '대기').length;
  window.addCandidate = (o, loc) => {
    const all = getCands(); let c = all.find(x => x.name === o.name && x.t === o.t);
    if (!c) { c = Object.assign({ id: 'c' + (Date.now() % 100000), loc: [] }, o); all.push(c); }
    if (loc && !c.loc.some(l => l.area === loc.area && l.ent === loc.ent && l.attr === loc.attr)) c.loc.push(Object.assign({ by: ME.id }, loc));
    if (c.closed && loc) delete c.closed;
    saveCands(all);
    pushNotif({ to: Object.values(USERS).filter(u => u.roles.includes('da') && u.id !== ME.id).map(u => u.id), k: 'cand', t: `후보 '${c.name}' 등록 — 발생 위치 ${c.loc.length}곳`, m: `${ME.name} · ${loc ? loc.ent + '.' + loc.attr : ''}`, href: `candidates.html?c=${c.id}` });
    return c;
  };
  /* one visibility rule for lists, deep links and file actions */
  window.inReview = d => !!d && LIVE_STEPS.includes(d.step);
  window.onLine = (u, d) => !!u && u.status !== 'stopped' && (canUserAct(u, d, d.step) || canUser(u, 'appr.da', { doc: d }) || ((d.line || ['da', 'final']).includes('final') && canUser(u, 'appr.final', { doc: d })) || ((d.line || []).includes('biz') && canUser(u, 'appr.biz', { doc: d })) || (d.hist || []).some(h => h.whoId === u.id));
  window.canUserSeeDoc = (u, d) => !!d && !!u && (d.req === u.id || (inReview(d) ? onLine(u, d) : (canUser(u, 'appr.viewall', { doc: d }) || (d.cc || []).includes(u.id) || onLine(u, d))));
  window.canSeeDoc = d => canUserSeeDoc(USERS[ME.id] || ME, d);
  // 최종 점검 FC-09: a model document's submitted copy (제출 사본) — an approved one follows the model view scope; one in review · rejected · withdrawn follows the document rule (canSeeDoc). Read it only after this says yes (모델 · DDL · 산출물 같은 판정)
  window.canSeeModelDoc = d => !!d && (d.step === 'done' ? can('model.view', { area: d.area }) : canSeeDoc(d));
  // what a viewer may see of an area: a version under review is shown only to its requester and approvers — others see the last confirmed copy
  window.confirmedCopy = area => { const m = getModel(area); if (!m.base) return null; const d = getDocs().find(x => x.type === 'model' && x.area === area && x.ver === m.base && x.step === 'done'); return (d && d.model) || getModelData(area, m.base) || modelSeed(area); };
  window.areaView = area => { const L = modelLock(area), m = getModel(area); if (L.state === 'review' && L.doc && !canSeeDoc(L.doc)) { const c = confirmedCopy(area); return { model: c || { E: [], R: [], M: [] }, hidden: true, ver: m.base, label: m.base ? `v${m.base} 확정본 (v${m.ver} 결재 중)` : `v${m.ver} 결재 중 · 열람 제한` }; } if (L.state !== 'edit' && L.doc && L.doc.model && canSeeModelDoc(L.doc)) return { model: L.doc.model, hidden: false, ver: m.ver }; if (L.state !== 'edit' && L.doc && L.doc.model) { const c = confirmedCopy(area); return { model: c || { E: [], R: [], M: [] }, hidden: true, ver: m.base, label: m.base ? `v${m.base} 확정본` : '열람 제한' }; } return { model: modelOf(area, m.ver), hidden: false, ver: m.ver }; };
  window.canSeeBatch = b => !!b && (b.by === ME.id || can('excel.viewall'));
  /* WR-17: id가 없는 옛 사본을 견줄 때 — id가 없는(한쪽 또는 양쪽) 엔터티 · 속성은 먼저 짝(물리명 → 논리명)을 찾아 **같은 id를 물려 준다**.
     그 뒤로는 행 목록(modelDiff)도 개수(docDiffCount)도 id로만 짝짓는다 — 같은 호출에서 두 결과가 어긋나지 않는다. 양쪽에 저장된 id가 있고 서로 다르면 다른 항목이다(짝짓지 않는다). a · b는 고쳐도 되는 사본 */
  const alignIds = (a, b) => { const up = x => String(x == null ? '' : x).toUpperCase(), okP = p => !!p && p !== '—'; let seq = 0;
    const pair = (A, B, pre, same) => { A = (A || []).filter(Boolean); B = (B || []).filter(Boolean); const idB = new Set(B.map(x => x.id).filter(Boolean)), idA = new Set(A.map(x => x.id).filter(Boolean)), used = new Set();
      A.forEach(x => { if (x.id && idB.has(x.id)) return; const free = y => !used.has(y) && !(y.id && idA.has(y.id)) && !(x.id && y.id) && same(x, y);
        const y = B.find(z => free(z) && okP(x.p) && okP(z.p) && up(x.p) === up(z.p)) || B.find(z => free(z) && !!x.n && (x.n === z.n || x.n === z.orig || x.orig === z.n)); if (!y) return; used.add(y);
        if (x.id) y.id = x.id; else if (y.id) x.id = y.id; else x.id = y.id = `${pre}${hash36(okP(x.p) ? up(x.p) : x.n)}_${seq++}`; }); };
    pair(a && a.E, b && b.E, 'al_e', (x, y) => !!x.ref === !!y.ref);
    const eb = new Map(((b && b.E) || []).filter(e => e && e.id).map(e => [e.id, e]));
    ((a && a.E) || []).forEach(e => { const o = e && e.id && eb.get(e.id); if (o) pair(e.a, o.a, 'al_a', () => true); });
    // WR-17 (3회차): 관계도 — 한쪽에 id가 없으면 FK 묶음(g) → 끝 · 이름 → 끝(하나뿐일 때)으로 짝을 찾아 id를 물려 준다(표 0행인데 개수는 +1 −1이 되지 않게)
    { const RA = ((a && a.R) || []).filter(Boolean), RB = ((b && b.R) || []).filter(Boolean), idB = new Set(RB.map(r => r.id).filter(Boolean)), idA = new Set(RA.map(r => r.id).filter(Boolean)), used = new Set();
      RA.forEach(x => { if (x.id && idB.has(x.id)) return; const free = y => !used.has(y) && !(y.id && idA.has(y.id)) && !(x.id && y.id), ends = RB.filter(z => free(z) && z.f === x.f && z.t === x.t);
        const y = RB.find(z => free(z) && !!x.g && z.g === x.g) || ends.find(z => (z.name || '') === (x.name || '')) || (ends.length === 1 ? ends[0] : null); if (!y) return; used.add(y);
        if (x.id) y.id = x.id; else if (y.id) x.id = y.id; else x.id = y.id = `al_r${seq++}`; }); }
    return [a, b]; };
  /* model diff between two stored structures — entities and attributes are paired like the DDL (ddl.html): 안정 id → 물리명 → 논리명.
     A table deleted and added again (새 id · 같은 물리명) is one '재추가' row with its column changes, not 삭제 + 추가 */
  window.modelDiff = (a, b) => {
    const out = []; if (!a || !b) return null; a = liveModel(clone(a)); b = liveModel(clone(b)); alignIds(a, b);   // WR-17: id 없는 옛 사본은 먼저 짝의 id를 물려받는다 — 개수(docDiffCount)와 같은 짝짓기 ·   // 지운 항목은 비교에 넣지 않는다
    const ea = new Map(a.E.map(e => [e.id, e])), eb = new Map(b.E.map(e => [e.id, e]));
    const pairE = new Map(), usedA = new Set(), PU = e => String(e.p || '').toUpperCase();   // b entity → a entity
    { const step = test => b.E.forEach(e => { if (pairE.has(e)) return; const o = a.E.find(x => !usedA.has(x) && !!x.ref === !!e.ref && test(e, x)); if (o) { pairE.set(e, o); usedA.add(o); } });
      step((e, x) => !!x.id && x.id === e.id); step((e, x) => !(e.id && x.id) && !e.ref && e.p !== '—' && x.p !== '—' && !!e.p && PU(e) === PU(x)); step((e, x) => !e.ref && !!e.n && e.n === x.n && !(e.id && x.id)); }   // WR-17: 안정 id가 양쪽에 있으면 id로만 — 물리명 · 논리명은 id가 없는 옛 사본에서만 짝짓는다(docDiffCount와 같은 규칙)
    const refTxt = e => `${e.refName || e.refArea || '다른 영역'} v${e.refVer || '?'} 확정본`;
    const aName = x => (getAllModels()[x] || {}).name || x, mv = moveLog();   /* 25 §3-4: moved entities show as 이동 (→ / ←) */
    b.E.forEach(e => { if (!pairE.has(e)) out.push(e.ref ? ['참조 추가', `${e.n} ${e.p}`, '—', refTxt(e)] : e.movedFrom ? ['이동', `${e.n} ${e.p}`, `← ${((b.moves || []).find(x => x.id === e.id && x.from) || {}).fromName || aName(e.movedFrom)}`, `엔터티 · 속성 ${e.a.length}`] : ['추가', `${e.n} ${e.p}`, '—', `엔터티 · 속성 ${e.a.length}`]); });
    a.E.forEach(e => { if (!usedA.has(e)) { const m2 = !e.ref && (Array.isArray(b.moves) ? b.moves.find(x => x.id === e.id && x.to) : mv.find(x => x.id === e.id && x.n === e.n));   /* the copy's own move list first (25 §7) */ out.push(e.ref ? ['참조 해제', `${e.n} ${e.p}`, refTxt(e), '—'] : m2 ? ['이동', `${e.n} ${e.p}`, `엔터티 · 속성 ${e.a.length}`, `→ ${m2.toName || aName(m2.to)}`] : ['삭제', `${e.n} ${e.p}`, `엔터티 · 속성 ${e.a.length}`, '—']); } });
    // WR-17: 같은 물리명인데 id가 다른 테이블 = 지우고 다시 만든 것 — 안정 id 결과(삭제 + 추가) 위에 경고 한 줄을 더한다(DDL의 ‘재추가’ 경고와 같은 뜻)
    b.E.forEach(e => { if (pairE.has(e) || e.ref || !e.p || e.p === '—') return; const x = a.E.find(y => !usedA.has(y) && !y.ref && y.p !== '—' && PU(y) === PU(e)); if (x) out.push(['재추가', `${e.n} ${e.p}`, `${x.n} · 지우고 다시 만듦(다른 id)`, '같은 테이블명 — 운영 데이터 확인 필요(DROP 뒤 CREATE)']); });
    b.E.forEach(e => { const o = pairE.get(e); if (!o || !e.ref) return; if ((o.refVer || 0) !== (e.refVer || 0)) out.push(['참조 갱신', `${e.n} ${e.p}`, refTxt(o), refTxt(e)]); });
    // relations (18): structure changes are rows of the main table; ON DELETE / 1:1 UK change how the operating DB behaves — flagged 'db'
    // a relation is the same one by its FK group; copies saved before groups existed fall back to parent › child › name, then parent › child when only one is left
    const eN = id => (eb.get(id) || ea.get(id) || {}).n || id;
    const KN = { nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' }, DN = { none: '막기', cascade: 'CASCADE', setnull: 'SET NULL' };
    const CN = { '0n': '0개 이상', '1n': '1개 이상', '01': '0~1개', '1': '정확히 1개' }, cardOf = r => r.card || (r.k === 'one' ? '1' : '0n');
    const pair = new Map(), left = new Set(a.R || []);
    const take = (r, test) => { if (pair.has(r)) return; const o = [...left].filter(test); if (o.length === 1) { pair.set(r, o[0]); left.delete(o[0]); } };
    // 반복 작업 흐름 P1: 관계도 안정 id로 짝짓는다(역할명 · FK 묶음을 바꿔도 같은 관계). id를 저장하기 전의 사본은 내용에서 만든 값(ensureIds와 같은 식)으로 견주고,
    // 그래도 안 맞을 때만 예전 방식(FK 묶음 → 부모 › 자식 › 이름)으로 — 양쪽에 저장된 id가 있고 서로 다르면 다른 관계다(이름으로 짝짓지 않는다)
    const rid = r => r.id || `r_${r.f}_${r.t}_${hash36(r.name || r.k || '')}`, old = (o, r) => !(o.id && r.id);
    (b.R || []).forEach(r => take(r, o => rid(o) === rid(r)));
    (b.R || []).forEach(r => r.g && take(r, o => old(o, r) && o.g === r.g));
    (b.R || []).forEach(r => take(r, o => old(o, r) && !o.g && o.f === r.f && o.t === r.t && (o.name || '') === (r.name || '')));
    (b.R || []).forEach(r => take(r, o => old(o, r) && !o.g && o.f === r.f && o.t === r.t));
    (b.R || []).forEach(r => take(r, o => old(o, r) && o.f === r.f && o.t === r.t && (o.name || '') === (r.name || '')));
    // effective values, computed the same way the panel does (older copies have no opt: the FK columns' NOT NULL decides)
    const colsOf = (m, r) => { const c = (m.E || []).find(e => e.id === r.t); return c && r.g ? c.a.filter(x => x.fk && x.fkg === r.g) : []; };
    const optOf = (m, r) => r.k === 'id' ? 'must' : r.opt || (colsOf(m, r).some(x => x.nn) ? 'must' : 'may');
    const mapOf = (m, r) => colsOf(m, r).map(x => `${x.fkp || '?'}→${x.p}`).sort().join(', ');
    const shape = k => k === 'one' ? 'nonid' : k;   // 1:N ↔ 1:1 (non-identifying) is the cardinality row, not a type change
    (b.R || []).forEach(r => { const o = pair.get(r), nm = `${eN(r.f)} → ${eN(r.t)}`;
      if (!o) { out.push(['관계 추가', nm, '—', KN[r.k] || r.k]); if (r.del && r.del !== 'none') out.push(['DB 동작', `${nm} · 부모 행 삭제 시`, '—', DN[r.del], 'db']); if (r.uk) out.push(['DB 동작', `${nm} · 보장 UK`, '—', r.uk, 'db']); return; }
      if (shape(o.k) !== shape(r.k)) out.push(['관계 변경', nm, KN[o.k] || o.k, KN[r.k] || r.k]);
      if ((o.name || '') !== (r.name || '')) out.push(['관계 변경', `${nm} · 관계명`, o.name || '—', r.name || '—']);
      if (cardOf(o) !== cardOf(r)) out.push(['관계 변경', `${nm} · 자식 쪽 개수`, CN[cardOf(o)], CN[cardOf(r)]]);
      const oo = optOf(a, o), ro = optOf(b, r); if (oo !== ro) out.push(['관계 변경', `${nm} · 부모 쪽`, oo === 'may' ? '없어도 됨' : '반드시', ro === 'may' ? '없어도 됨' : '반드시']);
      const om = mapOf(a, o), rm = mapOf(b, r); if (om && rm && om !== rm) out.push(['관계 변경', `${nm} · FK 짝`, om, rm]);
      if ((o.del || 'none') !== (r.del || 'none')) out.push(['DB 동작', `${nm} · 부모 행 삭제 시`, DN[o.del || 'none'], DN[r.del || 'none'], 'db']);
      if ((o.uk || '') !== (r.uk || '')) out.push(['DB 동작', `${nm} · 보장 UK`, o.uk || '—', r.uk || '—', 'db']); });
    left.forEach(r => { const nm = `${eN(r.f)} → ${eN(r.t)}`; out.push(['관계 삭제', nm, KN[r.k] || r.k, '—']); if (r.uk) out.push(['DB 동작', `${nm} · 보장 UK`, r.uk, '—', 'db']); });
    // layout only (12 §3.2): positions · views · placement · hidden lines — listed apart, flagged with a 5th field
    const moved = b.E.filter(e => { const o = pairE.get(e); return o && (o.x !== e.x || o.y !== e.y || o.px !== e.px || o.py !== e.py); });
    if (moved.length) out.push(['배치', '위치 이동', '—', `${moved.length}개 · ${moved.slice(0, 4).map(e => e.n).join(', ')}${moved.length > 4 ? ' …' : ''}`, 'layout']);
    const va = new Map((a.V || []).map(v => [v.id, v])), vb = new Map((b.V || []).map(v => [v.id, v]));
    if (a.V && b.V) {
      b.V.forEach(v => { const o = va.get(v.id); const nm = id => (eb.get(id) || ea.get(id) || {}).n || id;
        if (!o) { out.push(['배치', `보기 추가 · ${v.n}`, '—', `엔터티 ${(v.ents || []).length}`, 'layout']); return; }
        if (o.n !== v.n) out.push(['배치', '보기 이름', o.n, v.n, 'layout']);
        const add = (v.ents || []).filter(id => !(o.ents || []).includes(id)), del = (o.ents || []).filter(id => !(v.ents || []).includes(id));
        if (add.length) out.push(['배치', `보기 ‘${v.n}’에 배치`, '—', add.map(nm).join(', '), 'layout']);
        if (del.length) out.push(['배치', `보기 ‘${v.n}’에서 뺌`, del.map(nm).join(', '), '—', 'layout']);
        const pm = Object.keys(v.pos || {}).filter(id => JSON.stringify((o.pos || {})[id]) !== JSON.stringify(v.pos[id]) && (o.ents || []).includes(id));
        if (pm.length) out.push(['배치', `보기 ‘${v.n}’ 위치 이동`, '—', `${pm.length}개`, 'layout']);
        const ha = (v.hide || []).filter(k => !(o.hide || []).includes(k)), hd = (o.hide || []).filter(k => !(v.hide || []).includes(k));
        if (ha.length || hd.length) out.push(['배치', `보기 ‘${v.n}’ 관계선`, hd.length ? `숨김 ${hd.length}` : '—', ha.length ? `숨김 ${ha.length}` : '다시 보임', 'layout']); });
      a.V.forEach(v => { if (!vb.has(v.id)) out.push(['배치', `보기 삭제 · ${v.n}`, `엔터티 ${(v.ents || []).length}`, '—', 'layout']); });
    }
    // attributes of an entity that exists on both sides — paired like the DDL (안정 id → 물리명 → 논리명), so a renamed or re-added column is one row, not 삭제 + 추가
    const PUa = x => String(x.p || '').toUpperCase(), tyS = x => typeStr(x) || '';
    const pairAttrs = (cur, old) => { const m = new Map(), used = new Set(); const step = test => cur.forEach(x => { if (m.has(x)) return; const y = old.find(z => !used.has(z) && test(x, z)); if (y) { m.set(x, y); used.add(y); } });
      step((x, z) => !!x.id && x.id === z.id); step((x, z) => !(x.id && z.id) && x.p !== '—' && z.p !== '—' && !!x.p && PUa(x) === PUa(z)); step((x, z) => !(x.id && z.id) && (z.n === x.n || z.n === x.orig)); return { m, used }; };
    b.E.forEach(e => { const o = pairE.get(e); if (!o || e.ref) return;
      if (o.id !== e.id) out.push(['재추가', `${e.n} ${e.p}`, `${o.n} · 지우고 다시 만듦`, '같은 테이블 — 운영 데이터 확인 필요']);
      if (o.n !== e.n) out.push(['변경', `${e.n} (엔터티명)`, o.n, e.n]);
      if (o.p !== e.p) out.push(['변경', `${e.n} (물리명)`, o.p, e.p]);
      const AP = pairAttrs(e.a, o.a);
      e.a.forEach(x => { const y = AP.m.get(x); if (!y) out.push(['추가', `${e.n}.${x.n}`, '—', `${x.p} ${tyS(x)}`]); else { if (x.id && y.id && x.id !== y.id) out.push(['재추가', `${e.n}.${x.n}`, `${y.p} ${tyS(y)} · 지우고 다시 추가`, '같은 컬럼명 — 운영 데이터 확인 필요']);   /* 안정 id가 양쪽에 있고 다르면 같은 속성이 아니다 — DDL의 ‘재추가’와 같은 규칙 */ if (y.n !== x.n) out.push(['변경', `${e.n}.${x.n} (논리명)`, y.n, x.n]); if (y.p !== x.p || tyS(y) !== tyS(x)) out.push(['변경', `${e.n}.${x.n}`, `${y.p} ${tyS(y)}`, `${x.p} ${tyS(x)}`]); if (x.s === 'ex' && y.s !== 'ex') out.push(['예외', `${e.n}.${x.n}`, '—', x.exReason || '사유']); if (x.s === 'na' && y.s !== 'na') out.push(['비대상', `${e.n}.${x.n}`, '—', x.naReason || '사유']); } });
      o.a.forEach(y => { if (!AP.used.has(y)) out.push(['삭제', `${e.n}.${y.n}`, `${y.p} ${tyS(y)}`, '—']); });
      e.a.forEach(x => { if (AP.m.get(x) || !x.id || !x.p || x.p === '—') return; const y = o.a.find(z => !AP.used.has(z) && z.id && z.p !== '—' && PUa(z) === PUa(x)); if (y) out.push(['재추가', `${e.n}.${x.n}`, `${y.p} ${tyS(y)} · 지우고 다시 추가(다른 id)`, '같은 컬럼명 — 운영 데이터 확인 필요']); }); });
    return out;
  };
  /* WR-17: 확정본 비교는 이것 하나 — 모델 화면(머리 줄 · 확정 신청) · 결재 · 산출물이 같은 규칙(안정 id로만 짝짓기, id 없는 옛 사본만 이름).
     confirmedDiff(a, b) → modelDiff와 같은 행 배열([구분, 대상, 전, 후, 표시?]) | null. 배열에 .count = docDiffCount(a, b)(개수 · text), .readd = ‘재추가’ 경고 수가 붙어 있다 */
  window.confirmedDiff = (a, b) => { const rows = modelDiff(a, b); if (!rows) return null; try { rows.count = docDiffCount(a, b); } catch (er) { rows.count = null; } rows.readd = rows.filter(r => r[0] === '재추가').length; return rows; };
  /* compliance counted from a stored structure (so approval re-checks the SUBMITTED model, not the shared cache) */
  /* attributes counted as "term requested" whose request has since been rejected / withdrawn — they are NOT compliant (CX11-07) */
  window.reqEnded = m => { if (!m) return []; const docs = getDocs(); const out = []; m.E.forEach(e => e.a.forEach(a => { if (a.s !== 'req' || !a.reqDoc) return; const d = docs.find(x => x.id === a.reqDoc); if (d && ['rejected', 'withdrawn'].includes(d.step)) out.push(`${e.n}.${a.n}(${d.id} ${STEP_NAME[d.step]})`); }));
    m.E.forEach(e => { if (!e.st || !e.reqDoc) return; const d = docs.find(x => x.id === e.reqDoc); if (d && ['rejected', 'withdrawn'].includes(d.step)) out.push(`${e.n} 엔터티 용어(${d.id} ${STEP_NAME[d.step]})`); }); return out; };
  /* compliance of a model copy — the model screen, system ERD and outputs use this one formula (CX15-04/05) */
  /* Q2 (31): compliance counts items — the denominator stays; each item is judged by the rules that are ON (an 'off' rule neither passes nor fails it) */
  /* MD-54 (F-699 · D-074 — 2026-12-10 변경 기록 03-erd-editor): 엔터티 판정 — 테이블명 없음 = 미준수 · 검수 기준 block 위반 = 미준수(rule) 다음에
     ① 엔터티 표준 예외(e.ex) = 준수(ex) ② 엔터티 용어 연결(e.term = 엔터티 용어 id) = 준수 — 그 용어가 사용 중이 아니면 미준수(gone) · 테이블명 ≠ 그 용어 물리명이면 미준수
     ③ 엔터티 용어 신청 연결(e.reqDoc) = 준수(req) ④ 그 밖(엔터티 용어 미지정) = 미준수. 테이블명이 있다는 것만으로 준수가 아니다.
     TP3019-03 (2026-12-10): rules compliance.ts(extra.entities[id].term · reqDoc)와 같은 데이터 의미 — 판정 때 이름으로 찾지 않고 연결 id만 본다. e.st는 ‘신청 중’ 표시일 뿐 판정 재료가 아니다.
     연결은 데이터에 남긴다: entTermLink(e, 용어명?) = 그 이름의 사용 중 엔터티 용어를 연결(없으면 그대로 — 엔터티 만들기 · 이름 바꾸기 · 표준 맞추기 적용),
     entTermSeedLink(doc) = 연결 칸이 아직 없는 사본(시드 · 이 변경 전에 저장한 작업본)만 한 번 옮겨 적는다 — **시드 사전(DICT0)** 기준: 시드 데이터가 처음부터 가진 연결만이다.
     나중에 사전에 생긴(승인된) 같은 이름의 용어로 저절로 연결되지 않는다 — 연결은 위 동작으로만 */
  window.entTermMap = () => new Map(getDict().filter(x => x.kn === '엔터티 용어' && x.st === '사용' && x.ver > 0).map(x => [x.id, x]));
  window.entTermLink = (e, name) => { const t = e ? getDict().find(x => x.kn === '엔터티 용어' && x.st === '사용' && x.ver > 0 && x.name === (name || e.n)) : null; if (t) e.term = t.id; return t || null; };
  /* TP3019-R1-02 (D-074 · BH-model-064 — 2026-12-10 변경 기록 03-erd-editor): 연결 칸(term)이 없는 엔터티(이 변경 전에 저장한 작업본 · 결재 사본 · 시드)는 엔터티마다
     기존 적용 근거로 연결을 되살린다 — ① 시드 사전(DICT0)의 같은 이름 사용 중 엔터티 용어(시드 연결이 먼저 — 아래 ②가 덮지 않는다)
     ② 그 밖에는 지금 사전의 같은 이름 사용 중 엔터티 용어 가운데 **물리명이 테이블명과 같은 것**(그 용어를 적용했다는 근거 — 이전 판에서 승인 · 적용한 기관 용어).
     이름만 같고 적용 근거(테이블명 = 용어 물리명)가 없으면 연결하지 않는다. 연결 칸이 이미 있는 엔터티(null 포함 — 사용자가 끊었거나 미지정)는 건드리지 않는다.
     작업본 읽기(getModelData · modelSeed)는 이 값을 옮겨 적고, 결재 사본(문서의 model — areaView · 산출물 · 결재)은 판정(entComp)이 같은 식으로 읽는다(사본은 고치지 않음) */
  window.entTermLegacy = e => { if (!e || e.ref) return null; if ('term' in e) return e.term || null;
    if (e.reqDoc) return null;   // F-884: 엔터티 용어 신청이 걸린(신청 중) 엔터티는 되살리지 않는다 — 신청 결과(entReqSettle)로만 연결
    const s = DICT0.find(x => x.kn === '엔터티 용어' && x.st === '사용' && x.ver > 0 && x.name === e.n); if (s) return s.id;
    const t = e.p && e.p !== '—' ? getDict().find(x => x.kn === '엔터티 용어' && x.st === '사용' && x.ver > 0 && x.name === e.n && x.abbr === e.p) : null; return t ? t.id : null; };
  window.entTermSeedLink = doc => { if (!doc || !Array.isArray(doc.E)) return doc; doc.E.forEach(e => { if (e && !e.ref && !('term' in e)) e.term = entTermLegacy(e); }); return doc; };
  /* TP3019-R1-01 (MD-54 · BH-standardize-057): 엔터티 용어 신청이 끝났을 때의 정리 — 모델 열기 · 되살린 뒤 다시 판정(stdRejudge)이 이 함수 하나를 쓴다.
     승인(done) = **승인된 엔터티 용어 id를 먼저 저장(e.term)** 한 뒤 신청 표시(st · reqDoc)를 지운다 — 승인 직후에도 준수(연결) 그대로.
     반려 · 회수(ended) = 미승인 물리명을 비우고 신청 표시를 지운다(미지정 — 다시 맞춘다). → 'done' | 'ended' | null(진행 중 · 문서 없음 · 승인 용어를 확정하지 못함)
     TP3019-R3-01 (D-092 덧붙임 8 — 2026-12-10 변경 기록 03-erd-editor): 연결은 **식별자로만** 한다 — 신청할 때 문서 항목에 신청한 엔터티(ent = entReqKey(영역, 엔터티) = '영역:엔터티 id'),
     승인 반영(applyDictDoc) 때 그 항목으로 사전에 추가된 용어 id(termId)를 남긴다. 정리는 ent가 이 엔터티인 항목의 termId로만 연결한다 — 승인 뒤 용어 · 엔터티 이름이 바뀌어도 같은 id.
     그 용어가 사전에 없거나(영구 삭제 등) 항목에 ent · termId가 없으면(옛 문서) 연결하지 않고 신청 표시를 남긴다. 이름 비교 · 후보 수로 고르는 추정은 하지 않는다.
     반려 · 회수도 식별자로 본다: 문서가 반려 · 회수됐거나 이 엔터티의 항목(ent)이 반려됐을 때만 ended — 이름으로 항목을 찾지 않는다 */
  window.entReqKey = (area, e) => area && e && e.id ? `${area}:${e.id}` : null;
  /* entReqItem(doc, area, e) → 그 문서에서 이 엔터티를 신청한 항목(ent가 이 엔터티 키 — 한 키 또는 키 배열) | null */
  window.entReqItem = (doc, area, e) => { const k = entReqKey(area, e); return k && doc ? (doc.items || []).find(it => it && [].concat(it.ent || []).includes(k)) || null : null; };
  /* entTermOfDoc(e, doc, area) → 사전 항목 | null: 이 엔터티의 신청 항목이 반려되지 않았고, 그 항목의 termId인 엔터티 용어가 지금 사전에 있으면 그것 */
  window.entTermOfDoc = (e, doc, area) => { const it = entReqItem(doc, area, e); if (!it || it.rej || !it.termId) return null; return getDict().find(x => x.id === it.termId && x.kn === '엔터티 용어') || null; };
  window.entReqSettle = (e, area) => { if (!e || e.ref || !e.reqDoc) return null; const L = linkState(e.reqDoc); if (!L.d) return null;
    const it = entReqItem(L.d, area, e), s = it && it.rej ? 'ended' : L.s;
    if (s === 'done') { const t = entTermOfDoc(e, L.d, area); if (!t) return null; e.term = t.id; delete e.st; delete e.reqDoc; delete e.reqNote; return 'done'; }
    if (s === 'ended') { e.reqNote = `${e.reqDoc} ${it && it.rej ? '항목 반려 · ' + (it.rejWhy || '항목 반려') : STEP_NAME[L.d.step] || '반려'} — 미승인 물리명 ${e.p}`; e.p = '—'; delete e.st; delete e.reqDoc; return 'ended'; }
    return null; };
  window.entComp = (e, pol, TM) => { if (e.p === '—') return 'bad'; if (entRuleProblems(e, pol).some(p => p.lvl === 'block')) return 'rule'; if (e.ex) return 'ex';
    const tid = 'term' in e ? e.term : entTermLegacy(e);   /* TP3019-R1-02: 연결 칸이 없는 사본(결재 사본 · 옛 작업본)은 기존 적용 근거로 읽는다 */
    if (tid) { const t = (TM || entTermMap()).get(tid); if (!t) return 'gone'; return t.abbr && t.abbr !== e.p ? 'bad' : 'ok'; } return e.reqDoc ? 'req' : 'bad'; };
  window.compOf = m => { m = liveModel(m); let tot = 0, ok = 0, bad = 0, ex = 0, na = 0, req = 0, rule = 0, gone = 0; const G = goneTerms(), pol = getPolicy(), RB = ps => ps.some(p => p.lvl === 'block'), TM = entTermMap(); (m ? m.E : []).forEach(e => { if (e.ref) return; tot++; { const j = entComp(e, pol, TM); if (j === 'rule') { bad++; rule++; } else if (j === 'gone') { bad++; gone++; } else if (j === 'bad') bad++; else { ok++; if (j === 'ex') ex++; else if (j === 'req') req++; } } e.a.forEach(a => { if (a.edit) return; if (a.s === 'na') { na++; return; } tot++; if ((a.s === 'ok' || a.s === 'req') && RB(attrRuleProblems(a, pol))) { bad++; rule++; } else if (a.s === 'ok' && G.has(a.n)) { bad++; gone++; } else if (a.s === 'ok') ok++; else if (a.s === 'ex') { ok++; ex++; } else if (a.s === 'req') { ok++; req++; } else bad++; }); }); return { rate: tot ? Math.floor(ok / tot * 100) : 0, bad, ex, na, req, tot, rule, gone, off: offRules(pol).length }; };   // FB-4: 연결 끊김 = 미준수
  /* TP3019-R3-02 (BH-model-001 · 005 — 2026-12-10 변경 기록 03-erd-editor): 모델 화면 주소의 snap이 가리키는 버전 사본의 영역 — 있는 영역(보관 포함)의 모델 문서이고 그 영역이 내 조회 범위면 그 영역, 아니면 null.
     셸(왼쪽 트리 — 그리기 전에)과 모델 화면(대상 영역 확정)이 이 하나로 판단한다 → 트리의 aria-current와 화면이 같은 영역 */
  window.modelSnapDoc = id => id ? getDocs().find(x => x.id === id && x.type === 'model') || null : null;
  window.modelSnapArea = id => { const sd = modelSnapDoc(id); return sd && getAllModels()[sd.area] && can('model.view', { area: sd.area }) ? sd.area : null; };
  /* '영역 화면' menu (resolution-tree-menu): the one place to move between the area's four screens — next to the path in the page head.
     links (navigation, not toggles) with icon + label; the current screen is shown pressed + aria-current="page"; the 미준수 badge counts the
     WORK COPY (the 표준 맞추기 target) and hides at 0; snapshots keep &snap= on 모델 · DDL · 산출물 */
  window.areaNav = (area, here, o = {}) => {
    const head = document.querySelector('.page-header'); const m = getModels()[area]; if (!head || !m || head.querySelector('.anav')) return;
    let bad = 0; try { bad = compOf(areaView(area).model).bad; } catch (e) {}   // 최종 점검 FC-10: counted from the model this viewer may see (결재 중 제출본을 못 보면 확정본)
    const sn = o.snap ? '&snap=' + encodeURIComponent(o.snap) : '';
    const L = [['model', 'model.html?area=' + area + sn, 'flow', '모델'], ['std', 'standardize.html?area=' + area + (bad ? '&f=todo' : ''), 'check', '표준 맞추기'], ['ddl', 'ddl.html?area=' + area + sn, 'code', 'DDL'], ['out', 'outputs.html?area=' + area + sn, 'ftext', '산출물']];
    const nav = document.createElement('nav'); nav.className = 'anav'; nav.setAttribute('aria-label', `${m.name} 화면`);
    nav.innerHTML = L.map(([k, href, ic, l]) => { const cur = k === here, std = k === 'std';
      const tip = std ? `표준 맞추기${bad ? ` — 미준수 ${bad}건` : ''}${o.snap ? ' · 작업본 기준' : ''}` : l;
      return `<a class="anav-i${cur ? ' on' : ''}" href="${href}"${cur ? ' aria-current="page"' : ''} title="${tip}" aria-label="${tip}"><i data-ic=${ic} data-s=16></i><span>${l}</span>${std && bad ? `<span class="anav-n" aria-hidden="true">${bad}</span>` : ''}</a>`; }).join('');
    // after the path (and after the area-name h1 on the model screen); the screen-title h1 of the other three stays for screen readers only
    const anchor = head.querySelector('h1.crumb') || head.querySelector('.crumbs');
    if (anchor) { anchor.insertAdjacentElement('afterend', nav); if (anchor.matches('h1.crumb')) { const sl = document.createElement('span'); sl.className = 'sl anav-sl'; sl.setAttribute('aria-hidden', 'true'); sl.textContent = '/'; anchor.insertAdjacentElement('afterend', sl); } }
    const h1 = head.querySelector('h1:not(.crumb)'); if (h1) h1.classList.add('sr-only');
    // the path's area link goes UP (system home, that area's card) — moving between screens is this menu's job
    head.querySelectorAll('.crumbs a[href^="model.html"]').forEach(a => { a.href = 'system.html#area-' + area; a.title = '시스템 홈 · 이 업무 영역'; });
    nav.dataset.area = area; if (o.snap) nav.dataset.snap = '1';
    // the area name and status badges may end in … at narrow widths (P1-1) — the tooltip is read at hover time, so it always matches the current text
    head.addEventListener('mouseover', ev => {
      const t = ev.target.closest('h1.crumb, .badge'); if (!t || t.parentElement !== head) return;
      const box = t.matches('h1.crumb') ? (t.querySelector('b') || t) : t, cut = box.scrollWidth > box.clientWidth + 1;
      if (cut) { t.title = t.textContent.trim(); t.dataset.cutTip = '1'; } else if (t.dataset.cutTip) { t.removeAttribute('title'); delete t.dataset.cutTip; }   // only a tooltip this code added is taken away
    });
  };
  /* ERD P1-4: one count everywhere — a screen that recounts the live work copy (the model canvas) pushes the same number into the menu badge */
  window.areaNavBad = bad => {
    const nav = document.querySelector('.page-header .anav'); if (!nav) return; const a = nav.querySelector('a[href^="standardize.html"]'); if (!a) return;
    const tip = `표준 맞추기${bad ? ` — 미준수 ${bad}건` : ''}${nav.dataset.snap ? ' · 작업본 기준' : ''}`;
    a.title = tip; a.setAttribute('aria-label', tip); a.href = 'standardize.html?area=' + nav.dataset.area + (bad ? '&f=todo' : '');
    let n = a.querySelector('.anav-n'); if (!bad) { if (n) n.remove(); return; }
    if (!n) { n = document.createElement('span'); n.className = 'anav-n'; n.setAttribute('aria-hidden', 'true'); a.appendChild(n); } n.textContent = bad;
  };
  window.modelBad = m => { if (!m) return null; const pol = getPolicy(), RB = ps => ps.some(p => p.lvl === 'block');   /* 31 · Codex-impl-1: the approval re-check uses today's policy too */
    return m.E.reduce((n, e) => n + (e.ref ? 0 : (e.p === '—' || RB(entRuleProblems(e, pol)) ? 1 : 0) + e.a.filter(a => !a.edit && (a.s === 'comb' || a.s === 'unreg' || ((a.s === 'ok' || a.s === 'req') && RB(attrRuleProblems(a, pol))))).length), 0); };
  /* M-6 (고객 모델 요청 2026-11-25): 모델 검증 — ONE judgement for the model screen (live count · panel), 확정 신청 (submit re-check) and the approval re-check.
     model = { E, R }. policy = 모델 입력 규칙 { defEmpty:'block'|'warn', defShort:'warn'|'block'|'off', minLen } — rules.html saves it under neodb.modelInputRules; defaults when absent
     (policy.pol = the naming policy to judge by, default today's). Returns { items, block, warn, ok, rules };
     item = { grp:'std'|'name'|'struct', code, lvl:'block'|'warn', e, en, a, ai, msg }. 막음(block) 0건 = 확정 신청 가능. */
  /* ---- 처음 표준화 흐름 (02-flow-plan A-2 · A-4 · B-5, 2026-11-26) ----
     stdJudge(model, proposal) — the 표준 맞추기 judgement of every entity-name / attribute row, in one place (was inline in standardize.html):
       → [{ key, e, ent, a, entRow, st, code }]  st = ok · okapply(사전에 있음 — 바로 적용) · comb(조합 가능) · req(신청 중) · unreg(사전에 없음) · rule(검수 기준 위반) · ex · na
       code = OK · T-DONE(신청 승인 — 반영 가능) · T-HAVE · T-WAIT · T-ENDED · T-COMB · T-SUS · E-NAME · E-LINK(테이블명은 있으나 엔터티 용어 연결 없음 — F-850) · W-PEND · W-CAND · W-UNREG · P-RULE · X-EX · X-NA
     flowCounts(area, model?) — the numbers the 진행 띠 shows, counted from the working copy (or the model passed in):
       → { ents, attrs, apply, unreg, comb, req, rule, done, left, block, warn, state, ver, base }  left = unreg + comb + rule (신청 중은 기다리는 것이라 뺀다)
     flowBand(area, here, target?, opts?) — here = 'model' | 'std' | 'wiz'. Returns the band's HTML ('' when it is not shown) and, with a target element, draws it there and wires [닫기].
       Shown for an area that has never been confirmed (가져오기로 막 만든 영역 포함) until its first confirmation; closed per area (flowBandOff / flowBandReset — 마이페이지에서 다시 켜기). */
  window.STD_PROPOSAL = { '산출물기본.산출물제출일': { term: '산출물제출일자', phys: 'DLVRBL_SBMT_DATE', dom: '연월일C8' }, '산출물이력.산출물이력': { term: '산출물이력', phys: 'DLVRBL_HIST_D', dom: '엔터티' }, '산출물이력.이력순번': { term: '이력순번', phys: 'HIST_SN', dom: '일련번호N10' } };
  /* 비대상 규칙(흐름 리뷰): 물리명 · 논리명 패턴(* = 아무 글자) — 맞는 미준수 속성은 표준 비대상으로 본다. 용어 자동분석의 기본 규칙과 같은 목록 하나.
     STD_NA_RULES = 기본 목록 · stdNaMatch(attr, rules?) → 맞는 규칙(없으면 null) · stdJudge(model, proposal?, naRules?) — naRules에 []를 주면 규칙 없이 판정 */
  window.STD_NA_RULES = ['*_TMP', 'FILLER*', 'REG_DT', 'REG_ID', 'MDFCN_DT', 'MDFCN_ID', '등록일시', '수정일시'];
  window.stdNaMatch = (a, rules) => { const hit = v => (rules || STD_NA_RULES).find(r => { const p = String(r || '').trim(); if (!p) return false; const re = new RegExp('^' + p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i'); return re.test(String(v == null ? '' : v).trim()); }); return (a && (hit(a.p) || hit(a.n))) || null; };
  /* TP3036-01: 엔터티 행의 ‘사전에 있음(T-HAVE)’ 판정과 [적용]이 함께 쓰는 엔터티 용어 조회 하나 — 제안 용어명(없으면 엔터티명)과 같은 이름의 사용 중 **엔터티 용어**(kn = 엔터티 용어)만. 일반 용어는 엔터티 행에 적용하지 않는다 */
  window.entTermHave = (e, proposal) => { if (!e) return null; const pr = (proposal || STD_PROPOSAL)[`${e.n}.${e.n}`] || {}, nm = pr.term || e.n; return getDict().find(x => x.k === 'term' && x.kn === '엔터티 용어' && x.name === nm && x.ver > 0 && x.st === '사용') || null; };
  window.stdJudge = (model, proposal, naRules) => { model = liveModel(model); const P = proposal || STD_PROPOSAL, NR = naRules || STD_NA_RULES, dict = getDict(), open = openItems(), rows = [], G = goneTerms();   // FB-4: T-GONE
    const termIn = name => dict.find(x => x.k === 'term' && x.name === name && x.ver > 0 && x.st === '사용'), openTerm = name => open.find(x => x.it.name === name && (x.it.act || '추가') === '추가');
    ((model && model.E) || []).forEach(e => { if (e.ref) return; const push = (o, a) => rows.push(Object.assign({ e: e.id, ent: e.n }, o, a ? { key: `${e.n}.${a.orig || a.n}`, a: a.orig || a.n } : { key: `${e.n}.${e.n}`, a: e.n, entRow: true }));
      { const pr = P[`${e.n}.${e.n}`] || { term: e.n }, L = e.st && e.reqDoc ? linkState(e.reqDoc, e.n) : null;   // 흐름 리뷰 F-06: the entity name is judged like an attribute — its own request first, then the dictionary, then a request in flight
        // a linked request makes a row whether or not the table name is already filled in (신청하면서 테이블명이 채워진 엔터티도 승인 · 반려 · 진행이 잡힌다 — B-5 · flowCounts.done)
        if (L && L.d) push(L.s === 'done' ? { st: 'ok', code: 'T-DONE' } : L.s === 'ended' ? { st: 'comb', code: 'T-ENDED' } : { st: 'req', code: 'T-WAIT' });
        else if (e.p === '—') push(entTermHave(e, P) ? { st: 'okapply', code: 'T-HAVE' } : openTerm(pr.term) ? { st: 'req', code: 'T-WAIT' } : { st: 'comb', code: 'E-NAME' });
        // F-850: 테이블명은 있으나 엔터티 용어에 연결되지 않은(또는 연결 용어 물리명 ≠ 테이블명 · 연결 용어가 사용 중이 아닌) 엔터티도 엔터티 행 — 모델 준수율(entComp)과 같은 판정
        else { const j = entComp(e); if (j === 'bad' || j === 'gone') push(entTermHave(e, P) ? { st: 'okapply', code: 'T-HAVE' } : openTerm(pr.term) ? { st: 'req', code: 'T-WAIT' } : j === 'gone' ? { st: 'comb', code: 'T-GONE' } : { st: 'comb', code: 'E-LINK' }); } }
      (e.a || []).forEach(a => { if (a.edit) return;
        if ((a.s === 'ok' || a.s === 'req') && attrRuleProblems(a).some(p => p.lvl === 'block')) { push({ st: 'rule', code: 'P-RULE' }, a); return; }
        if (a.s === 'ok') { push(G.has(a.n) ? { st: 'comb', code: 'T-GONE' } : { st: 'ok', code: 'OK' }, a); return; } if (a.s === 'ex') { push({ st: 'ex', code: 'X-EX' }, a); return; } if (a.s === 'na') { push({ st: 'na', code: 'X-NA' }, a); return; }
        if (a.s === 'req') { const L = linkState(a.reqDoc, a.n); push(L.s === 'done' ? { st: 'ok', code: 'T-DONE' } : L.s === 'ended' ? { st: 'comb', code: 'T-ENDED' } : { st: 'req', code: 'T-WAIT' }, a); return; }
        if (stdNaMatch(a, NR)) { push({ st: 'na', code: 'X-NA-RULE' }, a); return; }   // 비대상 규칙에 맞는 미준수 속성
        const dc = decompose(a.n), pr = P[`${e.n}.${a.orig || a.n}`] || { term: a.n };
        if (dc.ok || a.s === 'comb') { push(termIn(pr.term) ? { st: 'okapply', code: 'T-HAVE' } : openTerm(pr.term) ? { st: 'req', code: 'T-WAIT' } : { st: 'comb', code: dc.sus ? 'T-SUS' : 'T-COMB' }, a); return; }
        const w = (dc.unknown[0] || dc.pending[0] || {}).w || a.n, c = getCands().find(x => x.name === w || (dc.pending[0] && x.name === dc.pending[0].w));
        push({ st: 'unreg', code: dc.pending[0] ? 'W-PEND' : c ? 'W-CAND' : 'W-UNREG' }, a); }); });
    return rows; };
  window.flowCounts = (area, model) => { const m = getAllModels()[area]; if (!m) return null; const lk = modelLock(area);
    // 흐름 리뷰 F-01: the same visibility judgement as every other screen (areaView → canSeeDoc) — a submitted copy the viewer may not see is never counted
    let av = null; try { av = areaView(area); } catch (e) {} if (av && av.hidden) return { hidden: true, state: lk.state, ver: m.ver, base: m.base || 0 };
    const md = model || (av && av.model) || { E: [], R: [] };
    const rows = stdJudge(md), n = st => rows.filter(r => r.st === st).length, own = (md.E || []).filter(e => !e.ref); let mc = { block: 0, warn: 0 }; try { mc = modelCheck(Object.assign({}, md, { editing: true })); } catch (e) {}   // ERD-09: the same check as the model screen's panel (편집 중 동기화 = 경고)
    const c = { ents: own.length, attrs: own.reduce((k, e) => k + (e.a || []).filter(a => !a.edit).length, 0), apply: n('okapply'), unreg: n('unreg'), comb: n('comb'), req: n('req'), rule: n('rule'), done: rows.filter(r => r.code === 'T-DONE').length, block: mc.block, warn: mc.warn, state: lk.state, ver: m.ver, base: m.base || 0 };
    c.left = c.unreg + c.comb + c.rule; return c; };
  const flowKey = () => 'dbm-flow-off-' + ((window.ME && ME.id) || 'kim'), flowOffMap = () => J(flowKey(), {});
  window.flowBandOff = area => { const o = flowOffMap(); o[area] = 1; S(flowKey(), o); };
  window.flowBandReset = () => { const n = Object.keys(flowOffMap()).length; store.del(flowKey()); return n; };
  window.flowBandShown = area => { const m = getAllModels()[area]; return !!m && !m.off && (!m.base || qs.get('flow') === '1') && !flowOffMap()[area]; };   // ?flow=1 — mockup switch: show the band on a confirmed sample area too
  // 흐름 리뷰2 U-05: after [닫기] the focus goes to the first VISIBLE focusable element after the band in document order — a hidden banner or an empty slot is skipped
  const flowNextFocus = band => { const sel = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    return [...document.querySelectorAll(sel)].find(el => !band.contains(el) && (band.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') || null; };
  window.flowNextFocus = flowNextFocus;
  window.flowBand = (area, here, target, opts) => { const done = () => { if (target) { target.innerHTML = ''; target.hidden = true; } return ''; };
    if (!flowBandShown(area) || (qs.get('snap') && here === 'model')) return done(); const c = (opts && opts.counts) || flowCounts(area, opts && opts.model); if (!c || c.hidden) return done();
    // F-015: the band's look lives in assets/app.css (.flowband — 디자인 가이드 §6.8 진행 띠)
    const A = encodeURIComponent(area), kq = h => (window.keepUrl ? keepUrl(h) : h), std = kq(`standardize.html?area=${A}&f=todo`), wiz = kq(`term-wizard.html?area=${A}&from=${here === 'std' ? 'standardize' : 'model'}`), chk = kq(`model.html?area=${A}&check=1`), imp = kq(`import-excel.html?area=${A}`), rul = kq(`standardize.html?area=${A}&f=rule`);
    // 흐름 리뷰 F-10 (29 R-17): no editing role → the actions that change something are not there; a modeler who only can't right now sees them dimmed with the reason
    const noRole = !can('model.edit', { area }), locked = c.state !== 'edit', why = locked ? (c.state === 'review' ? '확정 결재 중이라 지금은 바꿀 수 없습니다' : '확정본입니다 — 다음 작업 버전에서 이어갑니다') : '', cur = !c.ents ? 1 : c.apply ? 2 : c.left ? 3 : 4;
    // 흐름 리뷰2 U-07: opts.noPrimary — the screen already has its own primary action (SC-34 [반영]), so the band's button is drawn as a secondary one
    const noPri = !!(opts && opts.noPrimary), noSubmit = noRole || !can('model.submit', { area });
    const act = (href, label, a, primary) => noRole ? '<span class="fb-c">모델러가 처리할 단계</span>' : why ? `<a class="btn sm disabled" role="link" aria-disabled="true" aria-describedby="fb-why" data-flow-no tabindex="0">${label}</a>` : `<a class="btn sm${primary === false || noPri ? '' : ' primary'}" href="${href}"${a ? ` data-flow-act="${a}"` : ''}>${label}</a>`;
    const lnk = (href, label, a) => `<a href="${href}"${a ? ` data-flow-act="${a}"` : ''}>${label}</a>`;
    // the numbers carry the names 표준 맞추기 (SC-34) uses for its chips — 사전에 있음 · 조합 가능 · 미등록 단어 · 기준 위반 · 신청 중 (F-13)
    const steps = [
      ['모델 등록', c.ents ? `엔터티 ${c.ents} · 속성 ${c.attrs}` : '아직 엔터티가 없습니다', cur === 1 ? (here === 'model' ? (noRole ? '<span class="fb-c">모델러가 처리할 단계</span>' : '<span class="fb-c">캔버스 가운데 [모델 엑셀로 시작]에서 시작합니다</span>') : act(imp, '모델 엑셀로 시작', '', false)) : ''],
      ['표준 입히기', c.apply ? `사전에 있음 ${c.apply}` : '사전에 있음 0', cur === 2 ? (here === 'std' && !noRole && !why ? '<span class="fb-c">아래 목록에서 [사전에 있음]을 골라 [선택 적용]</span>' : act(std, '표준 맞추기', 'std')) : ''],
      ['남은 용어', [c.comb ? `조합 가능 ${c.comb}` : '', c.unreg + c.rule ? `미등록 단어 · 기준 위반 ${c.unreg + c.rule}` : '', c.req ? `신청 중 ${c.req}` : ''].filter(Boolean).join(' · ') || '남은 용어 없음',
        (c.done && !noRole && !why ? `<span class="fb-c">승인 ${c.done}건 반영 가능 — ${lnk(std, '표준 맞추기에서 반영', 'std')}</span>` : c.done ? `<span class="fb-c">승인 ${c.done}건 반영 가능</span>` : '') + (cur === 3 ? (c.rule && c.rule === c.left ? act(rul, '검수 기준 위반 보기', 'rule') : here === 'wiz' && !noRole && !why ? '<span class="fb-c">아래에서 용어를 만들어 신청합니다</span>' : act(wiz, '용어 자동분석', 'wiz')) : '')],   // 흐름 리뷰3 F-05: only 검수 기준 위반 left → 이름을 고치거나 예외로, at SC-34's 기준 위반 filter — not the wizard
      ['검증 · 신청', locked ? (c.state === 'review' ? '확정 결재 중' : '확정됨') : c.block ? `모델 검증 막음 ${c.block}` : `막음 0${c.warn ? ` · 경고 ${c.warn}` : ''}`, cur === 4 ? (noRole ? `<span class="fb-c">${lnk(chk, '모델 검증 보기', 'check')}</span>` : locked ? `<span class="fb-c">${lnk(chk, '모델 검증 보기', 'check')}</span>${noSubmit ? '' : act(chk, '확정 신청', 'check')}` : act(chk, c.block || noSubmit ? '모델 검증' : '모델 검증 · 확정 신청', 'check')) : '']];   // 흐름 리뷰2 F-10: a locked modeler sees [확정 신청] dimmed with its reason tied to it (aria-describedby fb-why), beside the 검증 보기 link
    const html = `<div class="flowband" role="group" aria-label="처음 표준화 진행 — 지금 ${cur}단계 ${steps[cur - 1][0]}"><b>처음 표준화</b><ol>${steps.map(([n, t, b], i) => { const k = i + 1, cls = k < cur ? 'done' : k === cur ? 'cur' : 'todo';
      return `<li class="${cls}"${k === cur ? ' aria-current="step"' : ''}><span class="fb-n" aria-hidden="true">${k < cur ? '✓' : k}</span><span>${n}${k < cur ? '<span class="sr-only"> 끝남</span>' : ''}</span><span class="fb-c">${t}</span>${b}</li>`; }).join('')}</ol>${why && !noRole ? `<span class="fb-c" id="fb-why">${why}</span>` : ''}<button type="button" class="btn sm ghost" data-flow-x title="이 영역에서는 다시 보이지 않습니다 — 마이페이지 › 환경에서 다시 켤 수 있습니다">닫기</button></div>`;
    if (target) { target.hidden = false; target.innerHTML = html; const x = target.querySelector('[data-flow-x]');
      target.querySelectorAll('[data-flow-no]').forEach(b => { b.onclick = ev => { ev.preventDefault(); if (window.toast) toast(why, 'info'); }; });
      if (x) x.onclick = () => { flowBandOff(area); done(); if (window.toast) toast('‘처음 표준화’ 진행 띠를 닫았습니다 — 이 영역에서는 다시 보이지 않습니다. 마이페이지 › 환경에서 다시 켤 수 있습니다', 'info');
        if (opts && opts.onClose) opts.onClose(); else { const f = flowNextFocus(target); if (f) f.focus(); } }; }   // U-05: focus goes on to what follows the band
    return html; };
  window.MODEL_INPUT_RULES0 = { defEmpty: 'block', defShort: 'warn', minLen: 5 };
  const mirNorm = (o, d) => { o = o && typeof o === 'object' ? o : {}; const n = parseInt(o.minLen, 10);
    return { defEmpty: ['block', 'warn'].includes(o.defEmpty) ? o.defEmpty : d.defEmpty, defShort: ['warn', 'block', 'off'].includes(o.defShort) ? o.defShort : d.defShort, minLen: Number.isFinite(n) && n > 0 ? n : d.minLen }; };
  // today's rules: the key rules.html writes (neodb.modelInputRules) → the policy body (modelInput) → defaults
  /* R2-09: ONE judgement of a definition · description — 모델 검증 · 정책 예시/영향 미리보기 · 신청 · 승인이 모두 이 함수를 쓴다.
     descJudge(name, desc, rules) → 'empty' (빈칸 · 공백뿐) · 'same' (이름과 같음 — 공백 · 대소문자는 무시) · 'short' (rules.minLen자 미만, 앞뒤 공백 빼고 센다) · 'ok' */
  window.descJudge = (name, desc, rules) => { const r = mirNorm(rules, getModelInputRules()), d = String(desc == null ? '' : desc).trim(), sq = s => String(s == null ? '' : s).replace(/\s/g, '').toLowerCase();
    return !d ? 'empty' : sq(d) === sq(name) ? 'same' : Array.from(d).length < r.minLen ? 'short' : 'ok'; };
  /* 수정 2회차: ONE source for 모델 입력 규칙, the same on every screen — the saved policy body (dbm-policy.modelInput) → the key rules.html also writes
     (neodb.modelInputRules, for a policy saved before the body carried it) → defaults. modelCheck(model) and modelCheck(model, getPolicy()) now agree. */
  window.getModelInputRules = () => { let pm = null; try { pm = getPolicy().modelInput; } catch (e) {} return mirNorm(pm, MODEL_INPUT_RULES0); };   // getPolicy() already resolves body → key → defaults (policyFrom)
  /* 수정 2회차 (설계 §13.1 불변식): what a model may never hold — the same list for 모델 검증 · 확정 신청 · 승인 재검사 (modelCheck) and 게이트 B (DDL).
     modelInvariants(model) → [{ code:'dupCol'|'dupTable'|'dupEnt', e, en, a, ai, msg }]: 엔터티 안 컬럼 물리명 중복 · 같은 영역 안 테이블 물리명 중복(둘 다 대소문자 무시) · 엔터티명 중복 */
  window.modelInvariants = model => { const out = [], E = ((liveModel(model) || {}).E || []).filter(e => e && !e.ref && !e.fresh), up = x => String(x == null ? '' : x).trim().toUpperCase();
    E.forEach(e => { const seen = new Map(); (e.a || []).forEach((a, i) => { if (a.edit || !a.p || a.p === '—') return; const k = up(a.p);
      if (seen.has(k)) out.push({ code: 'dupCol', e: e.id, en: e.n, a: a.n, ai: i, msg: `컬럼 물리명 ${a.p} — ‘${seen.get(k).n}’(${seen.get(k).p})과 같음(대소문자 무시)` }); else seen.set(k, a); }); });
    const byP = new Map(), byN = new Map();
    E.forEach(e => { if (e.p && e.p !== '—') { const k = up(e.p); if (byP.has(k)) out.push({ code: 'dupTable', e: e.id, en: e.n, a: null, ai: null, msg: `테이블 물리명 ${e.p} — ‘${byP.get(k).n}’과 같음(대소문자 무시)` }); else byP.set(k, e); }
      const n = String(e.n || '').trim(); if (n) { if (byN.has(n)) out.push({ code: 'dupEnt', e: e.id, en: e.n, a: null, ai: null, msg: '같은 이름의 엔터티가 이 영역에 또 있음' }); else byN.set(n, e); } });
    return out; };
  window.MODEL_CHECK_GROUPS = { std: '표준', name: '이름 · 설명', struct: '구조', sync: '논리 · 물리 동기화' };
  /* ---- 논리 · 물리 동기화 (ERD 저장 규칙 2 · 4 — docs/ux/review/erd-save-rules/01-check.md B, 2026-11-27 · 리뷰 1회차 2026-11-30) ----
     model.pm = the physical model as it was at the last [물리에 반영] ({ E, R } copy, saved with the working copy and the submitted copy) — 물리 보기 · 작업본 DDL draw THIS.
     syncSig(model) → { key: value } — every logical value that decides the physical model (DDL):
       'E:<entity id>' → [n] · 'A:<entity id>:<attribute id>' → [n, type, pk, nn, fk, fkg, fkp, entity name] · 'R:<group or f>t>name>' → [f, t, k, opt, card, del, uk, from name, to name]
     syncDiff(model) → [{ key, op: 'add'|'del'|'chg', kind: 'E'|'A'|'R', e, en, a, ai, msg }] — the changes since model.pm (model.pb = an older copy's signature). No pm/pb → nothing pending.
     physicalModel(model) → { E, R } the physical model to draw / generate from: model.pm values for every key the logical side changed, the rest as it is now.
     modelCheck puts them in grp 'sync' — 'warn' while editing (model.editing — Q-S1), 'block' at submit · approval re-check (no flag). */
  const SIG_A = ['n', 'p', 't', 'len', 'scale', 'pk', 'nn', 'fk', 'fkg', 'fkp', 'def'];   // N-04: 기본값(DEFAULT)도 반영 전에는 물리에 나가지 않는다
  window.syncSig = model => { const out = {}, E = (model && model.E) || [], nm = id => (E.find(x => x.id === id) || {}).n || id;
    const relUk = new Map(); ((model && model.R) || []).forEach(r => { if (!r || isDel(r) || !r.uk) return; if (!relUk.has(r.t)) relUk.set(r.t, new Set()); relUk.get(r.t).add(r.uk); });   // N-04 · WR-14: 관계가 만든 UK는 관계 서명이 센다 — 그 관계의 ‘자식 엔터티’ 서명에서만 뺀다(다른 테이블에 직접 둔 같은 컬럼 UK는 그 테이블의 변경이다)
    E.forEach(e => { if (!e || e.ref || e.fresh || isDel(e)) return; out['E:' + e.id] = JSON.stringify([e.n || '', e.p || '', (e.uk || []).filter(u => !(relUk.has(e.id) && relUk.get(e.id).has(u))).join('|')]);
      (e.a || []).forEach(a => { if (!a || isDel(a)) return; let x = a; if (a.edit) { if (!a.orig) return; try { x = Object.assign({}, a, JSON.parse(a.orig)); } catch (er) { return; } }   // a row being typed counts as it was before the typing
        out['A:' + e.id + ':' + (x.id || x.p || x.n)] = JSON.stringify([x.n || '', typeStr(x) || '', x.pk ? 1 : 0, x.nn || x.pk ? 1 : 0, x.fk ? 1 : 0, x.fkg || '', x.fkp || '', e.n || '', x.p || '', x.def == null ? '' : String(x.def)]); }); });
    ((model && model.R) || []).forEach(r => { if (!r || isDel(r)) return; out['R:' + relId(r)] = JSON.stringify([r.f, r.t, r.k, r.k === 'id' ? 'must' : r.opt || '', r.card || '', r.del || 'none', r.uk || '', nm(r.f), nm(r.t)]); });   // 반복 작업 흐름 P1: 관계는 안정 id로 (역할명 · FK 묶음을 바꿔도 같은 관계)
    return out; };
  const baseSig = model => model && model.pm && typeof model.pm === 'object' && Array.isArray(model.pm.E) ? syncSig(model.pm) : model && model.pb && typeof model.pb === 'object' ? model.pb : null;
  window.syncDiff = model => { const pb = baseSig(model); if (!pb) return []; const cur = syncSig(model), out = [], E = model.E || [];
    const P = k => { try { return JSON.parse(k); } catch (e) { return []; } }, KN = { nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' };
    new Set(Object.keys(pb).concat(Object.keys(cur))).forEach(key => { const was = key in pb ? P(pb[key]) : null, now = key in cur ? P(cur[key]) : null; if (was && now && pb[key] === cur[key]) return;
      const op = !was ? 'add' : !now ? 'del' : 'chg', kind = key[0], parts = key.split(':'), eid = parts[1], e = E.find(x => x.id === eid);
      if (kind === 'E') { const n = (now || was)[0]; const what = op === 'chg' ? [was[0] !== now[0] ? `엔터티명 ${was[0]} → ${now[0]}` : '', was[1] !== now[1] ? `테이블명 ${was[1] || '없음'} → ${now[1] || '없음'}` : '', (was[2] || '') !== (now[2] || '') ? `UK ${was[2] || '없음'} → ${now[2] || '없음'}` : ''].filter(Boolean).join(' · ') : ''; if (op === 'chg' && !what) return;   // a copy saved before UK was in the signature
        out.push({ key, op, kind, e: eid, en: n, a: null, ai: null, msg: op === 'add' ? '엔터티 추가 — 물리에 반영 대기' : op === 'del' ? '엔터티 삭제 — 물리에 반영 대기' : what + ' — 물리에 반영 대기' }); return; }
      if (kind === 'A') { const v = now || was, ai = e ? e.a.findIndex(x => (x.id || x.p || x.n) === parts.slice(2).join(':')) : -1;
        const what = op === 'add' ? '속성 추가' : op === 'del' ? '속성 삭제' : [was[0] !== now[0] ? `논리명 ${was[0]} → ${now[0]}` : '', was[1] !== now[1] ? `타입 ${was[1] || '없음'} → ${now[1] || '없음'}` : '', was[2] !== now[2] ? (now[2] ? '식별자(PK)로 지정' : '식별자(PK)에서 뺌') : '', was[3] !== now[3] ? (now[3] ? '필수로' : '필수 해제') : '', was[4] !== now[4] || was[5] !== now[5] || was[6] !== now[6] ? 'FK · FK 짝 변경' : '', (was[8] || '') !== (now[8] || '') ? `컬럼명 ${was[8] || '없음'} → ${now[8] || '없음'}` : '', (was[9] || '') !== (now[9] || '') ? `기본값 ${was[9] || '없음'} → ${now[9] || '없음'}` : ''].filter(Boolean).join(' · ');
        if (!what) return; out.push({ key, op, kind, e: eid, en: e ? e.n : v[7], a: v[0], ai: ai >= 0 ? ai : null, msg: `${what} — 물리에 반영 대기` }); return; }
      const v = now || was, CN = { '0n': '0개 이상', '1n': '1개 이상', '01': '0~1개', '1': '정확히 1개' };
      const what = op === 'add' ? '추가' : op === 'del' ? '삭제' : [was[2] !== now[2] ? `유형 ${KN[was[2]] || was[2]} → ${KN[now[2]] || now[2]}` : '', was[3] !== now[3] ? `부모 쪽 ${was[3] === 'may' ? '없어도 됨' : '반드시'} → ${now[3] === 'may' ? '없어도 됨' : '반드시'}(FK 필수)` : '', was[4] !== now[4] ? `자식 쪽 개수 ${CN[was[4]] || '—'} → ${CN[now[4]] || '—'}` : '', was[5] !== now[5] ? `부모 행 삭제 시 ${was[5]} → ${now[5]}` : '', was[6] !== now[6] ? '보장 UK 변경' : ''].filter(Boolean).join(' · ') || '관계 변경';
      out.push({ key, op, kind: 'R', e: v[1], en: (E.find(x => x.id === v[1]) || {}).n || v[8], a: null, ai: null, msg: `관계 ${v[7]} → ${v[8]} ${what} — 물리에 반영 대기` }); });
    return out; };
  // one physical entity: the last-reflected values for what the logical side changed (SIG_A fields · entity name), the current values for the rest (물리명 · 정의 · 위치 …)
  //   attributes come in the physical order; one deleted on the logical side stays (ghost: 물리에 남아 있음), one added on the logical side is not there yet. Each keeps its real index (_ri, -1 = ghost)
  window.physEntity = (e, pe) => { if (!pe) return e; const a = (pe.a || []).map(pa => { const ri = (e.a || []).findIndex(x => x.id && x.id === pa.id); if (ri < 0) return Object.assign({}, pa, { _ri: -1, ghost: 1 }); const cur = e.a[ri], o = Object.assign({}, cur, { _ri: ri }); SIG_A.forEach(k => { if (k in pa) o[k] = pa[k]; else delete o[k]; }); return o; });
    const o = Object.assign({}, e, { n: pe.n, p: pe.p, a, phys: 1 }); if ('uk' in pe) o.uk = pe.uk; else delete o.uk;   // N-04: UK도 마지막 반영본 값 — 미반영 UK는 작업본 DDL에 나오지 않는다
    return o; };
  window.physicalModel = model => { if (!model || !model.pm || !Array.isArray(model.pm.E)) return { E: (model && model.E) || [], R: (model && model.R) || [] };
    const E = liveItems(model.E).map(e => (e.a || []).some(a => a && isDel(a)) ? Object.assign({}, e, { a: liveItems(e.a) }) : e), rk = relId, pE = new Map(model.pm.E.map(e => [e.id, e])), pR = new Map((model.pm.R || []).map(r => [rk(r), r])), R0 = liveItems(model.R);
    const outE = E.filter(e => e.ref || pE.has(e.id)).map(e => e.ref ? e : physEntity(e, pE.get(e.id))).map(x => Object.assign({}, x, { a: x.a.map(a => { const c = Object.assign({}, a); delete c._ri; delete c.ghost; return c; }) }));
    model.pm.E.forEach(pe => { if (!E.some(e => e.id === pe.id)) outE.push(JSON.parse(JSON.stringify(pe))); });   // deleted on the logical side, still in the physical model until reflected
    const outR = R0.filter(r => pR.has(rk(r))).map(r => Object.assign({}, r, pR.get(rk(r)))); pR.forEach((r, k) => { if (!R0.some(x => rk(x) === k)) outR.push(JSON.parse(JSON.stringify(r))); });
    return { E: outE, R: outR }; };
  /* N-03: what the physical view must ALSO draw — entities · relations deleted on the logical side that are still in the physical model (물리 보기 = 작업본 DDL과 같은 집합).
     physGhosts(model) → { E: [pm entity], R: [pm relation] } */
  window.physGhosts = model => { if (!model || !model.pm || !Array.isArray(model.pm.E)) return { E: [], R: [] }; const ids = new Set(liveItems(model.E).map(e => e.id)), rs = new Set(liveItems(model.R).map(relId));
    return { E: model.pm.E.filter(pe => pe && !ids.has(pe.id)), R: (model.pm.R || []).filter(r => r && !rs.has(relId(r))) }; };
  window.physSnapshot = model => JSON.parse(JSON.stringify({ E: ((model && model.E) || []).filter(e => !e.ref && !e.fresh && !isDel(e)).map(e => Object.assign({}, e, { a: (e.a || []).filter(a => !isDel(a) && !(a.edit && !a.orig)).map(a => { let x = a; if (a.edit && a.orig) { try { x = Object.assign({}, a, JSON.parse(a.orig)); } catch (er) {} } const c = Object.assign({}, x); delete c.edit; delete c.orig; return c; }) })), R: liveItems((model && model.R) || []) }));
  /* ---- 클라이언트 복구 사본 (ERD 저장 규칙 3 · 설계 §13.1 · Q-S2 — 리뷰 1회차 2026-11-30) ----
     One copy per page load (같은 사용자 · 영역 · 버전에 탭이 여럿이어도 서로 덮지 않음):
     key   = 'dbm-recover:<user id>:<area>:v<ver>:<load id>'   (목업 localStorage — 구현은 IndexedDB)
     value = { v: 2, user, area, areaName, ver, baseRev, at (ms), n (편집 수), reason, base: { <item key>: json } (the server copy the edits started from), data: { E, R, M, V, moves, pm, pb } }
     items (recoveryItems): 'E:<id>' entity values (위치 · 속성 제외) · 'A:<entity>:<attr>' one attribute · 'P:<id>' position · 'R:<key>' relation · 'M:<id>' memo · 'V:<id>' view · 'MV' move log.
     A copy changes an item when data's value differs from base — only those are compared (with the latest server copy: 3자 비교) and only the chosen ones are applied;
     an applied item that the server then confirms is taken out of the copy (recoveryRebase), the rest stays. The copy is read only by the user who made it, in the session that is signed in now.
     recoverySave(area, ver, data, meta{ baseRev, n, reason, base }) → true · recoveryGet(key) → value | null · recoveryDel(key) → true | false · recoveryRebase(key, keys) → items left (0 = deleted)
     recoveryList() → [{ key, area, areaName, ver, baseRev, at, n, reason, state, stateLabel, expireReason }]
       state: 'ok' 적용 가능 · 'changed' 서버본 바뀜(비교 먼저) · 'locked' 결재 중 · 잠김(비교만) · 'expired' 만료 — expireReason 'confirmed'(그 버전 확정) | 'age'(30일 지남)
     recoveryPurge(area?) → expired copies removed (모델을 열 때 그 영역, 목록 화면은 전체) */
  const RECOVER_DAYS = 30, liveUser = () => (AUDIT_RUN ? meId : store.get('dbm-role', 'kim')), recPre = () => `dbm-recover:${(window.ME && ME.id) || 'kim'}:`;
  const LOAD_ID = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  window.recoveryKey = (area, ver) => `${recPre()}${area}:v${ver}:${LOAD_ID}`;
  window.recoveryItems = model => { const out = {}, J2 = o => JSON.stringify(o), m = model || {}, rk = relId, arr = x => (Array.isArray(x) ? x : []);
    arr(m.E).forEach(e => { if (!e || typeof e !== 'object' || e.fresh || isDel(e)) return; const c = Object.assign({}, e); ['a', 'x', 'y', 'px', 'py', 'edit', 'renaming'].forEach(k => delete c[k]); out['E:' + e.id] = J2(c); out['P:' + e.id] = J2({ x: e.x, y: e.y, px: e.px, py: e.py });
      arr(e.a).forEach(a => { if (!a || typeof a !== 'object' || isDel(a) || (a.edit && !a.orig)) return; let x = a; if (a.edit && a.orig) { try { x = Object.assign({}, a, JSON.parse(a.orig)); } catch (er) {} } const c = Object.assign({}, x); delete c.edit; delete c.orig; if (c.t != null) { c.t = typeStr(c); delete c.len; delete c.scale; } out['A:' + e.id + ':' + (c.id || c.p || c.n)] = J2(c); }); });
    arr(m.R).forEach(r => { if (r && typeof r === 'object' && !isDel(r)) out['R:' + rk(r)] = J2(r); }); arr(m.M).forEach(x => { if (x && typeof x === 'object' && !isDel(x)) out['M:' + x.id] = J2(x); }); arr(m.V).forEach(v => { if (v && typeof v === 'object' && !isDel(v)) out['V:' + v.id] = J2(v); }); out.MV = J2(arr(m.moves));
    // N-02: the physical model at the last [물리에 반영] is part of the copy too — a reflect whose save failed is compared and put back key by key
    if (m.pm && typeof m.pm === 'object' && Array.isArray(m.pm.E)) { try { const sg = syncSig(m.pm); Object.keys(sg).forEach(k => { out['S:' + k] = sg[k]; }); } catch (er) {} }
    return out; };
  window.docItems = window.recoveryItems;   // 02-contract §2: 항목 키 — 비교 · 선택 적용의 단위
  // ERD-11: the shape is checked all the way down — a broken copy is refused here, never a TypeError later
  const okRec = v => !!v && typeof v === 'object' && typeof v.area === 'string' && /^[\w-]+$/.test(v.area) && Number.isInteger(+v.ver) && +v.ver > 0 && Number.isFinite(+v.at) && v.data && typeof v.data === 'object' && Array.isArray(v.data.E) && Array.isArray(v.data.R) && (!v.base || (typeof v.base === 'object' && !Array.isArray(v.base)))
    && v.data.E.every(e => e && typeof e === 'object' && typeof e.id === 'string' && Array.isArray(e.a) && e.a.every(a => a && typeof a === 'object')) && v.data.R.every(r => r && typeof r === 'object') && ['M', 'V', 'moves'].every(k => v.data[k] == null || (Array.isArray(v.data[k]) && v.data[k].every(x => x && typeof x === 'object')));
  // a copy made before relations had ids (v2): the copy's relations get their ids, and the base's relation keys follow them
  const recNorm = v => { if (!v || +v.v >= 3) return v; ensureIds(v.data, v.area); if (v.base) { const nb = {}; Object.keys(v.base).forEach(k => { if (k.slice(0, 2) !== 'R:') { nb[k] = v.base[k]; return; } let r = null; try { r = JSON.parse(v.base[k]); } catch (e) {} if (!r || typeof r !== 'object') return; const tw = v.data.R.find(x => (r.g && x.g === r.g) || (x.f === r.f && x.t === r.t && (x.name || '') === (r.name || ''))); const id = (tw && tw.id) || `r_${r.f}_${r.t}_${hash36(r.name || r.k || '')}`; nb['R:' + id] = JSON.stringify(Object.assign({}, r, { id })); });
      // a v2 base has no ‘S:’ (물리 반영) keys — without them every reflected value would read as changed by the copy. The copy's own values stand in (v2 copies never tracked a reflect)
      if (!Object.keys(nb).some(k => k.slice(0, 2) === 'S:')) { let cur = {}; try { cur = recoveryItems(v.data); } catch (e) {} Object.keys(cur).forEach(k => { if (k.slice(0, 2) === 'S:') nb[k] = cur[k]; }); }
      v.base = nb; } v.v = 3; return v; };
  window.recoverySave = (area, ver, data, meta) => { if (window.__failRecover) return false; const m = meta || {};
    try { const key = recoveryKey(area, ver), v = { v: 3, user: (window.ME && ME.id) || '', area, areaName: ((getAllModels()[area] || {}).name) || area, ver, baseRev: +m.baseRev || 0, at: Date.now(), n: Math.max(1, +m.n || 1), reason: String(m.reason || ''), base: m.base || null, data: JSON.parse(JSON.stringify(data || {})) };
      localStorage.setItem(key, JSON.stringify(v)); return localStorage.getItem(key) !== null; } catch (e) { return false; } };
  // only the user who made it, and only while that user is the one signed in now (다른 탭에서 계정을 바꾸면 이 탭도 읽지 못함)
  window.recoveryGet = key => { if (!key || !String(key).startsWith(recPre()) || liveUser() !== ((window.ME && ME.id) || '')) return null; try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return okRec(v) && v.user === ME.id ? recNorm(v) : null; } catch (e) { return null; } };
  // ERD-11: the record itself must be this user's (a key that only looks like mine is not enough) — a broken record under my own key may be cleared
  window.recoveryDel = key => { if (!key || !String(key).startsWith(recPre()) || liveUser() !== ((window.ME && ME.id) || '')) return false; try { let v = null; try { v = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e2) { v = null; } if (v && typeof v === 'object' && v.user && v.user !== ME.id) return false; localStorage.removeItem(key); return localStorage.getItem(key) === null; } catch (e) { return false; } };
  // N-06: 마이페이지 › 복구 사본 [모델에서 열기] — the address names the copy that was picked (같은 영역 · 버전에 사본이 여럿이어도 고른 것이 열린다)
  window.recoveryUrl = x => `model.html?area=${encodeURIComponent(x.area)}&recover=1&rkey=${encodeURIComponent(x.key)}`;
  // the server confirmed these items: the copy no longer differs there — returns how many changed items are left (0 → the copy is removed)
  window.recoveryRebase = (key, keys) => { const v = recoveryGet(key); if (!v) return 0; const cur = recoveryItems(v.data), base = Object.assign({}, v.base || {}); (keys || []).forEach(k => { if (k in cur) base[k] = cur[k]; else delete base[k]; });
    const left = Object.keys(cur).concat(Object.keys(base)).filter((k, i, A) => A.indexOf(k) === i && cur[k] !== base[k]).length; if (!left) return recoveryDel(key) ? 0 : -1;   // ERD-10: -1 = nothing left to move but the copy could not be removed
    try { v.base = base; v.n = left; localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} return left; };
  const recState = v => { const m = getAllModels()[v.area]; if (!m) return ['expired', '만료 — 영역 없음', 'confirmed'];
    const docs = getDocs().filter(d => d.type === 'model' && d.area === v.area && d.ver === +v.ver);
    if (docs.some(d => d.step === 'done') || (m.base || 0) >= +v.ver) return ['expired', '만료 — 버전 확정', 'confirmed'];
    if (Date.now() - (+v.at || 0) > RECOVER_DAYS * 864e5) return ['expired', '만료 — 30일 지남', 'age'];
    const L = modelLock(v.area); if (docs.some(d => LIVE_STEPS.includes(d.step)) || m.ver !== +v.ver || L.state !== 'edit') return ['locked', '결재 중 · 잠김 — 비교만(새 버전에서 비교)', ''];
    const saved = getModelData(v.area, +v.ver); if (saved && (saved.rev || 0) !== (+v.baseRev || 0)) return ['changed', '서버본 바뀜 — 비교 먼저', ''];
    return ['ok', '적용 가능', '']; };
  window.recoveryState = v => recState(v);
  window.recoveryList = () => { const pre = recPre(), out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k || !k.startsWith(pre)) continue; const v = recoveryGet(k); if (!v) continue; const [state, stateLabel, expireReason] = recState(v);
      out.push({ key: k, area: v.area, areaName: ((getAllModels()[v.area] || {}).name) || v.areaName || v.area, ver: +v.ver, baseRev: +v.baseRev || 0, at: +v.at || 0, n: Math.max(0, parseInt(v.n, 10) || 0), reason: String(v.reason || ''), state, stateLabel, expireReason: expireReason || undefined }); } } catch (e) {}
    return out.sort((a, b) => b.at - a.at); };
  window.recoveryPurge = area => { let n = 0; recoveryList().forEach(x => { if (x.state === 'expired' && (!area || x.area === area) && recoveryDel(x.key)) n++; }); return n; };
  window.MODEL_CHECK_CODES = { attrGone: '표준 연결 끊김', entPhys: '테이블명 미정', entRule: '엔터티 이름 규칙', attrStd: '표준이 아닌 속성', attrRule: '속성 이름 규칙', xtype: '표준 외 타입',
    entDef: '엔터티 정의 없음', entDefShort: '엔터티 정의 부족', attrDef: '속성 설명 없음', attrDefShort: '속성 설명 부족', nameDup: '명칭 중복 · 같은 이름 다른 엔터티', syncPend: '물리에 반영 대기',
    dupEnt: '엔터티명 중복', dupTable: '테이블 물리명 중복', dupCol: '컬럼 물리명 중복', noPk: '식별자 없음', pkNn: 'PK 필수 꺼짐', fkMiss: '관계의 FK 누락', mn: 'M:N 미해소', fkType: 'FK 타입이 부모 키와 다름', fkSec: 'FK에 부모 키의 개인정보 직접 지정 없음',xDiff: '엑셀 논리명 · 설명 불일치', fkCand: '관계 없는 FK 후보 컬럼', phys: '물리 정보 · 미매핑 · 타입 미정', noRel: '관계 없는 엔터티' };
  window.modelCheck = (model, policy) => {
    // policy: nothing (today's rules) · { defEmpty, defShort, minLen } · or a whole policy object (its modelInput + its naming rules — the approval re-check passes getPolicy() / policyAt(ver))
    model = liveModel(model);   // 지운 항목은 검사하지 않는다 (02-contract §3)
    const whole = policy && policy.fields ? policy : null, ir = mirNorm(whole ? whole.modelInput : policy, getModelInputRules()), pol = whole || (policy && policy.pol) || getPolicy(), RB = ps => ps.find(p => p.lvl === 'block');
    const E = (model && model.E) || [], R = (model && model.R) || [], items = [];
    const add = (grp, code, lvl, e, a, msg, extra) => items.push(Object.assign({ grp, code, lvl, e: e.id, en: e.n, a: a ? a.n : null, ai: a ? e.a.indexOf(a) : null, msg }, extra || {}));
    const eq = (x, y) => String(x == null ? '' : x).trim().toLowerCase() === String(y == null ? '' : y).trim().toLowerCase();
    const defOf = (o, name) => { const v = descJudge(name, o.desc, ir); return v === 'ok' ? '' : v; };   // R2-09: the shared judgement
    const nameCnt = new Map(); E.forEach(e => { const seen = new Set(); (e.a || []).forEach(a => { if (a.edit || a.fk || seen.has(a.n)) return; seen.add(a.n); nameCnt.set(a.n, (nameCnt.get(a.n) || 0) + 1); }); });
    const linked = new Set(); R.forEach(r => { linked.add(r.f); linked.add(r.t); });
    E.forEach(e => { if (e.ref || e.fresh) return;
      if (e.p === '—') add('std', 'entPhys', 'block', e, null, e.st ? '엔터티 용어 신청 중' : '엔터티 용어 미정');
      else { const rp = RB(entRuleProblems(e, pol)); if (rp) add('std', 'entRule', 'block', e, null, rp.msg); }
      const ed = defOf(e, e.n);
      if (ed === 'empty') add('name', 'entDef', ir.defEmpty, e, null, '정의가 비어 있음');
      else if (ed && ir.defShort !== 'off') add('name', 'entDefShort', ir.defShort, e, null, ed === 'same' ? '정의가 이름과 같음' : `정의가 ${ir.minLen}자 미만`);
      if (!(e.a || []).some(a => a.pk && !a.edit)) add('struct', 'noPk', 'block', e, null, 'PK 지정 필요');
      if (e.xDiff && ((e.xDiff.n || []).length || (e.xDiff.d || []).length)) add('name', 'xDiff', 'warn', e, null, [(e.xDiff.n || []).length ? `엔터티명 ${e.xDiff.n.join(' / ')}` : '', (e.xDiff.d || []).length ? `설명 ${e.xDiff.d.length}가지` : ''].filter(Boolean).join(' · ') + ' — 엑셀 행마다 달랐음');
      if (!linked.has(e.id)) add('struct', 'noRel', 'warn', e, null, '다른 엔터티와 관계 없음');
      (e.a || []).forEach(a => { if (a.edit) return;
        // 흐름 리뷰2 U-04 · R-05: the same 비대상 rule stdJudge uses (stdNaMatch — *_TMP · FILLER* · REG_DT …) — a matching 미준수 attribute is 비대상 here too, so ③ of the band, 표준 맞추기 and this check agree
        const naR = (a.s === 'comb' || a.s === 'unreg') && window.stdNaMatch ? stdNaMatch(a) : null;
        if ((a.s === 'comb' || a.s === 'unreg') && !naR) add('std', 'attrStd', 'block', e, a, a.s === 'comb' ? '조합 가능 — 용어 신청' : a.cand ? `단어 ‘${a.candWord || (/수령자/.test(a.n) ? '수령자' : a.n)}’ 승인 대기` : '미등록 단어');
        else if (a.s === 'ok' || a.s === 'req') { if (a.s === 'ok' && goneTerms().has(a.n)) add('std', 'attrGone', 'block', e, a, `표준 연결 끊김 — 사전에서 삭제된 용어 ‘${a.n}’ · 다른 용어로 다시 연결하거나 예외로`);   // FB-4 · F4-N01: 별도 코드, 검수 기준은 계속 검사
          const rp = RB(attrRuleProblems(a, pol)); if (rp) add('std', 'attrRule', 'block', e, a, rp.msg); }
        if (a.xt) add('std', 'xtype', 'warn', e, a, `${a.xt} · ${typeStr(a)} — 위반 아님 · 검수 보고서에서 따로 셈`);
        const ad = defOf(a, a.n);
        if (ad === 'empty') add('name', 'attrDef', ir.defEmpty, e, a, '설명이 비어 있음');
        else if (ad && ir.defShort !== 'off') add('name', 'attrDefShort', ir.defShort, e, a, ad === 'same' ? '설명이 이름과 같음' : `설명이 ${ir.minLen}자 미만`);
        if (!a.fk && nameCnt.get(a.n) > 1) add('name', 'nameDup', 'warn', e, a, 'FK가 아닌데 이름이 같음');
        if (a.s !== 'na' && !naR) { const um = a.p === '—', tn = typeParts(a).t === '—' || !typeParts(a).t; if (um || tn) add('struct', 'phys', 'warn', e, a, [um ? '미매핑(물리명 없음)' : '', tn ? '타입 미정' : ''].filter(Boolean).join(' · ')); }
        if (a.pk && !a.nn) add('struct', 'pkNn', 'block', e, a, 'PK인데 필수(NOT NULL)가 꺼져 있음');   // R2-08
        if (a.xDiff && ((a.xDiff.n || []).length || (a.xDiff.d || []).length)) add('name', 'xDiff', 'warn', e, a, [(a.xDiff.n || []).length ? `논리명 ${a.xDiff.n.join(' / ')}` : '', (a.xDiff.d || []).length ? `설명 ${a.xDiff.d.length}가지` : ''].filter(Boolean).join(' · ') + ' — 엑셀 행마다 달랐음');
        if (a.fkCand && !a.fk) add('struct', 'fkCand', 'warn', e, a, `참조 ${a.fkCand.table || '?'}.${a.fkCand.col || '?'} — 관계가 없어 FK가 아님`); }); });
    // R2-08: a relation that exists but has no working FK (fkOf, the same judgement as the relation panel · DDL) blocks — 테이블명 없음 · 부모 식별자 없음은 위 항목(테이블명 미정 · 식별자 없음)이 이미 센다
    R.forEach((r, i) => { if (r.k === 'mn') return; const p = E.find(x => x.id === r.f), c = E.find(x => x.id === r.t); if (!p || !c || c.ref) return; const f = fkOf(r, E);
      if (f.st === 'miss' && p.p !== '—' && c.p !== '—' && p.a.some(a => a.pk && !a.edit)) add('struct', 'fkMiss', 'block', c, null, `${p.n} → ${c.n}${r.name ? ` (${r.name})` : ''} — ${f.why}`, { rel: i }); });
    R.forEach((r, i) => { if (r.k === 'mn') return; const p = E.find(x => x.id === r.f), c = E.find(x => x.id === r.t); if (!p || !c || c.ref) return; const f = fkOf(r, E); if (f.st !== 'ok') return;   // A-5 ② · 흐름 리뷰 F-03: the very pairs fkOf makes (the relation panel · DDL), nothing guessed by name
      f.ca.forEach((x, j) => { const k = f.pa[j], tk = k && typeStr(k); if (x && tk && tk !== '—' && typeStr(x) !== tk) add('struct', 'fkType', 'warn', c, x, `${typeStr(x) || '타입 없음'} — 부모 키 ${josaAlt(`${p.n}.${k.n}`, '은/는')} ${tk}`, { rel: i, pk: k.p, pki: p.a.indexOf(k) }); }); });   // 흐름 리뷰2 F-03: the column objects fkOf paired (ca · pa), not a second look-up by physical name
    /* F-1197 (T-P6-501, 35-mockup-corrections-p6 §2): FK는 부모 키의 개인정보 직접 지정(secSrc ‘직접 지정’)을 물려받지 않는다(조정자 결정 — 직접 지정은 컬럼마다 사유 · 법정 근거와 DA 확인을 받는다).
       대신 같은 값을 담는 자식 FK에 직접 지정이 없으면 경고로 알린다 — 막지 않음. 짝은 fkType과 같은 fkOf(ca · pa) */
    R.forEach((r, i) => { if (r.k === 'mn') return; const p = E.find(x => x.id === r.f), c = E.find(x => x.id === r.t); if (!p || !c || c.ref) return; const f = fkOf(r, E); if (f.st !== 'ok') return;
      f.ca.forEach((x, j) => { const k = f.pa[j]; if (x && k && k.secSrc === '직접 지정' && k.sec && k.sec !== '없음' && x.secSrc !== '직접 지정') add('struct', 'fkSec', 'warn', c, x, `개인정보 직접 지정 없음 — 부모 키 ${josaAlt(`${p.n}.${k.n}`, '은/는')} 직접 지정(${k.sec}) · 보안 탭에서 확인`, { rel: i, pk: k.p, pki: p.a.indexOf(k) }); }); });
    R.forEach((r, i) => { if (r.k !== 'mn') return; const p = E.find(x => x.id === r.f), c = E.find(x => x.id === r.t); if (p && c) add('struct', 'mn', 'warn', p, null, `${p.n} ↔ ${c.n} — 교차 엔터티 필요`, { rel: i }); });
    modelInvariants({ E }).forEach(v => items.push({ grp: 'struct', code: v.code, lvl: 'block', e: v.e, en: v.en, a: v.a, ai: v.ai, msg: v.msg }));   // 설계 §13.1 불변식 — 게이트 B(DDL)도 같은 함수
    // 저장 규칙 2 · 4 (2026-11-27, Q-S1): 논리 · 물리 동기화 — logical changes not yet reflected to the physical model block the submission (DDL would be wrong); saving is never blocked
    syncDiff(model).forEach(d => items.push({ grp: 'sync', code: 'syncPend', lvl: model && model.editing ? 'warn' : 'block', e: d.e, en: d.en, a: d.a, ai: d.ai, msg: d.msg, sync: d.key }));
    const block = items.filter(x => x.lvl === 'block').length;
    return { items, block, warn: items.length - block, ok: block === 0, rules: ir };
  };
  /* baselines: every editable download is recorded (range, item ids, versions) — round-trip judgement uses this, not the file alone */
  window.recordBaseline = (scope, ids) => { const all = J('dbm-baselines', []); const t = new Date(); const id = `BL-${today().replace(/-/g, '')}-${String(t.getHours()).padStart(2, '0')}${String(t.getMinutes()).padStart(2, '0')}`; all.unshift({ id, at: now(), by: ME.id, scope, n: ids.length, ids }); S('dbm-baselines', all.slice(0, 20)); return id; };
  window.latestBaseline = () => (J('dbm-baselines', [])).find(b => b.by === ME.id) || { id: 'BL-20261116-0905', at: '11/16 09:05', by: 'kim', scope: '용어 · 필터: 요구사항', n: 13 };
  /* ==== 반복 작업 흐름 공용 (가져오기 → 지우기 → 고치기 → 원복) — 계약: docs/ux/review/work-cycle/02-contract.md (2026-11-30) ====
     원칙(01-plan §2): 작업 중에는 막지 않는다 · 모든 되돌리기는 앞으로 가는 변경(문서 통째 교체 금지) · 남의 편집은 기본으로 지킨다 · 안정 id는 끝까지 이어진다. */
  // ---- §3 지운 항목 = 제자리 지움 표시: 항목에 del: { at, by, grp, i, label?, imp?, pl?, unfk? } — 화면 · 검사 · 물리 · 제출 사본 · 해시는 liveModel로 걸러 본다
  window.liveItems = list => (Array.isArray(list) ? list : []).filter(x => x && !isDel(x));
  window.liveModel = doc => { if (!doc || typeof doc !== 'object' || !Array.isArray(doc.E)) return doc;
    const has = doc.E.some(e => e && (isDel(e) || (Array.isArray(e.a) && e.a.some(a => a && isDel(a))))) || (doc.R || []).some(r => r && isDel(r)) || (doc.M || []).some(m => m && isDel(m)) || (doc.V || []).some(v => v && isDel(v)); if (!has) return doc;
    return Object.assign({}, doc, { E: liveItems(doc.E).map(e => Array.isArray(e.a) && e.a.some(a => a && isDel(a)) ? Object.assign({}, e, { a: liveItems(e.a) }) : e), R: liveItems(doc.R), M: liveItems(doc.M || []) }, Array.isArray(doc.V) ? { V: liveItems(doc.V) } : {}); };   // WR-10: 지운 보기도 제자리 지움 — 화면 · 트리 · 해시에서 뺀다
  const uName = id => ((USERS[id] || {}).name) || (id === 'hong' ? '홍설계' : id) || '';   // 홍설계 = 목업의 공동 편집 시연 상대(USERS에 없음)
  const delList = doc => { const out = [], d = doc || {}, nm = id => ((d.E || []).find(e => e && e.id === id) || {}).n || id;
    (d.E || []).forEach(e => { if (!e) return; if (isDel(e)) out.push({ key: 'E:' + e.id, kind: 'E', id: e.id, e: e.id, name: e.n, del: e.del, v: e });
      (e.a || []).forEach(a => { if (a && isDel(a)) out.push({ key: `A:${e.id}:${a.id}`, kind: 'A', id: a.id, e: e.id, name: `${e.n}.${a.n}`, del: a.del, v: a }); }); });
    (d.R || []).forEach(r => { if (r && isDel(r)) out.push({ key: 'R:' + relId(r), kind: 'R', id: relId(r), e: r.t, name: `${nm(r.f)} → ${nm(r.t)}${r.name ? ` (${r.name})` : ''}`, del: r.del, v: r }); });
    (d.M || []).forEach(m => { if (m && isDel(m)) out.push({ key: 'M:' + m.id, kind: 'M', id: m.id, e: null, name: String(m.text || '메모').slice(0, 30), del: m.del, v: m }); });
    (d.V || []).forEach(v => { if (v && isDel(v)) out.push({ key: 'V:' + v.id, kind: 'V', id: v.id, e: null, name: String(v.n || v.id), del: v.del, v }); });
    return out; };
  window.delItems = delList;
  /* delGroups(doc) → [{ grp, at, by, byName, label, imp, n: { E, A, R, M, V }, items: [{ key, kind, id, e, name }] }] 최근 순 — 함께 지운 것은 한 묶음 */
  window.delGroups = doc => { const g = new Map();
    delList(doc).forEach(x => { const k = x.del.grp || x.key; if (!g.has(k)) g.set(k, { grp: k, at: 0, by: '', label: '', imp: '', n: { E: 0, A: 0, R: 0, M: 0, V: 0 }, items: [] }); const o = g.get(k);
      o.items.push({ key: x.key, kind: x.kind, id: x.id, e: x.e, name: x.name }); o.n[x.kind]++; if ((+x.del.at || 0) >= o.at) { o.at = +x.del.at || 0; o.by = x.del.by || ''; } if (x.del.label && (!o.label || x.kind === 'E')) o.label = x.del.label; if (x.del.imp) o.imp = x.del.imp; });
    return [...g.values()].map(o => Object.assign(o, { byName: uName(o.by), label: o.label || (o.n.E ? `엔터티 삭제 · ${o.items.find(i => i.kind === 'E').name}${o.n.E > 1 ? ` 외 ${o.n.E - 1}` : ''}` : o.n.R ? `관계 삭제 · ${o.items.find(i => i.kind === 'R').name}` : o.n.A ? `속성 삭제 · ${o.items.find(i => i.kind === 'A').name}${o.n.A > 1 ? ` 외 ${o.n.A - 1}` : ''}` : o.n.V ? `보기 삭제 · ${o.items.find(i => i.kind === 'V').name}` : '메모 삭제') })).sort((a, b) => b.at - a.at); };
  /* modelTrash(doc, { ents, rels, attrs: [{ e, a }], memos, views }, { by, grp, label, fk: 'keep' | 'del', imp }) → { grp, n } — 문서를 그 자리에서 고친다.
     엔터티: 닿은 관계 · 보기 배치가 같은 grp. 자식의 FK 속성(relFkCols — FK 묶음 기준, 역할명 FK 포함)은 기본 ‘일반 속성으로 남김’(W-9, del.unfk에 적어 되살릴 때 FK로 돌림) · fk: 'del'이면 같은 grp로 지움.
     views: 보기도 제자리 지움(WR-10 — 엔터티 · 관계는 그대로, ‘전체’ 보기는 지우지 않는다) */
  window.modelTrash = (doc, pick, opt) => { const o = opt || {}, p = pick || {}, grp = o.grp || newId('g'), at = Date.now(), by = o.by || (window.ME && ME.id) || '', n = { E: 0, A: 0, R: 0, M: 0, V: 0 };
    const mark = (x, i, extra) => { x.del = Object.assign({ at, by, grp, i }, typeof x.del === 'string' ? { rule: x.del } : {}, o.label ? { label: o.label } : {}, o.imp ? { imp: o.imp } : {}, extra || {}); };   // a relation's ON DELETE rule (r.del 문자열) is kept in del.rule
    const E = doc.E || (doc.E = []), R = doc.R || (doc.R = []), M = doc.M || (doc.M = []), V = doc.V || [], liveE = id => E.find(x => x && x.id === id && !isDel(x));
    const cutFk = (r, c, pkP, list) => { if (!c || c.ref) return; relFkCols(r, c, pkP).forEach(a => { const k = c.a.indexOf(a);
      if (o.fk === 'del') { mark(a, k); n.A++; } else { list.push({ e: c.id, a: a.id, fkg: a.fkg || '', fkp: a.fkp || '' }); delete a.fk; delete a.fkg; delete a.fkp; delete a.fkAuto; } }); if (r.uk && Array.isArray(c.uk)) c.uk = c.uk.filter(u => u !== r.uk); };
    (p.ents || []).forEach(id => { const i = E.findIndex(e => e && e.id === id && !isDel(e)); if (i < 0) return; const e = E[i], unfk = [], pl = [], pkP = new Set((e.a || []).filter(a => a && !isDel(a) && a.pk).map(a => a.p));
      R.forEach((r, j) => { if (!r || isDel(r) || (r.f !== id && r.t !== id)) return; if (r.f === id && r.t !== id) cutFk(r, liveE(r.t), pkP, unfk); mark(r, j); n.R++; });
      V.forEach(v => { if (!v) return; const inV = (v.ents || []).includes(id), ps = v.pos && v.pos[id]; if (inV || ps) pl.push({ v: v.id, in: inV ? 1 : 0, pos: ps || null }); if (v.ents) v.ents = v.ents.filter(x => x !== id); if (v.pos) delete v.pos[id]; });
      mark(e, i, { pl, unfk }); n.E++; });
    (p.attrs || []).forEach(t => { const e = liveE(t.e); if (!e) return; const k = (e.a || []).findIndex(a => a && a.id === t.a && !isDel(a)); if (k < 0) return; mark(e.a[k], k); n.A++; });
    (p.rels || []).forEach(id => { const j = R.findIndex(r => r && !isDel(r) && relId(r) === id); if (j < 0) return; const r = R[j], unfk = [], pe = liveE(r.f); cutFk(r, liveE(r.t), pe ? new Set((pe.a || []).filter(a => a && !isDel(a) && a.pk).map(a => a.p)) : null, unfk); mark(r, j, { unfk }); n.R++; });
    (p.memos || []).forEach(id => { const j = M.findIndex(m => m && !isDel(m) && m.id === id); if (j < 0) return; mark(M[j], j); n.M++; });
    (p.views || []).forEach(id => { if (id === 'all') return; const j = V.findIndex(v => v && !isDel(v) && v.id === id); if (j < 0) return; mark(V[j], j); n.V++; });
    return { grp, n }; };
  const selDel = (doc, sel) => { const L = delList(doc); return Array.isArray(sel) ? L.filter(x => sel.includes(x.key)) : L.filter(x => (x.del.grp || x.key) === sel); };
  const placeAt = (arr, it, i) => { const k = arr.indexOf(it); if (k < 0 || i == null) return; arr.splice(k, 1); let live = 0, pos = arr.length; for (let j = 0; j < arr.length; j++) { if (arr[j] && isDel(arr[j])) continue; if (live === i) { pos = j; break; } live++; } arr.splice(pos, 0, it); };
  /* modelRestore(doc, grp | [키], { rejudge, imp }) → { done, skip: [{ key, name, why }], ents, rejudged } — 같은 id로 되살린다(이름이 겹쳐도 막지 않음 — 모델 검증이 알려 준다).
     엔터티를 키로 하나만 되살려도 같은 grp에서 함께 지워진 관계(양 끝이 살아 있으면) · 그 관계의 자식 FK 속성이 따라 돌아온다. imp = 되살린 엔터티 · 관계에 달 새 가져오기 묶음 id */
  window.modelRestore = (doc, sel, opt) => { const o = opt || {}, ORD = ['E', 'A', 'R', 'M', 'V'], L = selDel(doc, sel).sort((a, b) => ORD.indexOf(a.kind) - ORD.indexOf(b.kind)), done = [], skip = [], ents = [];
    const E = doc.E || [], R = doc.R || [], M = doc.M || [], V = doc.V || [], liveE = id => E.find(e => e && e.id === id && !isDel(e));
    const refk = list => (list || []).forEach(u => { const c = liveE(u.e), a = c && (c.a || []).find(x => x && x.id === u.a && !isDel(x)); if (a && !a.fk) { a.fk = 1; if (u.fkg) a.fkg = u.fkg; if (u.fkp) a.fkp = u.fkp; } });
    const later = [];   // FK marks (del.unfk) go back after everything is alive again — a child that comes back in the same call is not there yet when its parent is restored
    L.forEach(x => { const v = x.v, d = v.del || {}, no = why => { skip.push({ key: x.key, name: x.name, why }); };
      if (x.kind === 'E') { if (E.some(e => e && e !== v && !isDel(e) && e.id === v.id)) return no('같은 id의 엔터티가 이미 있습니다(다시 가져왔거나 되살림)');
        unDel(v); (d.pl || []).forEach(p => { const w = V.find(y => y && y.id === p.v); if (!w) return; if (p.in) { w.ents = w.ents || []; if (!w.ents.includes(v.id)) w.ents.push(v.id); } if (p.pos) { w.pos = w.pos || {}; w.pos[v.id] = p.pos; } });
        placeAt(E, v, d.i); later.push(d.unfk); ents.push(v.id); done.push(x.key); return; }
      if (x.kind === 'A') { const e = liveE(x.e); if (!e) return no('엔터티가 지워져 있습니다 — 엔터티를 먼저 되살리세요'); if ((e.a || []).some(a => a && a !== v && !isDel(a) && a.id === v.id)) return no('같은 id의 속성이 이미 있습니다');
        unDel(v); placeAt(e.a, v, d.i); done.push(x.key); return; }
      if (x.kind === 'R') { if (!liveE(v.f) || !liveE(v.t)) return no('관계의 한쪽 엔터티가 없습니다 — 엔터티를 먼저 되살리세요'); if (R.some(r => r && r !== v && !isDel(r) && relId(r) === relId(v))) return no('같은 id의 관계가 이미 있습니다');
        unDel(v); later.push(d.unfk); if (v.uk) { const c = liveE(v.t); if (c) { c.uk = c.uk || []; if (!c.uk.includes(v.uk)) c.uk.push(v.uk); } } done.push(x.key); return; }
      if (x.kind === 'V') { if (V.some(w => w && w !== v && !isDel(w) && w.id === v.id)) return no('같은 id의 보기가 이미 있습니다'); unDel(v); if (v.ents) v.ents = v.ents.filter(id => !!liveE(id)); placeAt(V, v, d.i); done.push(x.key); return; }   // WR-10: 보기도 같은 id로 — 그사이 지워진 엔터티의 배치는 뺀다
      if (M.some(m => m && m !== v && !isDel(m) && m.id === v.id)) return no('같은 id의 메모가 이미 있습니다'); unDel(v); done.push(x.key); });
    // an entity brought back alone (by key — 다시 가져와 되살리기) takes the relations that went with it in the same grp, when both ends are alive again, and the child FK columns that were deleted for them:
    //   its children's FK marks come back (del.unfk) — without the relation there would be FK columns with no relation
    if (ents.length) { const grps = new Set(L.filter(x => x.kind === 'E' && done.includes(x.key)).map(x => (x.del || {}).grp).filter(Boolean)), back = new Set(ents), gs = new Set();
      R.forEach(r => { if (!r || !isDel(r) || !grps.has(r.del.grp) || !(back.has(r.f) || back.has(r.t)) || !liveE(r.f) || !liveE(r.t)) return; if (R.some(y => y && y !== r && !isDel(y) && relId(y) === relId(r))) return;
        const d = r.del; unDel(r); refk(d.unfk); if (r.uk) { const c = liveE(r.t); if (c) { c.uk = c.uk || []; if (!c.uk.includes(r.uk)) c.uk.push(r.uk); } } if (r.g) gs.add(r.g); if (o.imp) r.imp = o.imp; done.push('R:' + relId(r)); });
      E.forEach(e => { if (!e || isDel(e)) return; (e.a || []).slice().forEach(a => { if (!a || !isDel(a) || !grps.has(a.del.grp) || !a.fkg || !gs.has(a.fkg)) return; if (e.a.some(y => y && y !== a && !isDel(y) && y.id === a.id)) return; const d = a.del; unDel(a); placeAt(e.a, a, d.i); done.push(`A:${e.id}:${a.id}`); }); }); }
    later.forEach(refk);
    if (o.imp) ents.forEach(id => { const e = liveE(id); if (e) e.imp = o.imp; });   // 다시 가져오기가 되살린 엔터티는 새 묶음의 것이 된다(예전 묶음을 취소해도 지워지지 않는다)
    return { done, skip, ents, rejudged: (opt && opt.rejudge === false) || !ents.length ? 0 : stdRejudge(doc, ents, o.area) }; };
  /* modelPurge(doc, grp | [키]) → 지운 개수 — 완전히 지우기(되돌릴 수 없음: 화면이 확인 창을 띄운다) */
  window.modelPurge = (doc, sel) => { let n = 0; selDel(doc, sel).forEach(x => { const arr = x.kind === 'E' ? doc.E : x.kind === 'A' ? ((doc.E || []).find(y => y && y.id === x.e) || {}).a : x.kind === 'R' ? doc.R : x.kind === 'V' ? doc.V : doc.M, i = arr ? arr.indexOf(x.v) : -1; if (i >= 0) { arr.splice(i, 1); n++; } }); return n; };
  /* Q-D4: 되살린 엔터티의 표준 상태는 지금 사전 기준으로 다시 — 끝난 용어 신청 · 그사이 사용 중지된 용어 · 승인된 후보 단어. stdRejudge(doc, entIds?, area) → 바뀐 항목 수 */
  window.stdRejudge = (doc, entIds, area) => { if (!doc || !Array.isArray(doc.E)) return 0; let n = 0; const byName = new Map(); getDict().forEach(x => { if (x.k === 'term' && !byName.has(x.name)) byName.set(x.name, x); });
    doc.E.forEach(e => { if (!e || isDel(e) || e.ref || (entIds && !entIds.includes(e.id))) return;
      if (e.reqDoc && entReqSettle(e, area)) n++;   /* TP3019-R1-01 · R3-01(area = 이 사본의 업무 영역 — 신청 항목의 ent와 맞춘다): 승인 = 용어 id 저장 뒤 신청 표시 정리(모델 열기와 같은 함수) */
      (e.a || []).forEach(a => { if (!a || isDel(a) || a.edit) return;
        if (a.s === 'req' && a.reqDoc) { const L = linkState(a.reqDoc, a.n); if (L.d && L.s === 'done') { a.s = 'ok'; delete a.reqDoc; n++; } else if (L.d && L.s === 'ended') { a.s = 'comb'; a.reqNote = `${L.d.id} ${L.rej ? '항목 반려 · ' + L.rej : STEP_NAME[L.d.step]}`; delete a.reqDoc; n++; } return; }
        const t = byName.get(a.n);
        if (a.s === 'ok' && t && !(t.st === '사용' && t.ver > 0)) { a.s = 'comb'; a.reqNote = `되살린 뒤 다시 판정 — 사전의 ‘${a.n}’은(는) 지금 ${t.st || '사용 안 함'}`; n++; return; }
        if (a.s === 'unreg' && a.cand) { let dc = null; try { dc = decompose(a.n); } catch (er) {} if (dc && dc.ok) { a.s = 'comb'; delete a.cand; n++; } } }); });
    return n; };
  // ---- §2 항목 단위 쓰기 · 개수 비교
  const pmSetKey = (doc, k, src) => { if (!doc || !doc.pm || !Array.isArray(doc.pm.E) || !src || !Array.isArray(src.E)) return false; const PM = doc.pm, parts = k.split(':'), kind = k[0], eid = parts[1]; PM.R = PM.R || [];
    if (kind === 'E') { const se = src.E.find(x => x.id === eid), i = PM.E.findIndex(x => x.id === eid); if (!se) { if (i < 0) return false; PM.E.splice(i, 1); return true; } const c = clone(se); if (i < 0) PM.E.push(Object.assign(c, { a: [] })); else PM.E[i] = Object.assign(c, { a: PM.E[i].a }); return true; }   // WR-12: 테이블 키는 테이블 값만 — 컬럼은 고른 ‘S:A:’ 키로 따로 들어온다
    if (kind === 'A') { const pe = PM.E.find(x => x.id === eid), se = src.E.find(x => x.id === eid); if (!pe) return false; const aid = parts.slice(2).join(':'), hit = x => (x.id || x.p || x.n) === aid, sa = se && (se.a || []).find(hit), j = pe.a.findIndex(hit);
      if (!sa) { if (j < 0) return false; pe.a.splice(j, 1); return true; } if (j >= 0) pe.a[j] = clone(sa); else pe.a.splice(Math.min(se.a.indexOf(sa), pe.a.length), 0, clone(sa)); return true; }
    if (kind === 'R') { const key = k.slice(2), sr = (src.R || []).find(x => relId(x) === key), j = PM.R.findIndex(x => relId(x) === key); if (!sr) { if (j < 0) return false; PM.R.splice(j, 1); return true; } if (j >= 0) PM.R[j] = clone(sr); else PM.R.push(clone(sr)); return true; }
    return false; };
  window.pmSetKey = pmSetKey;
  /* docSetItem(doc, key, json | null, { cp, pm }) → true(반영) | false(대상이 없어 반영 못 함 — 지워진 엔터티의 배치 · 속성, 끝이 없는 관계). null = 그 항목을 뺀다.
     cp: 엔터티를 새로 넣을 때 속성까지 가져올 원본 문서 · pm: 'S:' 키(물리 반영 값)를 가져올 원본 pm */
  window.docSetItem = (doc, key, val, opt) => { const kind = key === 'MV' ? 'MV' : key[0], parts = key.split(':'), id = parts[1], o = opt || {}; let v = null; if (val != null) { try { v = typeof val === 'string' ? JSON.parse(val) : clone(val); } catch (e) { return false; } }
    const E = doc.E || (doc.E = []), R = doc.R || (doc.R = []), live = x => x && !isDel(x);
    if (kind === 'MV') { doc.moves = v || []; return true; }
    if (kind === 'S') return pmSetKey(doc, key.slice(2), o.pm);
    if (kind === 'E') { const i = E.findIndex(e => live(e) && e.id === id);
      if (!v) { if (i < 0) return false; E.splice(i, 1); for (let j = R.length - 1; j >= 0; j--) if (live(R[j]) && (R[j].f === id || R[j].t === id)) R.splice(j, 1); (doc.V || []).forEach(w => { if (w.ents) w.ents = w.ents.filter(x => x !== id); if (w.pos) delete w.pos[id]; }); return true; }
      if (i >= 0) { const c = E[i]; E[i] = Object.assign({}, v, { a: c.a, x: c.x, y: c.y, px: c.px, py: c.py }); return true; }
      // WR-03: 같은 id가 지운 항목에 있으면 그 레코드를 그대로 되살린다(id · 지울 때의 속성 값 · 같은 묶음의 관계 — modelRestore). 지움 레코드를 버리고 예전 값으로 갈아 끼우지 않는다.
      //   주어진 값은 엔터티 값(이름 · 물리명 …)에만 쓰고(twin: 'keep'이면 그것도 지울 때 값 그대로), 속성은 항목 키(A:…)로 따로 고른다
      const tw = E.find(e => e && isDel(e) && e.id === id);
      if (tw) { const rr = modelRestore(doc, ['E:' + id], { rejudge: false }); if (!rr.done.includes('E:' + id)) return false;
        if (o.twin !== 'keep') { const keep = { a: tw.a, x: tw.x, y: tw.y, px: tw.px, py: tw.py }; if (tw.imp) keep.imp = tw.imp; Object.keys(tw).forEach(k => { delete tw[k]; }); Object.assign(tw, v, keep); } return true; }
      const src = o.cp && (o.cp.E || []).find(e => live(e) && e.id === id), c = src ? clone(src) : null; if (c) c.a = liveItems(c.a);
      E.push(c || Object.assign({ x: 60, y: 60, px: 60, py: 60 }, v, { a: [] })); return true; }
    if (kind === 'P') { const e = E.find(x => live(x) && x.id === id); if (!e || !v) return false; Object.assign(e, { x: v.x, y: v.y, px: v.px, py: v.py }); return true; }
    if (kind === 'A') { const e = E.find(x => live(x) && x.id === id); if (!e) return false; const aid = parts.slice(2).join(':'), j = e.a.findIndex(a => live(a) && (a.id || a.p || a.n) === aid);
      if (!v) { if (j < 0) return false; e.a.splice(j, 1); return true; } if (j >= 0) e.a[j] = v; else { const tw = e.a.find(a => a && isDel(a) && a.id === aid);   // 같은 id가 지운 항목에 있으면 그 레코드를 제자리에서 되살린다(WR2-03과 같은 규칙) — twin: 'keep'이면 지울 때 값 그대로
        if (tw) { const d = tw.del; unDel(tw); placeAt(e.a, tw, d.i); if (o.twin !== 'keep') { Object.keys(tw).forEach(k => { delete tw[k]; }); Object.assign(tw, v); } } else e.a.push(v); } return true; }
    if (kind === 'R') { const k2 = key.slice(2), j = R.findIndex(r => live(r) && relId(r) === k2); if (!v) { if (j < 0) return false; R.splice(j, 1); return true; }
      if (!E.some(e => live(e) && e.id === v.f) || !E.some(e => live(e) && e.id === v.t)) return false; if (j >= 0) R[j] = v; else { const tw = R.find(r => r && isDel(r) && relId(r) === k2);   // WR2-01: 지운 항목의 같은 id 관계는 그 레코드(지울 때의 규칙 · FK 표시)로 되살린다 — 과거 값으로 갈아 끼우지 않는다
        if (tw) { const rr = modelRestore(doc, [key], { rejudge: false }); if (!rr.done.includes(key)) return false; if (o.twin !== 'keep') { Object.keys(tw).forEach(k => { delete tw[k]; }); Object.assign(tw, v); } } else R.push(v); } return true; }
    if (kind === 'M' || kind === 'V') { const L = kind === 'M' ? (doc.M || (doc.M = [])) : (doc.V || (doc.V = [])), k2 = key.slice(2), j = L.findIndex(y => live(y) && y.id === k2); if (!v) { if (j < 0) return false; L.splice(j, 1); return true; }
      if (j >= 0) { L[j] = v; return true; } const tw = L.find(y => y && isDel(y) && y.id === k2);   // WR2-03: 같은 id의 지운 보기 · 메모는 제자리에서 되살린다(같은 id가 둘이 되지 않게)
      if (tw) { const rr = modelRestore(doc, [key], { rejudge: false }); if (!rr.done.includes(key)) return false; if (o.twin !== 'keep') { Object.keys(tw).forEach(k => { delete tw[k]; }); Object.assign(tw, v); } } else L.push(v); return true; }
    return false; };
  window.itemsChanged = (a, b) => [...new Set(Object.keys(a || {}).concat(Object.keys(b || {})))].filter(k => (a || {})[k] !== (b || {})[k]);
  /* docDiffCount(a, b) → a에서 b로 무엇이 달라졌는지 — 안정 id로만 짝짓는다(이름 짝짓기 없음 · 참조 엔터티 제외) */
  window.docDiffCount = (a, b) => { const prep = d => liveModel(clone(d || { E: [], R: [] })), da = prep(a), db = prep(b); alignIds(da, db); ensureIds(da); ensureIds(db); const A = recoveryItems(da), B = recoveryItems(db), n = { addE: 0, delE: 0, chgE: 0, addA: 0, delA: 0, chgA: 0, addR: 0, delR: 0, chgR: 0 };
    const refs = new Set((da.E || []).concat(db.E || []).filter(e => e && e.ref).map(e => e.id));
    const canon = x => { try { const srt = v => Array.isArray(v) ? v.map(srt) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, f) => { o[f] = srt(v[f]); return o; }, {}) : v; return JSON.stringify(srt(JSON.parse(x))); } catch (er) { return x; } };   // 필드 순서만 다른 것은 같은 값이다(id를 물려받은 옛 사본)
    new Set(Object.keys(A).concat(Object.keys(B))).forEach(k => { const kind = k[0]; if (k === 'MV' || !'EAR'.includes(kind) || A[k] === B[k] || (k in A && k in B && canon(A[k]) === canon(B[k]))) return; if (kind !== 'R' && refs.has(k.split(':')[1])) return; n[(!(k in A) ? 'add' : !(k in B) ? 'del' : 'chg') + kind]++; });
    n.total = Object.values(n).reduce((s, x) => s + x, 0); const pm = (p, m) => `${p ? ' +' + p : ''}${m ? ' −' + m : ''}` || ' 0';
    n.text = n.total ? [`엔터티${pm(n.addE, n.delE)}`, `속성${pm(n.addA, n.delA)}`, `관계${pm(n.addR, n.delR)}`, `변경 ${n.chgE + n.chgA + n.chgR}`].join(' · ') : '바뀐 곳 없음'; return n; };
  // ---- §5 항목별 마지막 변경자 (선택 되돌리기에서 ‘남이 바꾼 항목’의 근거 — 구현의 item_changes)
  const whoKey = (area, ver) => `dbm-who-${area}-v${ver}`;
  window.itemWho = (area, ver) => J(whoKey(area, ver), {});
  window.itemWhoMark = (area, ver, keys, user) => { if (!keys || !keys.length) return true; const w = J(whoKey(area, ver), {}), t = Date.now(), u = user || ME.id; keys.forEach(k => { w[k] = [u, t]; }); return S(whoKey(area, ver), w); };
  // ---- §5 작업본 시점
  const cpKey = (area, ver) => `dbm-cps-${area}-v${ver}`, CP_KIND = { before_import: '가져오기 직전', before_bulk: '일괄 적용 직전', before_restore: '되돌리기 직전', daily: '하루 첫 저장', manual: '이름 붙인 시점', confirmed: '확정본' };
  window.CHECKPOINT_KIND = CP_KIND;
  const cpKindOf = k => CP_KIND[k] ? k : (Object.keys(CP_KIND).find(x => CP_KIND[x] === k) || 'before_bulk');
  const cpCount = d => { const m = liveModel(d) || {}, E = (m.E || []).filter(e => e && !e.ref); return { E: E.length, A: E.reduce((s, e) => s + (e.a || []).length, 0), R: (m.R || []).length }; };
  const cpTime = t => { const d = new Date(+t || 0); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  window.fmtStamp = cpTime;
  /* checkpointSave(area, ver, kind, label, doc?) 또는 checkpointSave(area, ver, { kind, label, by, doc }) → 시점 id | false.
     kind는 영문 키(before_import …)나 한글 이름(‘일괄 적용 직전’ …) 모두 받는다. doc을 안 주면 지금 저장본(지운 항목 포함).
     바로 앞 시점과 종류 · 내용이 모두 같을 때만 새로 만들지 않고 그 id를 돌려준다. 목업은 최근 10개(공간이 모자라면 오래된 것부터 버림) */
  window.checkpointSave = (area, ver, kind, label, doc) => { const o = kind && typeof kind === 'object' ? kind : { kind, label, doc }, k = cpKindOf(o.kind), d = o.doc || getModelData(area, ver, { del: 1 }); if (!d || !Array.isArray(d.E)) return false;
    const copy = typeNorm(clone(d)), rev = copy.rev || 0; delete copy.rev; const h = hash36(JSON.stringify(copy)), L = J(cpKey(area, ver), []);
    if (L[0] && L[0].h === h && L[0].kind === k) return L[0].id;   // WR-11: 내용이 같아도 종류가 다르면(가져오기 직전 ↔ 하루 첫 저장 …) 따로 남긴다 — 시점의 경계는 종류별
    const cp = { id: newId('cp'), kind: k, label: String(o.label || CP_KIND[k]), at: Date.now(), by: o.by || ME.id, byName: uName(o.by || ME.id), rev, n: cpCount(copy), h, doc: copy };
    let keep = [cp].concat(L).slice(0, 10); while (keep.length && !S(cpKey(area, ver), keep)) keep = keep.slice(0, -1);
    return keep.length ? cp.id : false; };
  window.checkpointDaily = (area, ver) => { const day = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }; if (J(cpKey(area, ver), []).some(c => c.kind === 'daily' && day(c.at) === day(Date.now()))) return ''; return checkpointSave(area, ver, 'daily', '오늘 첫 저장 직전'); };
  window.checkpointList = (area, ver) => { const L = J(cpKey(area, ver), []).map(c => { const o = Object.assign({}, c, { kindLabel: CP_KIND[c.kind] || c.kind }); delete o.doc; return o; }), m = getAllModels()[area];
    if (m && m.base && m.ver === ver) { let c = null; try { c = confirmedCopy(area); } catch (e) {} if (c) L.push({ id: 'base', kind: 'confirmed', kindLabel: CP_KIND.confirmed, label: `v${m.base} 확정본 — 마지막 확정본으로`, at: 0, by: '', byName: '', rev: 0, n: cpCount(c) }); }
    return L; };
  window.checkpointGet = (area, ver, id) => { if (id === 'base') { const m = getAllModels()[area]; let c = null; try { c = m && m.base ? confirmedCopy(area) : null; } catch (e) {} return c ? { id: 'base', kind: 'confirmed', kindLabel: CP_KIND.confirmed, label: `v${m.base} 확정본`, at: 0, doc: ensureIds(clone(c), area) } : null; }
    const c = J(cpKey(area, ver), []).find(x => x.id === id); if (!c || !c.doc) return null; ensureIds(c.doc, area); return Object.assign(c, { kindLabel: CP_KIND[c.kind] || c.kind }); };
  const F_KO = { n: '이름', p: '물리명', t: '타입', pk: 'PK', nn: '필수', desc: '설명', s: '표준 상태', dom: '도메인', def: '기본값', k: '유형', name: '관계명', card: '자식 쪽 개수', opt: '부모 쪽', del: '삭제 규칙', c: '분류', text: '내용', fk: 'FK', uk: 'UK', ents: '배치', pos: '위치', hide: '숨긴 관계선' };
  const fieldDiff = (from, to) => { const ks = Object.keys(Object.assign({}, from, to)).filter(f => JSON.stringify((from || {})[f]) !== JSON.stringify((to || {})[f])), sv = x => x == null || x === '' ? '—' : typeof x === 'object' ? '…' : String(x);
    return ks.slice(0, 4).map(f => `${F_KO[f] || f}: ${sv((from || {})[f])} → ${sv((to || {})[f])}`).join(' · ') + (ks.length > 4 ? ` 외 ${ks.length - 4}` : ''); };
  window.itemFieldDiff = fieldDiff;
  /* fkPlan(그 시점 엔터티들, 지금 엔터티들, 그 시점 관계, 지금 FK 묶음, 지금 관계들) → { set: [{ a, fkp }], unset: [속성], keys: [항목 키], conflict: [항목 키] }
     관계를 그 시점대로 되돌릴 때 **FK 연결**(어느 자식 속성이 이 관계의 FK인가)을 맞추는 계획 — 수정 4회차 (WR4-03):
       · 이미 이 관계의 FK인 속성은 건드리지 않는다. 부모 키 이름(fkp)도 지금 값 그대로다(동료가 부모 키를 바꾸고 맞춰 둔 값을 덮지 않는다)
       · 다른 관계에 묶인 FK 속성은 빼앗지 않는다(conflict)
       · 새로 다는 fkp는 그 시점의 부모 키를 **지금 이름**으로 옮겨 쓴다(부모 키 속성의 id로 찾는다)
     keys = 연결이 바뀌는 속성의 항목 키 — 그 가운데 남이 바꾼 것이 있거나 conflict가 있으면 checkpointDiff가 그 관계 행을 기본 해제한다 */
  const fkPlan = (cpE, curE, rc, oldG, curR) => { const out = { set: [], unset: [], keys: [], conflict: [] }; if (!rc || !rc.g) return out;
    const ce = (cpE || []).find(e => e && e.id === rc.t), le = (curE || []).find(e => e && !isDel(e) && e.id === rc.t), cp = (cpE || []).find(e => e && e.id === rc.f), lp = (curE || []).find(e => e && !isDel(e) && e.id === rc.f); if (!ce || !le || le.ref) return out;
    const want = new Map((ce.a || []).filter(a => a && a.fk && a.fkg === rc.g).map(a => [a.id, a])), mine = g => !!g && (g === rc.g || (!!oldG && g === oldG)), otherG = new Set((curR || []).filter(r => r && !isDel(r) && r.g && relId(r) !== relId(rc)).map(r => r.g));
    const nowP = p0 => { const ca = cp && (cp.a || []).find(a => a && a.p === p0), la = ca && lp && (lp.a || []).find(a => a && !isDel(a) && a.id === ca.id); return la ? la.p : p0; };
    (le.a || []).forEach(a => { if (!a || isDel(a)) return; const w = want.get(a.id), k = `A:${le.id}:${a.id}`;
      if (w) { if (a.fk && mine(a.fkg)) { if (a.fkg !== rc.g) { out.set.push({ a, fkp: a.fkp || nowP(w.fkp) }); out.keys.push(k); } return; }
        if (a.fk && a.fkg && otherG.has(a.fkg)) { out.conflict.push(k); return; }
        out.set.push({ a, fkp: w.fkp ? nowP(w.fkp) : '' }); out.keys.push(k); }
      else if (a.fk && mine(a.fkg)) { out.unset.push(a); out.keys.push(k); } });
    return out; };
  /* checkpointDiff(cpDoc, curDoc, { since, who, me }) → 그 시점으로 되돌리면 생길 변경:
       [{ key, kind: 'E'|'A'|'P'|'R'|'M'|'V'|'S', op: 'add'(되살아남) | 'del'(지운 항목으로) | 'chg'(값이 돌아감), name, det, other, by, of: [딸린 행 키], need: [먼저 골라야 하는 행 키], pick, twin?, keep?, bound?, impact?, dep? }]
     curDoc은 지운 항목까지 든 문서를 준다(getModelData(…, { del: 1 })).
     other = 그 시점(since) 뒤에 다른 사람이 바꾼 항목(who = itemWho) → 기본 해제(W-5). 엔터티를 지운 항목으로 보내는 행은 함께 바뀌는 관계 · 자식 FK · 보기 배치(impact)에 남의 변경이 있어도 other.
     twin(WR-03 · WR2-01 · WR2-03) = 그 시점의 항목(엔터티 · 속성 · 관계 · 메모 · 보기)이 지금 **지운 항목에 있다** → 그 레코드를 같은 id · **지울 때 값 그대로** 되살린다.
       시점 값과 다르면 따로 한 줄: 키 ‘W:<항목 키>’(그 시점 값으로 덮기 — keep: 1, 기본 해제, need = 그 항목 행). 지운 엔터티의 속성 차이는 ‘A:’ 키 행(keep: 1).
       bound = 그 엔터티와 같은 묶음으로 지워져 엔터티와 함께 되살아나는 관계(값은 지울 때 그대로).
     of = 이 행이 딸린 행(관계의 양 끝 엔터티 · 속성과 배치의 엔터티 · FK 속성의 관계 · 보기의 배치가 달라지는 엔터티) — 화면은 그 아래에 들여 보이고, 딸린 쪽을 빼면 함께 뺀다.
     need(수정 2회차 · WR2-02 · UX2-01) = 이 행을 고르려면 **먼저 골라야 하는 행**: 되살아나는 엔터티에 딸린 행 → 그 엔터티 · FK 표시가 달라지는 속성 행 → 그 FK 묶음의 관계 행(관계가 남으면 FK도 남는다)
       · 보기 행 → 그 보기의 배치가 달라지는 엔터티 행(엔터티가 남으면 배치도 남는다) · ‘W:’ 행 → 그 항목 행.
     pick = 기본 선택: 자기 · of · need의 행 가운데 other · keep이 있으면 false, 그 뒤 checkpointPick으로 맞춘 값(보호가 딸린 행 · 반대쪽 엔터티로 전파된다).
     'S:' = 물리 반영 값(그 시점에 pm이 있을 때 — 비어 있어도 견준다, WR-11). 이동 이력은 되돌리지 않는다. 순서: 딸린 행은 그 행 바로 아래 */
  window.checkpointDiff = (cpDoc, curDoc, opt) => { const o = opt || {}, cl = liveModel(cpDoc) || {}, sl = liveModel(curDoc) || {}, c = recoveryItems(cl), s = recoveryItems(sl), who = o.who || {}, me = o.me || ME.id, since = +o.since || 0, rows = [];
    const P = x => { try { return JSON.parse(x); } catch (e) { return null; } }, nmE = id => { const f = d => (((d || {}).E || []).find(e => e && e.id === id) || {}).n; return f(sl) || f(cl) || f(curDoc) || id; };
    const oth = k => { const w = who[k]; return !!(w && w[0] && w[0] !== me && (+w[1] || 0) >= since); }, byOf = k => (who[k] ? uName(who[k][0]) : '');
    // 지운 항목에 있는 같은 id(쌍둥이) — 지움 표시만 걷어 낸 값으로 견준다
    const cd = curDoc || {}, und = x => { const y = Object.assign({}, x); if (y.del && typeof y.del === 'object' && y.del.rule !== undefined) y.del = y.del.rule; else delete y.del; return y; };
    const twinE = new Map(); (cd.E || []).forEach(e => { if (e && isDel(e) && ('E:' + e.id) in c && !(('E:' + e.id) in s)) twinE.set(e.id, e); });
    const tDoc = { E: [...twinE.values()].map(e => Object.assign(und(e), { a: liveItems(e.a) })).concat((cd.E || []).filter(e => e && !isDel(e) && (e.a || []).some(a => a && isDel(a))).map(e => ({ id: e.id, n: e.n, a: e.a.filter(a => a && isDel(a)).map(und) }))),
      R: (cd.R || []).filter(r => r && isDel(r)).map(und), M: (cd.M || []).filter(m => m && isDel(m)).map(und), V: (cd.V || []).filter(v => v && isDel(v)).map(und) };
    const tI = recoveryItems(tDoc), isTwin = k => k in tI && k in c && !(k in s) && (k[0] !== 'E' || twinE.has(k.slice(2)));
    const hasS = !!(cl.pm && typeof cl.pm === 'object' && Array.isArray(cl.pm.E)), tblGo = id => (('S:E:' + id) in c) !== (('S:E:' + id) in s);   // WR-11: 그 시점의 pm이 (비어 있어도) 있으면 물리 반영 값을 견준다
    new Set(Object.keys(c).concat(Object.keys(s))).forEach(k => { if (c[k] === s[k] || k === 'MV') return; const kind = k[0], parts = k.split(':'), cv = P(c[k]), sv = P(s[k]), v = cv || sv || {};
      if (kind === 'S') { if (!hasS) return; const sk = parts[1]; if (sk === 'A' && tblGo(parts[2])) return;   // a table that goes / comes back in the physical model takes its columns with it — one row
        const op = !(k in s) ? 'add' : !(k in c) ? 'del' : 'chg';
        rows.push({ key: k, kind: 'S', op, name: sk === 'E' ? nmE(parts[2]) : sk === 'A' ? `${nmE(parts[2])}.${v[0] || parts[3]}` : `${v[7] || '?'} → ${v[8] || '?'}`, det: `물리 반영 값(${sk === 'E' ? '테이블' : sk === 'A' ? '컬럼' : '관계 · FK'})이 그 시점으로 돌아갑니다${op === 'add' ? ' — 물리에 다시 넣음' : op === 'del' ? ' — 물리에서 뺌' : ''} · 논리 모델과 다르면 ‘물리 반영 대기’로 남습니다`, other: oth(k), by: byOf(k) }); return; }
      if ((kind === 'A' || kind === 'P') && !(k in c) && !(('E:' + parts[1]) in c)) return; if ((kind === 'A' || kind === 'P') && !(k in s) && !(('E:' + parts[1]) in s)) return;   // an entity that goes / comes back takes its attributes · position with it — one row
      const op = !(k in s) ? 'add' : !(k in c) ? 'del' : 'chg';
      const name = kind === 'E' || kind === 'P' ? nmE(parts[1]) : kind === 'A' ? `${nmE(parts[1])}.${v.n || parts[2]}` : kind === 'R' ? `${nmE(v.f)} → ${nmE(v.t)}` : kind === 'M' ? String(v.text || '메모').slice(0, 30) : v.n || parts[1];
      const row = { key: k, kind, op, name, det: op === 'add' ? '그 시점에는 있었음 — 되살립니다' : op === 'del' ? '그 시점 뒤에 생김 — 지운 항목으로 보냅니다' : kind === 'P' ? '위치가 그 시점으로 돌아갑니다' : fieldDiff(sv, cv), other: oth(k), by: byOf(k), cv, sv };
      if (kind === 'R') row.ends = [v.f, v.t];
      rows.push(row);
      if (op === 'add' && isTwin(k)) { row.twin = 1; row.det = `지운 항목에 있습니다 — 같은 id로, 지울 때의 값 그대로 되살립니다${kind === 'E' ? '(그 시점과 다른 속성 값은 아래 행에서 고릅니다)' : ''}`;
        if (tI[k] !== c[k]) rows.push({ key: 'W:' + k, kind, op: 'chg', name, det: `지운 항목에 보관된 값이 더 나중 값입니다 — 고르면 그 시점 값으로 바꿉니다(${fieldDiff(P(tI[k]), cv)})`, other: oth(k), by: byOf(k), keep: 1, w: 1, of: [k], need: [k] }); } });
    // WR-03: a 지운 항목 entity's attributes against the point's — each difference is a row to choose (기본 해제: the kept value is the later one)
    twinE.forEach((e, id) => { const pre = `A:${id}:`; [...new Set(Object.keys(c).concat(Object.keys(tI)))].filter(k => k.startsWith(pre) && c[k] !== tI[k]).forEach(k => { const cv = P(c[k]), tv = P(tI[k]), v = cv || tv || {}, op = !(k in tI) ? 'add' : !(k in c) ? 'del' : 'chg';
      rows.push({ key: k, kind: 'A', op, name: `${e.n}.${v.n || ''}`, det: op === 'add' ? '그 시점에는 있던 속성 — 지운 항목의 엔터티에는 없습니다. 고르면 시점 값으로 넣습니다' : op === 'del' ? '그 시점 뒤에 생긴 속성 — 지운 항목에 함께 보관돼 있습니다. 고르면 지운 항목으로 보냅니다' : `지운 항목에 보관된 값이 더 나중 값입니다 — 고르면 시점 값으로 바꿉니다(${fieldDiff(tv, cv)})`, other: oth(k), by: byOf(k), keep: 1, of: ['E:' + id], need: ['E:' + id] }); });
      const g = (e.del || {}).grp; if (g) (cd.R || []).forEach(r => { if (!r || !isDel(r) || r.del.grp !== g || (r.f !== id && r.t !== id)) return; const row = rows.find(x => x.key === 'R:' + relId(r) && x.op === 'add'); if (row) row.bound = 'E:' + id; }); });
    const byKey = new Map(rows.map(r => [r.key, r])), eRow = id => byKey.get('E:' + id), add = (r, f, k) => { r[f] = r[f] || []; if (k && k !== r.key && byKey.has(k) && !r[f].includes(k)) r[f].push(k); };
    const relOfG = (eid, g) => { if (!g) return null; const f = d => ((d || {}).R || []).find(r => r && r.g === g && r.t === eid); const r = f(sl) || f(cl) || f(cd); return r ? 'R:' + relId(r) : null; };
    rows.forEach(r => { r.of = r.of || []; r.need = r.need || []; if (r.w) return; const p = r.key.split(':');
      if (r.kind === 'R') (r.ends || []).forEach(id => { const e = eRow(id); if (!e) return; add(r, 'of', e.key); if (e.op === 'add') add(r, 'need', e.key); });
      // WR4-03: bringing a relation back (되살림 · 값 되돌림) also re-links its FK columns (fkPlan) — when a column it would re-link was changed by someone else since, or is tied to another relation, the relation row is not chosen by default
      if (r.kind === 'R' && r.cv && ((r.op === 'add' && !r.twin) || r.op === 'chg')) { const pl = fkPlan(cl.E, sl.E, r.cv, r.sv && r.sv.g, sl.R), hot = pl.keys.filter(oth);
        if (hot.length || pl.conflict.length) { r.other = true; r.fkHold = 1; r.by = r.by || byOf(hot[0] || pl.conflict[0]); r.det += ` · 이 관계의 FK 컬럼 ${hot.length + pl.conflict.length}개를 다른 사람이 고쳤거나 다른 관계에 묶여 있어 기본으로 고르지 않습니다(고르면 FK 연결을 그 시점대로 맞춥니다 — 다른 관계의 FK는 건드리지 않습니다)`; } }
      if (r.kind === 'A' || r.kind === 'P') { const e = eRow(p[1]); if (e) { add(r, 'of', e.key); if (e.op === 'add') add(r, 'need', e.key); } }
      // UX2-01 · WR2-02: an attribute whose FK mark differs belongs to that FK group's relation — while the relation's row is not chosen, the FK stays as it is
      if (r.kind === 'A') { const fkOf = x => (x && x.fk ? x.fkg || '1' : ''), a0 = r.cv, a1 = r.sv; if (fkOf(a0) !== fkOf(a1) || (r.op !== 'chg' && fkOf(a0 || a1))) { const rk = relOfG(p[1], (a1 && a1.fkg) || (a0 && a0.fkg)), rr = rk && byKey.get(rk);
        if (rk && !rr && fkOf(a1) && fkOf(a0) !== fkOf(a1)) { r.dead = 1; r.det += ' · 남아 있는 관계의 FK 컬럼이라 되돌리지 않습니다(관계를 먼저 지우면 일반 속성으로 남습니다)'; }
        // 3회차 (WR2-02 · WR3-01): 관계 행이 ‘값 되돌림’이어도 묶는다 — 관계 행을 고르지 않으면 FK 표시는 그대로. FK 연결 값(fk · fkg · fkp)은 관계 행을 적용할 때 함께 맞추므로(checkpointApply),
        //   이 속성 행은 ‘나머지 값’만의 문제다 → 관계가 골라져도 **강제로 고르지 않는다**(남이 고친 값을 덮지 않는다). 지금 없는 속성을 다시 만드는 행(되살림)만 관계와 함께 간다
        if (rr) { add(r, 'of', rk); add(r, 'need', rk); r.fkOf = rk; if (r.op === 'add' && rr.op !== 'del') r.bound = r.bound || rk; (rr.ends || []).forEach(id => { const e = eRow(id); if (e && e.op !== 'chg') add(r, 'of', e.key); }); } } }
      // a view whose placement of an entity differs: while that entity's row (되살림 · 지운 항목으로) is not chosen, the view stays as it is
      if (r.kind === 'V' && r.op === 'chg') { const a0 = r.cv || {}, a1 = r.sv || {}, ids = new Set(); (a0.ents || []).concat(a1.ents || []).forEach(id => { if ((a0.ents || []).includes(id) !== (a1.ents || []).includes(id)) ids.add(id); });
        Object.keys(Object.assign({}, a0.pos, a1.pos)).forEach(id => { if (JSON.stringify((a0.pos || {})[id]) !== JSON.stringify((a1.pos || {})[id])) ids.add(id); });
        ids.forEach(id => { const e = eRow(id); if (e && e.op !== 'chg') { add(r, 'of', e.key); add(r, 'need', e.key); } }); }
      // UX3-01: a view made after that point (→ 지운 항목으로) stays while an entity placed in it stays
      if (r.kind === 'V' && r.op === 'del') ((r.sv || {}).ents || []).forEach(id => { const e = eRow(id); if (e && e.op === 'del') { add(r, 'of', e.key); add(r, 'need', e.key); } }); });
    // WR-07: what goes with an entity that is sent to 지운 항목 — its relations · the children's FK columns · its view placements. Someone else's change among them → not chosen by default
    rows.forEach(r => { if (r.kind !== 'E' || r.op !== 'del') return; const id = r.key.slice(2), im = delImpact(sl, id), own = Object.keys(s).filter(k => k.startsWith('A:' + id + ':')), kidK = im.kids.map(k => `A:${k.e}:${k.a}`);
      const od = [...new Set(own.concat(im.rels, im.views).filter(oth).concat(im.kids.filter(k => oth(`A:${k.e}:${k.a}`) || oth('E:' + k.e)).map(k => `A:${k.e}:${k.a}`)))];
      r.impact = { rels: im.rels, kids: kidK, views: im.views };
      const pt = [im.rels.length ? `관계 ${im.rels.length}` : '', im.kids.length ? `자식 FK ${im.kids.length}(일반 속성으로 남김)` : '', im.views.length ? `보기 배치 ${im.views.length}` : ''].filter(Boolean);
      if (pt.length) r.det += ` · 함께 바뀜: ${pt.join(' · ')}`;
      if (od.length) { r.other = true; r.dep = od.length; r.det += ` · 그중 다른 사람이 넣거나 고친 속성 · 관계 · 보기 ${od.length}개가 함께 갑니다`; } });
    rows.forEach(r => { delete r.cv; delete r.sv; });
    const base = r => !r.other && !r.keep && !r.dead, okAll = r => r.of.concat(r.need).every(k => base(byKey.get(k))); rows.forEach(r => { r.pick = base(r) && okAll(r); });
    { const fx = checkpointPick(rows, rows.filter(r => r.pick).map(r => r.key)), on = new Set(fx.keys); rows.forEach(r => { r.pick = on.has(r.key); }); }
    const ORD = ['E', 'A', 'R', 'P', 'M', 'V', 'S'], ord = (a, b) => ORD.indexOf(a.kind) - ORD.indexOf(b.kind), sorted = rows.slice().sort(ord), out = [], put = new Set();
    const place = r => { if (put.has(r)) return; out.push(r); put.add(r); sorted.forEach(x => { if (!put.has(x) && x.of[0] === r.key) place(x); }); };
    sorted.forEach(r => { if (!r.of.length) place(r); }); sorted.forEach(r => place(r)); return out; };
  /* checkpointPick(rows, keys, { lone }?) → { keys, forced, dropped, lone, notes: { <키>: 이유 } } — 고른 키를 종속 규칙에 맞춘다(화면이 체크할 때마다 · 적용 직전에 부른다. 복구 사본 비교도 같은 함수 — UX2-02).
     전파는 여기 한 곳에서 **끝까지** 한다(UX3-01): 한 행이 빠지면 그 행에 딸린 행 · 이어진 엔터티 · 그 엔터티의 딸린 행까지 더 빠질 것이 없을 때까지.
       ① need의 행을 고르지 않았으면 이 행도 뺀다 — 되살리지 않는 엔터티에 딸린 행 · 남는 관계의 FK 속성 · 남는 엔터티의 보기 · ‘W:’ 행
       ② 지운 항목으로 가는 관계: 양 끝의 ‘지운 항목으로’ 엔터티 행을 **모두** 골랐으면 함께 간다(forced).
          한쪽이라도 남으면 관계도 남는다 — 그리고 반대쪽 엔터티도 뺀다(남는 쪽의 관계 · FK를 지킨다). 엔터티는 남기고 그 관계만 지우려면 관계 행을 **직접** 골라야 한다: opt.lone = [직접 고른 관계 키]
       ③ bound 행은 그 행이 골라지면 함께(forced) — 지금 없는 것을 다시 만드는 행에만 쓴다(남이 고친 값을 덮는 행에는 쓰지 않는다 — WR3-01) */
  window.checkpointPick = (rows, keys, opt) => { const L = rows || [], S0 = new Set(keys || []), by = new Map(L.map(r => [r.key, r])), forced = new Set(), dropped = new Set(), notes = {}, nm = k => (by.get(k) || {}).name || '', expl = new Set((opt && opt.lone) || []);
    const drop = (k, why) => { if (S0.delete(k)) { dropped.add(k); forced.delete(k); } notes[k] = why; }, force = (k, why) => { if (!S0.has(k)) { S0.add(k); forced.add(k); dropped.delete(k); } notes[k] = why; };
    const missOf = r => (r.need || []).find(k => by.has(k) && !S0.has(k)), whyMiss = k => (by.get(k).kind === 'R' ? `관계 ‘${nm(k)}’이(가) 남아 함께 남김(FK 유지)` : `‘${nm(k)}’을(를) 고르지 않아 함께 남김`);
    // 수정 4회차 (WR4-04): 더 바뀌는 것이 없을 때까지(고정점) — 횟수로 끊지 않는다. 엔터티는 빠지기만 하므로 반드시 끝난다(안전 한도는 행 수에 비례해 넉넉히). 창과 적용이 이 결과 하나를 쓴다
    for (let turn = 0, moved = true, cap = L.length * 4 + 200; moved && turn < cap; turn++) { moved = false;
      L.forEach(r => { const miss = missOf(r); if (r.dead && S0.has(r.key)) { drop(r.key, ''); moved = true; }
        if (miss && S0.has(r.key)) { drop(r.key, whyMiss(miss)); moved = true; }
        if (r.kind === 'R' && r.op === 'del' && !r.w) { const delE = (r.of || []).map(k => by.get(k)).filter(e => e && e.kind === 'E' && e.op === 'del'), on = delE.filter(e => S0.has(e.key)), stay = delE.find(e => !S0.has(e.key));
          if (delE.length && !stay) { if (!S0.has(r.key) && !miss) { force(r.key, `‘${on[0].name}’와(과) 함께 지운 항목으로 갑니다(따로 남길 수 없음)`); moved = true; } }
          else if (stay) { if (S0.has(r.key) && !expl.has(r.key)) { drop(r.key, `‘${stay.name}’을(를) 남겨 이 관계도 함께 남김(관계만 지우려면 이 행을 직접 고르세요)`); moved = true; }
            if (on.length && !S0.has(r.key)) { on.forEach(e => drop(e.key, `‘${stay.name}’을(를) 남겨 관계 ‘${r.name}’도 남습니다 — 그래서 함께 남김(지우려면 그 관계 행을 먼저 고르세요)`)); moved = true; } } }
        if (!miss && !r.dead && r.bound && by.has(r.bound) && S0.has(r.bound) && !S0.has(r.key)) { force(r.key, r.boundNote || `‘${nm(r.bound)}’와(과) 함께 ${r.kind === 'R' ? '되살아납니다(지울 때의 값 그대로)' : '돌아옵니다'}`); moved = true; } }); }
    const lone = L.filter(r => r.kind === 'R' && r.op === 'del' && !r.w && S0.has(r.key) && (r.of || []).some(k => { const e = by.get(k); return e && e.kind === 'E' && e.op === 'del' && !S0.has(k); })).map(r => r.key);
    Object.keys(notes).forEach(k => { if (!(forced.has(k) && S0.has(k)) && !(dropped.has(k) && !S0.has(k) && notes[k])) delete notes[k]; });
    L.forEach(r => { const miss = missOf(r); if (miss && !S0.has(r.key) && !notes[r.key]) notes[r.key] = whyMiss(miss); });
    lone.forEach(k => { notes[k] = '엔터티는 그대로 두고 이 관계만 지운 항목으로 보냅니다(자식 FK는 일반 속성으로 남음)'; });
    return { keys: L.filter(r => S0.has(r.key)).map(r => r.key), forced: [...forced], dropped: [...dropped], lone, notes }; };
  /* checkpointApply(doc, cpDoc, keys, { grp, label, by }) → { done, skip, grp, guard } — 고른 항목만 그 시점 값으로(앞으로 가는 변경). 그 시점에 없던 항목은 지운 항목으로(같은 grp — 보기도).
     지운 항목에 같은 id가 있는 엔터티 · 속성 · 관계 · 메모 · 보기는 **그 레코드를 지울 때 값 그대로** 되살린다(WR-03 · WR2-01 · WR2-03) — 그 시점 값은 ‘W:<키>’를 고른 것만 덮는다.
     ‘S:’ 키 = 물리 반영 값을 그 시점의 pm에서(WR-11). guard(WR2-02) = 남는 관계의 FK 컬럼을 없애려던 속성 키 — 적용하지 않고 돌려준다 */
  window.checkpointApply = (doc, cpDoc, keys, opt) => { const cl = liveModel(cpDoc), c = recoveryItems(cl), done = [], skip = [], guard = [], o = opt || {}, grp = o.grp || newId('g'), ORD = ['E', 'P', 'A', 'R', 'M', 'V', 'W', 'S'], SUB = ['E', 'A', 'R'], t = { by: o.by, grp, label: o.label || '시점으로 되돌리기', fk: 'keep' };
    const ord = k => ORD.indexOf(k[0]) * 10 + (k[0] === 'S' ? Math.max(0, SUB.indexOf(k[2])) : 0), P = x => { try { return JSON.parse(x); } catch (e) { return null; } };
    const twin0 = new Set(delList(doc).map(x => x.key)), keySet = new Set(keys || []), gone = k => delList(doc).some(x => x.key === k);
    const preP = new Map(); (doc.E || []).forEach(e => { if (e && !isDel(e)) (e.a || []).forEach(a => { if (a && !isDel(a) && a.id) preP.set(e.id + ':' + a.id, a.p); }); });   // WR5-02: 적용 전의 물리명(부모 키 이름이 이번 적용으로 바뀌는지 본다)
    /* 3회차 (WR2-02 · WR3-01): 관계 행(되살림 · 값 되돌림)을 적용하면 그 관계의 **FK 연결 값만**(fk · fkg · fkp) 그 시점대로 맞춘다 — 자식 속성의 나머지 값(이름 · 타입 · 설명 …)은 지금 그대로.
       그 시점에 이 관계의 FK였던 속성(같은 id)에 FK 표시를 달고, 지금 이 관계(되돌리기 전 · 후 묶음)의 FK인데 그 시점에는 아니던 속성의 표시를 뗀다. 관계는 남는데 FK 컬럼이 없어지는 일이 없다 */
    const fkSync = (rid, oldG) => { const rc = ((cl || {}).R || []).find(r => r && relId(r) === rid), rl = (doc.R || []).find(r => r && !isDel(r) && relId(r) === rid); if (!rc || !rl || !rc.g) return;
      const pl = fkPlan((cl || {}).E, doc.E, rc, oldG, doc.R);   // 4회차 (WR4-03): 이미 이 관계의 FK인 속성 · 다른 관계의 FK는 건드리지 않는다
      pl.set.forEach(({ a, fkp }) => { a.fk = 1; a.fkg = rc.g; if (fkp) a.fkp = fkp; else delete a.fkp; });
      pl.unset.forEach(a => { delete a.fk; delete a.fkg; delete a.fkp; delete a.fkAuto; }); };
    const gOf = rid => ((doc.R || []).find(r => r && !isDel(r) && relId(r) === rid) || {}).g || '';
    [...keySet].sort((a, b) => ord(a) - ord(b)).forEach(k => { const kind = k[0], p = k.split(':');
      if (kind === 'W') { const b = k.slice(2), g0 = b[0] === 'R' ? gOf(b.slice(2)) : ''; if (!(b in c) || gone(b) || !docSetItem(doc, b, c[b], { cp: cl })) { skip.push(k); return; } if (b[0] === 'R') fkSync(b.slice(2), g0); done.push(k); return; }   // 그 시점 값으로 덮기 — 고른 것만
      if (kind === 'S') { const pm = cl && cl.pm; if (!pm || !Array.isArray(pm.E) || !doc.pm || !Array.isArray(doc.pm.E)) { skip.push(k); return; } const had = p[1] === 'E' && doc.pm.E.some(x => x.id === p[2]);
        if (!pmSetKey(doc, k.slice(2), pm)) { skip.push(k); return; } if (p[1] === 'E' && !had && k in c) Object.keys(c).forEach(k2 => { if (k2.startsWith(`S:A:${p[2]}:`)) pmSetKey(doc, k2.slice(2), pm); });   // a table that comes back brings its columns (one row in the comparison)
        done.push(k); return; }
      if (kind === 'A') { const e = (doc.E || []).find(x => x && !isDel(x) && x.id === p[1]), a = e && (e.a || []).find(x => x && !isDel(x) && x.id === p.slice(2).join(':'));   // WR2-02: 남는 관계의 FK 컬럼은 없애지 않는다
        //   3회차: 관계 행(되살림 · 값 되돌림)을 함께 고른 경우는 막지 않는다 — 그 관계 행을 적용할 때 FK 연결 값을 그 시점대로 맞추므로(fkSync) 관계가 FK 없이 남지 않는다
        if (a && a.fk && a.fkg) { const rel = (doc.R || []).find(r => r && !isDel(r) && r.g === a.fkg && r.t === p[1]), cv = k in c ? P(c[k]) : null;
          if (rel && !keySet.has('R:' + relId(rel)) && !(cv && cv.fk && cv.fkg === a.fkg)) { guard.push(k); skip.push(k); return; } } }
      if (k in c) { if (twin0.has(k)) { if (gone(k) && !docSetItem(doc, k, c[k], { cp: cl, twin: 'keep' })) { skip.push(k); return; } done.push(k); return; }   // 지운 항목의 레코드를 되살린다(엔터티와 함께 이미 돌아온 관계는 그대로 둔다 — 값은 지울 때 그대로)
        const wasLive = kind === 'E' && (doc.E || []).some(e => e && !isDel(e) && e.id === p[1]);
        const g0 = kind === 'R' ? gOf(k.slice(2)) : ''; if (!docSetItem(doc, k, c[k], { cp: cl })) { skip.push(k); return; } if (kind === 'R') fkSync(k.slice(2), g0);
        if (kind === 'E' && !wasLive) (cl.V || []).forEach(v => { const w = (doc.V || []).find(y => y && !isDel(y) && y.id === v.id); if (!w || v.id === 'all') return; if ((v.ents || []).includes(p[1])) { w.ents = w.ents || []; if (!w.ents.includes(p[1])) w.ents.push(p[1]); } if (v.pos && v.pos[p[1]]) { w.pos = w.pos || {}; w.pos[p[1]] = v.pos[p[1]]; } });
        done.push(k); return; }
      const r = kind === 'E' ? modelTrash(doc, { ents: [p[1]] }, t) : kind === 'A' ? modelTrash(doc, { attrs: [{ e: p[1], a: p.slice(2).join(':') }] }, t) : kind === 'R' ? modelTrash(doc, { rels: [k.slice(2)] }, t) : kind === 'M' ? modelTrash(doc, { memos: [k.slice(2)] }, t) : kind === 'V' ? modelTrash(doc, { views: [k.slice(2)] }, t) : null;
      // a relation · attribute that already went with its entity in this same step (같은 grp) is done, not ‘대상 없음’
      const went = kind === 'R' ? (doc.R || []).some(x => x && isDel(x) && x.del.grp === grp && relId(x) === k.slice(2)) : kind === 'A' ? (doc.E || []).some(e => e && e.id === p[1] && ((isDel(e) && e.del.grp === grp) || (e.a || []).some(x => x && isDel(x) && x.del.grp === grp && x.id === p.slice(2).join(':')))) : false;
      if ((r && r.n.E + r.n.A + r.n.R + r.n.M + r.n.V) || went) done.push(k); else skip.push(k); });
    /* 수정 5회차 (WR5-02): 부모 키와 자식 FK의 연결(fkp)을 마지막에 한 번 맞춘다 — 자식 속성의 나머지 값은 그대로.
       ① 이번 적용으로 부모 속성의 물리명이 바뀌었으면, 그 이름을 가리키던 같은 관계의 자식 FK(fkp)를 새 이름으로 옮긴다(부모 키만 되돌리고 자식 FK 행은 고르지 않았을 때)
       ② 이번 적용이 자식 FK 값을 그 시점대로 돌려놓았는데 그 fkp가 지금 부모에 없는 이름이면, 그 시점의 부모 키를 id로 찾아 지금 이름으로 옮긴다(자식 FK만 되돌리고 부모 키 행은 고르지 않았을 때) */
    { const liveE = id => (doc.E || []).find(e => e && !isDel(e) && e.id === id), fix = [];
      (doc.R || []).forEach(r => { if (!r || isDel(r) || !r.g) return; const pe = liveE(r.f), ce = liveE(r.t); if (!pe || !ce || ce.ref) return; const names = new Set((pe.a || []).filter(a => a && !isDel(a)).map(a => a.p));
        (ce.a || []).forEach(a => { if (!a || isDel(a) || !a.fk || a.fkg !== r.g || !a.fkp || names.has(a.fkp)) return;
          const ren = (pe.a || []).find(z => z && !isDel(z) && z.id && preP.get(pe.id + ':' + z.id) === a.fkp && z.p !== a.fkp);   // ①
          const cpP = ((cl || {}).E || []).find(e => e && e.id === pe.id), cpA = cpP && (cpP.a || []).find(z => z && z.p === a.fkp), cur = cpA && (pe.a || []).find(z => z && !isDel(z) && z.id === cpA.id);   // ②
          const to = ren ? ren.p : (cur && (keySet.has(`A:${ce.id}:${a.id}`) || keySet.has('R:' + relId(r)))) ? cur.p : ''; if (to && to !== '—') { a.fkp = to; fix.push(`A:${ce.id}:${a.id}`); } }); });
      return { done, skip, grp, guard, fkFix: fix }; } };
  // ---- §4 가져오기 묶음 · 묶음 단위 취소 (W-1)
  const impKey = (area, ver) => `dbm-imports-${area}-v${ver}`, impOpen = {};
  // what counts as ‘가져온 뒤 고침’: names · type · keys · definition · standard state — not positions, not the FK group marks the model screen adds when it opens
  // relations (WR-02): the constraint side too — 부모 쪽 · 개수 · ON DELETE · 보장 UK · FK 짝. A record made before that (sigV 없음) is compared the old way (끝 · 유형 · 이름)
  // views (WR2-04): 이름 · 배치 · 위치 · 숨긴 관계선 — 가져온 뒤 고친 보기는 취소해도 남긴다
  const impRelHash = (E, r) => { const pe = E.find(x => x.id === r.f), ce = E.find(x => x.id === r.t), pkP = new Set(pe ? (pe.a || []).filter(a => a.pk).map(a => a.p) : []), pairs = relFkCols(r, ce, pkP).map(a => `${a.fkp || a.p}>${a.p}`).sort();
    return hash36(JSON.stringify([r.f, r.t, r.k, r.name || '', r.k === 'id' ? 'must' : r.opt || '', r.card || '', typeof r.del === 'string' ? r.del : 'none', r.uk || '', pairs])); };
  const impViewHash = v => hash36(JSON.stringify([v.n || '', v.ents || [], v.pos || {}, v.hide || []]));
  const impSig = (doc, ents, rels, ver, views) => { const d = liveModel(doc) || {}, sig = {}, es = new Set(ents || []), rs = new Set(rels || []), vs = new Set(views || []), E = d.E || [];
    E.forEach(e => { if (!e || !es.has(e.id)) return; sig['E:' + e.id] = hash36(JSON.stringify([e.n || '', e.p || '', e.desc || '', e.c || '']));
      (e.a || []).forEach(a => { if (a && !(a.edit && !a.orig)) sig[`A:${e.id}:${a.id}`] = hash36(JSON.stringify([a.n || '', a.p || '', typeStr(a) || '', a.pk ? 1 : 0, a.nn || a.pk ? 1 : 0, a.fk ? 1 : 0, a.desc || '', a.def == null ? '' : a.def, a.s || ''])); }); });
    (d.R || []).forEach(r => { if (!r || !rs.has(relId(r))) return; sig['R:' + relId(r)] = ver !== 2 ? hash36(JSON.stringify([r.f, r.t, r.k, r.name || ''])) : impRelHash(E, r); });
    if (ver === 2) (d.V || []).forEach(v => { if (v && vs.has(v.id)) sig['V:' + v.id] = impViewHash(v); });
    return sig; };
  window.importLog = (area, ver) => J(impKey(area, ver), []);
  /* importStart(area, ver, { kind: 'excel' | 'ddl', file }) → 묶음 id — 쓰기 전에 부른다(‘가져오기 직전’ 시점을 남긴다). 만든 엔터티 · 관계 · 보기에 imp: <id>를 단다 */
  window.importStart = (area, ver, meta) => { const id = newId('imp'), m = meta || {}; impOpen[id] = { kind: m.kind || 'excel', file: String(m.file || ''), cp: checkpointSave(area, ver, 'before_import', `${m.kind === 'ddl' ? 'DDL' : '엑셀'} 가져오기 직전${m.file ? ' · ' + m.file : ''}`) || '' }; return id; };
  /* importDone(area, ver, id, { ents, rels, views, linked, kind?, file? }) → 이력 한 건 | null — 저장한 뒤 부른다. ents · rels를 안 주면 imp 표시에서 찾는다 */
  window.importDone = (area, ver, id, info) => { const i = info || {}, o = impOpen[id] || {}, doc = getModelData(area, ver, { del: 1 }) || { E: [], R: [] };
    const ents = (i.ents || liveItems(doc.E).filter(e => e.imp === id).map(e => e.id)).slice(), rels = (i.rels || liveItems(doc.R).filter(r => r.imp === id).map(relId)).slice();
    const rec = { id, kind: i.kind || o.kind || 'excel', at: Date.now(), by: ME.id, byName: ME.name, file: String(i.file || o.file || ''), ents, rels, views: (i.views || []).slice(), linked: (i.linked || []).slice(), out: (i.out || []).slice(), skip: (i.skip || []).slice(), sig: impSig(doc, ents, rels, 2, i.views || []), sigV: 2, baseRev: doc.rev || 0, cp: i.cp || o.cp || '' };   // out = 뺀 테이블 · skip = 건너뛴 테이블(26 §8-3: 이력에 남는다)
    const L = importLog(area, ver).filter(x => x.id !== id); L.unshift(rec); return S(impKey(area, ver), L.slice(0, 20)) ? rec : null; };
  /* importOpen(area, ver, doc?) → 만든 엔터티가 아직 남아 있는 묶음(취소할 수 있는 것) 최근 순 — 이력 없이 imp 표시만 있는 묶음도 찾아 준다(noSig). left = 남아 있는 엔터티 수 */
  window.importOpen = (area, ver, doc) => { const d = liveModel(doc || getModelData(area, ver)) || { E: [], R: [] }, ids = new Set((d.E || []).map(e => e.id)), L = importLog(area, ver), known = new Set(L.map(b => b.id)), extra = new Map();
    (d.E || []).forEach(e => { if (!e.imp || known.has(e.imp)) return; if (!extra.has(e.imp)) extra.set(e.imp, { id: e.imp, kind: 'excel', at: 0, by: '', byName: '', file: '', ents: [], rels: [], views: [], linked: [], sig: null, noSig: 1 }); extra.get(e.imp).ents.push(e.id); });
    (d.R || []).forEach(r => { if (r.imp && extra.has(r.imp)) extra.get(r.imp).rels.push(relId(r)); });
    // an entity counts for a batch only while it still carries THAT batch's mark — one that a later import brought back (imp = the later batch) belongs to the later batch
    const impOf = new Map((d.E || []).map(e => [e.id, e.imp || ''])), mine = (b, id) => ids.has(id) && (!impOf.get(id) || impOf.get(id) === b.id);
    return L.concat([...extra.values()]).filter(b => (b.ents || []).some(id => mine(b, id))).map(b => Object.assign({}, b, { left: (b.ents || []).filter(id => mine(b, id)).length })); };
  /* importPlan(doc, batch) → { rows, pickIds, keepIds, noSig, sig }
       rows: 엔터티 줄 { key, kind: 'E', id, name, state: 'same' | 'edited' | 'linked' | 'gone' | 'reimported', why, pick, rels: [함께 가는 관계 키] }
             관계 줄 { key, kind: 'R', id, name, state: 'same' | 'edited' | 'new' | 'gone', why, pick: false, ends: [묶음의 엔터티 id] } — 고른 엔터티에 닿은 관계는 **누가 언제 만들었든** 함께 간다
             보기 줄 { key, kind: 'V', id, name, state: 'same' | 'edited' | 'gone', why, pick: false } — 이 가져오기가 만든 보기(WR2-04): 가져온 뒤 이름 · 배치 · 위치 · 숨긴 관계선을 고쳤으면 edited(취소해도 남긴다)
             참조 줄 { key, kind: 'X', id, name, state: 'ref', why, pick: false } — 예전 이력에 든 참조 엔터티(고르는 대상이 아님 — WR-10)
       엔터티 줄만 고른다. edited · linked는 기본 남김(W-1):
         edited = 가져온 뒤 엔터티 · 속성 값을 고침, 또는 이 가져오기가 만든 관계의 제약(부모 쪽 · 개수 · ON DELETE · UK · FK 짝)을 고침
         linked = 가져온 뒤 생긴 관계(new)가 닿아 있음 — 같은 묶음의 두 엔터티 사이에 나중에 맺은 관계도 포함(WR-02)
       reimported(나중 묶음이 되살림 — e.imp가 다른 묶음)는 이 묶음의 대상이 아니다.
       sig = 이 계획의 서명 — 줄마다 키 · 상태 · 근거 + **지금 값의 해시**(이미 edited인 관계 · 엔터티 · 보기를 또 고쳐도 달라진다 — 수정 2회차 WR-02). importUndoSave의 planSig */
  window.importPlan = (doc, batch) => { const d = liveModel(doc) || { E: [], R: [] }, b = batch || {}, rows = [], es = new Set(b.ents || []), rs = new Set(b.rels || []), v2 = b.sigV === 2, cur = impSig(d, b.ents, b.rels, v2 ? 2 : 1, b.views), sig = b.sig || null, E = d.E || [], R = d.R || [], nm = id => (E.find(e => e.id === id) || {}).n || id;
    const relState = r => !rs.has(relId(r)) ? 'new' : sig && sig['R:' + relId(r)] && sig['R:' + relId(r)] !== cur['R:' + relId(r)] ? 'edited' : 'same', mine = new Set();
    (b.ents || []).forEach(id => { const e = E.find(x => x.id === id); if (!e) { rows.push({ key: 'E:' + id, kind: 'E', id, name: id, state: 'gone', why: '이미 없음(지움 · 다른 영역으로 옮김)', pick: false }); return; }
      if (e.imp && b.id && e.imp !== b.id) { rows.push({ key: 'E:' + id, kind: 'E', id, name: e.n, state: 'reimported', why: '나중 가져오기가 다시 가져와 되살림 — 그 가져오기에서 취소합니다', pick: false }); return; }
      if (e.ref) { rows.push({ key: 'E:' + id, kind: 'X', id, name: e.n, state: 'ref', why: '참조 엔터티(원본은 다른 영역) — 고르는 대상이 아닙니다. 이 가져오기가 이은 관계가 모두 없어지면 함께 정리합니다', pick: false }); return; }
      mine.add(id); const pre = k => k === 'E:' + id || k.startsWith('A:' + id + ':'), chg = sig ? Object.keys(cur).filter(k => pre(k) && sig[k] !== cur[k]).length + Object.keys(sig).filter(k => pre(k) && !(k in cur)).length : 0;
      const touch = R.filter(r => r.f === id || r.t === id), ext = touch.filter(r => relState(r) === 'new'), red = touch.filter(r => relState(r) === 'edited'), state = chg || red.length ? 'edited' : ext.length ? 'linked' : 'same';
      const why = [chg ? `가져온 뒤 고침 ${chg}곳` : '', red.length ? `가져온 뒤 고친 관계 ${red.length}개(제약 · FK 짝)` : '', ext.length ? `가져온 뒤 맺은 관계 ${ext.length}개` : ''].filter(Boolean).join(' · ') || '가져온 그대로';
      rows.push({ key: 'E:' + id, kind: 'E', id, name: e.n, state, why, pick: state === 'same', rels: touch.map(r => 'R:' + relId(r)), h: Object.keys(cur).filter(pre).sort().map(k => cur[k]).join('.') }); });
    const seen = new Set(); R.forEach(r => { const ends = [r.f, r.t].filter((x, i, A) => mine.has(x) && A.indexOf(x) === i), id = relId(r), own = rs.has(id); if (!ends.length && !own) return; seen.add(id); const st = relState(r);
      rows.push({ key: 'R:' + id, kind: 'R', id, name: `${nm(r.f)} → ${nm(r.t)}`, state: st, why: st === 'new' ? '가져온 뒤 생긴 관계 — 한쪽 엔터티를 취소하면 함께 지운 항목으로 갑니다' : `${es.has(r.f) && es.has(r.t) ? '가져온 엔터티끼리의 관계' : '기존 엔터티로 이은 관계'}${st === 'edited' ? ' · 가져온 뒤 고침(제약 · FK 짝)' : ''}`, pick: false, ends, h: impRelHash(E, r) }); });
    (b.rels || []).forEach(id => { if (!seen.has(id)) rows.push({ key: 'R:' + id, kind: 'R', id, name: id, state: 'gone', why: '이미 없음', pick: false, ends: [] }); });
    { const V = d.V || [], ids = new Set((b.views || []).concat(V.filter(v => v && b.id && v.imp === b.id).map(v => v.id))); ids.forEach(id => { if (id === 'all') return; const v = V.find(x => x && x.id === id); if (!v) { rows.push({ key: 'V:' + id, kind: 'V', id, name: id, state: 'gone', why: '이미 없음', pick: false }); return; }
      const others = (v.ents || []).filter(x => { const e = E.find(y => y.id === x); return !!e && !(mine.has(x) || (e.ref && es.has(x))); }).length;
      const st = sig && sig['V:' + id] ? (sig['V:' + id] !== impViewHash(v) ? 'edited' : 'same') : others ? 'edited' : 'same';   // 가져올 때 기록이 없는 예전 이력: 이 가져오기 것이 아닌 엔터티가 놓여 있으면 고친 것으로 본다
      rows.push({ key: 'V:' + id, kind: 'V', id, name: String(v.n || id), state: st, why: st === 'edited' ? '가져온 뒤 고친 보기(이름 · 배치 · 위치 · 숨긴 관계선) — 취소해도 남깁니다' : '이 가져오기가 만든 보기 — 이 가져오기의 엔터티가 하나도 남지 않으면 함께 지운 항목으로 갑니다', pick: false, h: impViewHash(v) }); }); }
    const EL = rows.filter(r => r.kind === 'E' && r.state !== 'gone' && r.state !== 'reimported'); return { rows, pickIds: EL.filter(r => r.pick).map(r => r.id), keepIds: EL.filter(r => !r.pick).map(r => r.id), noSig: !sig, sig: hash36(JSON.stringify(rows.map(r => [r.key, r.state, r.why, r.h || '']))) }; };
  /* importUndo(doc, batch, pickIds?, by?) → { grp, n, kept: [{ id, name, why }], refs, views, viewsKept } — 문서만 고친다: 고른 엔터티(기본 = 가져온 그대로인 것)를 지운 항목으로(grp = g_<묶음 id>, 닿은 관계 · 배치 함께).
     WR-10 · WR2-04: 이 묶음이 만든 보기는 **가져온 그대로(same)이고** 이 묶음의 엔터티가 하나도 남지 않을 때만 같은 묶음으로 함께 간다(되살리면 함께 돌아온다) — 동료가 이름을 바꾸거나 다른 엔터티를 놓은 보기(edited)는 남긴다(viewsKept).
     예전 이력에 든 참조 엔터티는 쓰는 관계가 하나도 남지 않을 때만 함께 */
  window.importUndo = (doc, batch, pickIds, by) => { const plan = importPlan(doc, batch), pick = new Set(pickIds || plan.pickIds), E = plan.rows.filter(r => r.kind === 'E' && r.state !== 'gone' && r.state !== 'reimported');   // 다른 묶음이 되살린 엔터티 · 참조 엔터티는 골라도 지우지 않는다
    const o = { by, grp: 'g_' + batch.id, label: `가져오기 취소 · ${batch.at ? cpTime(batch.at) : batch.id}${batch.file ? ' · ' + batch.file : ''}`, fk: 'keep', imp: batch.id }, t = modelTrash(doc, { ents: E.filter(r => pick.has(r.id)).map(r => r.id) }, o); let refs = 0, views = 0, viewsKept = 0;
    if (t.n.E) { const liveE = id => (doc.E || []).find(e => e && !isDel(e) && e.id === id), used = id => (doc.R || []).some(r => r && !isDel(r) && (r.f === id || r.t === id));
      const rf = plan.rows.filter(r => r.kind === 'X' && liveE(r.id) && !used(r.id)).map(r => r.id), VR = plan.rows.filter(r => r.kind === 'V' && r.state !== 'gone');
      const empty = id => { const v = (doc.V || []).find(x => x && !isDel(x) && x.id === id); return !!v && !(v.ents || []).some(x => { const e = liveE(x); return !!e && !e.ref && e.imp === batch.id; }); };
      const vs = VR.filter(r => r.state === 'same' && empty(r.id)).map(r => r.id); viewsKept = VR.filter(r => r.state === 'edited').length;
      if (rf.length || vs.length) { const t2 = modelTrash(doc, { ents: rf, views: vs }, o); refs = t2.n.E; views = t2.n.V; t.n.R += t2.n.R; t.n.V += t2.n.V; } }
    return { grp: t.grp, n: t.n, kept: E.filter(r => !pick.has(r.id)).map(r => ({ id: r.id, name: r.name, why: r.why })), refs, views, viewsKept }; };
  /* importTag(doc, id, { ents, rels, views }) → doc — 가져오기가 만든 엔터티 · 그 속성 · 관계 · 보기에 묶음 id(imp)를 단다(26 §8-1: 속성까지). 가져오기 화면이 저장 직전에 부른다 */
  window.importTag = (doc, id, res) => { const r = res || {}, es = new Set(r.ents || []), rs = new Set(r.rels || []), vs = new Set(r.views || []); if (!doc) return doc;
    (doc.E || []).forEach(e => { if (!e || isDel(e) || !es.has(e.id)) return; e.imp = id; (e.a || []).forEach(a => { if (a && !isDel(a)) a.imp = id; }); });
    (doc.R || []).forEach(x => { if (x && !isDel(x) && rs.has(relId(x))) x.imp = id; }); (doc.V || []).forEach(v => { if (v && !isDel(v) && vs.has(v.id)) v.imp = id; }); return doc; };
  window.importMarkUndone = (area, ver, batchId, r) => { const L = importLog(area, ver), b = L.find(x => x.id === batchId); if (!b) return false; b.undone = { at: Date.now(), by: ME.id, grp: (r || {}).grp || '', kept: ((r || {}).kept || []).map(k => k.id) }; return S(impKey(area, ver), L); };
  /* modelWriteWhy(area, ver?) → '' | 쓸 수 없는 이유 — 작업본을 고쳐 쓰는 공용 함수 · 화면이 ‘실제 저장 직전’에 부르는 검사 하나(WR-09):
     지금 사용자(다른 탭에서 계정 · 역할이 바뀜) · 담당 범위(model.edit) · 영역 보관 상태(사용 중지 · 삭제) · 결재 상태 · 작업 버전 */
  window.modelWriteWhy = (area, ver) => { const m = getAllModels()[area]; if (!m) return '업무 영역이 없습니다 — 다른 곳에서 지웠을 수 있습니다';
    if (liveRoleChanged()) return '다른 탭에서 계정 · 역할이 바뀌었습니다 — 새로고침한 뒤 다시 하세요';
    if (m.off) return m.del ? '삭제(30일 보관)한 업무 영역입니다 — 되살린 뒤에 하세요' : '사용 중지한 업무 영역입니다 — 다시 사용으로 바꾼 뒤에 하세요';
    if (!can('model.edit', { area }) || !liveCanEdit(area)) return '이 영역을 편집할 권한이 없습니다(모델러 · 담당 시스템) — 권한이 바뀌었으면 새로고침하세요';
    const lk = modelLock(area); if (lk.state !== 'edit') return lk.state === 'review' ? '결재 중에는 바꿀 수 없습니다 — 신청을 회수한 뒤 하세요' : '확정된 버전은 바꿀 수 없습니다 — 다음 작업 버전에서 하세요';
    if (ver != null && lk.model.ver !== ver) return `작업 버전이 v${lk.model.ver}(으)로 바뀌었습니다 — 새로고침하세요`; return ''; };
  /* importUndoSave(area, ver, batchId, pickIds?, { planSig }?) → { ok, why?, stale?, plan?, grp, n, kept, refs, views } — 최신 저장본에 적용해 저장(리비전 +1). 확정 전 언제든 · 다른 편집 뒤에도.
     쓰기 직전에 modelWriteWhy로 다시 검사(권한 회수 · 영역 보관 · 결재 중 · 확정본은 ok: false). planSig = 화면이 보여 준 importPlan(…).sig — 최신본의 계획과 다르면 아무것도 고치지 않고 { ok: false, stale: true, plan }(다시 확인받는다 — WR-02).
     이력의 ‘취소함’은 저장이 확인된 뒤에만 적는다 */
  window.importUndoSave = (area, ver, batchId, pickIds, opt) => { const b = importOpen(area, ver).find(x => x.id === batchId); if (!b) return { ok: false, why: '취소할 가져오기를 찾지 못했습니다 — 이미 취소했거나 만든 항목이 남아 있지 않습니다' };
    const w = modelWriteWhy(area, ver); if (w) return { ok: false, why: w };
    const doc = getModelData(area, ver, { del: 1 }); if (!doc) return { ok: false, why: '작업본을 읽지 못했습니다' };
    if (opt && opt.planSig) { const p = importPlan(doc, b); if (p.sig !== opt.planSig) return { ok: false, stale: true, why: '그사이 모델이 바뀌어 취소할 대상 · 함께 가는 관계가 달라졌습니다 — 바뀐 목록을 확인한 뒤 다시 누르세요', plan: p }; }
    const pre = clone(doc), before = recoveryItems(doc), r = importUndo(doc, b, pickIds, ME.id); if (!r.n.E) return { ok: false, why: '가져온 그대로인 항목이 없어 취소한 것이 없습니다 — 고친 항목을 함께 고르세요', kept: r.kept };
    doc.rev = (doc.rev || 0) + 1; if (!setModelData(area, ver, doc, { full: 1 }) || ((getModelData(area, ver, { del: 1 }) || {}).rev || 0) !== doc.rev) return { ok: false, why: '서버에 저장하지 못했습니다 — 다시 시도하세요' };
    checkpointSave(area, ver, 'before_restore', `가져오기 취소 직전 · ${b.at ? cpTime(b.at) : b.id}`, pre);   // 3회차 (UX-04): ‘직전’ 시점 · 이력 · 변경자 기록은 작업본 쓰기가 확인된 뒤에만 — 쓰기가 실패하면 아무것도 남기지 않는다
    importMarkUndone(area, ver, batchId, r); itemWhoMark(area, ver, itemsChanged(before, recoveryItems(doc))); return Object.assign({ ok: true }, r); };
  // ---- §6 동료 편집 보호 (WC-01 · WC-02)
  /* staleFields(target, was) → [바뀐 필드 이름] — ‘미리보기 때 본 값(was)’과 지금 항목을 **항목 단위로** 견준다(WR-16 · WR-01: 표준 맞추기 · 용어 자동분석 · 모델 화면의 dbm-apply가 이것 하나를 쓴다).
     식별자(aid · id · key · e)는 값이 아니라 견주지 않는다. 화면마다 표현이 다른 값은 같은 형식으로: 타입 = typeStr, 용어 신청(st) · PK · 필수 · FK = 있음/없음, 나머지는 문자열(없으면 '') */
  const ST_SKIP = { aid: 1, id: 1, key: 1, e: 1, len: 1, scale: 1 }, ST_FLAG = { st: 1, pk: 1, nn: 1, fk: 1, ex: 1, cand: 1 };
  const stVal = (x, f) => { const v = (x || {})[f]; if (f === 't') { let s = ''; try { s = typeStr(x || {}) || ''; } catch (er) { s = v == null ? '' : String(v); } return s === '—' ? '' : s; } if (ST_FLAG[f]) return v && v !== '0' ? '1' : ''; return v == null ? '' : String(v); };
  window.staleFields = (target, was) => { let w = was || {}; if (typeof w === 'string') { try { w = JSON.parse(w) || {}; } catch (er) { w = {}; } } return Object.keys(w).filter(f => !ST_SKIP[f] && stVal(target, f) !== stVal(w, f)); };
  /* staleCheck(area, ver, baseRev, picks[{ key: 'A:<엔터티>:<속성>' | 'E:<엔터티>', was: { 필드: 미리보기 당시 값 }, name? }]) → { rev, same, ok: [pick], changed: [{ pick, now, fields }], gone: [{ pick, why }] }
     대상은 안정 id로만 찾는다(같은 이름으로 다시 만든 항목에는 적용하지 않는다). 리비전이 달라도 **그 대상의 값이 그대로면 ok** — 다른 항목의 저장은 재검토로 보내지 않는다(WR-16). 화면은 changed · gone만 다시 확인받는다 */
  window.staleCheck = (area, ver, baseRev, picks) => { const doc = getModelData(area, ver, { del: 1 }) || { E: [], R: [] }, rev = doc.rev || 0, out = { rev, same: rev === (+baseRev || 0), ok: [], changed: [], gone: [] };   // 지운 항목까지 읽어 ‘지워짐’을 가려 말한다
    (picks || []).forEach(p => { const parts = String(p.key || '').split(':'), e = (doc.E || []).find(x => x && x.id === parts[1]); if (!e || e.ref || isDel(e)) { out.gone.push({ pick: p, why: e && isDel(e) ? '엔터티가 지워졌습니다(지운 항목에 있음)' : '엔터티가 지워졌거나 다른 영역으로 옮겨졌습니다' }); return; }
      const t = parts[0] === 'A' ? (e.a || []).find(a => a && a.id === parts.slice(2).join(':')) : e; if (!t || isDel(t)) { out.gone.push({ pick: p, why: t ? '속성이 지워졌습니다(지운 항목에 있음)' : '속성이 지워졌습니다' }); return; }
      const fields = staleFields(t, p.was);
      if (fields.length) out.changed.push({ pick: p, now: Object.fromEntries(fields.map(f => [f, f === 't' ? (typeStr(t) || '') : f === 'st' ? (t.st ? '신청' : '') : t[f] == null ? '' : t[f]])), fields }); else out.ok.push(p); });
    return out; };
  /* delImpact(doc, entId) → 엔터티를 지우면 함께 바뀌는 것 { attrs: [키], rels: [키], kids: [{ e, a, name, pk, rel }], views: [키] }
     kids = 자식의 FK 컬럼 — 관계의 FK 묶음으로 찾는다(relFkCols: 역할명으로 물리명을 바꾼 FK 포함, WR-15). views = 이 엔터티가 배치된 보기. 삭제 확인 창 · 실제 삭제 · 시점 되돌리기가 함께 쓴다 */
  window.delImpact = (doc, entId) => { const d = liveModel(doc) || {}, e = (d.E || []).find(x => x.id === entId), pkP = new Set(e ? (e.a || []).filter(a => a.pk).map(a => a.p) : []), kids = [];
    (d.R || []).forEach(r => { if (r.f !== entId || r.t === entId) return; const c = (d.E || []).find(x => x.id === r.t); relFkCols(r, c, pkP).forEach(a => { if (!kids.some(k => k.e === c.id && k.a === a.id)) kids.push({ e: c.id, a: a.id, name: `${c.n}.${a.n}`, pk: a.pk ? 1 : 0, rel: relId(r) }); }); });
    return { attrs: e ? (e.a || []).map(a => `A:${entId}:${a.id || a.p || a.n}`) : [], rels: (d.R || []).filter(r => r.f === entId || r.t === entId).map(r => 'R:' + relId(r)), kids,
      views: (d.V || []).filter(v => v && v.id !== 'all' && ((v.ents || []).includes(entId) || !!(v.pos && v.pos[entId]))).map(v => 'V:' + v.id) }; };
  /* delGuard(baseItems, latestItems, entId) → { added: [키], changed: [키] } — 기준 뒤 최신본에 추가 · 변경된 종속 속성 · 관계. 하나라도 있으면 그 엔터티 삭제는 기본 해제(WC-01) */
  window.delGuard = (baseItems, latestItems, entId) => { const b = baseItems || {}, s = latestItems || {}, dep = k => { if (k.startsWith('A:' + entId + ':')) return true; if (k.slice(0, 2) !== 'R:') return false; try { const r = JSON.parse(s[k]); return !!r && (r.f === entId || r.t === entId); } catch (e) { return false; } };
    const ks = Object.keys(s).filter(dep); return { added: ks.filter(k => !(k in b)), changed: ks.filter(k => k in b && b[k] !== s[k]) }; };
  /* per-version model data (S5): edits persist per area+version; a confirmation stores its own snapshot */
  // an inline edit left open when the screen was left (rename · new attribute) is not part of the model: drop the flag, and a new attribute that never got a name
  /* M-8: one shape in storage whichever screen wrote it ({ t:'VARCHAR2', len:100 } from 엑셀 가져오기, or 'VARCHAR2(100)') — a.t = the joined type string (typeStr), a.len · a.scale beside it (typeParts) */
  const typeNorm = d => { if (d && Array.isArray(d.E)) d.E.forEach(e => (e.a || []).forEach(a => { if (a && a.t != null) typeSplit(a); })); return d; };   // R2-12: t = type name only, len · scale apart
  const tidyModel = d => { if (d && Array.isArray(d.E)) { d.E = d.E.filter(e => !(e && e.fresh)); }   // an entity made but never named
    if (d && Array.isArray(d.E)) d.E.forEach(e => { if (!Array.isArray(e.a)) return; e.a = e.a.filter(a => !(a && a.edit && !String(a.n || '').trim())); e.a.forEach(a => { if (a && a.edit) delete a.edit; }); if (e.renaming) delete e.renaming; }); return typeNorm(d); };
  // review mode (&audit=1&as=…) keeps its role on script moves too: navKeep(url) for pages, keepUrl(url) for building links
  function keepUrl(h) { const q0 = new URLSearchParams(location.search); if (!q0.has('audit') || !q0.get('as') || !/^[a-z-]+\.html/.test(h) || /[?&]as=/.test(h)) return h;
    const [p, hash] = h.split('#'); return p + (p.includes('?') ? '&' : '?') + 'audit=1&as=' + encodeURIComponent(q0.get('as')) + (hash ? '#' + hash : ''); }
  // ERD-07: every in-app move goes through one door — a screen with unsaved work sets window.beforeLeave(url) → true (go) | false (it asks / stays)
  window.beforeLeave = null;
  window.navGo = h => { const u = keepUrl(h); if (typeof window.beforeLeave === 'function' && !window.beforeLeave(u)) return; location.href = u; };
  window.keepUrl = keepUrl; window.navKeep = h => navGo(h);
  // links anywhere (트리 · 왼쪽 칸 · 영역 메뉴 · 사용자 메뉴 · 본문) — checked in the capture phase, so a handler that stops the click cannot skip it
  window.addEventListener('click', ev => { if (typeof window.beforeLeave !== 'function' || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return; const a = ev.target && ev.target.closest && ev.target.closest('a[href]'); if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const h = a.getAttribute('href') || ''; if (!h || h[0] === '#' || /^javascript:/i.test(h)) return; let u; try { u = new URL(a.href, location.href); } catch (e) { return; } if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
    if (!window.beforeLeave(a.href)) { ev.preventDefault(); ev.stopPropagation(); } }, true);
  /* M-7 follow-up (2026-11-25): a seeded area's confirmed base version has no stored copy. It used to be read as the working seed — whose unmapped items
     (테이블명 없는 엔터티 · 물리명/타입 없는 속성) could never have been confirmed and blocked the official DDL. The base version is now read as the seed
     WITHOUT those items (and without pending entity-term marks): 공식 DDL(확정본 기준) · 확정본 대비 비교 · 결재 비교 read this copy. A stored copy always wins. */
  // R2-07 · R2-11 (review4): the seed's confirmed version is a fixed version NUMBER — the seed definition's own base (MODEL0), not the area's current base,
  // so it keeps reading after v5 is confirmed / v6 starts (v5's ALTER still compares with v4; the outputs list keeps v4)
  const confSeed = (area, ver) => { const m = getAllModels()[area], s0 = MODEL0[area]; if (!m || !s0 || !MODEL_SEED[area] || s0.base !== ver || !(m.ver > ver)) return null;
    const sd = modelSeed(area), E = sd.E.filter(e => e.ref || e.p !== '—');
    E.forEach(e => { if (e.ref) return; delete e.st; delete e.reqDoc; e.a = e.a.filter(a => a.p !== '—' && a.t !== '—' && a.s !== 'comb' && a.s !== 'unreg'); e.a.forEach(a => { delete a.cand; }); });
    const ids = new Set(E.map(e => e.id));
    return typeNorm({ E, R: (sd.R || []).filter(r => ids.has(r.f) && ids.has(r.t)), M: [], V: (sd.V || []).map(v => v.ents ? Object.assign(v, { ents: v.ents.filter(id => ids.has(id)) }) : v), rev: 0, seedCopy: 1 }); };
  /* R2-16: reading never writes. A working copy saved before the seed had definitions can be filled from the seed — but only by the model screen, on an editable working copy,
     as an edit it then saves (seedDescFill changes the given model in memory and returns how many it filled; the caller decides whether to save). */
  window.seedDescFill = (area, d) => { if (!d || !MODEL_SEED[area]) return 0; let n = 0; const SE = new Map(MODEL_SEED[area].E.map(e => [e.id, e]));
    (d.E || []).forEach(e => { const o = SE.get(e.id); if (!o || e.ref) return; if (!e.desc && o.desc) { e.desc = o.desc; n++; }
      (e.a || []).forEach(a => { const y = o.a.find(z => z.n === a.n) || o.a.find(z => a.p && a.p !== '—' && z.p === a.p); if (!y) return; if (!a.id && y.id) a.id = y.id; if (!a.desc && y.desc) { a.desc = y.desc; n++; } }); });
    return n; };
  /* 02-contract §0 · §3: getModelData(area, ver) = 지운 항목을 뺀 문서(모든 화면의 기본) · { del: 1 } = 지운 항목까지(제자리 del 표시 그대로). id 없는 항목은 읽을 때 채운다(ensureIds — 저장하지 않음) */
  window.getModelData = (area, ver, opt) => { const raw = tidyModel(J(`dbm-mdata-${area}-v${ver}`, null)); if (!raw) return confSeed(area, ver); ensureIds(raw, area); entTermSeedLink(raw); return opt && opt.del ? raw : liveModel(raw); };
  // a screen that does not know about 지운 항목 writes back what it read: the deleted items that were stored (and are not in the incoming copy, by id) are kept
  const keepDel = (data, old) => { if (!data || !old || !Array.isArray(old.E) || !Array.isArray(data.E)) return data;
    const has = old.E.some(e => e && (isDel(e) || (e.a || []).some(a => a && isDel(a)))) || (old.R || []).some(r => r && isDel(r)) || (old.M || []).some(m => m && isDel(m)) || (old.V || []).some(v => v && isDel(v)); if (!has) return data;
    const d = Object.assign({}, data, { E: data.E.slice(), R: (data.R || []).slice(), M: (data.M || []).slice() }), ix = new Map(d.E.map((e, i) => [e && e.id, i]));
    old.E.forEach(oe => { if (!oe) return; if (isDel(oe)) { if (!ix.has(oe.id)) d.E.push(oe); return; } const dl = (oe.a || []).filter(a => a && isDel(a)); if (!dl.length || !ix.has(oe.id)) return;
      const i = ix.get(oe.id), ne = d.E[i], ids = new Set((ne.a || []).map(a => a && a.id)), add = dl.filter(a => !ids.has(a.id)); if (add.length) d.E[i] = Object.assign({}, ne, { a: (ne.a || []).concat(add) }); });
    const rs = new Set(d.R.map(relId)); (old.R || []).forEach(r => { if (r && isDel(r) && !rs.has(relId(r))) d.R.push(r); });
    const ms = new Set(d.M.map(m => m && m.id)); (old.M || []).forEach(m => { if (m && isDel(m) && !ms.has(m.id)) d.M.push(m); });
    if ((old.V || []).some(v => v && isDel(v))) { d.V = (data.V || []).slice(); const vs = new Set(d.V.map(v => v && v.id)); old.V.forEach(v => { if (v && isDel(v) && !vs.has(v.id)) d.V.push(v); }); }
    return d; };
  /* setModelData(area, ver, data, { full }) — returns false when the write did not land. full: 1 = the copy already carries its 지운 항목 (모델 화면 · 공용 되돌리기 함수) */
  window.setModelData = (area, ver, data, opt) => { USE_IDX = null;   // F5-N003: 저장하면 사용처 색인을 비움
 let d = typeNorm(data); if (!(opt && opt.full)) { const old = J(`dbm-mdata-${area}-v${ver}`, null); if (old) d = keepDel(d, old); } return S(`dbm-mdata-${area}-v${ver}`, d); };

  /* ---- notifications: addressed to people, created by events ---- */
  window.NOTIFY_KINDS = [['appr', '결재 요청 (내 차례)', 'must'], ['res', '내 신청 결과 (승인·반려·회수)', 'opt'], ['cc', '참조', ''], ['cand', '후보 등록·처리 결과', ''], ['job', '긴 작업 완료 (엑셀 검증·산출물)', ''], ['rev', '표준 재검토 가능 · 공동 편집 충돌', '']];
  window.getNotifyPref = uid => J('dbm-notify-' + uid, {});
  window.saveNotifyPref = (uid, p) => S('dbm-notify-' + uid, p);
  window.pushNotif = n => { if (n.to && n.k !== 'sys') { n = Object.assign({}, n, { to: n.to.filter(u => { const p = getNotifyPref(u)[n.k]; return !p || p.app !== false; }) }); if (!n.to.length) return; } const all = J('dbm-notifs', []); n = Object.assign({}, n, { t: txt(n.t), m: txt(n.m) }); /* user-typed reasons are text, never markup */ all.unshift(Object.assign({ id: 'd' + Date.now() + Math.random().toString(36).slice(2, 5), at: now() }, n)); S('dbm-notifs', all.slice(0, 50)); };

  /* ---- notifications ---- */
  const NOTIFS0 = [
    { id: 'n1', k: 'appr', t: 'REQ-2026-0011 모델 확정(리스크 v2) — DA 승인 차례', m: '박설계 · 요구사항관리 › 리스크', href: 'approvals.html?doc=REQ-2026-0011', at: '11/16 18:02', to: ['kim', 'lee'] },
    { id: 'n2', k: 'job', t: '엑셀 검증 완료 — 요구사항_용어_1차.xlsx', m: '신규 112 · 변경 4 · 후보 확정 4 · 오류 4 → REQ-2026-0016', href: 'uploads.html?b=UP-2026-0007', at: '11/16 09:15', to: ['kim'] },
    { id: 'n3', k: 'cand', t: "후보 '수령자'가 단어 신청으로 전환됐습니다", m: 'REQ-2026-0012 · 내가 등록한 후보 2건', href: 'approvals.html?doc=REQ-2026-0012', at: '11/17 11:05', to: ['kim', 'park'] },
    { id: 'n4', k: 'cc', t: '참조: REQ-2026-0009 단어 3건 등록', m: '박설계 신청 · DA 승인 대기', href: 'approvals.html?box=cc&doc=REQ-2026-0009', at: '11/16 09:12', to: ['kim'] },
    { id: 'n5', k: 'appr', t: "REQ-2026-0010 도메인 '코드C2' — 최종 승인 차례", m: '이데이터 신청 · DA 승인 완료', href: 'approvals.html?doc=REQ-2026-0010', at: '11/16 17:40', to: ['hyun'] },
    { id: 'n6', k: 'sys', t: `NeoDB ${PRODUCT.version} 새 기능`, m: '산출물 화면 · 표 보기 · 모델 검토 — 릴리스 노트', href: '#about', at: '11/17 09:00', to: ['kim', 'park', 'lee', 'hyun'] }
  ];
  const readSet = new Set((store.get('dbm-read-' + ME.id, '') || '').split(',').filter(Boolean));
  const myNotifs = () => J('dbm-notifs', []).concat(NOTIFS0).filter(n => (n.to || []).includes(ME.id));
  const unread = () => myNotifs().filter(n => !readSet.has(n.id)).length;
  const markRead = ids => { ids.forEach(i => readSet.add(i)); store.set('dbm-read-' + ME.id, [...readSet].join(',')); };

  const ICON = {
    search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    bell: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    home: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/></svg>',
    book: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m9 12 2 2 4-4"/></svg>',
    db: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
    gear: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    log: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  };
  window.ICON = ICON;
  /* v8 icon set (Lucide paths, ISC) — 16px/1.5 stroke, 12px/2 stroke inside tags; meaning-bearing places only */
  const LU = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    err: '<path d="M12 16h.01"/><path d="M12 8v4"/><path d="M15.31 2a2 2 0 0 1 1.42.59l4.68 4.68A2 2 0 0 1 22 8.69v6.62a2 2 0 0 1-.59 1.42l-4.68 4.68a2 2 0 0 1-1.42.59H8.69a2 2 0 0 1-1.42-.59l-4.68-4.68A2 2 0 0 1 2 15.31V8.69a2 2 0 0 1 .59-1.42l4.68-4.68A2 2 0 0 1 8.69 2z"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>', up: '<path d="m18 15-6-6-6 6"/>',
    pointer: '<path d="M4.04 4.65a.5.5 0 0 1 .61-.61l15.95 5.58a.5.5 0 0 1 .02.94l-6.2 2.48a2 2 0 0 0-1.1 1.1l-2.49 6.2a.5.5 0 0 1-.94-.02z"/>',
    moveh: '<path d="m18 8 4 4-4 4"/><path d="M2 12h20"/><path d="m6 8-4 4 4 4"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    compare: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M11 18H8a2 2 0 0 1-2-2V9"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>', ftext: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
    pclose: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>', popen: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
    area: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>',   /* 업무 영역 = 가방(업무) — the system keeps the DB cylinder */
    col: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
    key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    flow: '<rect width="8" height="8" x="3" y="3" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4"/><rect width="8" height="8" x="13" y="13" rx="2"/>',
    layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    term: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    tag: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
    edit: '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
    star: '<path d="M11.5 2.8a.5.5 0 0 1 1 0l2.3 4.7 5.2.8a.5.5 0 0 1 .3.9l-3.8 3.6.9 5.2a.5.5 0 0 1-.8.6L12 16.1l-4.6 2.5a.5.5 0 0 1-.8-.6l.9-5.2-3.8-3.6a.5.5 0 0 1 .3-.9l5.2-.8z"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/>',
    wand: '<path d="m15 4 5 5"/><path d="M14 5 3 16l5 5L19 10"/><path d="M8 3v2"/><path d="M4 7h2"/><path d="M19 15v2"/><path d="M17 19h2"/>',
    basket: '<path d="M5 11 9 4"/><path d="m19 11-4-7"/><path d="M2 11h20"/><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'
  };
  window.icon = (n, s = 16) => `<svg class="ic${s === 12 ? ' s12' : ''}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${s === 12 ? 2 : 1.5}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LU[n] || ''}</svg>`;
  /* <i data-ic=name> placeholders (usable in any HTML or JS string) become SVG icons — also for content rendered later */
  const fillIc = root => { if (!root || !root.querySelectorAll) return; root.querySelectorAll('i[data-ic]:not([data-done])').forEach(e => { e.innerHTML = icon(e.dataset.ic, e.dataset.s ? +e.dataset.s : 16); e.setAttribute('data-done', '1'); e.setAttribute('aria-hidden', 'true'); }); };
  document.addEventListener('DOMContentLoaded', () => { fillIc(document); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) fillIc(n.matches && n.matches('i[data-ic]') ? n.parentElement : n); }))).observe(document.body, { childList: true, subtree: true }); });
  /* ⋯ menus: a [data-menu-btn] opens the .menu[data-auto] next to it; outside click / Esc closes */
  document.addEventListener('click', e => { const b = e.target.closest('[data-menu-btn]'); const inMenu = e.target.closest('.menu[data-auto]'); document.querySelectorAll('.menu[data-auto].open').forEach(m => { if (inMenu === m && !e.target.closest('a')) return; if (!b || m !== b.nextElementSibling) { m.classList.remove('open'); const ob = m.previousElementSibling; if (ob) ob.setAttribute('aria-expanded', 'false'); } });
    if (b) { const m = b.nextElementSibling; if (m && m.matches('.menu[data-auto]')) { const on = !m.classList.contains('open'); m.classList.toggle('open', on); b.setAttribute('aria-expanded', on); if (on) { const f = m.querySelector('.mi'); f && f.focus(); } } } });
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const m = document.querySelector('.menu[data-auto].open'); if (m) { m.classList.remove('open'); const b = m.previousElementSibling; if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); } } });
  /* buttons that start work show a short "in progress" state ([data-busy]) — the action itself runs as before */
  document.addEventListener('click', e => { const b = e.target.closest('[data-busy]'); if (!b || b.disabled || b.classList.contains('loading')) return; b.classList.add('loading'); b.setAttribute('aria-busy', 'true'); setTimeout(() => { b.disabled = true; }, 0); setTimeout(() => { b.classList.remove('loading'); b.removeAttribute('aria-busy'); b.disabled = false; }, +b.dataset.busy || 600); }, true);
  /* status: one badge for every screen (01 v2 §2.3) — ok · run · mine · warn · err · ex · end map onto .badge variants */
  const TAG_IC = { ex: 'flag' };   // Geist: no check / X icons inside status badges — colour + words
  const TAG_CLS = { ok: 'b-success', run: '', mine: 'b-info', warn: 'b-warning', err: 'b-danger', ex: 'b-ex', end: 'b-end' };   // 진행 중 = neutral, 내 차례 = blue — what you act on is the strongest (01 v2 §2.3)
  // 최종 점검(공용): the label is TEXT by default — a stored value (후보 상태 · 사전 상태 · 이름) can never become markup. tagHtml() takes ready-made HTML for the rare caller that means it
  const tagEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  window.tagHtml = (kind, html) => `<span class="badge ${TAG_CLS[kind] || ''}">${TAG_IC[kind] ? icon(TAG_IC[kind], 12) : ''}${html == null ? '' : html}</span>`;
  window.tag = (kind, label) => tagHtml(kind, tagEsc(label));
  window.escHtml = tagEsc;   // one text → HTML escape for screens that build markup (same rule as tag)
  /* display density (01 v2 §6.4): 촘촘 32 · 기본 36 · 넓게 44 — a personal setting (마이페이지) */
  window.DENSITY = { compact: '촘촘 32px', default: '기본 36px', comfy: '넓게 44px' };
  window.setDensity = v => { store.set('dbm-density', v); document.documentElement.dataset.density = v; };
  document.documentElement.dataset.density = store.get('dbm-density', 'default');
  /* M-8: canvas density (01 §6.4-1) — the ERD node row height, set next to 표 밀도 in 마이페이지 › 환경. 글자는 12px 그대로 */
  window.CV_DENSITY = { compact: '촘촘 16px', default: '기본 20px', comfy: '넓게 24px' };
  window.setCvDensity = v => { store.set('dbm-cv-density', v); document.documentElement.dataset.cvDensity = v; };
  document.documentElement.dataset.cvDensity = store.get('dbm-cv-density', 'default');
  /* the mock's reference day and the age of a document in its current step (home · approvals use the same count) */
  window.MOCK_TODAY = new Date(2026, 10, 19);
  const toDay = s => { if (!s) return null; let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return new Date(+m[1], m[2] - 1, +m[3]); m = /(\d{1,2})\/(\d{1,2})/.exec(s); return m ? new Date(2026, m[1] - 1, +m[2]) : null; };
  window.toDay = toDay;
  /* days in the current step: DA waits from submission, final waits from the DA approval — failed re-checks do not restart the clock */
  window.docAge = d => { let from = d.date; const prev = d.step === 'biz' ? 'da' : d.step === 'final' ? (hasBiz(d) ? 'biz' : 'da') : null; if (prev) { const a = (d.hist || []).filter(x => x.step === prev && /승인/.test(x.act || '') && !/실패|취소/.test(x.act || '')).pop(); if (a) from = a.at; }   /* FB-7: 업무 검토는 DA 승인부터, 최종은 앞 단계 승인부터 */
    const t = toDay(from) || MOCK_TODAY; return Math.max(0, Math.round((MOCK_TODAY - t) / 864e5)); };
  window.docLate = d => LIVE_STEPS.includes(d.step) && docAge(d) >= ((getOrg && getOrg().sla) || 3);
  /* document state as a tag: in progress = outline (accent when it is my turn), late = error, rejected = error, done = ok, withdrawn = faint */
  window.docTag = d => { const mineTurn = canActOn(d);
    if (d.step === 'rejected') return tag('err', STEP_NAME[d.step]);
    if (d.step === 'withdrawn') return tag('end', STEP_NAME[d.step]);
    if (d.step === 'done') return tag('ok', '완료');
    return tag(mineTurn ? 'mine' : 'run', STEP_NAME[d.step] + (mineTurn ? ' · 내 차례' : '')); };
  /* mini stepper for list rows: 신청 → DA 승인 → 최종 승인 as three dots (where the document is, out of the whole line) + the state tag.
     same states as the detail stepper: done ✓ · current ring · waiting ○ · rejected ✕ · not taken (dashed, no final / skipped / after reject · withdraw) */
  window.docSteps = d => {
    // review claude-list-stepper: shapes differ, not only colour (✕ rejected · bar not taken · grey thick ring halted by withdraw),
    // a line without final approval leaves the 3rd slot empty (dots stay aligned), screen readers get one short phrase (no title, no repeated names)
    const h = d.hist || [], rj = h.filter(x => /반려/.test(x.act || '') && !/취소/.test(x.act || '')).pop();
    const okS = s => h.some(x => x.step === s && /승인/.test(x.act || '') && !/실패|취소|생략/.test(x.act || ''));
    const noLine = !hasFinal(d), skipped = !noLine && h.some(x => x.step === 'final' && /생략/.test(x.act || ''));
    const doneS = s => okS(s) || stepPassed(d, s);
    const firstOpen = () => ['da'].concat(hasBiz(d) ? ['biz'] : [], noLine || skipped ? [] : ['final']).find(s => !okS(s)) || 'da';   /* FB-7: 반려 · 회수가 멈춘 단계 = 아직 승인 안 된 첫 단계 */
    const rejAt = d.step === 'rejected' ? (rj && rj.step) || firstOpen() : null;
    const haltAt = d.step === 'withdrawn' ? firstOpen() : null;
    const st = s => { if (s === 'final' && noLine) return 'none'; if (s === 'final' && skipped) return 'skip';
      if (rejAt === s) return 'rej'; if (haltAt === s) return 'halt'; if (d.step === s) return 'cur'; if (doneS(s)) return 'done';
      return rejAt || haltAt ? 'skip' : 'wait'; };
    const S3 = [['신청', 'done'], ['DA 승인', st('da')]].concat(hasBiz(d) ? [['업무 검토', st('biz')]] : [], [['최종 승인', st('final')]]), total = S3.length - (noLine ? 1 : 0);
    const at = S3.findIndex(x => ['cur', 'rej', 'halt'].includes(x[1]));
    const sr = at >= 0 ? `${total}단계 중 ${at + 1}단계, ` : d.step === 'done' ? `${total}단계 모두 완료, ` : '';
    return `<span class="mstep" aria-hidden="true">${S3.map((x, i) => `${i ? `<i class="ms-ln${S3[i - 1][1] === 'done' && ['done', 'cur', 'rej', 'halt'].includes(x[1]) ? ' done' : ''}${x[1] === 'none' ? ' none' : ''}"></i>` : ''}<i class="ms-dot ${x[1]}"></i>`).join('')}</span><span class="sr-only">${sr}</span>${skipped && d.step === 'done' ? tag('ok', '완료 · 최종 승인 생략') : docTag(d)}`;
  };
  /* ---- screen map (mockup review tool): one registry for the per-screen info panel and the index map ----
     docs are relative to /mockups/ — serve.ps1 serves ../*.md (docs/ux) and ../../spec/*.md (docs/spec) read-only */
  const D = { flows: '../02-flows.md', erd: '../03-erd-editor.md', plan: '../06-ux-review-plan.md', excel: '../07-dict-excel-roundtrip.md', da: '../05-mockup-vs-da.md', meta: '../../spec/da-feature-spec/30-metadata-design.md', prio: '../../spec/da-feature-spec/20-priority.md', sws: '../../spec/da-feature-spec/22-sws-comparison.md', perf: '../../spec/da-feature-spec/23-performance-spike.md', guide: '../01-design-guide.md' };
  // the dictionary screens, in groups (find · write | bring in | flow · history | reference) — one list for the top menu and the tab row
  /* ---- 사전 화면 안내 (one component for every 사전 menu · review docs/ux/review/claude-dict-guide.md):
     one line that always says what the screen is for + a foldable "사용 방법" (3 steps · 언제 / 누가 / 참고 · related screens).
     Copy rules: the line is one sentence ending "~합니다." · steps end "~합니다" · [ ] quotes the on-screen button label exactly ·
     links read "조건 → 화면". v = role variants (first match overrides) — a read-only user never gets "write and submit".
     Folded by default (space is short): the [ⓘ 화면 안내] button on the tab bar opens it; x = extra sections (용어 · 처리 방법 · 상태 뜻). */
  const PAGE_GUIDE = {
    'dictionary.html': { n: '통합 검색', d: '표준 단어 · 용어 · 도메인 · 코드를 찾아보고, 고칠 항목을 바구니에 모아 신청합니다.',
      s: ['이름 · 영문약어 · 동의어 · 금칙어 · 초성으로 찾습니다', '행을 열어 정의 · 사용처 · 변경 이력을 봅니다', '[바구니에 담기] 후 [바구니 · 신청]에서 한 번에 신청합니다'],
      when: '새 항목을 만들기 전, 이미 표준에 있는지 확인할 때', l: [['dict-grid.html', '몇 건 새로 → 직접 등록'], ['excel-import.html', '많은 건 → 사전 엑셀 일괄']],
      v: [{ if: () => !can('dict.request'), s: ['이름 · 영문약어 · 동의어 · 금칙어 · 초성으로 찾습니다', '행을 열어 정의 · 사용처 · 변경 이력을 봅니다', '필요하면 엑셀로 내려받습니다'], who: '찾기 · 내려받기만 가능 — 신청은 모델러 · 업무 담당자 · DA', l: [] }] },
    'excel-import.html': { n: '사전 엑셀 일괄', d: '종류 하나를 골라 엑셀 파일로 여러 건을 한꺼번에 추가 · 변경 신청합니다.',
      s: ['(1~2단계) 방식 · 종류를 고르고 파일을 올립니다', '(3~5단계) 자동 검사 결과에서 오류 행을 고칩니다', '(6단계) 정상 행을 [신청]하거나 [바구니로 보내기]로 묶습니다'],
      when: '수십 ~ 수천 건을 한 번에 올리거나 고칠 때', note: '올린 파일은 30일 보관', l: [['uploads.html', '지난 업로드 → 업로드 이력'], ['dict-grid.html', '몇 건뿐 → 직접 등록']],
      v: [{ if: () => !can('dict.request'), d: '엑셀 파일을 올려 사전 등록 전 자동 검사 결과를 봅니다.', s: ['(1~2단계) 방식 · 종류를 고르고 파일을 올립니다', '(3~5단계) 자동 검사 결과와 오류를 봅니다', '고치기 · 신청은 모델러 · 업무 담당자 · DA에게 요청합니다'], who: '검사 결과 보기까지만 — 고치기 · 신청은 모델러 · 업무 담당자 · DA', ro: 1, l: [['uploads.html', '지난 업로드 → 업로드 이력']] }] },
    'db-catalog.html': { n: 'DB 카탈로그', d: '운영 · 개발 DB의 구조 정보(테이블 · 컬럼 · 키 · 코멘트)를 파일로 모아 판으로 보관하고, 판끼리 비교합니다.',
      s: ['[수집] 탭에서 추출 SQL을 내려받아 DBA에게 전달합니다', 'DBA가 실행해 만든 CSV 3개(테이블 · 컬럼 · 제약)를 올리고 미리보기에서 막는 문제 · 경고를 확인합니다', '[판으로 저장]하면 [수집 이력]에서 이전 판과 비교하고 [테이블 · 컬럼]에서 찾아봅니다', '[모델 비교]에서 모델(확정본 · 작업본)과의 일치율 · 다른 항목을 보고 ALTER 초안을, [표준 준수]에서 실제 컬럼명의 표준 준수 진단을 내려받습니다'],
      when: '운영 DB가 실제로 어떻게 생겼는지 확인하거나, 구조 변경 · 모델과의 차이 · 현행 DB의 표준 준수를 진단할 때', note: '구조 정보만 모읍니다(데이터 값 없음) · 판은 저장 뒤 바뀌지 않음 · 저장은 감사 로그에 남음', l: [['system.html', '시스템 홈으로']],
      v: [{ if: () => !can('dbcat.collect', { system: (!window.SYS_REDIRECT && qs.get('system')) || curSys().code }), d: '수집한 DB 구조(판) · 판 사이 변경 · 모델과의 일치율 · DB 기준 표준 준수를 봅니다.', who: '보기만 — 수집은 Admin · 그 시스템 담당 DA · 담당 모델러', ro: 1 }] },
    'uploads.html': { n: '업로드 이력', d: '내가 올린 엑셀 묶음의 검사 · 신청 · 반영 상태를 보고, 멈춘 작업을 이어 갑니다.',
      s: ['상태(임시 저장 · 신청됨 · 반영됨 …)로 묶음을 거릅니다', '임시 저장 묶음은 [이어서 작업]으로 멈춘 단계부터 합니다', '반영된 묶음은 [반영본 다시 올려 확인]으로 사전과 맞춰 봅니다'],
      when: '올린 파일이 어디까지 갔는지 확인할 때', note: '파일은 30일 보관 · 원본은 올린 사람과 DA만 열람', l: [['excel-import.html', '새 파일 → 사전 엑셀 일괄']],
      v: [{ if: () => can('excel.viewall'), d: '기관에서 올린 엑셀 묶음의 검사 · 신청 · 반영 상태를 보고, 멈춘 작업을 이어 갑니다.', who: 'DA는 모든 사람의 묶음을 봅니다 — 다른 사람 묶음은 열람만' }] },
    'dict-grid.html': { n: '직접 등록', d: '표에 몇 건을 바로 써서 등록을 신청합니다. [기존 항목 고치기]로 변경도 신청합니다.',
      s: ['종류 탭을 1 도메인분류부터 번호 순서로 고릅니다', '한 줄에 한 건씩 씁니다(엑셀 표를 붙여 넣어도 됩니다)', '[정상 행 바구니에 담기] 후 바구니에서 한 번에 신청합니다'],
      when: '몇 건 ~ 수십 건을 바로 등록하거나 고칠 때', note: '쓰던 내용은 이 브라우저에 자동 저장 · 단축키는 표 위 [⌨ 단축키]', l: [['excel-import.html', '많은 건 → 사전 엑셀 일괄'], ['dictionary.html', '있는지 먼저 → 통합 검색']],
      v: [{ if: () => !can('dict.request'), d: '표에 써서 사전 등록을 신청하는 화면입니다.', s: ['종류 탭을 골라 작성 양식을 봅니다', '어떤 칸을 써야 하는지 확인합니다', '등록이 필요하면 모델러 · 업무 담당자 · DA에게 요청합니다'], who: '보기만 가능 — 신청은 모델러 · 업무 담당자 · DA(사전 신청 권한 필요)', ro: 1, note: '', l: [['dictionary.html', '있는지 먼저 → 통합 검색']] }] },
    'candidates.html': { n: '후보 큐', d: '모델에서 사전에 없는 단어 · 용어를 쓰면 \'후보\'로 올라옵니다. DA가 검토해 사전에 넣을지 정합니다.',
      s: ['대기 후보를 열어 발생 위치(어느 모델의 어느 속성)와 비슷한 표준어 경고를 봅니다', '아래 세 가지 처리 중 하나를 고릅니다', '처리 결과는 요청자에게 앱 알림으로 가고, 상태 칩이 바뀝니다'],
      x: [{ h: '후보란?', items: [['어디서 오나', '모델러가 모델 · 표준 맞추기에서 사전에 없는 단어를 [후보 등록]하면 여기로 옵니다'], ['같은 이름', '여러 모델에서 올라와도 한 행으로 묶고, 발생 위치를 모두 보여 줍니다'], ['그동안', '사전에 등록되기 전까지 그 속성은 모델에서 미준수로 셉니다']] },
        { h: '처리 세 가지 (DA)', items: [['[… 신청으로 전환]', '후보 내용으로 채운 등록 신청서를 엽니다 → 결재 → 승인되면 \'등록 완료\', 모델 속성이 표준이 됩니다'], ['[기존 표준어 사용 안내]', '같은 뜻의 표준어가 이미 있을 때(노란 경고) — 요청자에게 안내하고, 발생 위치에 \'○○로 바꾸기\' 제안이 붙습니다'], ['[반려]', '사유를 꼭 남깁니다 — 속성은 미준수로 남고, 요청자가 다른 이름을 고릅니다']] },
        { h: '상태 뜻', items: [['대기', '아직 아무도 처리하지 않음'], ['신청 전환', '등록 신청이 결재 중'], ['등록 완료', '사전에 들어감 — 모델에서 바로 표준으로 씀'], ['반려 · 기존 표준어 안내', '닫힌 후보 — 필요하면 [다시 열기]']] }],
      when: '모델의 미준수 단어 · 용어를 정리할 때', who: '처리는 DA, 모델러는 내가 올린 후보의 상태 확인', note: '같은 이름을 이미 신청 중이면 새 신청 대신 [REQ-… 에 연결]이 나옵니다', l: [['dictionary.html', '비슷한 표준어 → 통합 검색']],
      v: [{ if: () => !can('cand.decide'), s: ['내가 올린 후보의 상태를 봅니다', '\'기존 표준어 안내\'면 안내된 표준어로 모델 속성을 고칩니다', '\'등록 완료\'면 모델에서 그 표준어를 그대로 씁니다'], who: '처리는 DA — 이 화면에서는 상태만 확인' }] },
    'dict-history.html': { n: '변경 내역', d: '결재로 사전에 반영된 변경 기록입니다. 누가 · 언제 · 무엇을 바꿨는지 봅니다.',
      s: ['작업(추가 · 변경 · 사용 중지 · 공표)과 기간으로 거르거나 신청번호로 찾습니다', '행을 열어 바뀌기 전 · 후를 비교하고 신청 문서로 갑니다', '기간을 \'직전 공표 이후\'로 두면 다음 공표에 묶일 변경이 보입니다'],
      when: '변경 이유를 추적하거나 공표를 준비할 때', who: '[공표]는 DA만 — 기관 사전의 제정 차수를 올립니다', l: [['approvals.html', '진행 중인 신청 → 결재함']] },
    'domain-groups.html': { n: '도메인 그룹 · 분류', d: '도메인을 묶는 상위 체계(도메인 그룹 → 도메인분류)를 관리합니다. 사전을 만들 때 가장 먼저 정합니다.',
      s: ['[그룹 추가]로 도메인 그룹을 만듭니다 — 결재 없이 사유만 남깁니다', '그룹 아래 [분류 추가 신청]으로 도메인분류를 신청합니다', '이어서 직접 등록에서 단어 → 도메인 → 용어 순서로 씁니다'],
      when: '사전을 처음 만들거나 새 업무 분야가 생길 때', who: '그룹 추가는 DA만, 분류 신청은 모델러 · 업무 담당자 · DA', note: '공통(행안부) 그룹 · 분류는 조회 전용 — 그 아래 기관 분류는 신청 가능', l: [['dict-grid.html', '단어 · 도메인 · 용어 쓰기 → 직접 등록']],
      v: [{ if: () => !can('dict.request') && !can('dict.group'), s: ['도메인그룹과 그 아래 도메인분류를 봅니다', '분류를 눌러 연결된 형식단어와 도메인을 봅니다', '추가 · 변경이 필요하면 DA에게 요청합니다'], who: '보기만 가능 — 그룹은 DA, 분류 신청은 모델러 · 업무 담당자 · DA', l: [] }] },
    'rules.html': { n: '검수 기준', d: '사전 항목 · 모델 이름의 길이 · 허용 문자 · 특수문자 · 위반 시 처리와 명명 규칙(단어 구분자 · 엔터티 분류어 등)입니다. 신청 · 엑셀 검사 · 표준 맞추기 · 준수율 · DDL이 이 기준으로 판정합니다.',
      s: ['규칙의 [수정]을 눌러 허용 문자 · 특수문자 · 최대 길이 · 위반 시 처리를 정하고 [값 검사]로 결과를 확인합니다', '[저장]하면 영향(신규 차단 · 재검사 대상)을 확인한 뒤 검수 기준 버전이 올라갑니다', '모델러는 규칙의 [제안]으로 DA에게 변경을 요청합니다'],
      when: '신청이 차단된 이유를 확인하거나 기관 표준을 정할 때', who: 'DA · Admin 수정 · 모두 조회 · 모델러 제안', note: '설정에 있던 검수 기준을 표준 사전으로 옮겼습니다 — 설정은 Admin 화면' },
    'import-excel.html': { n: '모델 엑셀 가져오기(정의서)', d: 'SWS 테이블 설계 양식(.xlsx)을 읽어 업무 영역의 엔터티 · 속성 · 관계를 만듭니다. 사전 엑셀 일괄(표준 사전 신청)과는 다른 화면입니다.',
      s: ['[양식 내려받기]로 양식을 받아 채우고 파일을 올립니다', '가져올 위치(새 업무 영역 · 기존 영역에는 추가만)를 고릅니다', '검사 · 미리보기에서 오류를 고치고 [가져오기] — 직후에는 [가져오기 취소]로 되돌릴 수 있습니다'],
      when: '기존 테이블 설계서로 ERD를 시작할 때', who: '모델러(담당 시스템)', note: '원본 이름 · 타입은 고치지 않고 가져옵니다 — 표준 판정은 가져온 뒤 표준 맞추기에서', l: [['import.html', 'DDL로 가져오기 → DDL 가져오기']] },
    'datatypes.html': { n: '데이터 타입 · 축약명', d: '도메인 이름에 들어가는 논리 타입과 축약명, 시스템마다 다른 물리 타입 규칙을 한곳에서 관리합니다.',
      s: ['[논리 타입 · 축약명] 탭에서 표준(1자) · 추가(2~3자) · DBMS 전용 타입과 사용처를 봅니다', '필요한 타입이 없으면 [타입 등록]으로 바로 추가합니다 — 결재 없이 사유와 감사 로그가 남습니다', '[시스템별 매핑] 탭에서 시스템을 고르고 길이 범위별 물리 타입을 정해 저장합니다'],
      when: '도메인을 만들기 전 · 새 DBMS 시스템을 등록한 뒤 · 모델러가 타입을 요청했을 때', who: '등록 · 매핑은 DA(매핑은 담당 시스템), 모델러는 [타입 추가 요청]', note: '사용 중인 축약명은 바꾸지 않습니다 — [새 축약명으로 옮기기]로 도메인 이름까지 함께 바꿉니다', l: [['dictionary.html?req=domain', '이 타입으로 도메인 만들기 → 도메인 신청'], ['settings.html#sys', '시스템 등록 → 설정 › 시스템']],
      v: [{ if: () => !can('type.add'), s: ['쓸 수 있는 논리 타입과 시스템별 물리 타입을 봅니다', '맞는 타입이 없으면 [타입 추가 요청]을 보냅니다', '등록되면 알림이 오고, 모델의 도메인 칸 목록에 나타납니다'], who: '보기 · 요청만 — 등록은 DA · Admin', l: [] }] },
    'std-common.html': { n: '공통표준 · 행정표준코드', d: '행안부 공통표준 판과 행정표준코드를 봅니다. 원문은 못 고치고, 새 판은 신청으로 반영합니다.',
      s: ['[행정표준코드] 탭에서 코드와 코드값을 찾아봅니다', '새 판이 나오면 [새 판 반영]에서 원본을 올려 지금 판과 비교합니다', '반영할 차이를 골라 신청을 올립니다 — 최종 승인 뒤 반영됩니다'],
      when: '행안부가 새 판을 배포했을 때 · 공통 코드값을 확인할 때', who: '새 판 신청은 DA · Admin만', note: '기관 항목과 충돌하면 DA가 따로 정리 · 폐기 항목은 지우지 않고 사용 중지로', l: [['dict-history.html', '반영 결과 → 변경 내역']] },
    'approvals.html': { n: '결재함', d: '표준 사전 신청 · 모델 확정 같은 결재 문서를 처리하고, 내가 올린 신청이 어디까지 갔는지 봅니다.',
      s: ['[대기함]에서 지금 내 차례인 문서를 엽니다(기한을 넘기면 일수가 빨갛게)', '내용 · 비교를 확인하고 [승인]하거나 의견을 남겨 [반려]합니다', '내가 올린 문서는 [내 신청]에서 보고, 결재가 끝나기 전이면 [회수]합니다'],
      x: [{ h: '함 구분', items: [['대기함', 'DA · 기관 담당자의 지금 차례 문서'], ['내 신청', '내가 올린 문서 — 단계 · 결과 확인, 회수'], ['참조함', '참조자로 지정된 문서 — 읽기만'], ['집계', '처리 건수 · 기간(권한 있는 사람만)']] },
        { h: '결재 흐름', items: [['DA 승인', '표준 검토 — 모든 문서에 필수'], ['업무 검토', '업무 담당자 — 그 업무 영역에 할당된 사람이 있을 때 모델 확정 문서만'], ['최종 승인', '기관 담당자 — 설정에서 켠 문서만'], ['승인할 때 재검사', '미준수가 다시 생겼으면 승인되지 않고 이력에 남습니다'], ['반려 · 회수', '반려는 의견 필수, 회수는 사유 필수'], ['목록의 단계 점', '신청 → DA 승인 → (업무 검토) → 최종 승인 — 채운 점 완료 · 파란 고리 지금 · 빈 고리 대기 · ✕ 반려 · 짧은 막대 진행 안 함 · 회색 굵은 고리 회수로 멈춤']] }],
      when: '결재 알림을 받았거나 내 신청이 어디까지 갔는지 볼 때', who: '승인 · 반려는 그 단계 결재자, 회수는 신청자', l: [['dict-history.html', '반영된 결과 → 표준 사전 변경 내역']],
      v: [{ if: () => !(ME.has('da') || ME.has('owner') || ME.has('biz')), s: ['[내 신청]에서 올린 문서의 단계를 봅니다', '반려되면 의견을 보고 고쳐서 다시 신청합니다', '결재가 끝나기 전이면 [회수]로 거둘 수 있습니다'], who: '결재 역할이 없어 [내 신청] · [참조함]만 봅니다' }] },
    'settings.html': { n: '설정', d: '기관 · 사업 · 시스템 · 사용자 역할 · 권한을 정합니다. 검수 기준 · 데이터 타입은 표준 사전에서 관리합니다. 바꾼 내용은 감사 로그에 남습니다.',
      s: ['위 탭에서 고칠 곳을 고릅니다', '값을 바꾸면 탭에 점이 붙고 아래 [저장] 막대가 나타납니다 — [변경 보기]로 무엇이 바뀌었는지 봅니다', '[저장](Ctrl+S)으로 반영하거나 [되돌리기]로 마지막 저장값으로 돌립니다'],
      when: '처음 도입할 때 · 사람이나 결재선이 바뀔 때', who: 'Admin만 — 다른 역할은 이 화면을 열 수 없습니다', l: [['audit.html', '바꾼 기록 → 감사 로그']],
      // the panel follows the open tab — what this tab decides, in its own words
      tabSel: '.tabs button[data-tab]',
      t: {
        org: { n: '설정 · 기관', d: '기관 전체에 같이 적용되는 결재 · 운영 규칙을 정합니다.',
          s: ['결재선(사전 신청 최종 승인 · 결재선 템플릿 · 자기 승인)을 정합니다', '운영 목표(준수율 목표 · 결재 기한)와 메일 알림을 정합니다', '아래 [저장] — 다음 신청부터 적용되고 감사 로그에 남습니다'],
          x: [{ h: '이 탭의 항목', items: [['기관', '기관명 · 로고 — 상단 바와 산출물에 표시'], ['사전 신청 최종 승인', '켜면 DA 승인 뒤 기관 담당자가 한 번 더 승인'], ['운영 목표', '홈 · 통계의 준수율 목표선과 ‘기한 넘김’ 기준 일수'], ['결재선 템플릿', '문서 종류별 결재 단계 — 신청자는 단계를 지울 수 없고 참조자만 추가'], ['사업 · 외부 계정', '외주 · 감리 계정이 속하는 사업 · 기간 — [사업 종료]로 인계 뒤 일괄 중지']] },
            { h: ' ', items: [['도메인 그룹 · 분류', '표준 사전 › 도메인 그룹 · 분류에서 관리 — 여기서는 현황만'], ['자기 승인', '허용(사유 필수 · 감사 로그 표시) / 비허용(다른 결재자가 승인)'], ['메일 알림', '결재선 담당자에게만 — 나머지는 앱 알림']] }],
          when: '기관 결재 규칙이나 목표가 바뀔 때', note: '오른쪽 칸의 ‘마지막 변경’에 누가 · 언제 바꿨는지 보입니다' },
        sys: { n: '설정 · 시스템', d: '시스템(DB)마다 다른 물리 설계 규칙을 정합니다. 위쪽에서 시스템을 골라 하나씩 정합니다.',
          s: ['정할 시스템을 고릅니다', '대상 DBMS · 명명 템플릿 · 데이터타입 매핑 · 시스템 컬럼을 정합니다', '모델 확정 최종 승인을 업무 영역별로 켜고 끕니다'],
          x: [{ h: '이 탭의 항목', items: [['대상 DBMS', '타입 매핑 · 이름 길이 · 예약어 정책의 기준(예: Oracle 19c)'], ['명명 템플릿', '표준 물리명 + 분류어 접미로 테이블 · 컬럼 이름 생성'], ['데이터타입 매핑', '도메인의 논리 타입 → 이 DBMS의 물리 타입(축약명은 도메인 이름 생성에 사용)']] },
            { h: ' ', items: [['시스템 컬럼', '물리 반영 때 모든 테이블에 붙는 공통 컬럼(등록일시 등) — 표준 용어로만'], ['모델 확정 최종 승인', '업무 영역별로 기관 담당자 승인 추가'], ['업무 영역', '목록만 보입니다 — 새 영역은 시스템 홈에서 만듭니다']] }],
          when: '새 시스템을 들이거나 DBMS · 명명 규칙이 바뀔 때', note: '바꾼 규칙은 다음 DDL 만들기 · 물리 반영부터 적용됩니다' },
        users: { n: '설정 · 사용자 · 역할', d: '사용자 계정과 역할(모델러 · DA · 기관 담당자 · 관리자), 담당 시스템, 로그인 방식을 관리합니다.',
          s: ['[사용자 등록]으로 계정을 만들고 역할 · 담당 시스템을 고릅니다', '행을 눌러 수정 · 비밀번호 초기화 · 사용 중지 · 잠금 해제를 합니다', '위쪽 ‘인증 방식’에서 ID/비밀번호 · SSO 로그인을 고릅니다'],
          x: [{ h: '역할', items: [['모델러', '모델 편집 · 표준 사전 신청 · 후보 등록'], ['DA', '표준 검토 · 결재(DA 승인) · 후보 처리'], ['기관 담당자', '최종 승인 · 조회'], ['관리자', '설정 · 사용자 관리 · 감사 로그']] },
            { h: '지키는 규칙', items: [['역할 겹침', '여러 역할을 가지면 할 수 있는 일을 합칩니다'], ['담당 시스템', '시스템 범위인 일은 담당 시스템에서만(전체 = 모든 시스템)'], ['스스로 바꾸기', '자기 역할 · 계정 상태는 스스로 못 바꿈, 마지막 관리자는 뺄 수 없음'], ['임시 비밀번호', '한 번만 보입니다 — 24시간 안에 첫 로그인해서 바꿔야 함']] }],
          when: '사람이 오거나 떠날 때 · 담당 업무가 바뀔 때', note: '권한을 빼면 그 사람의 열린 세션이 끝납니다 · 바꾼 기록은 감사 로그 ‘역할 · 권한’에' },
        perms: { n: '설정 · 권한표', d: '역할마다 할 수 있는 일을 한눈에 보는 조회 전용 표입니다. 바꾸려면 [사용자 · 역할]에서 사람의 역할을 바꿉니다.',
          s: ['행(할 수 있는 일)과 열(역할)이 만나는 칸에서 허용 여부를 봅니다', '‘담당 시스템’ 표시가 있는 일은 그 사람의 담당 시스템에서만 됩니다', '아래 ‘함께 지키는 규칙’에서 역할 겸임 · 자기 승인 규칙을 확인합니다'],
          when: '누가 무엇을 할 수 있는지 설명하거나 점검할 때', note: '자기 승인 허용 여부는 [기관] 탭에서 정합니다', l: [['audit.html', '역할 변경 기록 → 감사 로그']] }
      } },
    'mypage.html': { n: '마이페이지', d: '내 계정 · 내 신청과 작업 · 알림 · 보안 · 화면 환경을 한곳에서 봅니다. 바꾼 값은 나에게만 적용됩니다.',
      s: ['위 탭에서 볼 곳을 고릅니다', '프로필 · 알림 설정의 값을 바꾸면 탭에 점이 붙고 아래 [저장] 막대가 나타납니다(Ctrl+S)', '[저장]으로 반영하거나 [되돌리기]로 마지막 저장값으로 돌립니다'],
      when: '연락처가 바뀌었을 때 · 알림이 너무 많을 때 · 내 신청이 어디까지 갔는지 볼 때', who: '모든 사용자 — 내 계정만 보입니다', l: [['approvals.html?box=mine', '신청 전체 → 결재함 › 내 신청']],
      tabSel: '.tabs button[data-tab]',
      t: {
        profile: { n: '마이페이지 · 프로필', d: '연락처와 표시 이름을 고칩니다. 회사 · 부서 · 이름 · 역할은 관리자가 바꿉니다.',
          s: ['전화번호 · 이메일 · 표시 이름을 고칩니다', '아래 [저장] — 형식이 맞지 않으면 칸 아래에 이유가 보입니다', '역할이나 담당 시스템이 더 필요하면 [역할 변경 요청]'],
          x: [{ h: '이 탭의 항목', items: [['연락처', '결재 알림 메일이 가는 주소 — 바꾸면 감사 로그에 남음'], ['표시 이름', '결재 문서 · 공동 편집 커서에 보이는 이름'], ['역할 변경 요청', 'Admin에게 알림으로 전달 — 처리 결과도 알림으로']] }],
          note: '자기 역할은 스스로 바꿀 수 없습니다' },
        mine: { n: '마이페이지 · 내 신청', d: '내가 올린 결재 문서 최근 5건과 진행 위치를 봅니다.',
          s: ['‘현재 단계’ 점으로 신청 → DA → 최종 중 어디인지 봅니다', '‘보완 필요’면 [열기]로 사유를 보고 고쳐 다시 올립니다', '전체 목록은 결재함 › 내 신청에서 봅니다'],
          note: '건수는 결재함 · 사용자 메뉴와 같은 규칙으로 셉니다' },
        work: { n: '마이페이지 · 내 작업', d: '내가 만든 결재 문서 · 엑셀 묶음 · 후보 등록 · 설정 변경을 시간순으로 모았습니다.',
          s: ['최근 작업부터 봅니다', '[열기]로 그 작업의 화면으로 갑니다', '지금 내 차례인 결재는 결재함에서 봅니다'] },
        notify: { n: '마이페이지 · 알림 설정', d: '알림 종류마다 앱 알림과 메일을 켜고 끕니다.',
          s: ['종류별로 앱 알림 · 메일 칸을 고릅니다', '‘필수’는 기관 정책이라 끌 수 없습니다', '아래 [저장] — 끈 종류는 앞으로 알림 목록에 오지 않습니다'],
          note: '메일은 결재선 담당자에게만 갑니다' },
        security: { n: '마이페이지 · 보안', d: '비밀번호와 접속 중인 세션을 관리합니다. 여기 버튼은 누르는 즉시 적용됩니다.',
          s: ['자체 계정이면 지금 비밀번호와 새 비밀번호를 넣고 [비밀번호 변경]', '모르는 세션이 있으면 [로그아웃]', '최근 로그인 기록을 확인합니다'],
          note: 'SSO 계정은 기관 통합 인증에서 비밀번호를 바꿉니다' },
        env: { n: '마이페이지 · 환경', d: '테마 · 표 밀도 · 시작 화면 · 단축키를 나에게 맞춥니다.',
          s: ['이 탭은 모두 고르면 바로 적용됩니다 — 저장할 필요가 없습니다', '테마 · 표 밀도 · 단축키는 지금 화면에 바로 반영됩니다', '시작 화면은 다음 로그인부터 적용됩니다'] }
      } },
    'audit.html': { n: '감사 로그', d: '누가 · 언제 · 무엇을 했는지 남는 기록입니다. 고치거나 지울 수 없고 5년 동안 보관합니다.',
      s: ['검색창과 종류 칩으로 찾을 기록을 좁힙니다', '기간(최근 30일 · 1년 · 전체)을 고릅니다', '점검 자료가 필요하면 [엑셀]로 내려받습니다'],
      x: [{ h: '종류 칩', items: [['자기 승인', '신청자가 자기 문서를 직접 승인한 경우(설정에서 허용했을 때)'], ['영구 삭제', '사전 항목을 지운 기록 — 사유와 함께'], ['결재', '승인 · 반려 · 회수'], ['역할 · 권한', '역할 부여 · 회수, 담당 시스템 변경'], ['설정', '설정 화면에서 바꾼 값'], ['더보기', '표준 사전 반영 · 모델 확정']] }],
      when: '변경의 책임자를 확인하거나 감사 · 점검 자료를 낼 때', who: 'DA · Admin 등 감사 권한이 있는 사람', l: [['dict-history.html', '사전 내용 변화 → 표준 사전 변경 내역'], ['approvals.html', '결재 문서 → 결재함']] },
    'ops-status.html': { n: '시스템 상태', d: '서비스가 5분마다 스스로 확인한 결과입니다 — 서비스 응답 · 백업 · 저장 공간 · 작업 대기열 · 인증서. 관제 시스템이 아니며, 서버 전체가 멈추면 이 화면도 열리지 않습니다.',
      s: ['맨 위 한 줄로 지금 할 일이 있는지 봅니다', '열린 알림에서 무엇을 해야 하는지 읽고 [확인]을 누르면 24시간 다시 알림이 멈춥니다', '원인이 해결되면 알림은 자동으로 닫힙니다'],
      x: [{ h: '표시', items: [['오래됨', '마지막 확인이 15분보다 오래됨 — 확인 작업이 멈췄을 수 있음'], ['확인 안 됨', '값을 읽지 못했거나 아직 검증되지 않음(복구 가능 시점은 복구 시험으로 확인된 경우에만 시각으로 표시)'], ['주의 · 장애', '저장 공간 70% · 80%, 인증서 60일 · 30일 전, 1시간 재시작 3번 초과 등']] }],
      when: '백업 실패 · 저장 공간 부족 알림을 받았거나 정기 점검할 때', who: 'Admin(설정 권한)', l: [['settings.html', '메일 · 알림 받는 사람 → 설정'], ['audit.html', '알림 확인 기록 → 감사 로그']] }
  };
  // folded by default and costs no height: a [ⓘ 화면 안내] button at the right end of the 사전 tab bar opens the panel under it.
  // the panel stays open only where the user opened it (dbm-guide-<id>[file] = 1) · ? key toggles (outside text fields)
  function pageGuide(tabs, after) {
    const base = PAGE_GUIDE[curFile()]; if (!base || !tabs || document.querySelector('.pguide')) return;
    after = after || tabs;   // the button goes at the end of 'tabs' (a tab row or the page head), the panel opens right under 'after'
    const g = Object.assign({}, base, (base.v || []).find(x => x.if()) || {});
    window.__pgRo = false;   // folded by default → the screen keeps its own read-only banner
    const K = 'dbm-guide-' + ME.id, file = curFile(), open = J(K, {})[file] === 1;
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'pg-btn'; btn.setAttribute('aria-controls', 'pg-panel');
    tabs.appendChild(btn);
    const box = document.createElement('section'); box.className = 'pguide' + (g.ro ? ' ro' : ''); box.id = 'pg-panel';
    const tabNow = () => { const b = g.tabSel && document.querySelector(g.tabSel + '.on'); return b && g.t && g.t[b.dataset.tab] ? b.dataset.tab : null; };
    let shown = null;
    const draw = () => { const tk = tabNow(); if (shown !== null && tk === shown) return; shown = tk; const G = Object.assign({}, g, tk ? g.t[tk] : {});
    const meta = [['언제', G.when], ['누가', G.who], ['참고', G.note]].filter(x => x[1]);
    box.setAttribute('aria-label', `${G.n} 화면 안내`);
    box.innerHTML = `<div class="pg-line"><i data-ic=info data-s=14 aria-hidden="true"></i><p class="pg-d">${G.d}</p>
        <button type="button" class="iconbtn sm pg-x" aria-label="화면 안내 접기" title="접기 (?)"><i data-ic=up data-s=14></i></button></div>
      <ol class="pg-steps">${G.s.map(x => `<li>${x}</li>`).join('')}</ol>
      ${(G.x || []).length ? `<div class="pg-x3">${G.x.map(sec => `<div class="pg-sec"><h3>${sec.h}</h3><dl>${sec.items.map(([t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join('')}</dl></div>`).join('')}</div>` : ''}
      <div class="pg-meta">${meta.map(([k, t]) => `<span><b>${k}</b>${t}</span>`).join('')}${(G.l || []).length ? `<span class="pg-links">${G.l.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</span>` : ''}</div>`;
    const x = box.querySelector('.pg-x'); if (x) x.addEventListener('click', () => { set(false, true); btn.focus(); }); };
    draw(); after.insertAdjacentElement('afterend', box);
    if (g.tabSel) { const row = document.querySelector(g.tabSel) && document.querySelector(g.tabSel).parentElement; if (row) new MutationObserver(draw).observe(row, { attributes: true, subtree: true, attributeFilter: ['class'] }); }   // switching tabs redraws the panel
    const set = (o, save) => { box.hidden = !o; btn.setAttribute('aria-expanded', o); btn.innerHTML = `<i data-ic=info data-s=14></i>화면 안내<i data-ic=${o ? 'up' : 'down'} data-s=12></i>`; btn.title = o ? '화면 안내 접기 (?)' : '이 화면에서 무엇을 하는지 · 사용 방법 (?)';
      if (save) { const s2 = J(K, {}); s2[file] = o ? 1 : 0; S(K, s2); } };
    set(open, false);
    btn.addEventListener('click', () => set(box.hidden, true));
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { set(false, true); btn.focus(); } });
    document.addEventListener('keydown', e => { if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"]'))) return; e.preventDefault(); set(box.hidden, true); if (!box.hidden) box.querySelector('.pg-x').focus(); });
  }
  const DICT_TABS = [['dictionary.html', '통합 검색'], ['excel-import.html', '사전 엑셀 일괄', ['uploads.html']], 0, ['dict-grid.html', '직접 등록'], 0, ['candidates.html', '후보 큐'], ['dict-history.html', '변경 내역'], 0, ['domain-groups.html', '도메인 그룹 · 분류'], ['datatypes.html', '데이터 타입 · 축약명'], ['std-common.html', '공통표준 · 행정표준코드'], ['rules.html', '검수 기준']];
  const SCREENS = [
    { file: 'home.html', ids: 'SC-55', name: '홈', menu: '홈', docs: [['02 §1 화면 목록', D.flows], ['06 §3 새 화면 명세', D.plan]], states: [['김모델(모델러 · DA)', 'home.html?as=kim'], ['박설계(모델러)', 'home.html?as=park'], ['이현업(기관 담당자)', 'home.html?as=hyun']] },
    { file: 'dictionary.html', ids: 'SC-10 · PN-11 · PN-12', name: '표준 사전 통합 검색 · 상세 · 등록 신청', menu: '표준 사전', docs: [['02 §3.1~3.2', D.flows], ['30 MD-01~12 사전 규칙', D.meta], ['07 E6 검색', D.excel], ['23 §6-1 검색 숫자', D.perf]], states: [['기본(최근 변경)', 'dictionary.html'], ['도메인 신청', 'dictionary.html?req=domain'], ['편집용 내려받기', 'dictionary.html#download'], ['검색: 산출', 'dictionary.html?q=산출']] },
    { file: 'dict-history.html', ids: 'SC-16', name: '표준 사전 변경 내역 · 공표', menu: '표준 사전', docs: [['07 E5 버전·이력', D.excel], ['30 MD-23', D.meta]], states: [['전체', 'dict-history.html'], ['미공표만', 'dict-history.html?unpub=1']] },
    { file: 'excel-import.html', ids: 'SC-13', name: '사전 엑셀 일괄(왕복 편집)', menu: '표준 사전', docs: [['02 §3.3', D.flows], ['07 E1~E4 왕복 편집', D.excel], ['30 MD-08·09', D.meta], ['23 §6-4 행 상한', D.perf]], states: [['1단계부터(실제 작업)', 'excel-import.html'], ['5단계 예시(저장 안 함)', 'excel-import.html?step=5'], ['신청된 묶음 열람', 'excel-import.html?resume=UP-2026-0007'], ['반영본 확인', 'excel-import.html?verify=UP-2026-0007']] },
    { file: 'dict-grid.html', ids: 'SC-11', name: '직접 등록', menu: '표준 사전', docs: [['30 MD-13~19', D.meta]], states: [['단어 탭', 'dict-grid.html'], ['바구니 고치기', 'dict-grid.html?mode=basket']] },
    { file: 'domain-groups.html', ids: 'SC-17', name: '도메인 그룹 · 분류', menu: '표준 사전', docs: [['30 MD-02·03', D.meta]], states: [['DA(이데이터)', 'domain-groups.html?as=lee'], ['모델러(조회)', 'domain-groups.html?as=park']] },
    { file: 'rules.html', ids: 'SC-43', name: '검수 기준', menu: '표준 사전', docs: [['29 RBAC 2차 검토', '../29-rbac-r2.md'], ['15 역할 · 권한', '../15-rbac.md']], states: [['DA(이데이터) — 고침', 'rules.html?as=lee'], ['모델러(박설계) — 읽기', 'rules.html?as=park']] },
    { file: 'datatypes.html', ids: 'SC-19', name: '데이터 타입 · 축약명', menu: '표준 사전', docs: [['27 데이터 타입 · 축약명', '../27-datatype-abbreviation.md']], states: [['DA(이데이터)', 'datatypes.html?as=lee'], ['모델러(요청)', 'datatypes.html?as=park'], ['요청 처리', 'datatypes.html?as=lee#reqs']] },
    { file: 'std-common.html', ids: 'SC-18', name: '공통표준 · 행정표준코드', menu: '표준 사전', docs: [['30 v1.5~1.6', D.meta]], states: [['DA(이데이터)', 'std-common.html?as=lee']] },
    { file: 'uploads.html', ids: 'SC-15', name: '업로드 이력', menu: '표준 사전', docs: [['07 E4', D.excel]], states: [['전체', 'uploads.html'], ['UP-2026-0007', 'uploads.html?b=UP-2026-0007']] },
    { file: 'candidates.html', ids: 'SC-14', name: '후보 큐', menu: '표준 사전', docs: [['02 §3.4', D.flows], ['30 MD-42·43', D.meta]], states: [['DA로 보기', 'candidates.html?as=lee'], ['모델러로 보기', 'candidates.html?as=park']] },
    { file: 'approvals.html', ids: 'SC-20 · PN-21 · MO-22 · MO-23', name: '결재함 · 문서 상세 · 자기 승인 · 반려', menu: '결재', docs: [['02 §4 결재 흐름', D.flows], ['30 MD-20~27', D.meta]], states: [['대기함(김모델)', 'approvals.html'], ['엑셀 문서', 'approvals.html?doc=REQ-2026-0016'], ['모델 확정(리스크 v2)', 'approvals.html?doc=REQ-2026-0011'], ['최종 승인 차례(이현업)', 'approvals.html?doc=REQ-2026-0010&as=hyun'], ['완료 문서', 'approvals.html?doc=REQ-2026-0007']] },
    { file: 'db-catalog.html', ids: 'SC-50', name: 'DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수)', menu: '시스템', docs: [['고객 피드백 C1 계약', '../review/customer-feedback-1201/03-c1-contract.md'], ['C2 계약', '../review/customer-feedback-1201/05-c2-contract.md'], ['C3 계약', '../review/customer-feedback-1201/12-c3-contract.md'], ['수집 방식 플랜', '../review/customer-feedback-1201/02-db-catalog-plan.md']], states: [['수집(모델러 김모델)', 'db-catalog.html?system=RQMS'], ['수집 이력', 'db-catalog.html?system=RQMS&tab=hist'], ['테이블 · 컬럼', 'db-catalog.html?system=RQMS&tab=tables'], ['Admin(이데이터) — 원천 관리', 'db-catalog.html?system=RQMS&as=lee'], ['기관 담당자(이현업) — 보기만', 'db-catalog.html?system=RQMS&as=hyun'], ['판 없음(통합ERP)', 'db-catalog.html?system=ERP'], ['모델 비교(확정본)', 'db-catalog.html?system=RQMS&tab=match'], ['모델 비교(작업본 · 다름만)', 'db-catalog.html?system=RQMS&tab=match&basis=work&mf=diff'], ['표준 준수', 'db-catalog.html?system=RQMS&tab=conform'], ['DDL 파일 미리보기(C3)', 'db-catalog.html?system=RQMS&demo=ddl'], ['모델로 가져오기 창(C3)', 'db-catalog.html?system=RQMS&tab=match&imp=RQMS.CD_M'], ['기관 담당자 — 가져오기 숨김(C3)', 'db-catalog.html?system=RQMS&tab=match&as=hyun'], ['삭제한 시스템 보관(Admin, C3)', 'db-catalog.html?archive=1&as=lee'], ['보관 — 볼 권한 없음(모델러, C3)', 'db-catalog.html?archive=1']] },
    { file: 'system.html', ids: 'SC-30', name: '시스템 홈', menu: '시스템', docs: [['02 §1', D.flows]], states: [['요구사항관리', 'system.html']] },
    { file: 'model.html', ids: 'SC-31 · PN-32 · PN-33 · PN-31G · PN-39 · PN-35 · PN-38', name: '모델(ERD 캔버스 · 사전 패널 · 엔터티 패널 · 표 보기 · 모델 검토 · 게이트 A · 확정 신청)', menu: '시스템', docs: [['03 ERD 편집기', D.erd], ['02 §5.1~5.4·5.7', D.flows], ['22 §6 SWS 비교 결정', D.sws], ['23 §6-2·5·6 캔버스 숫자', D.perf]], states: [['요구사항·프로젝트(편집)', 'model.html'], ['리스크(검토 중)', 'model.html?area=risk'], ['v4 확정본 사본', 'model.html?area=rq&snap=REQ-2026-0003'], ['예시: 미준수 해결 후(조회 전용)', 'model.html?state=resolved']] },
    { file: 'standardize.html', ids: 'SC-34', name: '표준 맞추기', menu: '시스템', docs: [['02 §5.3', D.flows], ['30 MD-42·50~55', D.meta]], states: [['요구사항·프로젝트', 'standardize.html'], ['예외만', 'standardize.html?f=ex'], ['DDL 가져오기 직후', 'standardize.html?from=import'], ['리스크(대상 없음)', 'standardize.html?area=risk']] },
    { file: 'term-wizard.html', ids: 'SC-35', name: '용어 자동분석(모델 → 용어 → 모델)', menu: '시스템', docs: [['30 MD-56', D.meta]], states: [['요구사항·프로젝트', 'term-wizard.html?area=rq'], ['인사관리', 'term-wizard.html?area=e_hr']] },
    { file: 'import-excel.html', ids: 'SC-36a', name: '모델 엑셀 가져오기(정의서 · 테이블 설계 → 모델)', menu: '시스템', docs: [['26 엑셀로 ERD 시작하기', '../26-erd-excel-import.md']], states: [['기본', 'import-excel.html'], ['오류 예시', 'import-excel.html']] },
    { file: 'import.html', ids: 'SC-36', name: '가져오기(DDL → 모델)', menu: '시스템', docs: [['02 §5.6', D.flows]], states: [['기본', 'import.html']] },
    { file: 'ddl.html', ids: 'SC-37 · PN-37', name: 'DDL 출력 · 게이트 B · DBMS 비교', menu: '시스템', docs: [['02 §5.5', D.flows]], states: [['기본', 'ddl.html']] },
    { file: 'outputs.html', ids: 'SC-38', name: '산출물', menu: '시스템', docs: [['05 §8 DA# 비교', D.da]], states: [['테이블 정의서', 'outputs.html?k=tbl']] },
    { file: 'settings.html', ids: 'SC-40 · SC-41 · SC-42', name: '설정(기관 · 사업 · 시스템 · 사용자 · 역할)', menu: '관리', docs: [['02 §6 설정 흐름', D.flows]], states: [['기관(이데이터 Admin)', 'settings.html?as=lee'], ['시스템', 'settings.html?as=lee#sys'], ['Admin 아님 → 403', 'settings.html?as=kim']] },
    { file: 'audit.html', ids: 'SC-58', name: '감사 로그', menu: '관리', docs: [['06 §3', D.plan]], states: [['DA로 보기', 'audit.html?as=lee']] },
    { file: 'ops-status.html', ids: 'SC-OPS', name: '시스템 상태', menu: '관리', docs: [['arch 04 §3.7', '../../arch/04-ops-self-check-plan.md']], states: [['정상', 'ops-status.html?state=ok'], ['주의', 'ops-status.html?state=warn'], ['장애', 'ops-status.html?state=fail'], ['확인 안 됨', 'ops-status.html?state=stale'], ['점검 중(정적 페이지)', 'maintenance.html']] },
    { file: 'mypage.html', ids: 'SC-51 · PN-50', name: '마이페이지 · 사용자 메뉴', menu: '사용자', docs: [['06 §3', D.plan]], states: [['프로필', 'mypage.html'], ['내 신청', 'mypage.html#mine'], ['알림 설정', 'mypage.html#notify']] },
    { file: 'login.html', ids: 'SC-56', name: '로그인', menu: '공통', docs: [['06 §3', D.plan]], states: [['처음 로그인', 'login.html'], ['세션 만료 후 복귀', 'login.html?from=model.html%3Farea%3Drq&expired=1'], ['SSO 실패', 'login.html?fail=1']] },
    { file: 'error.html', ids: 'SC-57', name: '오류·안내', menu: '공통', docs: [['06 §3', D.plan]], states: [['403', 'error.html?code=403&need=Admin&what=설정'], ['404', 'error.html?code=404'], ['500', 'error.html?code=500'], ['점검', 'error.html?code=maint'], ['로그아웃', 'error.html?code=logout'], ['세션 만료', 'error.html?code=expired&from=model.html%3Farea%3Drq'], ['500 오류 ID 복사', 'error.html?code=500']] }
  ];
  /* decisions made after the v7.1 freeze that the screens do not show yet (22 §6 · 23 §6 · 03 §13.1 · 06 남은 범위) */
  const TODO = {
    'dictionary.html': [['사전 목록 가상화(행 40개만 그림) — 목업은 일부만 표시, 구현 단계', '23 §6-3'], ['상세 패널 재검토 사유를 진단 코드 목록으로', '30 v1.2 ⑥']],
    'excel-import.html': [['결과 표 가상화 — 구현 단계', '23 §6-3']],
    'model.html': [['카드 안 편집은 속성 추가·이름 바꾸기만, 나머지는 오른쪽 패널', '03 §0'], ['관계선을 FK 속성 행에 붙이기(컬럼 단위)', '22 §6-5'], ['부모 PK를 자식에 끌어다 놓아 키 전달', '22 §6-5'], ['ERD 편집 완결(남은 범위)', '06 남은 범위']],
    'import-excel.html': [['서버 검증 · 대용량 파일 · 동시 편집 잠금 — 구현 단계', '26 §3']],
    'settings.html': [['T11 가져오기·출력 결과물 / T12 운영·관리 테마', '06 남은 범위']]
  };
  SCREENS.forEach(s => { s.todo = TODO[s.file] || []; });
  window.SCREENS = SCREENS; window.SCREEN_DOCS = D;
  const curFile = () => (location.pathname.split('/').pop() || 'index.html');
  /* per-screen review notes — kept across ↺ reset; exported as markdown for planning */
  const getNotes = () => J('dbm-notes', {});
  const saveNotes = n => S('dbm-notes', n);
  window.getNotes = getNotes;
  window.notesMarkdown = () => { const n = getNotes(); const rows = []; SCREENS.forEach(s => (n[s.file] || []).forEach(x => rows.push(`| ${s.ids} | ${s.name} | ${x.done ? '✅' : '☐'} | ${x.text.replace(/\|/g, '\\|').replace(/\n/g, '<br>')} | ${x.by} · ${x.at} |`))); return rows.length ? `| 화면 | 이름 | 처리 | 메모 | 작성 |\n|---|---|---|---|---|\n${rows.join('\n')}` : '(메모 없음)'; };
  function screenPanel() {
    const f = curFile(); const i = SCREENS.findIndex(s => s.file === f); const s = SCREENS[i];
    const p = document.getElementById('scr-panel'); if (!p) return;
    if (!s) { p.innerHTML = '<div class="scr-b">이 화면은 화면 목록에 없습니다.</div>'; return; }
    const prev = SCREENS[(i - 1 + SCREENS.length) % SCREENS.length], next = SCREENS[(i + 1) % SCREENS.length];
    const notes = getNotes()[f] || [];
    p.innerHTML = `<div class="scr-h"><div><span class="badge">${s.menu}</span> <b class="mono">${s.ids}</b></div><button class="iconbtn" id="scr-x" aria-label="화면 정보 닫기" style="width:26px;height:26px">${ICON.x}</button></div>
      <div class="scr-b">
        <div class="scr-name">${s.name}</div>
        <div class="scr-sec">상태별 바로가기</div><div class="scr-links">${s.states.map(([l, u]) => `<a href="${u}">${l}</a>`).join('')}</div>
        <div class="scr-sec">관련 설계 문서</div><div class="scr-links">${s.docs.map(([l, u]) => `<a href="${u}" target="_blank" rel="noopener">${l}<i data-ic=ext data-s=12 aria-hidden="true"></i></a>`).join('')}</div>
        <div class="scr-sec">설계 결정 반영 대기 <span class="badge">${s.todo.length}</span> <span class="caption muted">목업 동결 뒤 결정 — 아직 화면에 없음</span></div>
        ${s.todo.length ? `<ul class="scr-todo">${s.todo.map(([t, r]) => `<li>${t} <span class="caption faint">${r}</span></li>`).join('')}</ul>` : '<div class="caption muted">없음</div>'}
        <div class="scr-sec">검토 메모 <span class="caption muted">${notes.filter(x => !x.done).length}건 남음 · 이 브라우저에 저장(↺ 초기화에도 유지)</span></div>
        <div class="scr-notes">${notes.map((x, k) => `<div class="scr-note ${x.done ? 'done' : ''}"><label><input type="checkbox" data-nd="${k}" ${x.done ? 'checked' : ''} aria-label="처리 표시"></label><div class="grow"><div class="t">${escHtml(x.text).replace(/\n/g, '<br>')}</div><div class="caption faint">${escHtml(x.by)} · ${escHtml(x.at)}</div></div><button class="btn ghost sm" data-nx="${k}" aria-label="메모 삭제">삭제</button></div>`).join('') || '<div class="caption muted">아직 메모가 없습니다.</div>'}</div>
        <textarea class="input" id="scr-text" rows="3" placeholder="이 화면에서 고칠 점·확인할 점 (Ctrl+Enter 추가)"></textarea>
        <div class="flex" style="margin-top:6px"><button class="btn sm" id="scr-export">전체 메모 복사(마크다운)</button><span class="grow"></span><button class="btn sm primary" id="scr-add">메모 추가</button></div>
      </div>
      <div class="scr-f"><a href="${prev.file}">← ${prev.ids.split(' · ')[0]} ${prev.name.split('(')[0]}</a><a href="index.html">목업 지도</a><a href="${next.file}">${next.ids.split(' · ')[0]} ${next.name.split('(')[0]} →</a></div>`;
    p.querySelector('#scr-x').onclick = () => toggleScreenPanel(false);
    const add = () => { const v = p.querySelector('#scr-text').value.trim(); if (!v) return; const n = getNotes(); (n[f] = n[f] || []).push({ text: v, at: now(), by: ME.name, done: false }); saveNotes(n); screenPanel(); const t2 = document.getElementById('scr-text'); if (t2) t2.focus(); toast('메모를 추가했습니다', 'info'); };
    p.querySelector('#scr-add').onclick = add;
    p.querySelector('#scr-text').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } };
    p.querySelectorAll('[data-nd]').forEach(c => c.onchange = () => { const n = getNotes(); n[f][+c.dataset.nd].done = c.checked; saveNotes(n); const k = c.dataset.nd; screenPanel(); const back = document.querySelector(`#scr-panel [data-nd="${k}"]`); if (back) back.focus(); });
    p.querySelectorAll('[data-nx]').forEach(b => b.onclick = () => { const n = getNotes(); n[f].splice(+b.dataset.nx, 1); saveNotes(n); screenPanel(); });
    p.querySelector('#scr-export').onclick = () => { const md = notesMarkdown(); (navigator.clipboard ? navigator.clipboard.writeText(md) : Promise.reject()).then(() => toast('전체 화면의 메모를 마크다운 표로 복사했습니다', 'success'), () => { window.prompt('복사해서 쓰세요', md); }); };
  }
  function toggleScreenPanel(on) {
    const p = document.getElementById('scr-panel'); if (!p) return;
    const open = on == null ? !p.classList.contains('open') : on;
    p.classList.toggle('open', open); document.body.classList.toggle('scr-on', open); store.set('dbm-scr-open', open ? '1' : '0');   // scr-on: the page makes room so the panel never covers its own buttons
    const b = document.getElementById('mk-scr'); if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
    // focus moves into the panel and back to the trigger (CX12-03)
    if (open) { screenPanel(); const t = p.querySelector('#scr-text'); if (t && on !== true) t.focus(); } else if (p.contains(document.activeElement)) { const v = b && b.offsetParent ? b : document.getElementById('mk-fab'); if (v) v.focus(); }
  }
  window.toggleScreenPanel = toggleScreenPanel;

  /* global search (Ctrl+K): dictionary items, approval documents, entities/attributes of every area, screens — one overlay in the shell */
  function gsearchOpen() {
    let ov = document.getElementById('gs-ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'gs-ov'; ov.className = 'overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '전체 검색');
      ov.innerHTML = `<div class="modal gs-modal"><div class="gs-in">${ICON.search}<input id="gs-q" class="input" placeholder="단어·용어·도메인, 신청번호, 엔터티·속성, 화면 이름" aria-label="검색어" aria-controls="gs-list" autocomplete="off"><kbd>Esc</kbd></div><div id="gs-list" class="gs-list" role="listbox"></div><div class="gs-foot caption muted">↑↓ 이동 · Enter 열기 · 사전은 2글자 이하면 앞부분 일치(23 §6-1)</div></div>`;
      document.body.appendChild(ov);
      const q = ov.querySelector('#gs-q'), list = ov.querySelector('#gs-list'); let sel = 0, items = [];
      const close = () => { ov.classList.remove('open'); const b = document.getElementById('gsearch'); if (b) b.focus(); };
      const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);   // 흐름 리뷰4: every value shown in the search list is text (사전 이름 · 영역명 · 물리명)
      const draw = () => {
        const v = q.value.trim(); items = [];
        if (v) {
          const m = x => !x ? false : v.length <= 2 ? String(x).startsWith(v) || String(x).toUpperCase().startsWith(v.toUpperCase()) : String(x).toUpperCase().includes(v.toUpperCase());
          const KN = { word: '단어', term: '용어', domain: '도메인', code: '코드' };
          // 16,000+ items with the common standard: exact name first, then names starting with the query, then the rest
          const U = v.toUpperCase(), rank = x => x.name === v || (x.abbr || '').toUpperCase() === U ? 0 : x.name.startsWith(v) || (x.abbr || '').toUpperCase().startsWith(U) ? 1 : 2;
          getDict().filter(x => (m(x.name) || m(x.abbr)) && x.st !== '삭제 보관').sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length).slice(0, 6).forEach(x => items.push({ g: '표준 사전', t: `${esc(x.name)} <span class="mono caption">${esc(x.abbr || '')}</span>`, s: `${esc(KN[x.k] || x.k)} · ${esc(x.id)}${x.st === '미사용' ? ' · 사용 중지' : ''}`, href: `dictionary.html?q=${encodeURIComponent(x.name)}&sel=${x.id}` }));
          getDocs().filter(d => canSeeDoc(d) && (m(d.id) || m(d.title))).slice(0, 5).forEach(d => items.push({ g: '결재 문서', t: `<span class="mono">${esc(d.id)}</span> ${esc(d.title)}`, s: esc(STEP_NAME[d.step] || d.step), href: `approvals.html?doc=${d.id}` }));
          Object.entries(getModels()).forEach(([id, md]) => { const mo = modelOf(id, md.ver); (mo.E || []).filter(e => !e.ref).forEach(e => { if (m(e.n) || m(e.p)) items.push({ g: '모델', t: esc(e.n) + ` <span class="mono caption">${esc(e.p || '')}</span>`, s: esc(md.name) + ' · 엔터티', href: `model.html?area=${id}&focus=${e.id}` }); (e.a || []).forEach(a => { if (m(a.n) || m(a.p)) items.push({ g: '모델', t: `${esc(e.n)}.${esc(a.n)}`, s: esc(md.name) + ' · 속성', href: `model.html?area=${id}&focus=${e.id}` }); }); }); });
          items = items.filter((x, i) => x.g !== '모델' || items.filter(y => y.g === '모델').indexOf(x) < 8);
          SCREENS.filter(s => m(s.name) || m(s.ids)).slice(0, 4).forEach(s => items.push({ g: '화면', t: esc(s.name), s: esc(s.ids), href: s.file }));
        }
        sel = Math.min(sel, Math.max(items.length - 1, 0));
        let g0 = ''; list.innerHTML = !v ? '<div class="caption muted gs-empty">검색어를 입력하세요. 최근 연 화면·문서는 여기에 보입니다(실제 제품).</div>' : items.length ? items.map((x, i) => { const h = x.g !== g0 ? `<div class="gs-g">${x.g}</div>` : ''; g0 = x.g; return h + `<a class="gs-it${i === sel ? ' on' : ''}" role="option" aria-selected="${i === sel}" href="${x.href}" data-i="${i}"><span>${x.t}</span><span class="caption muted">${x.s}</span></a>`; }).join('') : `<div class="caption muted gs-empty">‘${esc(v)}’ 결과가 없습니다. 사전에 없는 단어면 모델에서 <b>후보 등록</b>을 하세요.</div>`;
      };
      q.oninput = () => { sel = 0; draw(); };
      q.onkeydown = e => { if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); } else if (e.key === 'Enter' && items[sel]) { navGo(items[sel].href); } else if (e.key === 'Escape') close(); };
      ov.addEventListener('click', e => { if (e.target === ov) close(); });
    }
    ov.classList.add('open'); const q = ov.querySelector('#gs-q'); q.value = ''; q.dispatchEvent(new Event('input')); q.focus();
  }
  window.gsearchOpen = gsearchOpen;
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K') && document.getElementById('gsearch')) { e.preventDefault(); gsearchOpen(); } });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#gsearch')) gsearchOpen(); });

  /* ---- NeoDB brand (11 §3, BI A "연결된 N"): ink square, two nodes joined by a relation line ---- */
  const MARK = (s = 20) => `<svg class="nmark" width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="${s <= 16 ? 5 : 6}" fill="currentColor"/><path d="M10 22V10l12 12V10" fill="none" stroke="var(--on-ink)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="10" r="3" fill="var(--on-ink)"/><circle cx="22" cy="22" r="3" fill="var(--on-ink)"/></svg>`;
  window.MARK = MARK;
  if (!document.querySelector('link[rel="icon"]')) { const l = document.createElement('link'); l.rel = 'icon'; l.type = 'image/svg+xml'; l.href = 'assets/neodb-mark.svg'; document.head.appendChild(l); }
  /* recently opened entities (model tree) — model.html records one whenever an entity's panel opens */
  const recKey = () => 'dbm-recent-ent-' + ME.id;
  window.noteRecent = (area, id, n) => { const r0 = J(recKey(), []); if (r0[0] && r0[0].area === area && r0[0].id === id) return; const r = r0.filter(x => !(x.area === area && x.id === id)); r.unshift({ area, id, n }); S(recKey(), r.slice(0, 3)); window.dispatchEvent(new Event('dbm-recent')); };
  /* top menus: arrow keys move between items of an open menu */
  document.addEventListener('keydown', e => { const tb = e.key === 'ArrowDown' && e.target.closest && e.target.closest('[data-menu-btn]'); if (tb && tb.getAttribute('aria-expanded') !== 'true') { e.preventDefault(); tb.click(); return; } });
  document.addEventListener('focusout', e => { const w = e.target.closest && e.target.closest('.tmw'); const to = e.relatedTarget; if (!w || !to || w.contains(to)) return; const m = w.querySelector('.menu[data-auto].open'); if (!m) return; m.classList.remove('open'); const b = w.querySelector('[data-menu-btn]'); if (b) b.setAttribute('aria-expanded', 'false'); });
  document.addEventListener('keydown', e => { if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return; const m = e.target.closest && e.target.closest('.menu[data-auto].open'); if (!m) return; const it = [...m.querySelectorAll('.mi')]; if (!it.length) return; e.preventDefault(); let i = it.indexOf(document.activeElement); i = e.key === 'Home' ? 0 : e.key === 'End' ? it.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length; it[i].focus(); });

  /* ---- model tree (12 · DA#-style object explorer, T1 read tree):
     system › business area › (shortcuts · views · objects · used standards) › object › attribute.
     The tree shows the same area · version · logical/physical mode the canvas opened — model.html supplies window.treeData(). ---- */
  const SYSTEMS_OF = () => activeSystems().filter(s => can('model.view', { system: s.code })).map(s => Object.assign({}, s, { href: 'system.html?system=' + s.code, cur: s.code === curSys().code }));
  const treeKey = () => 'dbm-tree3-' + ME.id;
  function drawTree(nav) {
    const page = document.body.dataset.page, file = curFile(), qp = new URLSearchParams(location.search);
    const app = document.getElementById('app');
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const fam = ['model.html', 'standardize.html', 'ddl.html', 'outputs.html'].includes(file) && !qp.get('sys');
    const snapA = file === 'model.html' && !qp.get('sys') ? modelSnapArea(qp.get('snap')) : null;   /* TP3019-R3-02 (BH-model-001 · 005 · 12-model-tree-plan §9.5): 모델 화면의 유효한 snap(조회 가능한 영역의 모델 문서)은 트리를 그리기 전에 그 문서 영역으로 — 화면(model.html)과 같은 판정 */
    /* TP3019-R4-03 (BH-model-005 · 12-model-tree-plan §9.5): 트리 목록 = 이 시스템의 사용 중 영역 + 조회 가능한 snap 사본의 영역(보관 영역이면 보관 표시 그대로 — 영역을 되살리지 않음).
       트리를 그리기 전에 넣으므로 aria-current가 사본 영역(화면과 같은 영역)에 붙는다. 범위 밖 · 잘못된 snap(snapA = null)은 넣지 않는다 */
    const treeModels = () => { const m = getModels(); if (snapA && !m[snapA]) { const b = getAllModels()[snapA]; if (b) m[snapA] = Object.assign({}, b, { arch: !!b.off }); } return m; };
    const models0 = treeModels();
    const famArea = fam ? (snapA || (models0[qp.get('area')] ? qp.get('area') : defArea())) : null;
    if (famArea) store.set('dbm-last-area', famArea);
    const cur = famArea || (models0[store.get('dbm-last-area', '')] ? store.get('dbm-last-area', '') : defArea());
    const canNew = can('area.create', { system: curSys().code });
    // UX4-02: the current system may be a deleted (30일 보관) · stopped one (설정 권한이 있는 사람만 그렇게 열 수 있다 — curSys) — it is not in the list of active systems; the tree still draws (비어 있음 + 안내)
    const SYSTEMS = SYSTEMS_OF(); const sys = SYSTEMS.find(s => s.cur) || Object.assign({ name: '', db: '', code: '' }, curSys(), { href: 'system.html?system=' + curSys().code, cur: true, gone: true });
    const ST = Object.assign({ tog: {}, w: 0, manual: false, tab: 'm' }, J(treeKey(), {}));
    const save = () => S(treeKey(), ST);
    const SYS = sys.code;
    const autoOpen = new Set();   // paths opened only to reveal a canvas selection — not saved as the user's choice
    let selId = null, focusId = null, q = '', flt = { bad: false, ex: false, noref: false, cls: '' }, rowMap = {}, lastFocus = { parents: [], idx: 0 };
    const live = () => (window.treeData ? window.treeData() : null);
    const pageMode = () => { const l = live(); return l ? l.mode : ['ddl.html', 'outputs.html'].includes(file) ? 'P' : 'L'; };
    // what the tree shows for an area: the canvas's own data for the open area, otherwise that area's current version
    const src = area => {
      const l = live(); const m = treeModels()[area];
      if (l && l.area === area) return { E: l.E, R: l.R, ver: l.ver, label: l.label, ro: l.ro, snap: l.snap || null };
      const v = areaView(area); const d = v.model;
      return { E: d.E || [], R: d.R || [], ver: 'v' + v.ver, label: v.hidden ? v.label : '', ro: v.hidden };
    };
    const STC = { comb: '조합 가능', unreg: '미등록', ex: '예외', na: '비대상', req: '신청 중' };
    const entBad = e => e.ref ? 0 : (e.p === '—' ? 1 : 0) + e.a.filter(a => !a.edit && ['comb', 'unreg'].includes(a.s)).length;
    const entDot = e => e.ref ? '<span class="tdot" aria-hidden="true"><i data-ic=ext data-s=12></i></span>' : entBad(e) ? '<span class="tdot half" aria-hidden="true"></span>' : e.a.some(a => a.s === 'ex') ? '<span class="tdot ex" aria-hidden="true"></span>' : '<span class="tdot ok" aria-hidden="true"></span>';
    const entState = e => e.ref ? '참조' : entBad(e) ? `미준수 ${entBad(e)}` : e.a.some(a => a.s === 'ex') ? '예외 있음' : '준수';
    const hitFn = s => { const v = q.trim(); if (!v || s == null) return false; s = String(s); return v.length <= 2 ? s.startsWith(v) || s.toUpperCase().startsWith(v.toUpperCase()) : s.toUpperCase().includes(v.toUpperCase()); };
    const mark = s => { const v = q.trim(); s = esc(s); if (!v) return s; const i = s.toUpperCase().indexOf(esc(v).toUpperCase()); return i < 0 ? s : s.slice(0, i) + '<mark>' + s.slice(i, i + v.length) + '</mark>' + s.slice(i + v.length); };
    const passF = e => (!flt.bad || entBad(e) > 0) && (!flt.ex || e.a.some(a => a.s === 'ex')) && (!flt.noref || !e.ref) && (!flt.cls || e.c === flt.cls);
    const fltOn = () => flt.bad || flt.ex || flt.noref || !!flt.cls;
    // tree head / description / row density — per user (dbm-tree-ui-<id>)
    const UIK = 'dbm-tree-ui-' + ME.id;
    let UI = (() => { try { return Object.assign({ head: 0, desc: 'cur', den: '' }, JSON.parse(store.get(UIK, '{}')) || {}); } catch (e) { return { head: 0, desc: 'cur', den: '' }; } })();
    const saveUI = () => store.set(UIK, JSON.stringify(UI));
    // the read-only note joins the area badge instead of taking its own line ("v5 작업 중 · 조회")
    const stateBadge = area => { const l = live(); if (l && l.area === area && l.label) return `<span class="tbadge" title="${esc(l.label)}${l.ro ? ' · 조회 전용' : ''}">${esc(l.label)}${l.ro ? ' · 조회' : ''}</span>`; const L = modelLock(area); const m = treeModels()[area]; return L.state === 'review' ? '<span class="tbadge">검토</span>' : L.state === 'confirmed' ? '<span class="tbadge">확정</span>' : `<span class="tver" title="작업 중 v${m.ver}">v${m.ver}</span>`; };

    // dictionary terms by name — built once per task (a redraw reads it for every area), first entry wins like the old find()
    let termIdxMemo = null;
    const termIndex = () => { if (termIdxMemo) return termIdxMemo; const m = new Map(); getDict().forEach(d => { if (d.k === 'term' && !m.has(d.name)) m.set(d.name, d); }); termIdxMemo = m; setTimeout(() => { termIdxMemo = null; }, 0); return m; };
    // ---- build the node tree (hierarchical), then flatten what is open
    function build() {
      const models = treeModels(), P = pageMode() === 'P', INT = pageMode() === 'A', qq = q.trim(); let found = 0;   /* 28: 통합 shows the physical name next to the logical one */
      const out = [];
      Object.entries(models).forEach(([area, m]) => {
        const s = src(area), k = SYS + ':' + area + '@' + s.ver, tog = ST.tog[k] || {};
        const isOp = (nid, def) => nid in tog ? !!tog[nid] : autoOpen.has(k + '|' + nid) ? true : def;
        const N = (nid, kind, o) => Object.assign({ id: area + '|' + nid, nid, area, key: k, kind, kids: null }, o);
        const ents = s.E.filter(passF), byId = new Map(s.E.map(e => [e.id, e])), entSet = new Set(ents.map(e => e.id));   // lookups by id (were find() per relation / node)
        const areaHit = hitFn(m.name);
        // the model screen's open view: entities not placed in it are grey, its hidden relation lines say so
        const lv0 = live(), onM = file === 'model.html' && lv0 && lv0.area === area && lv0.V;
        const curV = onM ? lv0.V.find(v => v.id === (lv0.view || 'all')) : null, cvV = curV && curV.id !== 'all' ? curV : null;
        // objects
        const entNodes = ents.map(e => {
          const eh = hitFn(e.n) || hitFn(e.p), ah = e.a.map((a, i) => (hitFn(a.n) || hitFn(a.p)) ? i : -1).filter(i => i >= 0);
          if (qq && !areaHit && !eh && !ah.length) return null;
          found += (eh ? 1 : 0) + ah.length;
          // attribute rows are built only for an entity that is open (or matched by the search) — 2,900 rows were built on every redraw
          const eOpen = !e.ref && (qq && ah.length ? true : isOp('e:' + e.id, false));
          const attrs = eOpen ? e.a.map((a, i) => ({ a, i })).filter(x => !qq || areaHit || eh || ah.includes(x.i)) : [];
          const kids = attrs.map(({ a, i }) => N('a:' + e.id + ':' + i, P ? 'col' : 'attr', {
            ent: e.id, ai: i, selectable: true, pk: !!a.pk, fk: !!a.fk,
            html: P ? (a.p === '—' ? `<span class="tn1">${mark(a.n)}</span><span class="tmeta ts-miss">물리명 없음</span>` : `<span class="tn1 mono">${mark(a.p)}</span><span class="tmeta">${esc(typeStr(a))}${a.pk ? ' · PK' : ''}${a.fk ? ' · FK' : ''}</span>`) : `<span class="tn1">${mark(a.n)}</span>${INT ? `<span class="tmeta mono${a.p === '—' ? ' ts-miss' : ''}">${a.p === '—' ? '미매핑' : mark(a.p)}</span>` : ''}<span class="tmeta">${a.pk ? 'PK' : ''}${a.fk ? (a.pk ? ' · ' : '') + 'FK' : ''}${STC[a.s] ? `${a.pk || a.fk ? ' · ' : ''}<span class="ts-${a.s}">${STC[a.s]}</span>` : ''}</span>`,
            aria: `${P ? a.p : a.n}${INT ? (a.p === '—' ? ', 미매핑' : `, 물리 ${a.p}`) : ''}${a.pk ? ', PK' : ''}${a.fk ? ', FK' : ''}${STC[a.s] ? ', ' + STC[a.s] : ''}`, title: P ? a.n : `${a.p} · ${typeStr(a)}` }));
          const ahNote = qq && !eh && ah.length ? `<span class="tmeta">${P ? '컬럼' : '속성'} ${ah.length}</span>` : '';
          return N('e:' + e.id, P ? 'table' : 'ent', {
            ent: e.id, selectable: true, st: e.ref ? 'ref' : entBad(e) ? 'bad' : e.a.some(a => a.s === 'ex') ? 'ex' : 'ok', gray: (P && !e.ref && (e.px == null || e.py == null)) || (!!cvV && !(cvV.ents || []).includes(e.id)), drag: true,
            html: (() => { const stl = refStale(e), refMeta = e.ref ? `<span class="tmeta">${esc(e.refName || '공통')}${e.refVer ? ' v' + e.refVer + ' 확정' : ''}</span>${stl ? `<span class="tbadge" title="원본 v${stl} 확정본이 나왔습니다 — 메뉴의 [갱신]으로 맞춥니다">갱신</span>` : ''}` : '';
              return P ? `<span class="tn1 mono">${mark(e.p === '—' ? e.n + ' (물리명 없음)' : e.p)}</span>${e.ref ? refMeta : ahNote || `<span class="tmeta">${esc(e.n)}</span>`}` : `${entDot(e)}<span class="tn1">${mark(e.n)}</span>${e.ref ? refMeta : (ahNote || (entBad(e) ? `<span class="tct tbad" title="미준수 ${entBad(e)}">${entBad(e)}</span>` : '')) + `<span class="tmeta mono">${mark(e.p === '—' ? '물리명 없음' : e.p)}</span>`}`; })(),
            aria: `${P ? e.p : e.n}${!P && e.p !== '—' ? ' ' + e.p : ''}, ${entState(e)}${e.ref ? ', ' + (e.refName || '공통') + ' 영역에서 참조' + (refStale(e) ? ', 원본 새 확정본 있음' : '') : ''}${cvV && !(cvV.ents || []).includes(e.id) ? ', 이 보기에 없음' : ''}`, title: P ? e.n : (e.p !== '—' ? e.p : '물리명 없음'),
            open: e.a.length && !e.ref ? eOpen : null, kids: e.ref ? null : kids });
        }).filter(Boolean);
        const kidsOf = [];
        const FHELP = { 'f:views': '같은 영역의 테이블을 목적별로 나눠 그린 ERD 그림', 'f:ents': '데이터를 담는 표(테이블). 펼치면 컬럼(칸)이 보입니다', 'f:tbls': '실제 DB에 만들어질 테이블. 펼치면 컬럼과 타입이 보입니다', 'f:rels': '두 테이블이 어떻게 이어지는지(예: 부서 → 사원 소속된다)', 'f:prels': '관계마다 FK(다른 테이블을 가리키는 키)가 만들어졌는지', 'f:subs': '하나의 테이블을 종류별로 나눈 구조(예: 정규직 · 계약직)', 'f:std': '이 영역이 쓰는 표준 사전의 용어와 데이터 형식(도메인)', 'f:terms': '표준 사전에 등록된 이름과 영문 약어', 'f:doms': '데이터 형식 묶음(예: 금액N18 = 숫자 18자리)', 'f:cons': 'PK(기본키) · FK(참조키) · UK(중복 금지) 규칙', 'f:ix': '검색을 빠르게 하는 색인', 'f:refs': '다른 업무 영역의 테이블을 조회 전용으로 가져와 관계만 맺은 것' };
        const folder = (nid, label, kids, o = {}) => N(nid, 'folder', Object.assign({ title: o.title || FHELP[nid] || '', html: `<span class="tn1">${label}</span><span class="tct">${o.count != null ? o.count : kids.length}</span>${o.warn ? '<span class="twarn" aria-hidden="true"></span>' : ''}`, aria: `${label} ${o.count != null ? o.count : kids.length}${o.warn ? ', 경고 있음' : ''}`, open: kids.length ? (qq ? true : isOp(nid, o.def || false)) : null, kids }, o));
        // the tree holds OBJECTS only (resolution-tree-menu): screen moves (모델 · 표준 맞추기 · DDL · 산출물) live in the page head's
        // '영역 화면' menu and in the area ⋯ menu; every open area has the same children (the diagram folder was hidden for other areas)
        if (!qq) {
          const vs = onM ? lv0.V : viewsOf(area), seeing = onM ? (lv0.view || 'all') : null;
          kidsOf.push(folder('f:views', '다이어그램', vs.map(v => { const n = v.id === 'all' ? s.E.length : (v.ents || []).length;
            return N('v:' + v.id, 'view', { view: v.id, selectable: true, html: `<span class="tn1">${esc(v.n)}</span><span class="tct">${n}</span>${v.id === seeing ? '<span class="tmeta">보는 중</span>' : ''}`, aria: `${v.n}, 엔터티 ${n}${v.id === 'all' ? ', 기본 보기' : ''}${v.id === seeing ? ', 보는 중' : ''}` }); }), { def: !!onM && seeing !== 'all' }));
        }
        if (!P) {
          if (entNodes.length || !qq) kidsOf.push(folder('f:ents', '엔터티', groupEnts(entNodes, area, isOp, byId), { def: area === cur, count: qq ? entNodes.filter(n => !byId.get(n.ent).ref).length : ents.filter(e => !e.ref).length }));
          const refNodes = entNodes.filter(n => byId.get(n.ent).ref);
          if (refNodes.length) kidsOf.push(folder('f:refs', '다른 영역에서 참조', refNodes, { def: false, title: '다른 업무 영역의 엔터티를 조회 전용으로 가져와 관계만 맺습니다' }));
          const rels = s.R.map((r, i) => ({ r, i })).filter(({ r }) => entSet.has(r.f) && entSet.has(r.t)).filter(({ r }) => { const a = byId.get(r.f), b = byId.get(r.t); return !qq || areaHit || hitFn(a.n) || hitFn(b.n) || hitFn(r.name); });
          if (rels.length || !qq) kidsOf.push(folder('f:rels', '관계', rels.map(({ r, i }) => { const a = byId.get(r.f), b = byId.get(r.t); return N('r:' + i, 'rel', { rel: i, ent: r.t, selectable: true, html: `<span class="tn1">${esc(a.n)} → ${esc(b.n)}</span><span class="tmeta">${esc(r.name || '')}${curV && (curV.hide || []).includes(relKey(r)) ? ' · 선 숨김' : ''}</span>`, aria: `${a.n}에서 ${b.n}, ${({ nonid: '비식별', id: '식별', one: '1:1', mn: 'M:N' })[r.k] || ''}`, title: ({ nonid: '1:N 비식별', id: '1:N 식별', one: '1:1', mn: 'M:N' })[r.k] }); })));
          const subs = ents.filter(e => e.sub && (!qq || areaHit || hitFn(e.n)));
          if (subs.length) kidsOf.push(folder('f:subs', '서브타입', subs.map(e => N('s:' + e.id, 'ent', { ent: e.id, selectable: true, html: `<span class="tn1">${esc(e.n)}</span><span class="tmeta">${esc(e.sub.kind)} · ${e.sub.kids.length}</span>`, aria: `${e.n} 서브타입 ${e.sub.kind}`, title: e.sub.kids.join(', ') }))));
        } else {
          if (entNodes.length || !qq) kidsOf.push(folder('f:tbls', '테이블', groupEnts(entNodes, area, isOp, byId), { def: area === cur, count: qq ? entNodes.filter(n => !byId.get(n.ent).ref).length : ents.filter(e => !e.ref).length }));
          const refT = entNodes.filter(n => s.E.find(e => e.id === n.ent).ref);
          if (refT.length) kidsOf.push(folder('f:refs', '다른 영역에서 참조', refT, { def: false, title: '다른 업무 영역의 테이블 · FK가 가리키는 원본' }));
          const pr = s.R.map((r, i) => ({ r, i, f: fkOf(r, s.E) })).filter(x => x.f.st !== 'none' && ents.some(e => e.id === x.r.t)).filter(({ r }) => { const a = s.E.find(e => e.id === r.f), b = s.E.find(e => e.id === r.t); return !qq || areaHit || hitFn(a.p) || hitFn(b.p); });
          const FST = { ok: '반영', ex: '제외', miss: '누락', mn: '해소 필요' };
          const miss = pr.filter(x => x.f.st === 'miss').length;
          if (pr.length || !qq) kidsOf.push(folder('f:prels', '관계 (FK)', pr.map(({ r, i, f }) => { const a = s.E.find(e => e.id === r.f), b = s.E.find(e => e.id === r.t); return N('pr:' + i, 'prel', { rel: i, ent: r.t, selectable: true, html: `${f.st === 'miss' ? '<span class="twarn" aria-hidden="true"></span>' : ''}<span class="tn1 mono">${esc(a.p === '—' ? a.n : a.p)} → ${esc(b.p === '—' ? b.n : b.p)}</span><span class="tmeta ts-${f.st}">${FST[f.st]}</span>`, aria: `${a.p}에서 ${b.p}, FK ${FST[f.st]}${f.why ? ', ' + f.why : ''}`, title: f.st === 'ok' ? f.name + ' (' + f.cols.join(', ') + ')' : f.why }); }), { warn: miss > 0, def: miss > 0 && area === cur }));
          if (!qq) {
            const cons = []; const ixs = [];
            ents.forEach(e => { const c = consOf(e, s.E, s.R); if (c.pk) cons.push(['PK', c.pk, e]); c.uk.forEach(u => cons.push(['UK', u, e])); c.fk.forEach(f => cons.push(['FK', f, e])); c.ix.forEach(x => ixs.push([x, e])); });
            const cnt = t => cons.filter(c => c[0] === t).length;
            kidsOf.push(folder('f:cons', `제약조건 · PK ${cnt('PK')} · FK ${cnt('FK')} · UK ${cnt('UK')}`, cons.map(([t, c, e], i) => N('c:' + i, 'cons', { ent: e.id, selectable: true, html: `<span class="tkind">${t}</span><span class="tn1 mono">${esc(c.n)}</span>`, aria: `${t} ${c.n}, ${c.c}`, title: c.c })), { count: cons.length, warn: miss > 0 }));
            kidsOf.push(folder('f:ix', '인덱스', ixs.map(([x, e], i) => N('i:' + i, 'ix', { ent: e.id, selectable: true, html: `<span class="tn1 mono">${esc(x.n)}</span><span class="tmeta">${x.auto ? 'FK 인덱스' : esc(x.c)}</span>`, aria: `인덱스 ${x.n}, ${x.c}`, title: x.c }))));
          }
        }
        // 반복 작업 흐름 P1: 지운 항목 — 이 버전을 확정할 때까지 보관(W-2). 모델 화면이 열려 있으면 화면 값, 지금 영역이면 저장본. 편집 역할이 없으면 보이지 않는다(R-17)
        if (!qq && ME.has && ME.has('modeler')) { let tg = []; try { tg = lv0 && lv0.area === area ? (lv0.trash || []) : area === cur && modelLock(area).state === 'edit' ? delGroups(getModelData(area, m.ver, { del: 1 }) || {}) : []; } catch (er) { tg = []; }
          if (tg.length) kidsOf.push(folder('f:trash', '지운 항목', tg.map(g => { const cnt = [g.n.E ? `엔터티 ${g.n.E}` : '', g.n.A ? `속성 ${g.n.A}` : '', g.n.R ? `관계 ${g.n.R}` : '', g.n.M ? `메모 ${g.n.M}` : '', g.n.V ? `보기 ${g.n.V}` : ''].filter(Boolean).join(' · '), tm = g.at ? fmtStamp(g.at) : '';
            return N('x:' + g.grp, 'trash', { tgrp: g.grp, selectable: true, html: `<span class="tn1">${esc(g.label)}</span>${tm ? `<span class="tmeta">${esc(tm)}</span>` : ''}`, aria: `${g.label}, ${cnt}${tm ? ', ' + tm + '에 지움' : ''}`, title: `${g.label} — ${cnt}${tm ? ' · ' + tm : ''} · 되살리기 · 완전히 지우기는 메뉴(⋯ · 오른쪽 클릭)에서` }); }),   // UX-03: 지움 묶음 id는 tgrp(grp는 트리의 분류 머리 줄이 쓰는 이름이다) · 이름이 먼저 보이게 개수는 title로
            { def: false, title: '지운 엔터티 · 속성 · 관계 · 메모 — 이 버전을 확정할 때까지 보관합니다. 되살리면 같은 id로 돌아옵니다' })); }
        // standards this area uses (the dictionary stays the source)
        // speed (300 entities · 2,900 attributes): one pass over the dictionary into a name index, one pass over the attributes for "used by" —
        // was a dictionary scan per attribute name and an entity scan per term / domain (≈0.5s per tree redraw)
        const own = ents.filter(e => !e.ref), dIdx = termIndex();
        const tmap = {}, usedBy = new Map(); own.forEach(e => e.a.forEach(a => { if (!usedBy.has(a.n)) usedBy.set(a.n, new Set()); usedBy.get(a.n).add(e.id); if (a.s !== 'ok' || a.p === '—' || tmap[a.n]) return; const d0 = dIdx.get(a.n); tmap[a.n] = { id: d0 ? d0.id : 'a-' + a.n, name: a.n, abbr: a.p, dom: (d0 && d0.dom) || a.dom || '' }; }));
        const terms = Object.values(tmap).filter(d => !qq || hitFn(d.name) || hitFn(d.abbr)).sort((x, y) => x.name.localeCompare(y.name, 'ko'));
        const doms = [...new Set(terms.map(d => d.dom).filter(x => x && x !== '—'))];
        const unreg = own.reduce((n, e) => n + e.a.filter(a => a.s === 'unreg').length, 0);
        if (qq) found += terms.length;
        if (terms.length || !qq) {
          const tk = terms.map(d => N('t:' + d.id, 'term', { term: d.name, ents: [...(usedBy.get(d.name) || [])], selectable: true, html: `<span class="tn1">${mark(d.name)}</span><span class="tmeta mono">${esc(d.abbr)}</span>`, aria: `용어 ${d.name}, ${d.abbr}`, title: d.dom }));
          const domEnts = new Map(); terms.forEach(d => { if (!d.dom || d.dom === '—') return; if (!domEnts.has(d.dom)) domEnts.set(d.dom, new Set()); (usedBy.get(d.name) || []).forEach(id => domEnts.get(d.dom).add(id)); });
          const dk = doms.map(dm => { const used = [...(domEnts.get(dm) || [])]; return N('d:' + dm, 'dom', { dom: dm, ents: used, selectable: true, html: `<span class="tn1">${esc(dm)}</span><span class="tmeta">엔터티 ${used.length}</span>`, aria: `도메인 ${dm}, 엔터티 ${used.length}` }); });
          kidsOf.push(N('f:std', 'folder', { html: `<span class="tn1">표준 용어 · 도메인</span><span class="tct">용어 ${terms.length} · 도메인 ${doms.length}${unreg ? ` · 미등록 ${unreg}` : ''}</span>`, aria: `표준 용어와 도메인, 용어 ${terms.length}, 도메인 ${doms.length}${unreg ? ', 미등록 ' + unreg : ''}`, open: qq && terms.length ? true : isOp('f:std', false),
            kids: [folder('f:terms', '용어', tk), folder('f:doms', '도메인', dk)].filter(f => f.kids.length || !qq) }));
        }
        if (qq && !areaHit && !kidsOf.length) return;
        if (qq && areaHit) found++;
        out.push(N('area', 'area', { desc: m.desc || '', title: m.desc ? `${m.name} — ${m.desc} · 엔터티 ${s.E.filter(e => !e.ref).length}` : '', html: `<span class="tn1"><b>${mark(m.name)}</b>${m.arch ? ' <span class="muted">(보관)</span>' : ''}</span>${stateBadge(area)}`, aria: `${m.name}${m.arch ? '(보관)' : ''}${area === cur ? ', 지금 영역' : ''}, ${area === cur && live() && live().label ? live().label : '업무 영역'}${m.desc ? ', ' + m.desc : ''}`, open: qq ? true : isOp('area', area === cur), kids: kidsOf }));
      });
      return { nodes: out, found };
    }
    // entities by kind (기준 정보 · 거래 · 이력 · 코드) once an area has more than 6 — ERP areas read like their business
    const KIND = { M: ['기준 정보', '고객 · 품목 · 사원처럼 오래 두고 쓰는 정보와 그 하위 정보'], A: ['거래', '주문 · 발주 · 전표처럼 업무가 일어날 때마다 쌓이는 정보'], H: ['이력', '변경 · 상태 기록'], K: ['코드 · 분류', '분류 체계 · 직급 같은 기준 코드'] };
    function groupEnts(nodes, area, _isOp, byId) {
      if (!byId) { const s = src(area); byId = new Map(s.E.map(e => [e.id, e])); }
      const own = nodes.filter(n => !byId.get(n.ent).ref);
      const kinds = ['M', 'K', 'A', 'H'].filter(c => own.some(n => byId.get(n.ent).c === c));
      if (kinds.length < 2) return own;
      const out = [];
      kinds.forEach(c => { const k = own.filter(n => byId.get(n.ent).c === c); k[0].grp = { label: KIND[c][0], n: k.length, title: KIND[c][1] }; k.forEach(n => { n.aria += ', ' + KIND[c][0]; }); out.push(...k); });
      return out;
    }
    function flatten(nodes, lvl, parent, acc) {
      nodes.forEach((n, i) => { n.lvl = lvl; n.pos = i + 1; n.size = nodes.length; n.parent = parent; acc.push(n); if (n.kids && n.open) flatten(n.kids, lvl + 1, n.id, acc); });
      return acc;
    }
    // ---- markup
    const tabs = page === 'model' && document.getElementById('side');
    // fold the whole left column to the icon rail — at the TOP (the old bottom [접기] could fall below the window), Ctrl+B
    const COLBTN = '<button class="tcol" id="tr-col" type="button" aria-expanded="true" aria-controls="tr-full" aria-label="왼쪽 칸 접기 (Ctrl+B)" title="왼쪽 칸 접기 — 아이콘만 (Ctrl+B)"><i data-ic=pclose data-s=16></i></button>';
    nav.innerHTML = `
      ${tabs ? `<div class="ltop"><div class="ltabs" role="tablist" aria-label="왼쪽 칸"><button role="tab" id="lt-m" aria-controls="tp-model" data-lt="m">모델</button><button role="tab" id="lt-d" aria-controls="tp-dict" data-lt="d">사전</button></div>${COLBTN}</div>` : ''}
      <div class="tpanel" id="tp-model"${tabs ? ' role="tabpanel" aria-labelledby="lt-m"' : ''}>
        <div class="tfull" id="tr-full">
          <!-- tree head: fixed while only the tree scrolls; folds to one line (system name + find button), remembered per user -->
          <div class="thead" id="tr-head">
          <div class="tsys">
            <a class="tsys-a${page === 'system' ? ' on' : ''}" href="system.html"${page === 'system' ? ' aria-current="page"' : ''} title="시스템 홈 · ${esc(sys.name)} · ${esc(sys.db)} · ${esc(sys.code)}"><i data-ic=db data-s=14></i><b>${esc(sys.name)}</b><span>${esc(sys.db)} · ${esc(sys.code)}</span></a>
            <span class="tmw"><button class="tsw" type="button" data-menu-btn aria-expanded="false" aria-controls="mn-sys" aria-label="시스템 바꾸기" title="시스템 바꾸기"><i data-ic=down data-s=14></i></button><div class="menu" data-auto id="mn-sys">${SYSTEMS.map(s => `<a class="mi${s.cur ? ' on' : ''}" href="${s.href}"${s.cur ? ' aria-current="true"' : ''}><span>${esc(s.name)}</span><span class="caption muted" style="margin-left:auto">${s.db}</span></a>`).join('')}</div></span>
            ${tabs ? '' : COLBTN}
          </div>
          ${sys.gone ? `<div class="tgone" role="note">${sys.del ? '삭제된 시스템(30일 보관)' : '사용 중지한 시스템'}입니다 — 업무 영역을 열거나 만들 수 없습니다. ${can('settings') ? '<a href="settings.html#sys">시스템 설정에서 되살리기</a>' : '위에서 다른 시스템을 고르세요'}</div>` : window.SYS_REDIRECT ? `<div class="tgone" role="note">요청한 시스템 ‘${esc(SYS_REDIRECT.fromName)}’은(는) ${SYS_REDIRECT.why === 'deleted' ? '삭제됨(30일 보관)' : '사용 중지됨'} — 지금 보는 것은 ‘${esc(SYS_REDIRECT.toName)}’입니다. 되살리기는 Admin이 시스템 설정에서 합니다</div>` : ''}
          <div class="thbody" id="tr-hbody">
          <div class="tfrow">
            <label class="tfind"><i data-ic=search data-s=14></i><input id="tr-q" type="search" placeholder="엔터티·속성·테이블·용어 찾기" aria-label="모델 객체 찾기" autocomplete="off"></label>
            <span class="tmw"><button class="tfb" type="button" data-menu-btn aria-expanded="false" aria-controls="mn-tf" aria-label="거르기" title="거르기"><i data-ic=filter data-s=14></i></button><div class="menu" data-auto id="mn-tf">
              <label class="mi"><input type="checkbox" data-tf="bad"> 미준수만</label><label class="mi"><input type="checkbox" data-tf="ex"> 예외 있는 것만</label><label class="mi"><input type="checkbox" data-tf="noref"> 참조 숨기기</label>
              <div class="sep"></div><div class="mi" style="cursor:default">분류<span class="seg" style="margin-left:auto">${['', 'M', 'A', 'H', 'K'].map(c => `<button type="button" data-tc="${c}" class="${c === '' ? 'on' : ''}">${({ '': '전체', M: '기준', A: '거래', H: '이력', K: '코드' })[c]}</button>`).join('')}</span></div>
              <div class="sep"></div><div class="mi" style="cursor:default">행 간격<span class="seg" style="margin-left:auto" role="group" aria-label="트리 행 간격">${[['compact', '촘촘'], ['default', '기본'], ['comfy', '넓게']].map(([v, l]) => `<button type="button" data-tden="${v}">${l}</button>`).join('')}</span></div></div></span>
          </div>
          <div class="tfbar" id="tr-fbar" hidden></div>
          </div>
          <div class="sr-only" id="tr-live" aria-live="polite"></div>
          <div class="tro" id="tr-ro" hidden></div>
          <div class="tsec"><span>업무 영역</span><span class="tsec-r"><span class="tmw"><button class="tadd" type="button" data-menu-btn aria-expanded="false" aria-controls="mn-thelp" aria-label="트리 보는 법" title="트리 보는 법"><i data-ic=help data-s=14></i></button><div class="menu thelp" data-auto id="mn-thelp">
            <div class="thelp-h">트리 보는 법 <span class="caption muted">예: 통합ERP · 인사관리</span></div>
            ${[['db', '업무 영역', '시스템 안의 업무 묶음. 버전과 결재(확정)의 단위입니다', '인사관리 · 재무관리 · 회계관리'], ['flow', '다이어그램', '같은 영역의 테이블을 목적별로 나눠 그린 ERD', '급여 · 근태 · 휴가'], ['table', '테이블(엔터티)', '데이터를 담는 표. 오른쪽 회색 글자가 DB 이름입니다', '사원기본 = EMP_M'], ['col', '컬럼(속성)', '테이블의 칸', '사원명 · 입사일자'], ['key', '기본키(PK)', '행 하나를 구별하는 값', '사원번호'], ['link', 'FK · 관계', '다른 테이블을 가리키는 칸, 테이블 사이의 연결', '부서 → 사원 (소속된다)'], ['layers', '서브타입', '한 테이블을 종류별로 나눈 구조', '정규직 · 계약직'], ['term', '표준 용어', '표준 사전에 등록된 이름과 영문 약어', '사원번호 = EMP_NO'], ['tag', '도메인', '데이터 형식 묶음', '금액N18 · 연월일C8'], ['shield', '제약조건', '물리 모드: PK · FK · UK 규칙', 'EMP_M_PK'], ['list', '인덱스', '물리 모드: 검색을 빠르게 하는 색인', 'EMP_M_IX01'], ['ext', '참조', '다른 영역의 테이블을 조회 전용으로 가져온 것', '회계관리의 은행계좌']].map(([ic, n, d, ex]) => `<div class="thelp-r"><span class="tico"><i data-ic=${ic} data-s=14></i></span><div><b>${n}</b><div class="caption">${d}</div><div class="caption faint">예: ${ex}</div></div></div>`).join('')}
            <div class="thelp-st"><span class="tico ti-ok"><i data-ic=table data-s=14></i></span>표준 준수 <span class="tico ti-bad"><i data-ic=table data-s=14></i></span>미준수 있음(숫자 = 개수) <span class="tico ti-ex"><i data-ic=table data-s=14></i></span>예외 있음</div>
          </div></span>${canNew ? '<a class="tadd" href="system.html#new" aria-label="새 업무 영역" title="새 업무 영역"><i data-ic=plus data-s=14></i></a>' : ''}</span></div>
          </div>
          <div role="tree" id="tr-tree" class="otree"></div>
          <div class="tsep"></div>
          <a class="tl${file === 'model.html' && qp.get('sys') ? ' on" aria-current="page' : ''}" href="model.html?sys=1"><i data-ic=compare></i>시스템 전체 ERD</a>
          <a class="tl${file === 'import-excel.html' ? ' on" aria-current="page' : ''}" href="import-excel.html${qp.get('area') ? '?area=' + encodeURIComponent(qp.get('area')) : ''}"><i data-ic=upload></i>모델 엑셀 가져오기</a>
          <a class="tl${file === 'import.html' ? ' on" aria-current="page' : ''}" href="import.html${qp.get('area') ? '?area=' + encodeURIComponent(qp.get('area')) : ''}"><i data-ic=upload></i>DDL 가져오기</a>
          <div class="tsec"><span>최근 연 엔터티</span></div>
          <div id="tr-rec"></div>
        </div>
      </div>
      ${tabs ? '<div class="tpanel" id="tp-dict" role="tabpanel" aria-labelledby="lt-d" hidden></div>' : ''}
      <div class="tmini" aria-label="접힌 모델 트리">
        <button class="tm-i tm-x" id="tr-exp" type="button" aria-expanded="false" aria-controls="tr-full" aria-label="왼쪽 칸 펼치기 (Ctrl+B)" data-rt="왼쪽 칸 펼치기" data-rt2="Ctrl+B"><i data-ic=popen data-s=16></i></button>
        <a class="tm-i${page === 'system' ? ' on" aria-current="page' : ''}" href="system.html" aria-label="시스템 홈" data-rt="시스템 홈" data-rt2="${esc(sys.name)}"><i data-ic=table></i></a>
        <span class="tm-sep" aria-hidden="true"></span>
        <div class="tm-grp" role="group" aria-label="업무 영역">${Object.entries(models0).map(([id, m]) => { const nE = ((modelOf(id, m.ver) || {}).E || []).length; return `<a class="tm-i tm-a${id === famArea ? ' on" aria-current="true' : ''}" href="model.html?area=${id}" aria-label="업무 영역 ${esc(m.name)}${m.arch ? '(보관)' : ''}" data-rt="${esc(m.name)}${m.arch ? '(보관)' : ''}" data-rt2="업무 영역 · 엔터티 ${nE}개${id === famArea ? ' · 지금 보는 중' : ''}"><i data-ic=area></i><span class="tm-ab" aria-hidden="true">${esc([...String(m.name).replace(/\s/g, '')].slice(0, 2).join(''))}</span></a>`; }).join('')}</div>
        <span class="tm-sep" aria-hidden="true"></span>
        <a class="tm-i${file === 'model.html' && qp.get('sys') ? ' on" aria-current="page' : ''}" href="model.html?sys=1" aria-label="시스템 전체 ERD" data-rt="시스템 전체 ERD" data-rt2="모든 업무 영역을 한 화면에 · 조회 전용"><i data-ic=compare></i></a>
        <a class="tm-i${['import.html', 'import-excel.html'].includes(file) ? ' on" aria-current="page' : ''}" href="import-excel.html${qp.get('area') ? '?area=' + encodeURIComponent(qp.get('area')) : ''}" aria-label="가져오기(엑셀 · DDL)" data-rt="가져오기" data-rt2="엑셀 · DDL"><i data-ic=upload></i></a>
      </div>
      <button class="tcollapse" id="tr-min" type="button"></button>
      <div class="tresize" id="tr-rs" role="separator"${['model.html', 'standardize.html', 'ddl.html', 'outputs.html', 'import.html', 'import-excel.html'].includes(file) ? '' : ' hidden'} aria-orientation="vertical" aria-label="모델 트리 폭" tabindex="0" title="끌어서 폭 조절 · 두 번 누르면 내용에 맞춤"></div>`;
    const tree = nav.querySelector('#tr-tree'), qIn = nav.querySelector('#tr-q');
    const recHtml = () => { const models = getModels(); const rec = J(recKey(), []).filter(r => models[r.area] && (modelOf(r.area, models[r.area].ver).E || []).some(e => e.id === r.id));
      return rec.length ? rec.map(r => `<a class="tl" href="model.html?area=${r.area}&focus=${r.id}"><i data-ic=history></i><span class="tt">${esc(r.n)}</span><span class="tn">${esc(models[r.area].name)}</span></a>`).join('') : '<div class="tempty">모델에서 엔터티를 열면 여기에 남습니다</div>'; };
    nav.querySelector('#tr-rec').innerHTML = recHtml();
    window.addEventListener('dbm-recent', () => { nav.querySelector('#tr-rec').innerHTML = recHtml(); });

    // ---- render rows
    function render() {
      const had = tree.contains(document.activeElement);
      const { nodes, found } = build();
      const rows = flatten(nodes, 1, null, []);
      rowMap = {}; rows.forEach(r => { rowMap[r.id] = r; });
      if (!focusId || !rowMap[focusId]) { const anc = lastFocus.parents.find(p => rowMap[p]); focusId = anc || (rows[Math.min(lastFocus.idx, rows.length - 1)] || {}).id || (selId && rowMap[selId] ? selId : null); }
      let html = '';
      const FICON = { 'f:views': 'flow', 'f:ents': 'table', 'f:tbls': 'table', 'f:rels': 'link', 'f:prels': 'link', 'f:subs': 'layers', 'f:std': 'term', 'f:terms': 'term', 'f:doms': 'tag', 'f:cons': 'shield', 'f:ix': 'list', 'f:refs': 'ext' };
      const KICON = { area: 'area', view: 'flow', rel: 'link', prel: 'link', cons: 'shield', ix: 'list', term: 'term', dom: 'tag' };
      const iconOf = r => r.kind === 'folder' ? FICON[r.nid] : r.kind === 'ent' || r.kind === 'table' ? 'table' : r.kind === 'attr' || r.kind === 'col' ? (r.pk ? 'key' : r.fk ? 'link' : 'col') : KICON[r.kind];
      const icoCls = r => r.kind === 'ent' || r.kind === 'table' ? ' ti-' + (r.st || 'ok') : r.kind === 'attr' || r.kind === 'col' ? (r.pk ? ' ti-pk' : r.fk ? ' ti-fk' : '') : r.kind === 'area' ? ' ti-db' : '';
      rows.forEach((r, i) => {
        if (r.kind === 'link') {
          const first = !rows[i - 1] || rows[i - 1].kind !== 'link', last = !rows[i + 1] || rows[i + 1].kind !== 'link';
          html += (first ? `<div class="tlinks" role="none" style="--lv:${r.lvl}">` : '') + `<a role="treeitem" class="tlink" href="${r.href}" data-id="${esc(r.id)}" aria-level="${r.lvl}" aria-posinset="${r.pos}" aria-setsize="${r.size}" aria-label="${esc(r.aria)}" tabindex="${focusId === r.id ? 0 : -1}"${file === r.href.split('?')[0] && r.area === famArea ? ' aria-current="page"' : ''}>${r.html}</a>` + (last ? '</div>' : '');
          return;
        }
        if (r.grp) html += `<div class="tgrp" role="none" style="--lv:${r.lvl}" title="${esc(r.grp.title)}">${r.grp.label}<span>${r.grp.n}</span></div>`;
        html += `<div role="treeitem" aria-haspopup="menu"${r.drag ? ' draggable="true"' : ''} class="trow2 k-${r.kind}${r.id === selId ? ' sel' : ''}${r.gray ? ' gray' : ''}${r.kind === 'area' && r.area === cur ? ' tcur' : ''}" data-id="${esc(r.id)}"${r.kind === 'area' && r.area === cur ? ' aria-current="true"' : ''} aria-level="${r.lvl}" aria-posinset="${r.pos}" aria-setsize="${r.size}"${r.open != null ? ` aria-expanded="${r.open}"` : ''}${r.selectable ? ` aria-selected="${r.id === selId}"` : ''} tabindex="${r.id === focusId ? 0 : -1}" aria-label="${esc(r.aria || '')}"${r.title ? ` title="${esc(r.title)}"` : ''} style="--lv:${r.lvl}"><span class="ttw" data-tw aria-hidden="true">${r.open == null ? '' : `<i data-ic=${r.open ? 'down' : 'right'} data-s=12></i>`}</span>${iconOf(r) ? `<span class="tico${icoCls(r)}" aria-hidden="true"><i data-ic=${iconOf(r)} data-s=14></i></span>` : ''}${r.html.replace(/^<span class="tdot[^"]*" aria-hidden="true">(<i[^>]*><\/i>)?<\/span>/, '')}<span class="tmore" data-tmore aria-hidden="true" title="메뉴 (Shift+F10)"><i data-ic=more data-s=14></i></span></div>`;
      });
      tree.innerHTML = html || '<div class="tempty">맞는 객체가 없습니다</div>';
      const l = live(); const curName = (treeModels()[cur] || {}).name || '';
      tree.setAttribute('aria-label', `모델 트리 · ${curName}${l && l.label ? ' ' + l.label : ''} · ${({ P: '물리', A: '통합' })[pageMode()] || '논리'}`);
      nav.querySelector('#tr-ro').hidden = true;   // merged into the area badge (stateBadge) — no separate line that comes and goes
      nav.querySelector('#tr-live').textContent = q.trim() ? (found ? `${found}건 찾음` : '맞는 객체가 없습니다') : '';
      const fb = nav.querySelector('#tr-fbar'); fb.hidden = !fltOn();
      if (fltOn()) fb.innerHTML = `<span>${[flt.bad && '미준수만', flt.ex && '예외 있는 것만', flt.noref && '참조 숨김', flt.cls && ({ M: '기준 정보', A: '거래', H: '이력', K: '코드 · 분류' })[flt.cls] + '만'].filter(Boolean).join(' · ')}</span><button type="button" class="btn ghost sm" id="tr-fclr">지우기</button>`;
      if (had) { const f = tree.querySelector('[tabindex="0"]'); if (f) f.focus({ preventScroll: true }); else if (q.trim()) qIn.focus(); }
      if (focusId && rowMap[focusId]) { const fr = rowMap[focusId]; const ps = []; let p = fr.parent; while (p) { ps.push(p); p = rowMap[p] && rowMap[p].parent; } lastFocus = { parents: ps, idx: rows.indexOf(fr) }; }
      fit();
    }
    let raf = 0; const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };
    function markSel() { tree.querySelectorAll('.trow2').forEach(el => { const on = el.dataset.id === selId; el.classList.toggle('sel', on); if (el.hasAttribute('aria-selected')) el.setAttribute('aria-selected', on); }); }
    const toggle = (id, v) => { const r = rowMap[id]; if (!r || r.open == null) return; const t0 = ST.tog[r.key] = ST.tog[r.key] || {}; t0[r.nid] = v == null ? !r.open : v; save(); focusId = id; render(); };
    const focusRow = el => { if (!el) return; tree.querySelectorAll('[tabindex="0"]').forEach(x => x.tabIndex = -1); el.tabIndex = 0; el.focus(); focusId = el.dataset.id; };
    // selecting tells the page; a page that doesn't handle it (home, system home) opens the model screen
    function select(r, fit) {
      if (r.kind === 'folder' || r.kind === 'area') { toggle(r.id); return; }
      if (r.selectable) { selId = r.id; focusId = r.id; markSel(); }
      const d = { area: r.area, kind: r.kind, id: r.ent || null, ai: r.ai != null ? r.ai : null, rel: r.rel != null ? r.rel : null, view: r.view || null, grp: r.tgrp || null, term: r.term || r.dom || null, ents: r.ents || null, fit: !!fit };
      const ev = new CustomEvent(fit && (r.kind === 'term' || r.kind === 'dom') ? 'dbm-tree-highlight' : 'dbm-tree-select', { cancelable: true, detail: d });
      if (!window.dispatchEvent(ev)) return;
      // a single click on a row this screen cannot show only selects it — leaving the screen takes a double click, Enter or the menu's [열기]
      if (!fit && !kbSel) { if (r.selectable) { selId = r.id; markSel(); }
        try { if (!sessionStorage.getItem('dbm-tree-hint')) { sessionStorage.setItem('dbm-tree-hint', '1'); toast(`두 번 누르거나 Enter를 누르면 ${r.kind === 'term' || r.kind === 'dom' ? '사전' : '모델 화면'}에서 엽니다`, 'info'); } } catch (e) {}
        return; }
      if (r.kind === 'term' || r.kind === 'dom') { if (fit && r.ents && r.ents[0]) navKeep(`model.html?area=${r.area}&focus=${r.ents[0]}&tree=1`); else navKeep(`dictionary.html?q=${encodeURIComponent(r.term || r.dom)}`); return; }
      if (r.kind === 'view') { navKeep(`model.html?area=${r.area}&view=${encodeURIComponent(r.view)}&tree=1`); return; }
      if (r.kind === 'trash') { navKeep(`model.html?area=${r.area}&trash=1&tree=1`); return; }
      if (d.id) navKeep(`model.html?area=${r.area}&focus=${d.id}${d.ai != null ? '&attr=' + d.ai : ''}&tree=1`);   // tree=1: arrived from the tree, keep it open
    }
    tree.addEventListener('click', e => {
      const a = e.target.closest('a.tlink'); if (a) return;   // shortcuts are plain links
      const el = e.target.closest('[role=treeitem]'); if (!el) return; const r = rowMap[el.dataset.id]; if (!r) return;
      const mb = e.target.closest('[data-tmore]'); if (mb) { e.stopPropagation(); if (!ctx.hidden && ctxRow && ctxRow.id === r.id) { closeMenu(false); return; } focusRow(el); const b = mb.getBoundingClientRect(); openMenu(r, b.left, b.bottom + 2, el); return; }
      if (e.target.closest('[data-tw]') && r.open != null) { toggle(r.id); return; }
      const now = Date.now();
      if (r.selectable && lastClick.id === r.id && now - lastClick.t < 450) { lastClick = {}; select(r, true); return; }   // double click = fit (works even if the row was redrawn)
      lastClick = { id: r.id, t: now }; select(r, false);
    });
    let lastClick = {}, kbSel = false, t2Told = false;
    window.treeKeyboardSelect = () => kbSel;
    tree.addEventListener('keydown', e => {
      const el = e.target.closest('[role=treeitem]'); if (!el) return;
      // keys the tree handles stop here — the row may be redrawn, so the page's own shortcuts (Enter = add attribute, Delete) must never see them
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Tab' && e.key !== 'Escape') e.stopPropagation();
      const items = [...tree.querySelectorAll('[role=treeitem]')]; const i = items.indexOf(el); const r = rowMap[el.dataset.id];
      const go = j => { e.preventDefault(); focusRow(items[Math.max(0, Math.min(items.length - 1, j))]); };
      if (e.key === 'ArrowDown') return go(i + 1);
      if (e.key === 'ArrowUp') return go(i - 1);
      if (e.key === 'Home') return go(0);
      if (e.key === 'End') return go(items.length - 1);
      if (e.key === 'ArrowRight') { e.preventDefault(); if (r && r.open === false) toggle(r.id, true); else if (r && r.open) go(i + 1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (r && r.open) toggle(r.id, false); else { const pid = r ? r.parent : rowMap[el.dataset.id] && rowMap[el.dataset.id].parent; const p = pid && tree.querySelector(`[data-id="${CSS.escape(pid)}"]`); if (p) focusRow(p); } return; }
      if (e.key === ' ' && el.matches('a.tlink')) { e.preventDefault(); el.click(); return; }
      if (e.key === 'Enter' || e.key === ' ') { if (el.matches('a.tlink')) return; e.preventDefault(); if (r) { kbSel = true; select(r, false); kbSel = false; } return; }
      if (e.key === '*') { e.preventDefault(); if (!r) return; const sib = Object.values(rowMap).filter(x => x.parent === r.parent && x.open === false); sib.forEach(x => { const t0 = ST.tog[x.key] = ST.tog[x.key] || {}; t0[x.nid] = true; }); save(); render(); return; }
      if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && !el.matches('a.tlink')) { e.preventDefault(); if (r && r.kind !== 'link') { const b = el.getBoundingClientRect(); openMenu(r, b.left + 24, b.bottom + 2, el); } return; }
      if (e.key === 'F2' || e.key === 'Delete') { e.preventDefault(); if (!r || r.kind === 'link') return; const want = e.key === 'F2' ? ['rename', 'vren'] : ['delete', 'delrel']; const it = menuOf(r).find(x => want.includes(x.id));
        if (!it) { toast(e.key === 'F2' ? '이 항목은 이름을 바꿀 수 없습니다' : '이 항목은 트리에서 지울 수 없습니다', 'info'); return; } runCmd(r, it); return; }
      if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {   // type-ahead
        const ch = e.key.toUpperCase(); const order = items.slice(i + 1).concat(items.slice(0, i + 1));
        const hit = order.find(x => (x.getAttribute('aria-label') || x.textContent).trim().toUpperCase().startsWith(ch)); if (hit) { e.preventDefault(); focusRow(hit); }
      }
    });
    // ---- T2 node menus (12 §4.3): right click · ⋯ · Shift+F10 / menu key · F2 · Delete
    // a command goes to the page first (dbm-tree-cmd); a page that does not take it opens the model screen and runs it there (&cmd=)
    const editWhy = (r, e) => {
      if (e && e.ref) return '다른 영역에서 참조한 객체 — 원본 영역에서만 고칠 수 있습니다';
      // only the model screen's own view decides "read-only here"; DDL · outputs · standardize show a copy, and their commands open the model screen
      const l = live(), onModel = file === 'model.html' && l && l.area === r.area;
      if (onModel && (l.snap || /^snap:/.test(l.ver || ''))) return '제출본은 조회 전용입니다';
      // a screen showing another version (DDL · outputs on a confirmed / submitted copy): its rows are not the working copy's rows
      const wv = 'v' + ((treeModels()[r.area] || {}).ver || '');
      if (!onModel && l && l.area === r.area && l.ver && l.ver !== wv) return `이 화면은 ${/^snap:/.test(l.ver) ? '제출본 ' + l.ver.slice(5) : l.ver + ' 확정본'}을 보여 줍니다 — 작업본(${wv}) 모델 화면에서 편집하세요`;
      const L = modelLock(r.area);
      if (L.state === 'review') return '결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요';
      if (L.state === 'confirmed') return '확정본은 고칠 수 없습니다 — 다음 작업 버전에서 편집하세요';
      if (!can('model.edit', { area: r.area })) return ME.has && ME.has('modeler') ? `담당 시스템에 ${sysOfArea(r.area)} 영역이 없어 조회만 할 수 있습니다` : '모델 편집은 모델러만 할 수 있습니다';
      if (onModel ? l.ro : areaView(r.area).hidden) return `${(onModel ? l.label : areaView(r.area).label) || '결재 중'} · 조회 전용`;
      return null;
    };
    const T3 = '보기 나누기는 다음 단계(T3)에서 동작합니다 — 지금은 전체 보기 하나입니다';
    function menuOf(r) {
      const s = src(r.area), e = r.ent ? s.E.find(x => x.id === r.ent) : null, P = pageMode() === 'P';
      const I = (id, label, o = {}) => Object.assign({ id, label }, o), SEP = { sep: 1 };
      const ed = (id, label, o = {}) => I(id, label, Object.assign({ why: editWhy(r, 'ent' in o ? o.ent : e) }, o));
      const fold = [I('expand', '모두 펼치기'), I('collapse', '모두 접기')];
      // T3: what the model screen has open — its view, and (for another area's entity) the area a reference would go into
      const lv = live(), onM = file === 'model.html' && lv && lv.V && lv.area === r.area, seeing = onM ? (lv.view || 'all') : null;
      const curV = onM ? lv.V.find(v => v.id === seeing) : null;
      const here = file === 'model.html' && lv && lv.V && lv.area !== r.area ? lv.area : null;
      const hereWhy = () => { if (!here) return null; const tm = getModels()[here]; const L = modelLock(here);
        if (L.state !== 'edit' || (lv && lv.ro)) return `${(tm || {}).name || '지금 영역'}${josa((tm || {}).name || '영역', '이/가').slice(-1)} 조회 전용이라 참조를 더할 수 없습니다`;
        if (!can('model.edit', { area: here })) return '지금 영역을 편집할 권한이 없습니다';
        const sm = getModels()[r.area]; if (!sm || !sm.base) return `${(sm || {}).name || '원본'}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다`;
        if (lv.E.some(x => x.ref && x.refArea === r.area && (x.refId || x.id) === r.ent)) return '이미 지금 영역에서 참조하고 있습니다';
        return null; };
      if (r.kind === 'area') {
        /* W-6 · W-7: the clean-up item says what it will do — 이력이 있으면 ‘사용 중지…’, 없으면 ‘삭제(30일 보관)…’. 모델러(Admin 아님)는 직접 지우지 않고 ‘Admin에게 삭제 요청…’.
           역할이 없으면 숨김, 지금 막혀 있으면 흐리게 + 이유(R-17) */
        const adminA = can('area.manage'), review = modelLock(r.area).state === 'review'; let hist = false; try { hist = areaHasHistory(areaUse(r.area)); } catch (er) {}
        const offIt = adminA ? [I('areaoff', hist ? '사용 중지…' : '삭제(30일 보관)…', { why: areaActWhy(r.area, 'off') || null })]
          : ME.has && ME.has('modeler') ? [I('areareq', hist ? 'Admin에게 사용 중지 요청…' : 'Admin에게 삭제 요청…', { why: !can('model.edit', { area: r.area }) ? '내 담당 시스템의 영역만 정리를 요청할 수 있습니다' : review ? '결재가 진행 중입니다 — 결재함에서 회수한 뒤 요청하세요' : null })] : [];
        return [I('open', '모델 열기'), I('std', '표준 맞추기'), I('ddl', 'DDL 만들기'), I('outputs', '산출물'), SEP, I('hist', '결재함 열기'), ed('vnew', '보기 추가', { ent: null }), SEP, I('areaedit', '영역 정보 수정…', { why: areaActWhy(r.area, 'info') || null }), I('areamove', '다른 시스템으로 옮기기 · 복제…', { why: can('settings') ? null : 'Admin만 할 수 있습니다' }), ...offIt, SEP, ...fold]; }
      if (r.kind === 'folder') {
        if (r.nid === 'f:ents' || r.nid === 'f:tbls') return [ed('newent', P ? '새 테이블' : '새 엔터티', { ent: null, key: 'E' }), I('grid', '표 보기 · 일괄 편집'), SEP, ...fold];
        if (r.nid === 'f:views') return [ed('vnew', '새 보기', { ent: null }), SEP, ...fold];
        if (r.nid === 'f:std' || r.nid === 'f:terms') return [I('dictopen', '사전 화면 열기'), I('cand', '후보 큐 보기'), SEP, ...fold];
        if (r.nid === 'f:rels') return [ed('newrel', '새 관계', { ent: null, key: 'R' }), SEP, ...fold];
        if (r.nid === 'f:trash') return [I('trashopen', '지운 항목 모두 보기'), SEP, ...fold];
        return fold;
      }
      if (r.kind === 'ent' || r.kind === 'table') {
        if (!e) return [];
        const addRef = here && !e.ref ? [I('addref', `지금 영역(${(getModels()[here] || {}).name || ''})에 참조 추가`, { why: hereWhy() }), SEP] : [];
        const inCur = !curV || curV.id === 'all' || (curV.ents || []).includes(e.id);
        const unplace = ed('unplace', '보기에서 빼기', { why: !onM ? '모델 화면에서 보기를 열고 뺍니다' : seeing === 'all' ? '전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요' : !inCur ? '이 보기에 없습니다' : editWhy(r, e.ref ? null : e) });
        const place = ed('place', '보기에 배치…', { ent: null });
        if (e.ref) { const st = refStale(e);
          return [...addRef, I('select', '선택'), I('fit', '위치 맞춤'), I('src', `원본 열기${e.refName ? ' · ' + e.refName : ''}`), ed('refresh', st ? `갱신 · 원본 v${st} 확정본으로` : '갱신', { ent: null, why: editWhy(r, null) || (st ? null : `원본 v${e.refVer || '?'} 확정본과 같습니다 — 갱신할 것이 없습니다`) }), I('used', '사용처 (관계)'), SEP, place, unplace, ed('delete', '참조 해제', { ent: null, key: 'Delete', danger: 1 })]; }
        return [...addRef, I('select', '선택'), I('fit', '위치 맞춤'), SEP, ed('rename', '이름 바꾸기', { key: 'F2' }), ed('addattr', P ? '컬럼 추가' : '속성 추가', { key: 'Insert' }), I('std', '표준 맞추기'), I('ddl', 'DDL 미리보기'), I('used', '사용처 (관계)'), SEP, place, unplace, ed('moveto', '다른 영역으로 옮기기…'), ed('delete', P ? '테이블 삭제' : '엔터티 삭제', { key: 'Delete', danger: 1 })];
      }
      if (r.kind === 'attr' || r.kind === 'col') {
        const a = e && e.a[r.ai]; if (!a || a.edit) return [];
        const grp = e.a.filter(x => !!x.pk === !!a.pk), gi = grp.indexOf(a), w = editWhy(r, e);
        return [I('select', '선택'), SEP, ed('rename', '이름 바꾸기', { key: 'F2' }),
          ed('up', '위로', { key: 'Alt+↑', why: w || (gi <= 0 ? `이미 ${a.pk ? '식별자' : '일반 속성'} 중 맨 위입니다` : null) }), ed('down', '아래로', { key: 'Alt+↓', why: w || (gi >= grp.length - 1 ? `이미 ${a.pk ? '식별자' : '일반 속성'} 중 맨 아래입니다` : null) }),
          ed('pk', a.pk ? '식별자(PK)에서 빼기' : '식별자(PK)로 지정', { why: w || (a.fk ? 'FK의 PK 여부는 관계 유형이 정합니다 — 관계에서 식별/비식별로 전환하세요' : null) }),
          I('dict', '사전에서 보기'), ...(['unreg', 'comb'].includes(a.s) ? [I('std', '표준 맞추기')] : []), SEP, ed('delete', P ? '컬럼 삭제' : '속성 삭제', { key: 'Delete', danger: 1 })];
      }
      if (r.kind === 'rel') {
        const x = s.R[r.rel]; if (!x) return [];
        const hid = curV && (curV.hide || []).includes(relKey(x));
        return [I('select', '선택 · 관계 정보'), I('fit', '위치 맞춤'), SEP, ...(x.k === 'mn' ? [ed('mn', 'M:N 해소', { ent: null })] : x.f !== x.t ? [ed('ident', x.k === 'id' ? '비식별로 전환' : '식별로 전환', { ent: null })] : []),
          ed('hideline', hid ? '관계선 다시 보이기' : '관계선만 숨기기', { ent: null, why: onM ? editWhy(r, null) : '모델 화면에서 보기를 열고 정합니다' }), ...(fkOf(x, s.E).st === 'miss' ? [ed('mkfk', 'FK 만들기', { ent: null })] : []), SEP, ed('delrel', '관계 삭제', { ent: null, key: 'Delete', danger: 1 })];
      }
      if (r.kind === 'trash') return [I('trashopen', '지운 항목 보기'), SEP, ed('trestore', '되살리기 (같은 id)', { ent: null }), ed('tpurge', '완전히 지우기…', { ent: null, danger: 1 })];   // 반복 작업 흐름 P1
      if (r.kind === 'prel') { const f = fkOf(s.R[r.rel] || {}, s.E); return [I('select', '관계 선택'), I('ddl', 'DDL 미리보기'), ...(f.st === 'miss' ? [ed('mkfk', 'FK 만들기 (게이트 A)', { ent: null })] : []), I('rule', '이름 규칙 다시 적용', { mock: '제약조건 이름을 명명 템플릿대로 다시 만듭니다(목업) — 시스템 설정 › 명명 템플릿' })]; }
      if (r.kind === 'cons' || r.kind === 'ix') return [I('select', '테이블 선택'), I('ddl', 'DDL 미리보기')];
      if (r.kind === 'term') return [I('dict', '사전에서 보기'), I('hl', '사용 엔터티 강조'), I('std', '모델에 최신 표준 다시 적용'), I('dreq', '사전 변경 신청')];
      if (r.kind === 'dom') return [I('dict', '사전에서 보기'), I('hl', '사용 엔터티 강조')];
      if (r.kind === 'view') { const w = editWhy(r, null);
        return [I('vopen', r.view === seeing ? '열기 · 보는 중' : '열기'), SEP, ed('vren', '이름 바꾸기', { ent: null, key: 'F2', why: r.view === 'all' ? '전체 보기는 이름을 바꿀 수 없습니다' : w }), ed('vdup', '복제', { ent: null }), ed('delete', '보기 삭제', { ent: null, key: 'Delete', danger: 1, why: r.view === 'all' ? '전체 보기는 지울 수 없습니다' : w })]; }
      return [];
    }
    function runCmd(r, it) {
      const now = menuOf(r).find(x => x.id === it.id); if (now) it = now;   // checked again at run time: the state may have changed while the menu was open
      if (it.why) { toast(it.why, 'info'); return; }
      if (it.mock) { toast(it.mock, 'info'); return; }
      const c = it.id, s = src(r.area), sn = s.snap ? '&snap=' + s.snap : '', go = h => { navKeep(h); };
      const e = r.ent ? s.E.find(x => x.id === r.ent) : null, nm = id => (s.E.find(x => x.id === id) || {}).n || id;
      if (c === 'expand' || c === 'collapse') { const t0 = ST.tog[r.key] = ST.tog[r.key] || {}; const walk = n => { if (n.open != null) t0[n.nid] = c === 'expand'; (n.kids || []).forEach(walk); }; walk(r); save(); focusId = r.id; render(); return; }
      if (c === 'select') { kbSel = true; try { select(r, false); } finally { kbSel = false; } return; }   // a menu command is an explicit open
      if (c === 'fit' || c === 'hl') { select(r, true); return; }
      if (c === 'used') {
        const par = s.R.filter(x => x.t === r.ent && x.f !== r.ent), kid = s.R.filter(x => x.f === r.ent && x.t !== r.ent);
        const msg = `‘${e.n}’ — 부모 ${par.length}: ${par.map(x => nm(x.f)).join(', ') || '없음'} · 자식 ${kid.length}: ${kid.map(x => nm(x.t)).join(', ') || '없음'}`;
        const ev = new CustomEvent('dbm-tree-highlight', { cancelable: true, detail: { area: r.area, term: e.n, ents: [r.ent].concat(par.map(x => x.f), kid.map(x => x.t)), msg } });
        if (window.dispatchEvent(ev)) toast(msg, 'info'); return;
      }
      const term = r.term || r.dom || (e && r.ai != null && e.a[r.ai] ? e.a[r.ai].n : '');
      const NAV = { open: `model.html?area=${r.area}${sn}`, std: `standardize.html?area=${r.area}&f=todo`, ddl: `ddl.html?area=${r.area}${sn}${r.ent ? '&focus=' + r.ent : ''}`, outputs: `outputs.html?area=${r.area}${sn}`, hist: 'approvals.html', areaedit: `system.html?area=${r.area}&act=edit`, areamove: `system.html?area=${r.area}&act=move`, areaoff: `system.html?area=${r.area}&act=off`, areareq: `system.html?area=${r.area}&act=off`, cand: 'candidates.html', dictopen: 'dictionary.html',
        dict: `dictionary.html?q=${encodeURIComponent(term)}`, dreq: `dictionary.html?q=${encodeURIComponent(term)}`, src: e && e.refArea ? `model.html?area=${e.refArea}&focus=${r.ent}` : '' };
      if (c in NAV) { if (c === 'dict' && window.openDictTab && document.getElementById('dict-q')) { openDictTab(term, true); return; } if (NAV[c]) go(NAV[c]); else toast('원본 영역을 찾지 못했습니다', 'danger'); return; }
      // object commands: the page with this area open runs them; otherwise the model screen opens and runs it
      // targets travel as stable keys (attribute names, relation ends) — never as array positions, which differ between versions and after a reorder
      const ea = e && r.ai != null ? e.a[r.ai] : null, rr = r.rel != null ? s.R[r.rel] : null;
      const lv = live();
      const d = { cmd: c, area: r.area, kind: r.kind, id: r.ent || null, ai: r.ai != null ? r.ai : null, rel: r.rel != null ? r.rel : null, view: r.view || null, grp: r.tgrp || null,
        akey: ea ? { n: ea.n, p: ea.p } : null, rkey: rr ? { f: rr.f, t: rr.t, k: rr.k, g: rr.g || '' } : null,
        to: c === 'addref' && lv ? lv.area : null };   // a reference goes INTO the area the model screen has open
      if (!window.dispatchEvent(new CustomEvent('dbm-tree-cmd', { cancelable: true, detail: d }))) return;
      if (c === 'vopen') { go(`model.html?area=${r.area}&view=${encodeURIComponent(r.view)}`); return; }   // opening a view changes nothing — a plain address is fine
      // another screen: a one-time token in this tab only (a link or a bookmark never edits the model), read and removed on arrival
      try { sessionStorage.setItem('dbm-tree-cmd', JSON.stringify(Object.assign({ at: Date.now(), user: ME.id }, d))); } catch (er) {}
      go(`model.html?area=${r.area}${d.id ? '&focus=' + d.id : ''}`);
    }
    const ctx = document.createElement('div'); ctx.className = 'tctx'; ctx.id = 'tr-ctx'; ctx.setAttribute('role', 'menu'); ctx.hidden = true; document.body.appendChild(ctx);
    let ctxRow = null, ctxItems = [], ctxBack = null;
    function openMenu(r, x, y, backEl) {
      let items = menuOf(r).filter((it, i, A) => !(it.sep && (i === 0 || A[i - 1].sep || i === A.length - 1)));
      if (!items.length) return;
      ctxRow = r; ctxItems = items; ctxBack = backEl || null;
      const name = String(r.aria || '').split(',')[0];
      ctx.setAttribute('aria-label', `${name} 메뉴`);
      ctx.innerHTML = `<div class="tctx-h" aria-hidden="true">${esc(name)}</div>` + items.map((it, i) => it.sep ? '<div class="tctx-sep" role="separator"></div>'
        : `<button type="button" role="menuitem" class="tctx-i${it.danger ? ' danger' : ''}" data-i="${i}" tabindex="-1"${it.why ? ` aria-disabled="true" title="${esc(it.why)}"` : it.mock ? ` title="${esc(it.mock)}"` : ''}><span>${esc(it.label)}${it.why ? `<span class="sr-only">, 사용할 수 없음: ${esc(it.why)}</span>` : ''}</span>${it.why ? '<i data-ic=lock data-s=12></i>' : it.mock ? '<span class="tctx-m">목업</span>' : ''}${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</button>`).join('');
      ctx.hidden = false; ctx.style.left = '0px'; ctx.style.top = '0px';
      const w = ctx.offsetWidth, h = ctx.offsetHeight;
      ctx.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; ctx.style.top = (y + h > innerHeight - 8 ? Math.max(8, y - h - 4) : y) + 'px';
      const first = ctx.querySelector('.tctx-i:not([aria-disabled])') || ctx.querySelector('.tctx-i'); if (first) first.focus();
    }
    function closeMenu(back) { if (ctx.hidden) return; ctx.hidden = true; const el = back && (ctxBack && document.contains(ctxBack) ? ctxBack : tree.querySelector(`[data-id="${CSS.escape(ctxRow ? ctxRow.id : '')}"]`)); if (el) focusRow(el.closest('[role=treeitem]') || el); }
    ctx.addEventListener('click', e => { const b = e.target.closest('.tctx-i'); if (!b) return; if (b.getAttribute('aria-disabled') === 'true') { b.focus(); return; }   // the reason is already in its name and tooltip
      const it = ctxItems[+b.dataset.i], r = ctxRow; closeMenu(true); if (it && r) runCmd(r, it); });
    ctx.addEventListener('keydown', e => {
      e.stopPropagation();
      const its = [...ctx.querySelectorAll('.tctx-i')]; let i = its.indexOf(document.activeElement);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) { e.preventDefault(); i = e.key === 'Home' ? 0 : e.key === 'End' ? its.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length; its[i].focus(); return; }
      if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'ArrowLeft') { e.preventDefault(); closeMenu(true); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (its[i]) its[i].click(); return; }
      if (e.key.length === 1 && /\S/.test(e.key)) { const ch = e.key; const order = its.slice(i + 1).concat(its.slice(0, i + 1)); const hit = order.find(x => x.textContent.trim().startsWith(ch)); if (hit) hit.focus(); }
    });
    document.addEventListener('mousedown', e => { if (!ctx.hidden && !ctx.contains(e.target) && !e.target.closest('[data-tmore]')) closeMenu(false); }, true);
    const closeKeep = () => closeMenu(ctx.contains(document.activeElement));   // focus inside the menu goes back to its row
    window.addEventListener('resize', closeKeep);
    nav.querySelector('#tr-full').addEventListener('scroll', closeKeep, { passive: true });
    // T3: an entity row can be dragged onto the open canvas — same area = place it in this view, another area = reference it (12 §3.2)
    tree.addEventListener('dragstart', e => {
      const el = e.target.closest && e.target.closest('[role=treeitem][draggable="true"]'); const r = el && rowMap[el.dataset.id];
      if (!r || !r.ent) { e.preventDefault(); return; }
      e.dataTransfer.setData('application/x-dbm-ent', JSON.stringify({ area: r.area, id: r.ent, sys: SYS })); e.dataTransfer.setData('text/plain', (r.aria || '').split(',')[0]); e.dataTransfer.effectAllowed = 'copyLink';
      window.dispatchEvent(new CustomEvent('dbm-tree-drag', { detail: { area: r.area, id: r.ent, on: true } }));
    });
    tree.addEventListener('dragend', () => window.dispatchEvent(new CustomEvent('dbm-tree-drag', { detail: { on: false } })));
    tree.addEventListener('contextmenu', e => {
      const el = e.target.closest('[role=treeitem]'); if (!el || el.matches('a.tlink')) return;   // shortcuts keep the browser's own menu (open in a new tab)
      const r = rowMap[el.dataset.id]; if (!r) return; e.preventDefault(); focusRow(el); openMenu(r, e.clientX, e.clientY, el);
    });
    tree.addEventListener('focusin', e => { const el = e.target.closest('[role=treeitem]'); if (el) { focusId = el.dataset.id; tree.querySelectorAll('[tabindex="0"]').forEach(x => { if (x !== el) x.tabIndex = -1; }); el.tabIndex = 0; } });
    // canvas → tree: mark and reveal the row, never take the keyboard focus (12 §4.2)
    window.addEventListener('dbm-canvas-select', e => {
      const { area, id } = e.detail || {}; if (!area) return;
      if (!id) { selId = null; render(); return; }
      const P = pageMode() === 'P', s = src(area), k = SYS + ':' + area + '@' + s.ver, t0 = ST.tog[k] = ST.tog[k] || {};
      // a tree selection inside this entity (attribute, relation, constraint) stays as it is
      const curR = selId && rowMap[selId]; if (curR && curR.area === area && curR.ent === id && e.detail.ai == null) { markSel(); return; }
      ['area', P ? 'f:tbls' : 'f:ents'].concat(e.detail.ai != null ? ['e:' + id] : []).forEach(n => { if (!(n in t0)) autoOpen.add(k + '|' + n); });
      selId = area + (e.detail.ai != null ? `|a:${id}:${e.detail.ai}` : '|e:' + id); if (!tree.contains(document.activeElement)) focusId = selId;
      render();
      const el = tree.querySelector(`[data-id="${CSS.escape(selId)}"]`); if (el) { const box = nav.querySelector('#tr-full').getBoundingClientRect(), b = el.getBoundingClientRect(); if (b.top < box.top || b.bottom > box.bottom) el.scrollIntoView({ block: 'nearest' }); }
    });
    window.addEventListener('dbm-tree-refresh', later);
    // ---- find · filter
    qIn.addEventListener('input', () => { q = qIn.value; render(); });
    qIn.addEventListener('keydown', e => { if (e.key === 'Escape' && qIn.value) { e.stopPropagation(); qIn.value = ''; q = ''; render(); } else if (e.key === 'ArrowDown') { const f = tree.querySelector('[role=treeitem]'); if (f) { e.preventDefault(); focusRow(f); } } });
    nav.querySelector('#mn-tf').addEventListener('change', e => { const c = e.target.closest('[data-tf]'); if (c) { flt[c.dataset.tf] = c.checked; render(); } });
    // description · row density (the head fold was removed — user feedback: the whole-column collapse [‹] is the fold)
    const curDen = () => UI.den || document.documentElement.dataset.density || 'default';
    const applyDen = () => { ['compact', 'default', 'comfy'].forEach(d => nav.classList.toggle('tden-' + d, curDen() === d)); nav.querySelectorAll('[data-tden]').forEach(x => x.classList.toggle('on', x.dataset.tden === curDen())); };
    nav.querySelector('#mn-tf').addEventListener('click', e => {
      const n = e.target.closest('[data-tden]'); if (n) { e.stopPropagation(); UI.den = n.dataset.tden; saveUI(); applyDen(); render(); }
    });
    applyDen();
    nav.querySelector('#mn-tf').addEventListener('click', e => { const b = e.target.closest('[data-tc]'); if (!b) return; e.stopPropagation(); flt.cls = b.dataset.tc; nav.querySelectorAll('[data-tc]').forEach(x => x.classList.toggle('on', x === b)); render(); });
    nav.addEventListener('click', e => { if (e.target.id === 'tr-fclr') { flt = { bad: false, ex: false, noref: false, cls: '' }; nav.querySelectorAll('[data-tf]').forEach(c => c.checked = false); nav.querySelectorAll('[data-tc]').forEach(x => x.classList.toggle('on', x.dataset.tc === '')); render(); qIn.focus(); } });
    // ---- width: follows the content, never squeezes the canvas below 760px (12 §4.6)
    const minned = () => app.classList.contains('treemin');
    const modelish = page === 'model';   // model family screens (model · standardize · DDL · outputs · import)
    const maxW = () => { if (!modelish) return 400; const rp = modelish ? [...document.querySelectorAll('.rpanel.open')].reduce((w, p) => w + p.getBoundingClientRect().width, 0) : 0; return Math.max(240, modelish ? app.clientWidth - rp - 760 : 400); };
    let curW = 0;
    /* fixed tree width (12 §4.6 결정 #4 개정, 2026-12-02): 1920 = 380px(요구사항관리의 ‘영역 · 판 · 작성 상태’ 줄이 잘리지 않는 폭), 1600~1919 = 280px(ERD P2-12 캔버스 몫) */
    const TREE_W = () => document.documentElement.classList.contains('frame-1600') || window.innerWidth < 1900 ? 280 : 380;
    const setW = w => { if (minned()) return; curW = Math.round(Math.min(Math.max(w, 240), maxW())); app.style.setProperty('--nav', curW + 'px'); const rs = nav.querySelector('#tr-rs'); rs.setAttribute('aria-valuenow', curW); rs.setAttribute('aria-valuemin', 240); rs.setAttribute('aria-valuemax', maxW()); };
    const needW = () => { tree.classList.add('measure'); const w = [...tree.querySelectorAll('.trow2, .tlinks')].reduce((m, el) => Math.max(m, el.scrollWidth), 0); tree.classList.remove('measure'); return w + 24; };
    function fit() {
      if (minned()) return;
      if (!modelish) { setW(ST.manual ? (curW || ST.w || TREE_W()) : TREE_W()); return; }   // home · system home: the same fixed width (2026-12-02 — no jump between screens or systems)
      if (modelish && app.clientWidth - [...document.querySelectorAll('.rpanel.open')].reduce((w, p) => w + p.getBoundingClientRect().width, 0) - 760 < 240) { app.classList.add('treemin'); syncMin(); return; }   // not even 240px fits → the tree folds first (not remembered)
      if (ST.manual) { setW(curW || ST.w || TREE_W()); return; }
      setW(TREE_W());   // 2026-12-02 사용자 피드백: 폭은 시스템 · 내용과 상관없이 고정(12 §4.6 결정 #4 개정) — 긴 이름은 말줄임 + 툴팁
    }
    window.addEventListener('resize', () => { if (!minned()) { const c = curW; curW = 0; setW(c || ST.w || 264); fit(); } });
    const rs = nav.querySelector('#tr-rs');
    rs.addEventListener('pointerdown', e => { if (minned()) return; e.preventDefault(); rs.setPointerCapture(e.pointerId); const x0 = e.clientX, w0 = curW; const mv = ev => setW(w0 + ev.clientX - x0); const up = () => { rs.removeEventListener('pointermove', mv); rs.removeEventListener('pointerup', up); ST.manual = true; ST.w = curW; save(); window.dispatchEvent(new Event('resize')); }; rs.addEventListener('pointermove', mv); rs.addEventListener('pointerup', up); });
    rs.addEventListener('dblclick', () => { ST.manual = false; ST.w = 0; save(); curW = 0; setW(TREE_W()); toast(`트리 폭을 기본 폭으로 되돌렸습니다 · ${curW}px`, 'info'); window.dispatchEvent(new Event('resize')); });
    rs.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); setW(curW + (e.key === 'ArrowRight' ? 16 : -16)); ST.manual = true; ST.w = curW; save(); window.dispatchEvent(new Event('resize')); });
    // ---- collapse to the 56px icon column
    const btn = nav.querySelector('#tr-min');
    const syncMin = () => { const m = minned(); btn.innerHTML = `<i data-ic=${m ? 'right' : 'left'}></i><span>접기</span>`; btn.setAttribute('aria-label', m ? '모델 트리 펼치기' : '모델 트리 접기'); btn.setAttribute('aria-expanded', String(!m)); btn.setAttribute('aria-controls', 'tr-full'); btn.title = m ? '펼치기' : '접기'; if (m) app.style.removeProperty('--nav'); else { curW = 0; fit(); } };
    btn.addEventListener('click', () => { app.classList.toggle('treemin'); store.set('dbm-tree-min-' + ME.id, minned() ? '1' : '0'); syncMin(); window.dispatchEvent(new Event('resize')); });
    // the visible controls: [«] at the top of the column, [»] at the top of the icon rail, Ctrl+B anywhere (not while typing)
    const colTop = nav.querySelector('#tr-col'), expTop = nav.querySelector('#tr-exp');
    const syncTop = () => { const m = minned(); if (colTop) colTop.setAttribute('aria-expanded', String(!m)); if (expTop) expTop.setAttribute('aria-expanded', String(!m)); };
    if (colTop) colTop.addEventListener('click', () => { btn.click(); syncTop(); if (expTop) expTop.focus(); });
    if (expTop) expTop.addEventListener('click', () => { btn.click(); syncTop(); if (colTop && colTop.offsetParent) colTop.focus(); });
    document.addEventListener('keydown', e => { if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'b') return; if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return; e.preventDefault(); btn.click(); syncTop(); });
    new MutationObserver(syncTop).observe(app, { attributes: true, attributeFilter: ['class'] }); syncTop();
    // ---- [모델 | 사전] — the model screen's dictionary panel moves into this one column (12 §4.6)
    if (tabs) {
      const side = document.getElementById('side'); const dp = nav.querySelector('#tp-dict');
      dp.appendChild(side); side.classList.remove('closed'); document.body.classList.add('dict-in-tree');
      const setTab = (v, focus, expand) => { ST.tab = v; save(); nav.querySelectorAll('[data-lt]').forEach(b => { const on = b.dataset.lt === v; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }); nav.querySelector('#tp-model').hidden = v !== 'm'; dp.hidden = v !== 'd'; if (minned() && (focus || expand)) { app.classList.remove('treemin'); store.set('dbm-tree-min-' + ME.id, '0'); syncMin(); } if (focus) (v === 'd' ? document.getElementById('dict-q') : qIn).focus(); };
      nav.querySelector('.ltabs').addEventListener('click', e => { const b = e.target.closest('[data-lt]'); if (b) setTab(b.dataset.lt, true); });
      nav.querySelector('.ltabs').addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const v = ST.tab === 'm' ? 'd' : 'm'; setTab(v, false); nav.querySelector(`[data-lt="${v}"]`).focus(); } });
      /* F-671 (2026-12-10): 트리 탭의 Alt+1 · 2를 뺐다 — 모델 화면의 Alt+1 · 2 · 3(논리 · 물리 · 통합, 28 §7-5)과 겹쳤다. 탭은 클릭 · ← →로 바꾼다 */
      document.addEventListener('click', e => { const t = e.target.closest('[data-toggle="side"]'); if (!t) return; e.stopPropagation(); e.preventDefault(); setTab('d', true); }, true);
      window.openDictTab = (q0, focus) => { setTab('d', !!focus, true); const i = document.getElementById('dict-q'); if (i && q0 != null) { i.value = q0; i.dispatchEvent(new Event('input')); } };
      setTab(ST.tab === 'd' && !qs.has('tree') ? 'd' : 'm', false);   // arriving from a tree row shows the model tab
    }
    syncMin();
    render();
  }


  function navLink(href, label, key, extra) {
    const page = document.body.dataset.page;
    const on = key && page === key ? ' on' : '';
    return `<a class="${extra || ''}${on}" href="${href}">${label}</a>`;
  }
  const queueCount = () => myQueue(getDocs()).length;

  function buildShell() {
    const app = document.getElementById('app');
    const content = document.getElementById('content');
    if (!app || !content) return;
    // signed-out pages show no product shell (CL3: logout page still showed the logged-in shell)
    if (document.body.dataset.page === 'login' || (document.body.dataset.page === 'error' && ['logout', 'expired'].includes(qs.get('code')))) {
      app.classList.add('bare');
      const t = document.createElement('div'); t.className = 'toasts'; t.id = 'toasts'; t.setAttribute('role', 'status'); app.appendChild(t);
      return;
    }
    const top = document.createElement('header');
    top.className = 'topbar';
    const nUnread = unread();
    const page = document.body.dataset.page;
    // v17 (11 §2.1): top menu = global moves; the active tab follows the screen family
    const TAB = { system: 'model', model: 'model', 'db-catalog': 'model', dictionary: 'dict', excel: 'dict', candidates: 'dict', 'dict-grid': 'dict', 'domain-groups': 'dict', datatypes: 'dict', rules: 'dict', 'std-common': 'dict', approvals: 'appr', settings: 'admin', audit: 'admin', 'ops-status': 'admin' }[page] || '';
    const here = f => curFile() === f ? ' on" aria-current="page' : '';
    const cur = (on, f) => on ? (curFile() === f ? ' aria-current="page"' : ' aria-current="true"') : '';
    const qn0 = queueCount(), late = myQueue(getDocs()).some(d => docLate(d)), cq = candOpenCount();
    const canAdmin = can('settings') || can('users'), canAudit = can('audit.view');   /* SC-19: menus follow the permission table */
    top.innerHTML = `
      <a class="brand" href="home.html" aria-label="NeoDB 홈"${page === 'home' ? ' aria-current="page"' : ''}>${MARK(20)}<span class="wm">NeoDB</span></a>
      <span class="org">한국데이터진흥원</span>
      <nav class="tmenu" aria-label="주 메뉴">
        <span class="tmw"><button class="tm${TAB === 'dict' ? ' on' : ''}" type="button" data-menu-btn aria-expanded="false" aria-controls="mn-dict"${TAB === 'dict' ? ' aria-current="true"' : ''}>표준 사전<i data-ic=down data-s=12></i></button><div class="menu" data-auto id="mn-dict">
          ${DICT_TABS.map(t => !t ? '<div class="sep"></div>' : `<a class="mi${here(t[0])}" href="${t[0]}">${t[1]}${t[0] === 'candidates.html' && cq ? `<span class="mcount">${cq}</span>` : ''}</a>` + (t[2] || []).map(s => `<a class="mi${here(s)}" href="${s}">${s === 'uploads.html' ? '업로드 이력' : s}</a>`).join('')).join('')}</div></span>
        <a class="tm${TAB === 'model' ? ' on' : ''}" href="system.html"${cur(TAB === 'model', 'system.html')}>모델</a>
        <a class="tm${TAB === 'appr' ? ' on' : ''}" href="approvals.html" id="tm-appr"${cur(TAB === 'appr', 'approvals.html')} aria-label="결재함${qn0 ? ` 내 차례 ${qn0}건` : ''}${late ? ', 기한 넘김 있음' : ''}">결재함${qn0 ? `<span class="tcount">${qn0}</span>` : ''}${late ? '<span class="tlate" title="기한을 넘긴 결재가 있습니다"></span>' : ''}</a>
        ${canAdmin ? `<span class="tmw"><button class="tm${TAB === 'admin' ? ' on' : ''}" type="button" data-menu-btn aria-expanded="false" aria-controls="mn-admin"${TAB === 'admin' ? ' aria-current="true"' : ''}>관리<i data-ic=down data-s=12></i></button><div class="menu" data-auto id="mn-admin">
          <a class="mi${here('settings.html')}" href="settings.html">설정</a>
          <a class="mi${here('audit.html')}" href="audit.html">감사 로그</a>${can('settings') ? `<a class="mi${here('ops-status.html')}" href="ops-status.html">시스템 상태</a>` : ''}</div></span>` : canAudit ? `<a class="tm${TAB === 'admin' ? ' on' : ''}" href="audit.html"${cur(TAB === 'admin', 'audit.html')}>감사 로그</a>` : ''}
      </nav>
      <div class="spacer"></div>
      <button class="gsearch" id="gsearch" type="button" aria-haspopup="dialog" aria-label="전체 검색 (Ctrl+K)">${ICON.search}<span>검색</span><kbd>Ctrl K</kbd></button>
      ${can('dict.request') ? (() => { const bn = getBasket().items.length; return `<a class="iconbtn" id="btn-basket" href="dictionary.html?basket=1" aria-label="표준 사전 바구니 ${bn}건 — 열어서 신청하기" title="사전 바구니 ${bn}건">${icon('basket', 16)}${bn ? `<span class="dot">${bn}</span>` : ''}</a>`; })() : ''}
      <button class="iconbtn" id="btn-bell" aria-label="알림 ${nUnread}건" aria-haspopup="true" aria-expanded="false">${ICON.bell}${nUnread ? `<span class="dot">${nUnread}</span>` : ''}</button>
      <button class="avatar btnlike" id="btn-user" aria-label="사용자 메뉴 · ${escHtml(ME.name)}" aria-haspopup="true" aria-expanded="false">${escHtml(String(ME.name || '')[0] || '')}${store.get('dbm-seen-ver', '') !== PRODUCT.version ? '<span class="newdot" title="새 기능"></span>' : ''}</button>
      <div class="pop-menu npanel" id="pn-notif" role="dialog" aria-label="알림"></div>
      <div class="pop-menu umenu" id="pn-user" role="menu" aria-label="사용자 메뉴"></div>`;
    // v17 (11 §2.2): the left side is the model tree only — shown on home and model-family screens,
    // hidden on top-menu screens (사전 · 결재함 · 관리 · 마이페이지), which then use the full width (decision #2)
    const nav = document.createElement('nav');
    nav.className = 'mtree'; nav.setAttribute('aria-label', '모델 트리');
    const showTree = ['home', 'system', 'model'].includes(page);
    if (!showTree) app.classList.add('notree');
    const tmin = store.get('dbm-tree-min-' + ME.id, '');
    if (tmin === '1' || (tmin === '' && curFile() === 'model.html' && !qs.has('tree') && (document.documentElement.classList.contains('frame-1600') || Math.min(window.innerWidth, app.clientWidth || window.innerWidth) < 1920))) app.classList.add('treemin');
    app.insertBefore(nav, content);
    app.insertBefore(top, nav);
    document.querySelectorAll('.crumbs a[href="system.html"]').forEach(a => { if (a.textContent.trim() === '요구사항관리') a.textContent = curSys().name; });
    // the dictionary screens share one tab row under the header (01 v2 §5, D4) — they have no breadcrumb
    // three groups (review: find · write / bring in / flow · history) + the reference data at the end; upload history lives inside the excel group
    { const DT = DICT_TABS;
      const here = t => t && (t[0] === curFile() || (t[2] || []).includes(curFile()));
      const ph = DT.some(here) && document.querySelector('#content .page-header');
      if (ph && !document.querySelector('.dtabs')) ph.insertAdjacentHTML('afterend', `<nav class="tabs dtabs" aria-label="표준 사전 화면">${DT.map(t => !t ? '<span class="dsep" aria-hidden="true"></span>' : `<a href="${t[0]}"${here(t) ? ' class="on" aria-current="page"' : ''}>${t[1]}</a>`).join('')}</nav>`);
      if (ph) pageGuide(document.querySelector('.dtabs'));
      // 결재함 · 설정 · 감사 로그: same guide — button at the end of the page head, panel under the head (설정: under its tab row)
      const ph2 = document.querySelector('#content .page-header'), f2 = curFile();
      if (ph2 && ['approvals.html', 'audit.html', 'settings.html', 'mypage.html', 'db-catalog.html'].includes(f2)) { const nx = ph2.nextElementSibling; const tabRow = nx && nx.matches('.tabs') ? nx : null; pageGuide(tabRow || ph2, tabRow || ph2); /* a tab row gets the button at its right end (24 guide) */ } }
    drawTree(nav);
    const toasts = document.createElement('div');
    toasts.className = 'toasts'; toasts.id = 'toasts';
    toasts.setAttribute('role', 'status'); toasts.setAttribute('aria-live', 'polite');
    app.appendChild(toasts);
    const ov = document.createElement('div');
    ov.innerHTML = `
      <div class="overlay" id="mo-about" role="dialog" aria-modal="true" aria-labelledby="about-t"><div class="modal" style="width:520px">
        <div class="m-head"><div class="flex">${MARK(28)}<h3 id="about-t">제품 정보</h3><span class="grow"></span><button class="iconbtn" data-close="mo-about" aria-label="닫기" style="width:28px;height:28px">${ICON.x}</button></div></div>
        <div class="m-body">
          <dl class="kv"><dt>제품</dt><dd><b>${PRODUCT.name}</b> — 웹 데이터 모델러 · 데이터 표준 사전</dd><dt>버전</dt><dd class="mono">${PRODUCT.version}</dd><dt>빌드</dt><dd class="mono">${PRODUCT.build} · ${PRODUCT.released}</dd><dt>배포 환경</dt><dd>${PRODUCT.env} <span class="badge b-success">최신 버전</span></dd><dt>사전 기준</dt><dd>공통표준 ${commonVerLabel(getCommonVer())} · 기관 사전 제정 ${getPub().cha}차</dd><dt>기관</dt><dd>한국데이터진흥원</dd></dl>
          <div class="section-t">릴리스 노트 · ${PRODUCT.version}</div>
          <ul class="caption" style="margin:0;padding-left:18px;line-height:22px"><li>산출물 화면: 테이블 정의서·준수검사·개인정보 컬럼 목록</li><li>모델: 표 보기(일괄편집·찾기/바꾸기), 모델 검토, 제약·인덱스, 서브타입·배타 관계</li><li>실시간 공동 편집, 내 편집만 되돌리기</li><li>DBMS 비교: DB 카탈로그에 파일로 수집한 판 기준(운영 DB 접속 수집은 다음 버전)</li></ul>
          <div class="section-t">오픈소스 라이선스</div>
          <div class="caption" style="line-height:20px">React Flow (MIT) · Yjs (MIT) · elkjs (EPL-2.0) · Pretendard (OFL-1.1) · Geist Mono (OFL-1.1) <a href="#" data-toast="라이선스 전문을 엽니다(목업)" data-toast-type="info">전문 보기</a></div>
          <div class="section-t">지원</div>
          <div class="caption">데이터정책팀 · 내선 1234 · neodb@kda.go.kr</div>
        </div>
        <div class="m-foot"><button class="btn" data-toast="버전 정보를 복사했습니다" data-toast-type="info">버전 정보 복사</button><button class="btn primary" data-close="mo-about">닫기</button></div></div></div>
      <div class="overlay" id="mo-keys" role="dialog" aria-modal="true" aria-labelledby="keys-t"><div class="modal" style="width:560px">
        <div class="m-head"><div class="flex"><h3 id="keys-t">단축키</h3><span class="grow"></span><button class="iconbtn" data-close="mo-keys" aria-label="닫기" style="width:28px;height:28px">${ICON.x}</button></div></div>
        <div class="m-body" style="max-height:60vh;overflow:auto">
          <table class="tbl sc-table"><tbody>
            <tr><td colspan="2"><b>공통</b></td></tr>
            <tr><td><kbd>?</kbd></td><td>단축키 도움말</td></tr><tr><td><kbd>Ctrl</kbd><kbd>K</kbd></td><td>검색·명령 (다음 버전)</td></tr><tr><td><kbd>Esc</kbd></td><td>닫기 · 취소</td></tr>
            <tr><td colspan="2"><b>모델 캔버스</b> <span class="caption muted">캔버스에 포커스가 있을 때만</span></td></tr>
            <tr><td><kbd>V</kbd> <kbd>E</kbd> <kbd>R</kbd> <kbd>M</kbd></td><td>선택 · 엔터티 · 관계 · 메모 도구</td></tr>
            <tr><td><kbd>Enter</kbd></td><td>선택한 엔터티에 속성 추가</td></tr><tr><td><kbd>Delete</kbd></td><td>선택 삭제 (영향 확인)</td></tr>
            <tr><td><kbd>Ctrl</kbd><kbd>Z</kbd> / <kbd>Ctrl</kbd><kbd>Y</kbd></td><td>내 편집 되돌리기 / 다시 실행</td></tr>
            <tr><td><kbd>Ctrl</kbd><kbd>F</kbd></td><td>표 보기 · 찾기/바꾸기</td></tr><tr><td><kbd>Shift</kbd><kbd>1</kbd> · <kbd>Shift</kbd><kbd>2</kbd></td><td>전체 맞춤 · 선택 맞춤</td></tr><tr><td><kbd>E</kbd> → <kbd>Enter</kbd></td><td>보이는 곳 가운데에 엔터티 놓기</td></tr><tr><td><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> · <kbd>Shift</kbd>+방향키</td><td>엔터티 사이 이동 · 엔터티 옮기기(포커스가 엔터티에 있을 때)</td></tr><tr><td><kbd>F2</kbd></td><td>선택한 엔터티 이름 바꾸기</td></tr><tr><td><kbd>Ctrl</kbd>+휠 · <kbd>Ctrl</kbd><kbd>+</kbd> <kbd>Ctrl</kbd><kbd>-</kbd></td><td>확대·축소</td></tr><tr><td><kbd>Ctrl</kbd><kbd>0</kbd></td><td>100%로</td></tr><tr><td><kbd>Ctrl</kbd><kbd>B</kbd></td><td>왼쪽 칸(모델 트리) 접기 · 펼치기</td></tr>
          </tbody></table>
          <label class="flex caption" style="margin-top:12px"><input type="checkbox" id="kb-single" ${store.get('dbm-single-keys', '1') === '1' ? 'checked' : ''}> 한 글자 단축키(V·E·R·M) 사용 — 끄면 화면 낭독기·음성 입력과 충돌하지 않습니다</label>
        </div>
        <div class="m-foot"><button class="btn primary" data-close="mo-keys">닫기</button></div></div></div>`;
    while (ov.firstElementChild) app.appendChild(ov.firstElementChild);

    // mock-only tools: one dashed chip at the right of the top bar (11 §2.3, d8) — a floating button covered page actions wherever it sat
    const mk = document.createElement('div'); mk.className = 'mockfab';
    mk.innerHTML = `<button class="mf-btn" id="mk-fab" type="button" aria-haspopup="dialog" aria-expanded="false" title="목업 검토용 도구 · 실제 제품에는 없음">목업${(() => { const n = (J('dbm-notes', {})[curFile()] || []).filter(x => !x.done).length; return n ? ` <span class="scr-n">${n}</span>` : ''; })()}</button>
      <div class="mock-tools" id="mk-pop" role="dialog" aria-label="목업 도구">
        <div class="mt-h">목업 도구 <span class="caption muted">실제 제품에는 없음</span></div>
        <label class="mt-row"><span>역할</span><select id="mk-role" aria-label="역할 보기 전환">${Object.values(USERS).filter(u => u.status !== 'stopped').map(u => `<option value="${u.id}" ${u.id === ME.id ? 'selected' : ''}>${txt(u.name)} · ${(u.roles || []).map(r => ROLE_NAME[r]).join('·') || '조회만'}</option>`).join('')}</select></label>
        <div class="mt-row"><span>화면 크기</span><span class="seg" id="seg-frame" title="맞춤 = 창 폭 전체(최소 1600px) · 1920/1600 = 고정 미리보기"><button data-v="fit">맞춤</button><button data-v="1920">1920</button><button data-v="1600">1600</button></span></div>
        <div class="mt-row"><span>테마</span><span class="seg" id="seg-theme"><button data-v="light">라이트</button><button data-v="dark">다크</button></span></div>
        <div class="mt-row mt-acts"><button class="btn sm" id="mk-scr" aria-expanded="false" title="화면 정보 · 상태별 바로가기 · 설계 문서 · 검토 메모">화면 정보</button><a class="btn sm" href="index.html" title="전체 화면·교차 시나리오">목업 지도</a><button class="btn sm" id="mk-audit" title="디자인 가이드 v2 기준 퍼블리싱 점검 — 19개 화면 × 1920 · 1600 (17 · P4)">퍼블리싱 점검</button><button class="btn sm ghost" id="mk-reset" title="결재 진행 상태·알림 읽음을 처음으로 · 검토 메모는 유지">데이터 초기화</button></div>
      </div>`;
    top.insertBefore(mk, top.querySelector('#gsearch'));
    const fab = mk.querySelector('#mk-fab'), mpop = mk.querySelector('#mk-pop');
    const mkOpen = on => { mpop.classList.toggle('open', on); fab.setAttribute('aria-expanded', on); };
    fab.addEventListener('click', e => { e.stopPropagation(); const on = !mpop.classList.contains('open'); mkOpen(on); if (on) mpop.querySelector('select').focus(); });
    mpop.addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', () => mkOpen(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && mpop.classList.contains('open')) { mkOpen(false); fab.focus(); } });
    // frame/theme/role tools — keep other query params (CL2-07)
    const sf = mk.querySelector('#seg-frame'), st = mk.querySelector('#seg-theme');
    { const fb = [...sf.querySelectorAll("[data-v]")].find(x => x.dataset.v === frame); if (fb) fb.classList.add("on"); }   // FC-15: ?w= is compared as a string, never put into a selector
    const tsel = st.querySelector(`[data-v="${themePref === 'dark' ? 'dark' : 'light'}"]`); if (tsel) tsel.classList.add('on');
    sf.addEventListener('click', e => { const v = e.target.dataset.v; if (!v) return; store.set('dbm-frame', v); const p = new URLSearchParams(location.search); p.set('w', v); location.search = p.toString(); });
    st.addEventListener('click', e => { const v = e.target.dataset.v; if (!v) return; store.set('dbm-theme', v); applyTheme(v); st.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); });
    mk.querySelector('#mk-role').addEventListener('change', e => { store.set('dbm-role', e.target.value); store.set('dbm-sess-at', String(Date.now())); const p = new URLSearchParams(location.search); p.delete('as'); location.search = p.toString(); location.reload(); });
    mk.querySelector('#mk-scr').addEventListener('click', e => { e.stopPropagation(); mkOpen(false); toggleScreenPanel(); });
    const sp = document.createElement('aside'); sp.className = 'scr-panel'; sp.id = 'scr-panel'; sp.setAttribute('aria-label', '화면 정보'); sp.addEventListener('click', e => e.stopPropagation()); app.appendChild(sp);
    if (store.get('dbm-scr-open', '0') === '1') toggleScreenPanel(true);
    // publishing audit (17 · P4): measures every screen against guide v2 and shows one table — mock tool, not part of the product
    mk.querySelector('#mk-audit').addEventListener('click', async e => {
      e.stopPropagation(); mkOpen(false);
      const ov = document.createElement('div'); ov.className = 'overlay open'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '퍼블리싱 점검');
      ov.innerHTML = `<div class="modal" style="width:960px;max-width:calc(100vw - 48px)"><div class="m-head"><h3 class="sm">퍼블리싱 점검 · 디자인 가이드 v2</h3></div><div class="m-body" id="aud-b"><span class="savest"><span class="sdot run"></span>19개 화면을 1920 · 1600으로 여는 중… (약 1분)</span></div><div class="m-foot"><button class="btn" id="aud-x">닫기</button></div></div>`;
      document.getElementById('app').appendChild(ov); const close = () => ov.remove(); ov.querySelector('#aud-x').onclick = close; ov.addEventListener('keydown', k => { if (k.key === 'Escape') close(); }); ov.querySelector('#aud-x').focus();
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'assets/audit.js?t=' + Date.now(); s.onload = ok; s.onerror = no; document.head.appendChild(s); });   // the newest script every run
      const res = await NeoAudit.measure([1920, 1600]); if (!document.contains(ov)) return;
      const cond = NeoAudit.conditions();
      const rows = Object.entries(res).map(([k, r]) => { const bad = r.small || r.bold700 || r.noName || r.noLabel || r.glyph || r.overflow || (r.primary > 1 && !/styleguide/.test(k)) ||   /* the styleguide shows every button kind on purpose */ !/^(28|32|40|44)( · (28|32|40|44))*$/.test(r.btnH || '28');
        return `<tr><td class="mono">${k}</td><td>${r.err ? tag('err', '오류') : bad ? tag('warn', '확인') : tag('ok', '통과')}</td><td class="num">${r.small}</td><td class="num">${r.bold700}</td><td class="mono">${r.btnH}</td><td class="num">${r.noName + r.noLabel}</td><td class="num">${r.glyph}</td><td class="num">${r.primary}</td><td class="num">${r.inlineSrc != null ? r.inlineSrc : r.inline}</td><td>${r.overflow ? '넘침' : ''}</td></tr>`; }).join('');
      ov.querySelector('#aud-b').innerHTML = `<div class="caption muted u-mb-8">조건: ${cond} · 대상 ${NeoAudit.PAGES.length}개 화면(목업 지도 · ERD 별칭 제외)<br>기준: 12px 미만 0 · 굵기 700 0 · 버튼 높이 28/32/40(트리 44) · 이름 없는 버튼 · 입력 0 · 문자 아이콘 0 · 주 버튼 ≤1 · 가로 넘침 없음. 인라인 스타일 수는 참고.</div>
        <div style="max-height:60vh;overflow:auto"><table class="tbl box"><thead><tr><th>폭 · 화면</th><th>결과</th><th class="r">12px 미만</th><th class="r">700</th><th>버튼 높이</th><th class="r">이름 없음</th><th class="r">문자 아이콘</th><th class="r">주 버튼</th><th class="r">인라인(원문)</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
    });
    mk.querySelector('#mk-reset').addEventListener('click', () => { const keep = ['dbm-frame', 'dbm-frame-v2', 'dbm-theme', 'dbm-role', 'dbm-single-keys', 'dbm-notes', 'dbm-scr-open']; try { Object.keys(localStorage).filter(k => k.startsWith('dbm-') && !keep.includes(k)).forEach(k => store.del(k)); } catch (e) {} Object.keys(USERS).forEach(u => store.del('dbm-read-' + u)); flash('목업 데이터를 초기화했습니다', 'info'); location.reload(); });

    // notifications
    const pn = top.querySelector('#pn-notif'), pu = top.querySelector('#pn-user');
    let nf = 'all';
    const drawNotif = () => {
      const list = myNotifs().filter(n => nf === 'all' || n.k === nf || (nf === 'appr' && n.k === 'res'));
      pn.innerHTML = `<div class="nh"><b>알림</b><span class="badge">${unread()} 안 읽음</span><span class="grow"></span><button class="btn ghost sm" id="n-allread">모두 읽음</button></div>
        <div class="nf">${[['all', '전체'], ['appr', '결재'], ['cand', '후보'], ['job', '작업'], ['cc', '참조'], ['sys', '공지']].map(([k, l]) => `<button class="chip ${nf === k ? 'on' : ''}" data-nf="${k}" style="height:24px;font-size:12px">${l}</button>`).join('')}</div>
        <div class="nlist">${list.length ? list.map(n => `<a class="ni ${readSet.has(n.id) ? '' : 'unread'}" href="${String(n.href || "#").replace(/"/g, "&quot;")}" data-nid="${txt(String(n.id))}"><span class="ud" aria-hidden="true"></span><span><div class="t">${toastSafe(n.t)}</div><div class="m">${toastSafe(n.m)} · ${txt(String(n.at || ""))}</div></span></a>`).join('') : '<div class="caption muted" style="padding:24px;text-align:center">이 종류의 알림이 없습니다</div>'}</div>
        <div class="nfoot"><span class="caption muted">30일 보관 · 메일 알림은 결재선 담당자만</span><a href="mypage.html#notify">알림 설정</a></div>`;
    };
    const closePops = () => { [pn, pu].forEach(p => p.classList.remove('open')); top.querySelectorAll('#btn-bell, #btn-user').forEach(b => b.setAttribute('aria-expanded', 'false')); };   // top menus keep their own state
    window.refreshTop = () => { const a = top.querySelector('#tm-appr'); if (!a) return; const n = queueCount(), lt = myQueue(getDocs()).some(d => docLate(d)); a.innerHTML = '결재함' + (n ? `<span class="tcount">${n}</span>` : '') + (lt ? '<span class="tlate" title="기한을 넘긴 결재가 있습니다"></span>' : ''); a.setAttribute('aria-label', '결재함' + (n ? ` 내 차례 ${n}건` : '') + (lt ? ', 기한 넘김 있음' : '')); };
    top.querySelector('#btn-bell').addEventListener('click', e => { e.stopPropagation(); const o = !pn.classList.contains('open'); closePops(); if (o) { drawNotif(); pn.classList.add('open'); e.currentTarget.setAttribute('aria-expanded', 'true'); } });
    pn.addEventListener('click', e => {
      e.stopPropagation();
      const c = e.target.closest('[data-nf]'); if (c) { nf = c.dataset.nf; drawNotif(); return; }
      if (e.target.id === 'n-allread') { markRead(myNotifs().map(n => n.id)); drawNotif(); const d = top.querySelector('#btn-bell .dot'); if (d) d.remove(); return; }
      const a = e.target.closest('[data-nid]'); if (a) { markRead([a.dataset.nid]); if (a.getAttribute('href') === '#about') { e.preventDefault(); closePops(); openAbout(); } }
    });
    // user menu (PN-50)
    const drawUser = () => {
      pu.innerHTML = `<div class="who"><b>${escHtml(ME.name)}</b><div class="caption muted">${escHtml(ME.org)} · ${escHtml(ME.mail)}</div><div class="role-tag" style="margin-top:6px">${roleBadges(ME)}</div></div>
        <a class="mi" role="menuitem" href="mypage.html">마이페이지</a>
        <a class="mi" role="menuitem" href="mypage.html#mine">내 신청 <span class="caption muted" style="margin-left:auto">${(() => { const m = getDocs().filter(d => d.req === ME.id); const l = m.filter(d => docGroup(d) === 'live').length, x = m.filter(d => docGroup(d) === 'fix').length; return `진행 중 ${l}` + (x ? ` · 보완 필요 ${x}` : ''); })()}</span></a>
        <a class="mi" role="menuitem" href="mypage.html#notify">알림 설정</a>
        <div class="sep"></div>
        <div class="mi" style="cursor:default">테마<span class="seg" id="um-theme" style="margin-left:auto">${['light:라이트', 'dark:다크', 'system:시스템'].map(x => { const [k, l] = x.split(':'); return `<button data-v="${k}" class="${(store.get('dbm-theme', 'light')) === k ? 'on' : ''}">${l}</button>`; }).join('')}</span></div>
        <button class="mi" role="menuitem" id="um-keys">단축키<kbd>?</kbd></button>
        <button class="mi" role="menuitem" data-toast="도움말 문서를 새 탭으로 엽니다(목업)" data-toast-type="info">도움말</button>
        <button class="mi" role="menuitem" id="um-about">제품 정보 ${store.get('dbm-seen-ver', '') !== PRODUCT.version ? '<span class="badge b-info" style="margin-left:auto">새 기능</span>' : ''}</button>
        <div class="ver">${PRODUCT.name} ${PRODUCT.version} · build ${PRODUCT.build}</div>
        <div class="sep"></div>
        <a class="mi" role="menuitem" href="error.html?code=logout">로그아웃</a>`;
    };
    top.querySelector('#btn-user').addEventListener('click', e => { e.stopPropagation(); const o = !pu.classList.contains('open'); closePops(); if (o) { drawUser(); pu.classList.add('open'); e.currentTarget.setAttribute('aria-expanded', 'true'); const f = pu.querySelector('.mi'); if (f) f.focus(); } });
    pu.addEventListener('click', e => {
      e.stopPropagation();
      const tb = e.target.closest('#um-theme button'); if (tb) { store.set('dbm-theme', tb.dataset.v); applyTheme(tb.dataset.v); drawUser(); return; }
      if (e.target.closest('#um-keys')) { closePops(); openKeys(); return; }
      if (e.target.closest('#um-about')) { closePops(); openAbout(); return; }
    });
    document.addEventListener('click', closePops);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closePops(); });
  }
  function openAbout() {
    const p = getPub(); const kv = document.querySelector('#mo-about .kv'); if (kv) kv.innerHTML = kv.innerHTML.replace(/기관 사전 제정 \d+차/, `기관 사전 제정 ${p.cha}차`);
    document.getElementById('mo-about').classList.add('open'); store.set('dbm-seen-ver', PRODUCT.version); const d = document.querySelector('#btn-user .newdot'); if (d) d.remove(); }
  function openKeys() { document.getElementById('mo-keys').classList.add('open'); }
  window.openAbout = openAbout; window.openKeys = openKeys;

  /* ---- toast (aria-live, error stays until closed, optional action) ---- */
  // 최종 검증 2회차: every toast (flash · data-toast too) is TEXT — escaped here, then only <b> · </b> · <br> · <span class="mono"> · </span> come back as markup.
  //   An entity a caller already escaped (&lt; · &amp; · &quot; · &#39; · &#n;) is kept as it is, so a caller that escapes first is not escaped twice
  const toastSafe = m => String(m == null ? '' : m).replace(/&(?!(?:amp|lt|gt|quot|apos|#39|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/&lt;(\/?)b&gt;/g, '<$1b>').replace(/&lt;br\s*\/?&gt;/g, '<br>').replace(/&lt;span class=&quot;mono&quot;&gt;/g, '<span class="mono">').replace(/&lt;\/span&gt;/g, '</span>');
  window.toastSafe = toastSafe;
  /* A-3 (32): icon rail name bubble — mouse (300ms, instant while moving inside the rail) and keyboard focus; Esc · click · scroll close it (WCAG 1.4.13) */
  (() => {
    let tip = null, cur = null, timer = 0, warm = 0;
    const hide = () => { clearTimeout(timer); timer = 0; if (tip) tip.hidden = true; if (cur) cur.removeAttribute('aria-describedby'); cur = null; };
    const show = el => {
      if (!tip) { tip = document.createElement('div'); tip.className = 'rail-tip'; tip.id = 'rail-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip); tip.addEventListener('mouseleave', e => { if (!e.relatedTarget || !e.relatedTarget.closest('[data-rt]')) hide(); }); }
      cur = el; tip.innerHTML = '<b></b>' + (el.dataset.rt2 ? '<span></span>' : ''); tip.firstChild.textContent = el.dataset.rt; if (el.dataset.rt2) tip.lastChild.textContent = el.dataset.rt2;
      tip.hidden = false; el.setAttribute('aria-describedby', 'rail-tip');
      const r = el.getBoundingClientRect(), h = tip.offsetHeight;
      tip.style.left = (r.right + 8) + 'px'; tip.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2)) + 'px';
      warm = Date.now();
    };
    const arm = (el, now) => { clearTimeout(timer); if (now) show(el); else timer = setTimeout(() => show(el), 300); };
    document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('.tmini [data-rt]'); if (!el) { if (cur && !(e.target.closest && e.target.closest('.rail-tip'))) hide(); else if (!cur) clearTimeout(timer); return; } if (el !== cur) arm(el, tip && !tip.hidden || Date.now() - warm < 400); });
    document.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('.tmini [data-rt]'); if (el) arm(el, true); else if (cur) hide(); });
    document.addEventListener('focusout', e => { if (cur && e.target === cur) hide(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) hide(); }, true);
    document.addEventListener('pointerdown', () => { if (cur) hide(); }, true);
    document.addEventListener('scroll', () => { if (!cur) return; if (Date.now() - warm < 300) { const w0 = warm; show(cur); warm = w0; } else hide(); }, true);   // focus can scroll the rail into view — follow it right after showing
  })();
  window.toast = function (msg, type, action) {
    const box = document.getElementById('toasts'); if (!box) return; msg = toastSafe(msg);
    // v8: a state-coloured line icon, no filled circle (success icon only in green; info neutral)
    const colors = { success: 'var(--success)', info: 'var(--fg-3)', danger: 'var(--danger)', violet: 'var(--fg-3)' };
    const marks = { success: 'check', info: 'info', danger: 'err', violet: 'info' };
    const t = document.createElement('div');
    t.className = 'toast'; if (type === 'danger') t.setAttribute('role', 'alert'); else t.setAttribute('role', 'status');
    const acts = action ? [].concat(action).filter(Boolean) : [];   // one action, or a list (e.g. 실행 취소 + 이 컬럼도 지우기)
    t.innerHTML = `<span style="color:${colors[type || 'success']};display:flex;margin-top:2px">${icon(marks[type || 'success'])}</span><div class="tx">${msg}</div>${acts.map((a, i) => `<button class="act" data-ai="${i}">${String(a.label == null ? '' : a.label).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}</button>`).join('')}${type === 'danger' || acts.length ? `<button class="tclose" aria-label="닫기">${icon('x')}</button>` : ''}`;
    box.appendChild(t);
    t.querySelectorAll('.act').forEach(b => { b.onclick = () => { t.remove(); acts[+b.dataset.ai].fn(); }; });
    const c = t.querySelector('.tclose'); if (c) c.onclick = () => t.remove();
    // usability E7: a toast with an action stays 12 s, and pauses while the pointer or focus is on it
    if (type !== 'danger') { let left = acts.length ? 12000 : 4000, at = Date.now(), tm = setTimeout(() => t.remove(), left);
      const pause = () => { clearTimeout(tm); left -= Date.now() - at; }, resume = () => { at = Date.now(); tm = setTimeout(() => t.remove(), Math.max(left, 1500)); };
      t.addEventListener('mouseenter', pause); t.addEventListener('mouseleave', resume); t.addEventListener('focusin', pause); t.addEventListener('focusout', resume); }
  };
  window.flash = (msg, type, link) => { try { sessionStorage.setItem('dbm-flash', JSON.stringify([msg, type, link && link.href ? { label: String(link.label || '열기'), href: String(link.href) } : null])); } catch (e) {} };   // link: { label, href } — a same-site page shown as the toast's button

  /* ---- one submit-condition function (S3):
     <button data-needs="id1 id2"> stays disabled while any field is empty (whitespace = empty);
     a page-level block reason in data-block also keeps it disabled — reasons never override blocks ---- */
  function updateNeeds() {
    document.querySelectorAll('[data-needs]').forEach(b => {
      const ids = b.dataset.needs.split(/\s+/).filter(Boolean);
      const fields = ids.map(id => document.getElementById(id)).filter(Boolean);
      const empty = fields.filter(t => !t.value.trim());
      const block = b.dataset.block || '';
      b.disabled = empty.length > 0 || !!block;
      b.setAttribute('aria-disabled', b.disabled ? 'true' : 'false');
      fields.forEach(t => t.setAttribute('aria-invalid', empty.includes(t) ? 'true' : 'false'));
      // one message per BUTTON (not per field set) — when the needed fields change, the old message can't linger (CX9-15)
      const bid = b.id || ids.join('_');
      let m = b.parentElement.querySelector(`.needs-msg[data-btn="${bid}"]`);
      const msg = block || (empty.length ? (b.dataset.needsMsg || '신청 사유를 입력하세요') : '');
      if (msg && !m) { m = document.createElement('span'); m.className = 'needs-msg'; m.dataset.btn = bid; m.setAttribute('role', 'status'); b.parentElement.insertBefore(m, b.parentElement.firstChild); }
      if (m) { if (msg) m.textContent = msg; else m.remove(); }
    });
    // fields no longer required by any button lose their invalid mark
    document.querySelectorAll('[aria-invalid="true"]').forEach(f => { if (![...document.querySelectorAll('[data-needs]')].some(b => b.dataset.needs.split(/\s+/).includes(f.id))) f.setAttribute('aria-invalid', 'false'); });
  }
  window.setBlock = (btn, reason) => { if (!btn) return; btn.dataset.block = reason || ''; if (!btn.dataset.needs) btn.dataset.needs = ''; updateNeeds(); };
  // another tab changed shared state → say so instead of silently acting on stale data (S4)
  // (actions themselves re-check at execution time; this notice only tells the user early)
  let staleShown = false;
  window.addEventListener('storage', e => {
    if (staleShown || !e.key) return;
    const role = e.key === 'dbm-role' && e.newValue !== ME.id && !qs.get('as');
    if (role || ['dbm-docs', 'dbm-model', 'dbm-dict', 'dbm-batches', 'dbm-pub', 'dbm-cands'].includes(e.key) || e.key.startsWith('dbm-mdata-')) {
      staleShown = true;
      toast(role ? '다른 탭에서 사용자가 바뀌었습니다 — 이 화면의 처리 버튼은 새로고침할 때까지 막힙니다' : '다른 탭에서 상태가 바뀌었습니다 — 최신 상태로 다시 불러오세요', role ? 'danger' : 'info', { label: '새로고침', fn: () => location.reload() });
    }
  });
  window.updateNeeds = updateNeeds;
  /* BH-_shell-061 · SC-57: 30분 동안 입력이 없으면 세션 만료(error.html?code=expired&from=<지금 화면>) — 5분 전(입력 없이 25분)에 알림.
     알림은 닫힐 때까지 남고(role=alert), [계속 쓰기]나 아무 입력이 세션을 잇는다(WCAG 2.2.1 — 끝나기 전에 알리고 늘릴 수 있게).
     목업 시연: ?idle=warn 이면 바로 알림, ?idle=end 면 바로 만료 화면(30분을 기다리지 않음). */
  if (!/(login|error)\.html$/.test(location.pathname)) {
    const IDLE_MS = 30 * 60e3, WARN_MS = 25 * 60e3;
    // TP4010-04 · 14 §4: 복귀 주소는 만료되는 그 순간의 주소 — 화면 안에서 바꾼 쿼리 · #(탭 · 고른 항목)을 그대로 두고 시연용 idle만 뺀다
    const here = () => { const sq = new URLSearchParams(location.search); sq.delete('idle'); return (location.pathname.split('/').pop() || 'home.html') + (sq.toString() ? '?' + sq : '') + location.hash; };
    let last = Date.now() - (qs.get('idle') === 'warn' ? WARN_MS : qs.get('idle') === 'end' ? IDLE_MS : 0), warnEl = null;
    const drop = () => { if (warnEl) { warnEl.remove(); warnEl = null; } };
    const keep = () => { last = Date.now(); if (warnEl) { drop(); toast('세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다', 'info'); } };
    const tick = () => {
      const idle = Date.now() - last;
      if (idle >= IDLE_MS) { location.replace('error.html?code=expired&from=' + encodeURIComponent(here())); return; }
      if (idle >= WARN_MS && !(warnEl && warnEl.isConnected)) {
        const box = document.getElementById('toasts');
        toast(`${Math.max(1, Math.ceil((IDLE_MS - idle) / 60e3))}분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).`, 'danger', { label: '계속 쓰기', fn: keep });
        warnEl = box && box.lastElementChild;
      }
    };
    ['keydown', 'pointerdown', 'wheel'].forEach(ev => document.addEventListener(ev, keep, true));
    setTimeout(tick, 300); setInterval(tick, 15e3);
  }

  function wire() {
    document.addEventListener('click', e => {
      const op = e.target.closest('[data-open]');
      if (op && !op.disabled) {
        e.preventDefault();
        op.dataset.open.split(',').forEach(id => { const el = document.getElementById(id.trim()); if (el) { el.classList.add('open'); if (el.classList.contains('overlay')) { el._opener = op; const f = el.querySelector('textarea, input, select, button'); if (f) setTimeout(() => f.focus(), 0); } } });
        if (op.dataset.closeOthers) op.dataset.closeOthers.split(',').forEach(id => { const el = document.getElementById(id.trim()); if (el) el.classList.remove('open'); });
      }
      const cl = e.target.closest('[data-close]');
      if (cl && !cl.disabled) { e.preventDefault(); cl.dataset.close.split(',').forEach(id => { const el = document.getElementById(id.trim()); if (el) { el.classList.remove('open'); if (el._opener && el._opener.isConnected) el._opener.focus(); } }); }
      const tg = e.target.closest('[data-toggle]');
      if (tg) { e.preventDefault(); const el = document.getElementById(tg.dataset.toggle); if (el) el.classList.toggle('closed'); }
      const tb = e.target.closest('.tabs button[data-tab]');
      if (tb) {
        const scope = tb.closest('[data-tabscope]') || document;
        scope.querySelectorAll('.tabs button[data-tab]').forEach(b => { b.classList.toggle('on', b === tb); if (b === tb) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });   /* R-05: the open tab is read out */
        scope.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === tb.dataset.tab));
      }
      const row = e.target.closest('tr.click');
      if (row && row.isConnected && row.parentElement) {
        row.parentElement.querySelectorAll('tr.sel').forEach(r => r.classList.remove('sel'));
        row.classList.add('sel');
        if (row.dataset.panel) {
          const p = document.getElementById(row.dataset.panel);
          if (p) { const body = p.parentElement; if (body) body.querySelectorAll(':scope > .rpanel.open').forEach(o => { if (o !== p) o.classList.remove('open'); }); p.classList.add('open'); }
        }
      }
      const chip = e.target.closest('.chip[data-group]');
      if (chip) {
        const g = chip.dataset.group;
        if (chip.dataset.multi) chip.classList.toggle('on');
        else document.querySelectorAll(`.chip[data-group="${g}"]`).forEach(c => c.classList.toggle('on', c === chip));
        if (chip.dataset.filter !== undefined) filterRows(g, chip.dataset.filter);
      }
      const tgl = e.target.closest('.toggle');
      if (tgl) tgl.classList.toggle('on');
      const ts = e.target.closest('[data-toast]');
      if (ts && !ts.disabled) { if (ts.matches('a[href="#"]')) e.preventDefault(); window.toast(ts.dataset.toast, ts.dataset.toastType); }   // a demo link does not jump to the top
      const cand = e.target.closest('.cand');
      if (cand) { cand.parentElement.querySelectorAll('.cand').forEach(c => c.classList.toggle('on', c === cand)); }
      setTimeout(updateNeeds, 0);
    });
    document.addEventListener('input', updateNeeds);
    document.addEventListener('keydown', e => {
      const ov = document.querySelector('.overlay.open');
      if (e.key === 'Escape' && ov) { ov.classList.remove('open'); if (ov._opener && ov._opener.isConnected) ov._opener.focus(); return; }
      // focus trap inside an open dialog
      if (e.key === 'Tab' && ov) {
        const f = [...ov.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent !== null);
        if (f.length) { const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { f[0].focus(); e.preventDefault(); } }
      }
      // keyboard activation for non-button widgets (chips, clickable rows, cards)
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.chip:not(button), .kindcard, .ocard, tr.click, .cand, .dict-item')) { e.preventDefault(); e.target.click(); }
      if (e.key === '?' && !e.defaultPrevented && !(e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"]'))) { e.preventDefault(); openKeys(); }   /* PC-03: the page guide handles ? first */
    });
    // make those widgets focusable and announce pressed state
    // list standard L-11: rows use a roving tabindex — only the selected (else the first visible) row of a body is a Tab stop, so Tab leaves the table in one press
    const rove = () => { const bodies = new Set(); document.querySelectorAll('tr.click').forEach(r => r.parentElement && bodies.add(r.parentElement));
      bodies.forEach(b => { const rows = [...b.children].filter(r => r.matches('tr.click')); if (!rows.length) return;
        const vis = rows.filter(r => r.style.display !== 'none'); const cur = vis.find(r => r === document.activeElement) || vis.find(r => r.classList.contains('sel')) || vis[0];
        rows.forEach(r => { const t = r === cur ? 0 : -1; if (r.tabIndex !== t) r.tabIndex = t; const s = r.classList.contains('sel') ? 'true' : 'false'; if (r.getAttribute('aria-selected') !== s) r.setAttribute('aria-selected', s); }); }); };
    const a11y = () => { document.querySelectorAll('.chip:not(button):not([tabindex]), .kindcard:not([tabindex]), .ocard:not([tabindex])').forEach(el => { el.tabIndex = 0; el.setAttribute('role', 'button'); }); rove(); };
    // the focused row becomes the body's Tab stop; ↑↓ move between visible rows when the page did not handle the key itself
    document.addEventListener('focusin', e => { const r = e.target.closest && e.target.closest('tr.click'); if (r && r === e.target && r.parentElement) { [...r.parentElement.children].forEach(x => { if (x.matches('tr.click')) x.tabIndex = x === r ? 0 : -1; }); } });
    document.addEventListener('keydown', e => { if (e.defaultPrevented || !['ArrowDown', 'ArrowUp'].includes(e.key) || !e.target.matches || !e.target.matches('tr.click')) return;
      let n = e.target; do { n = e.key === 'ArrowDown' ? n.nextElementSibling : n.previousElementSibling; } while (n && !(n.matches('tr.click') && n.style.display !== 'none'));
      if (n) { e.preventDefault(); n.focus(); } });
    const pressed = () => document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c.classList.contains('on') ? 'true' : 'false'));
    new MutationObserver(() => { a11y(); pressed(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    a11y(); pressed();
    document.addEventListener('change', e => { if (e.target.id === 'kb-single') store.set('dbm-single-keys', e.target.checked ? '1' : '0'); });
  }

  function filterRows(group, value) {
    let shown = 0;
    document.querySelectorAll(`[data-filter-target="${group}"]`).forEach(box => {
      const tb = box.matches('table') ? box : box.querySelector('table'); const body = tb && tb.tBodies[0]; if (!body) return;
      let n = 0; const data = [...body.rows].filter(tr => !tr.classList.contains('er')).length;
      [...body.rows].forEach(tr => { if (tr.classList.contains('er-auto')) return; if (tr.classList.contains('er')) return; const ok = !value || (tr.dataset.f || '').split(' ').includes(value); tr.style.display = ok ? '' : 'none'; if (ok) n++; });
      // list standard L-6: a filter that hides every row says so (er none + clear) instead of leaving a blank table
      let er = body.querySelector('tr.er-auto');
      if (!n && value && data) { if (!er) { /* no data at all → the page's own 'er first' row already says so */ er = document.createElement('tr'); er.className = 'er none er-auto'; const cols = (tb.tHead && tb.tHead.rows[0] ? tb.tHead.rows[0].cells.length : 1); er.innerHTML = `<td colspan="${cols}" class="caption muted u-tc u-p-16"><span class="et">필터에 맞는 항목이 없습니다</span><button class="btn sm ghost" type="button" data-er-clear="${group}">모두 지우기</button></td>`; body.appendChild(er); } }
      else if (er) er.remove();
      tb.classList.toggle('is-empty', !n && !!value && !!data); shown += n;
    });
    if (window.liveCount && document.querySelector(`[data-filter-target="${group}"]`)) liveCount(`${shown}건`);
  }
  // the auto empty row's clear goes back to the group's first chip ('전체')
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-er-clear]'); if (!b) return; const c = document.querySelector(`.chip[data-group="${b.dataset.erClear}"]`); if (c) c.click(); });

  /* ── list standard (22-list-standard.md) shared parts ── */
  // L-2 search: one function, three profiles. words are ANDed; one word must match inside ONE field; spacing differences are absorbed
  const CHO_ = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const choOf = s => [...s].map(c => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? CHO_[Math.floor(n / 588)] : c; }).join('');
  // NFC + full-width ASCII → half-width (NFKC would turn compatibility jamo ㄱ-ㅎ into conjoining jamo and break initial-consonant search)
  const normQ = s => String(s == null ? '' : s).normalize('NFC').replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ').toLowerCase().trim();
  window.listMatch = (q, fields, profile) => {
    const words = normQ(q).split(/\s+/).filter(Boolean); if (!words.length) return true;
    const fs = fields.map(normQ), fsNs = fs.map(f => f.replace(/\s+/g, ''));
    const one = w => { if (profile === 'name' && /^[ㄱ-ㅎ]+$/.test(w)) return fs.some(f => choOf(f).includes(w));
      if (profile === 'name' && words.length === 1 && w.length <= 2) return fs.slice(0, 2).some(f => f.startsWith(w));
      return fs.some((f, i) => f.includes(w) || fsNs[i].includes(w)); };
    if (words.length > 1 && one(words.join(''))) return true;   // "고객 번호" also finds "고객번호"
    return words.every(one);
  };
  // L-5: a result count for screen readers in ONE hidden status region, after typing pauses, only when it changes
  let lcT = 0, lcLast = '';
  window.liveCount = text => { clearTimeout(lcT); lcT = setTimeout(() => { let el = document.getElementById('list-live'); if (!el) { el = document.createElement('div'); el.id = 'list-live'; el.className = 'sr-only'; el.setAttribute('role', 'status'); document.body.appendChild(el); } if (text !== lcLast) { lcLast = text; el.textContent = text; } }, 500); };
  // L-3: write only the keys a list owns; other keys (as · audit · ret · tree · deep links) and the hash stay. push only for box/view switches
  window.urlSync = (owned, vals, push) => {
    const p = new URLSearchParams(location.search); owned.forEach(k => p.delete(k));
    Object.entries(vals).forEach(([k, v]) => { if (v !== '' && v != null && v !== false) p.set(k, v === true ? '1' : v); });
    const s = p.toString(), url = location.pathname + (s ? '?' + s : '') + location.hash;
    if (url === location.pathname + location.search + location.hash) return;
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  };

  let PURGED = []; try { PURGED = purgeExpiredAreas().map(n => `업무 영역 ${n}`); } catch (er) {} try { PURGED = PURGED.concat(purgeExpiredSystems().map(n => `시스템 ${n}`)); } catch (er) {}   // WR-08: 30일 보관이 끝난 삭제 영역 · 시스템 — 누가 열든 페이지를 열 때 정리(감사: 시스템)
  document.addEventListener('DOMContentLoaded', () => {
    // reveal the app once the shell and the page's first draw are done (app.css #app:not(.ready)); the timeout runs right after
    // this handler even if a page script throws, so the screen is never left hidden
    setTimeout(() => { const a = document.getElementById('app'); if (a) a.classList.add('ready'); }, 0);
    buildShell(); wire();
    if (window.SYS_REDIRECT) setTimeout(() => toast(`요청한 시스템 ‘${txt(SYS_REDIRECT.fromName)}’은(는) ${SYS_REDIRECT.why === 'deleted' ? '삭제됨(30일 보관)' : '사용 중지됨'} — 지금은 ‘${txt(SYS_REDIRECT.toName)}’을(를) 엽니다. 되살리기는 Admin이 시스템 설정에서 합니다`, 'info'), 500);   // WR5-03: 대체 시스템으로 바뀐 것을 알린다
    if (PURGED.length && (can('area.manage') || can('settings'))) setTimeout(() => toast(`보관 기간(30일)이 끝난 삭제 항목 ${PURGED.length}개를 자동으로 영구 삭제했습니다 — ${PURGED.map(txt).join(', ')} · 감사 로그에 기록`, 'info'), 400);   // 관리 권한이 있는 사람에게만 알린다
    // usability D5: a screen opened with &ret=<screen> (e.g. from the term wizard) keeps a way back, even after the page rewrites its own address
    try {
      const rk = 'dbm-ret:' + curFile(), r0 = qs.get('ret');
      if (r0 && /^[a-z-]+\.html(\?[\w=&.%-]*)?$/.test(r0)) sessionStorage.setItem(rk, r0);
      const r = sessionStorage.getItem(rk), content = document.getElementById('content');
      if (r && content && !r.startsWith(curFile()) && /^[a-z-]+\.html(\?[\w=&.%-]*)?$/.test(r)) {   // 최종 검증 2회차: the stored address is checked again when it is drawn, not only when it was saved
        const bn = document.createElement('div'); bn.className = 'banner info'; bn.setAttribute('role', 'status');
        bn.innerHTML = `<span>하던 작업이 있습니다.</span> <a href="${escHtml(r)}">${r.startsWith('term-wizard.html') ? '용어 자동분석으로 돌아가기' : '이전 작업으로 돌아가기'}</a> <button class="btn sm ghost" type="button">닫기</button>`;
        bn.querySelector('a').addEventListener('click', () => sessionStorage.removeItem(rk));
        bn.querySelector('button').addEventListener('click', () => { sessionStorage.removeItem(rk); bn.remove(); });
        content.prepend(bn);
      }
    } catch (e) { /* storage blocked: no way-back bar */ }
    // review mode keeps its role while moving between screens (links drop ?as=&audit= otherwise and the saved role takes over)
    if (AUDIT_RUN && qs.get('as')) document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
      const h = a.getAttribute('href'); if (!/^[a-z-]+\.html/.test(h) || /[?&]as=/.test(h)) return;
      a.setAttribute('href', keepUrl(h));
    }, true);
    if (location.hash) { let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch (e) {} const b = [...document.querySelectorAll(".tabs button[data-tab]")].find(x => x.dataset.tab === h); if (b) b.click(); }   // 최종 점검 FC-15: the hash is compared as a string with each tab's dataset — never put into a selector; no match = default tab
    if (window.pageInit) window.pageInit();
    document.querySelectorAll('.tabs button[data-tab].on').forEach(b => b.setAttribute('aria-current', 'true'));   /* R-05: the tab open at load is read out too */
    updateNeeds();
    // list skeleton (10 #7): a short loading layer over list tables on first entry — purely visual, data is already there
    if (new URLSearchParams(location.search).get('skel') === '1') document.querySelectorAll('.scroll > table.tbl').forEach(tb => { const sc = tb.parentElement; if (!tb.tBodies[0] || !tb.tBodies[0].rows.length) return;
      const ov = document.createElement('div'); ov.className = 'skel-ov'; ov.setAttribute('aria-hidden', 'true');
      const cols = Math.min(6, (tb.tHead && tb.tHead.rows[0] ? tb.tHead.rows[0].cells.length : 4));
      ov.innerHTML = Array.from({ length: 6 }, (_, r) => `<div class="skel-r">${Array.from({ length: cols }, (_, c) => `<span class="skel" style="width:${[40, 70, 55, 85, 60, 45][(r + c) % 6]}%"></span>`).join('')}</div>`).join('');
      sc.style.position = sc.style.position || 'relative'; sc.appendChild(ov); setTimeout(() => { ov.classList.add('out'); setTimeout(() => ov.remove(), 200); }, 320); });
    try { const f = JSON.parse(sessionStorage.getItem('dbm-flash') || 'null'); if (f) { sessionStorage.removeItem('dbm-flash'); const L = f[2] && /^[a-z-]+\.html([?#][^"'<>]*)?$/.test(f[2].href) ? { label: f[2].label, fn: () => navGo(f[2].href) } : null; setTimeout(() => toast(f[0], f[1], L), 100); } } catch (e) {}
  });
})();
/* UX-33 · 퍼블리싱 2차: 버튼으로 만든 밑줄 탭에 탭 역할을 붙인다 (role · aria-selected · 좌우 화살표) */
(function () {
  const sync = () => document.querySelectorAll('.tabs').forEach(t => { const bs = [...t.querySelectorAll(':scope > button[data-tab]')]; if (!bs.length) return; if (!t.getAttribute('role')) t.setAttribute('role', 'tablist');
    bs.forEach(b => { b.setAttribute('role', 'tab'); const on = b.classList.contains('on'); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }); });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.tabs > button[data-tab]')) setTimeout(sync, 0); });
  document.addEventListener('keydown', e => { const b = e.target.closest && e.target.closest('.tabs > button[data-tab]'); if (!b || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return; const bs = [...b.parentElement.querySelectorAll(':scope > button[data-tab]')].filter(x => !x.hidden); let i = bs.indexOf(b);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length; e.preventDefault(); bs[i].focus(); bs[i].click(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(sync, 0)); else setTimeout(sync, 0);
})();
