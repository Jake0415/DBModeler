// 감사 로그(SC-58) 순수 함수 — 기간 · 주소 대응, 행 표시(값은 글자로만), 빈 결과 판정, 감리 판정, 경로 가드의 need 글, 세션 갈래 함수.
import { afterEach, describe, expect, it } from 'vitest';
import { ROLE_NAME } from '@neodb/domain';
import { auditRowVisible, permOf, type AuditScopeR } from '@neodb/rules';
import { AUDIT_NEED, AUDIT_WHAT, KN, PN, bannerSystems, countText, emptyKind, exportFilterText, exportQuery, exportToast, listQuery, periodOf, readFilters, writeFilters } from '../src/pages/audit/filters';
import { fmtAt, mergePages, toRow } from '../src/pages/audit/rows';
import { auditViewScope } from '../src/session/access';
import { authRedirect, forbiddenPath } from '../src/session/authRedirect';
import { auditItem as item, meOf, TODAY } from './fixtures';


describe('경로 가드의 need · what — 목업 audit.html 45줄 글자, 역할 집합은 PERMS audit.view와 같다', () => {
  it('[BH-audit-001][R-15] need 글은 목업 글자 그대로이고, 그 역할 이름 집합 = PERMS audit.view 역할의 ROLE_NAME 집합', () => {
    expect(AUDIT_NEED).toBe('DA · 기관 담당자 · Admin · 감리');
    expect(AUDIT_WHAT).toBe('감사 로그');
    const fromPerms = permOf('audit.view').roles.map((r) => (r === '*' ? r : ROLE_NAME[r]));
    expect(new Set(AUDIT_NEED.split(' · '))).toEqual(new Set(fromPerms));
    expect(AUDIT_NEED.split(' · ')).toHaveLength(fromPerms.length);
  });

  it('[BH-audit-001] 403 주소는 URLSearchParams로 — need · what의 기호가 다른 매개변수가 되지 않는다', () => {
    const to = forbiddenPath(AUDIT_NEED, AUDIT_WHAT);
    expect(to.startsWith('/error?')).toBe(true);
    const sp = new URLSearchParams(to.slice('/error?'.length));
    expect([...sp.keys()]).toEqual(['code', 'need', 'what']);
    expect(sp.get('code')).toBe('403');
    expect(sp.get('need')).toBe(AUDIT_NEED);
    expect(sp.get('what')).toBe('감사 로그');
    const odd = new URLSearchParams(forbiddenPath('A&code=500', 'x#y').slice(7));
    expect(odd.get('code')).toBe('403');
    expect(odd.get('need')).toBe('A&code=500');
    expect(odd.get('what')).toBe('x#y');
  });
});

describe('감리 보기 판정 — canUser 두 번(서버 scope.ts와 같은 규칙)', () => {
  it('[BH-audit-003][R-15] 감리만 = auditor, 감리 + 다른 감사 역할 = all, DA · Admin · 기관 담당자 · 겸임 = all, 권한 없음 = none', () => {
    expect(auditViewScope(meOf('taud'), TODAY)).toBe('auditor');
    for (const id of ['tda', 'tadm', 'town', 'tmulti']) expect(auditViewScope(meOf(id), TODAY), id).toBe('all');
    for (const id of ['tview', 'tmod', 'tbiz']) expect(auditViewScope(meOf(id), TODAY), id).toBe('none');
    expect(auditViewScope({ ...meOf('taud'), roles: ['auditor', 'da'] }, TODAY)).toBe('all');
  });

  it('[BH-audit-003] 기한이 지난 감리는 none — 지금 못 하는 사람', () => {
    expect(auditViewScope({ ...meOf('taud'), until: '2026-12-01' }, TODAY)).toBe('none');
  });
});

describe('주소 상태 — q · f · per (목업 74 · 92줄 · L-3)', () => {
  it('[BH-audit-016] q는 글자 그대로, 알려진 f · per만 읽는다', () => {
    expect(readFilters('?q=%20%3Cb%3E%20&f=role&per=365&x=1')).toEqual({ q: ' <b> ', f: 'role', per: '365' });
    expect(readFilters('?f=dict&per=0')).toEqual({ q: '', f: 'dict', per: '0' });
    expect(readFilters('')).toEqual({ q: '', f: '', per: '30' });
  });

  it('[BH-audit-016] 모르는 f · per는 기본값 — KN 7개 · 30 · 365 · 0만(프로토타입 이름도 거부)', () => {
    for (const f of ['evil', '__proto__', 'toString', 'ROLE', '']) expect(readFilters(`?f=${f}`).f, f).toBe('');
    for (const per of ['7', '-1', '30.0', 'all', '']) expect(readFilters(`?per=${per}`).per, per).toBe('30');
  });

  it('[BH-audit-014] 기간 대응 — 화면 · 주소 30 · 365 · 0 ↔ API 30 · 365 · all, 이름은 PN', () => {
    expect([periodOf('30'), periodOf('365'), periodOf('0')]).toEqual(['30', '365', 'all']);
    expect(PN).toEqual({ 30: '최근 30일', 365: '최근 1년', 0: '전체 기간' });
    expect(KN).toEqual({ self: '자기 승인', purge: '영구 삭제', appr: '결재', role: '역할·권한', set: '설정', dict: '사전 반영', model: '모델 확정' });
  });

  it('[BH-audit-012][BH-audit-014] 쓸 때는 q · f · per만, 기본값(빈 q · 전체 · 30)은 지우고 다른 키는 남긴다', () => {
    expect(writeFilters('?as=lee&q=old&per=365&f=set', { q: '', f: '', per: '30' })).toBe('?as=lee');
    expect(writeFilters('?as=lee', { q: '시험 계정', f: 'role', per: '0' })).toBe('?as=lee&q=%EC%8B%9C%ED%97%98+%EA%B3%84%EC%A0%95&f=role&per=0');
    expect(writeFilters('', { q: '', f: '', per: '30' })).toBe('');
  });

  it('[BH-audit-010][BH-audit-012] 목록 질의 — 앞뒤 공백을 뗀 q(비면 보내지 않음) · kind(전체면 보내지 않음) · period · limit 50', () => {
    expect(listQuery({ q: '  ', f: '', per: '30' })).toEqual({ period: '30', limit: 50 });
    expect(listQuery({ q: ' 시험 ', f: 'role', per: '0' })).toEqual({ period: 'all', kind: 'role', q: '시험', limit: 50 });
  });
});

describe('건수 줄 · 빈 결과 판정 — 응답 counts와 필터 유무로(DOM 아님, 목업 85 ~ 89줄)', () => {
  it('[BH-audit-015] 거르지 않으면 맞은 수, 검색 · 종류가 있으면 ‘기간 안 N건 중 M건’', () => {
    expect(countText({ inPeriod: 10, matched: 10, older: 3 }, false)).toBe('10건');
    expect(countText({ inPeriod: 10, matched: 3, older: 3 }, true)).toBe('10건 중 3건');
  });

  it('[BH-audit-017] 기록이 하나도 없으면(기간 안 + 오래된 = 0) 필터가 있어도 first', () => {
    expect(emptyKind({ inPeriod: 0, matched: 0, older: 0 }, false)).toBe('first');
    expect(emptyKind({ inPeriod: 0, matched: 0, older: 0 }, true)).toBe('first');
  });

  it('[BH-audit-018] 맞은 것 0 · 검색이나 종류 있음 → none', () => {
    expect(emptyKind({ inPeriod: 5, matched: 0, older: 0 }, true)).toBe('none');
    expect(emptyKind({ inPeriod: 0, matched: 0, older: 2 }, true)).toBe('none');
  });

  it('[BH-audit-019] 맞은 것 0 · 필터 없음 · 오래된 기록 있음 → period', () => {
    expect(emptyKind({ inPeriod: 0, matched: 0, older: 7 }, false)).toBe('period');
  });

  it('맞은 것이 있으면 빈 결과 아님', () => {
    expect(emptyKind({ inPeriod: 3, matched: 1, older: 0 }, true)).toBeNull();
  });
});

describe('행 표시 — AuditListItem → 화면 칸(값은 글자로만)', () => {
  const tz0 = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz0;
  });

  it('[BH-audit-004] 일시는 한국 시간 YYYY-MM-DD HH:mm(16자) — 브라우저 시간대가 바뀌어도 같은 글자', () => {
    for (const tz of ['UTC', 'America/New_York', 'Asia/Seoul', 'Pacific/Kiritimati']) {
      process.env.TZ = tz;
      expect(fmtAt('2026-12-02T15:04:05.123456Z'), tz).toBe('2026-12-03 00:04');
      expect(fmtAt('2026-12-31T23:59:59.999999Z'), tz).toBe('2027-01-01 08:59');
    }
    expect(fmtAt('2026-12-02T15:04:05Z')).toHaveLength(16);
  });

  it('[BH-audit-004] 읽을 수 없는 일시는 받은 글자 그대로(지어내지 않음)', () => {
    expect(fmtAt('not-a-date')).toBe('not-a-date');
  });

  it('[BH-audit-004] 사용자 = 이름 → ID → ‘—’, IP 없으면 ‘—’, 내용 = 바뀐 칸 이름을 ‘ · ’로(비면 ‘—’), 사유 = why', () => {
    expect(toRow(item()).who).toBe('시험 DA');
    expect(toRow(item({ actor: { id: 'tda', name: null } })).who).toBe('tda');
    expect(toRow(item({ actor: { id: null, name: null } })).who).toBe('—');
    expect(toRow(item({ actor: { id: null, name: '' } })).who).toBe('—');
    expect(toRow(item({ ip: null })).ip).toBe('—');
    expect(toRow(item()).ip).toBe('127.0.0.1');
    expect(toRow(item({ changed: ['roles', 'systems'] })).content).toBe('roles · systems');
    expect(toRow(item({ changed: [] })).content).toBe('—');
    expect(toRow(item({ why: '규정 위반' })).why).toBe('규정 위반');
    expect(toRow(item()).at).toBe('2026-12-03 10:02');
  });

  it('[BH-audit-007][BH-audit-009] 종류 배지 = act 글자, 서버 kind를 그대로 쓰고 색은 목업 규칙(역할 = 주황 · 자기 승인 · 공표 = 보라 · 반려 · 영구 삭제 = 빨강)', () => {
    expect(toRow(item({ act: '역할 변경', kind: 'role' })).badge).toEqual({ text: '역할 변경', cls: 'badge b-warning' });
    expect(toRow(item({ act: '로그인', kind: 'role' })).badge).toEqual({ text: '로그인', cls: 'badge' });
    expect(toRow(item({ act: '설정 저장', kind: 'set' })).badge).toEqual({ text: '설정 저장', cls: 'badge' });
    expect(toRow(item({ act: '모르는 동작', kind: null })).badge).toEqual({ text: '모르는 동작', cls: 'badge' });
    expect(toRow(item({ act: 'DA 승인', kind: 'self' })).badge).toEqual({ text: '자기 승인', cls: 'badge b-violet' });
    expect(toRow(item({ act: 'DA 반려', kind: 'appr' })).badge).toEqual({ text: 'DA 반려', cls: 'badge b-danger' });
    expect(toRow(item({ act: '항목 삭제', kind: 'purge' })).badge).toEqual({ text: '항목 삭제', cls: 'badge b-danger' });
    expect(toRow(item({ act: '제정 공표', kind: 'dict' })).badge).toEqual({ text: '제정 공표', cls: 'badge b-violet' });
  });

  it('[BH-audit-021] 대상 링크는 REQ- 로 시작할 때만, 문서 번호는 encodeURIComponent', () => {
    expect(toRow(item({ target: 'REQ-2026-0016' })).target).toEqual({ text: 'REQ-2026-0016', href: '/approvals?doc=REQ-2026-0016', title: null, code: null });
    expect(toRow(item({ target: 'REQ-1&doc=x#<b>' })).target.href).toBe(`/approvals?doc=${encodeURIComponent('REQ-1&doc=x#<b>')}`);
    for (const t of ['req-1', 'tda', 'javascript:REQ-1', ' REQ-1']) expect(toRow(item({ target: t })).target, t).toEqual({ text: t, href: null, title: null, code: null });
  });

  it('[BH-audit-021] 기호가 든 이름 · 대상 · 사유는 바꾸지 않고 글자 그대로 넘긴다', () => {
    const odd = `<b>&"'`;
    const r = toRow(item({ actor: { id: 'x', name: odd }, target: odd, why: odd, act: odd, changed: [odd] }));
    expect([r.who, r.target.text, r.why, r.badge.text, r.content]).toEqual([odd, odd, odd, odd, odd]);
  });

  it('여러 페이지를 이어 붙일 때 같은 id는 한 번만', () => {
    const counts = { inPeriod: 3, matched: 3, older: 0 };
    const rows = mergePages([
      { items: [item({ id: 'a' }), item({ id: 'b' })], nextCursor: 'c', counts },
      { items: [item({ id: 'b' }), item({ id: 'c' })], nextCursor: null, counts },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('세션 갈래 함수 — SessionGate와 감사 목록이 함께 쓴다', () => {
  const forb = { need: AUDIT_NEED, what: AUDIT_WHAT };
  it('401 → /login?from=, SESSION_EXPIRED · SESSION_REVOKED는 배너 키, 돌아갈 곳이 없으면 /login', () => {
    expect(authRedirect(401, { code: 'SERVER_INTERNAL', message: 'x' }, '/audit?f=role')).toEqual({ to: '/login?from=%2Faudit%3Ff%3Drole', state: null });
    expect(authRedirect(401, { code: 'SESSION_EXPIRED', message: 'x' }, '/audit')?.to).toBe('/login?from=%2Faudit&expired=1');
    expect(authRedirect(401, { code: 'SESSION_REVOKED', message: 'x' }, '/audit')?.to).toBe('/login?from=%2Faudit&revoked=1');
    expect(authRedirect(401, { code: 'AUTH_REQUIRED', message: 'x' }, null)?.to).toBe('/login');
  });

  it('403 임시 비밀번호(SESSION_PASSWORD_CHANGE_REQUIRED) → 로그인 변경 단계', () => {
    expect(authRedirect(403, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: 'x' }, '/audit', forb)?.to).toBe('/login?from=%2Faudit');
  });

  it('403 권한 거부 — need · what을 주면 그 주소, 아니면 /error?code=403 + 서버 문구(domain code일 때만)', () => {
    expect(authRedirect(403, { code: 'FORBIDDEN', message: 'Admin만 할 수 있습니다' }, '/x')).toEqual({ to: '/error?code=403', state: { reason: 'Admin만 할 수 있습니다' } });
    expect(authRedirect(403, { code: 'SERVER_INTERNAL', message: '일반 문구' }, '/x')).toEqual({ to: '/error?code=403', state: null });
    expect(authRedirect(403, { code: 'FORBIDDEN', message: 'm' }, '/audit', forb)?.to).toBe(forbiddenPath(AUDIT_NEED, AUDIT_WHAT));
    expect(authRedirect(403, { code: 'SERVER_INTERNAL', message: 'm' }, '/audit', forb)?.to).toBe(forbiddenPath(AUDIT_NEED, AUDIT_WHAT));
  });

  it('그 밖(400 · 500 · 네트워크 0)은 갈래 없음(null) — 부르는 쪽이 정한다', () => {
    for (const s of [0, 400, 404, 500, 503]) expect(authRedirect(s, { code: 'SERVER_INTERNAL', message: 'x' }, '/audit'), String(s)).toBeNull();
  });
});

describe('T-P4-206 — 목업과 다른 P1 표시 고침 · 감리 범위 · 내보내기 범위 표기', () => {
  it('[BH-audit-005] 결재 감사 대상 ‘제목(REQ-…)’ → 대상 = 문서 번호 링크(결재함), 내용 = 문서 제목(목업 59줄 docLink · d.title)', () => {
    const r = toRow(item({ act: 'DA 승인', kind: 'appr', target: '고객 <단어> 추가(REQ-2026-0031)', changed: ['step'] }));
    expect(r.target).toEqual({ text: 'REQ-2026-0031', href: '/approvals?doc=REQ-2026-0031', title: null, code: null });
    expect(r.content).toBe('고객 <단어> 추가');
    // 괄호가 든 제목 — 끝의 ‘(REQ-…)’만 문서 번호
    expect(toRow(item({ target: '이름(별칭) 바꿈(REQ-2026-0001)' })).content).toBe('이름(별칭) 바꿈');
    // REQ- 가 아닌 끝 괄호는 문서가 아니다 — 받은 글 그대로
    expect(toRow(item({ target: '감사 로그(3건)' })).target).toEqual({ text: '감사 로그(3건)', href: null, title: null, code: null });
  });

  it('[BH-audit-006] 사전 공표 행 — 보라 ‘공표’ 배지, 대상 ‘제정 n차 공표’ = 변경 내역 링크(?pub=n#pub-n · 툴팁), 내용 ‘기관 사전 제정차수 +1’', () => {
    const r = toRow(item({ act: '사전 공표', kind: 'dict', target: '제정 7차 공표', why: '정기 공표' }));
    expect(r.badge).toEqual({ text: '공표', cls: 'badge b-violet' });
    expect(r.target).toEqual({ text: '제정 7차 공표', href: '/dict-history?pub=7#pub-7', title: '변경 내역에서 제정 7차 보기', code: null });
    expect(r.content).toBe('기관 사전 제정차수 +1');
    expect(r.why).toBe('정기 공표');
  });

  it('[BH-audit-008] 영구 삭제 행 — 빨간 ‘영구 삭제’ 배지, 대상 ‘ID 이름’(서버 ‘이름 (ID)’를 바꿔 그림 · ID는 고정폭), 사유', () => {
    const r = toRow(item({ act: '영구 삭제', kind: 'purge', target: '고객 <b> (W-000123)', why: '중복' }));
    expect(r.badge).toEqual({ text: '영구 삭제', cls: 'badge b-danger' });
    expect(r.target).toEqual({ text: '고객 <b>', href: null, title: null, code: 'W-000123' });
    expect(r.why).toBe('중복');
  });

  it('[BH-audit-005] 완료 결재 꼬리(목업 57줄) — 문서를 승인 완료로 끝낸 결정(docCompletes)이면 모델 ‘확정본’ · 사전 ‘사전 반영’, 아니면 꼬리 없음', () => {
    const doc = (type: 'dict' | 'model', step: 'done' | 'final' = 'done') => ({ id: 'REQ-2026-0031', step, type });
    const t = '고객 추가(REQ-2026-0031)';
    expect(toRow(item({ act: '최종 승인', kind: 'appr', target: t, doc: doc('model'), docCompletes: true })).tail).toEqual({ kind: 'done', text: '확정본' });
    expect(toRow(item({ act: 'DA 승인', kind: 'appr', target: t, doc: doc('dict'), docCompletes: true })).tail).toEqual({ kind: 'done', text: '사전 반영' });
    expect(toRow(item({ act: 'DA 승인', kind: 'appr', target: t, doc: doc('dict'), docCompletes: true })).content).toBe('고객 추가');
    // 완료로 끝낸 결정이 아니면(앞 단계 승인 · 신청) · 문서 정보가 없으면 꼬리 없음
    expect(toRow(item({ act: '신청', kind: 'appr', target: t, doc: doc('model', 'final'), docCompletes: false })).tail).toBeNull();
    expect(toRow(item({ act: 'DA 승인', kind: 'appr', target: t, doc: null, docCompletes: true })).tail).toBeNull();
    // 결재 대상 꼴(‘제목(REQ-…)’)이 아닌 행에는 붙이지 않는다
    expect(toRow(item({ act: '로그인', target: 'tda', doc: doc('dict'), docCompletes: true })).tail).toBeNull();
  });

  it('[BH-audit-008] 영구 삭제 내용(목업 64줄) — ‘(종류) 항목 영구 삭제’ + 꼬리 ‘ · 근거 REQ-…’(결재함 링크), 근거가 없거나 범위 밖이면 ‘—’', () => {
    const p = (docId: string | null, itemKindName: string | null = '단어') => ({ docId, itemKind: itemKindName ? ('word' as const) : null, itemKindName });
    const r = toRow(item({ act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', purge: p('REQ-2026-0009') }));
    expect(r.content).toBe('단어 항목 영구 삭제');
    expect(r.tail).toEqual({ kind: 'ref', docId: 'REQ-2026-0009', href: '/approvals?doc=REQ-2026-0009' });
    expect(r.target).toEqual({ text: '고객', href: null, title: null, code: 'W-1' });
    expect(toRow(item({ act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', purge: p(null) })).tail).toEqual({ kind: 'ref', docId: null, href: null });
    expect(toRow(item({ act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', purge: p(null, null) })).content).toBe('항목 영구 삭제');
    // REQ- 가 아닌 근거는 링크 없이 글자(목업 docLink)
    expect(toRow(item({ act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', purge: p('X-1') })).tail).toEqual({ kind: 'ref', docId: 'X-1', href: null });
    // 서버가 자료를 주지 않은 영구 삭제 행은 지어내지 않는다 — 바뀐 칸 그대로 · 꼬리 없음
    const bare = toRow(item({ act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', purge: null }));
    expect([bare.content, bare.tail]).toEqual(['—', null]);
  });

  it('[BH-audit-003][R-12] 감리 띠의 조회 범위 = 서버 응답 scope의 시스템 이름(목업 sysNames — ‘, ’), 기관 전체(null) = ‘전체’, 이름을 모르면 코드', () => {
    const names = (c: string) => ({ ERP: '통합ERP', RQMS: '요구사항관리' })[c];
    expect(bannerSystems({ kind: 'auditor', systems: ['ERP', 'RQMS'] }, ['X'], names)).toBe('통합ERP, 요구사항관리');
    expect(bannerSystems({ kind: 'auditor', systems: null }, ['ERP'], names)).toBe('전체');
    expect(bannerSystems({ kind: 'auditor', systems: ['ZZ'] }, [], names)).toBe('ZZ');
    // 응답 전에는 rules 판정 계정 systems로
    expect(bannerSystems(undefined, ['ERP'], names)).toBe('통합ERP');
    expect(bannerSystems(undefined, [], names)).toBe('—');
  });

  it('[BH-audit-020] 내려받기 필터 글 — 기간 · 종류 · 검색, 감리면 서버 파일 첫 줄과 같은 ‘감리 범위(… · 승인 완료 문서)’', () => {
    expect(exportFilterText({ q: '', f: '', per: '30' }, undefined)).toBe('최근 30일');
    expect(exportFilterText({ q: ' 고객 ', f: 'role', per: '0' }, { kind: 'all', systems: null })).toBe('전체 기간 · 종류 역할·권한 · 검색 ‘고객’');
    expect(exportFilterText({ q: '', f: 'dict', per: '365' }, { kind: 'auditor', systems: ['ERP', 'RQMS'] })).toBe('최근 1년 · 종류 사전 반영 · 감리 범위(ERP · RQMS · 승인 완료 문서)');
    expect(exportFilterText({ q: '', f: '', per: '30' }, { kind: 'auditor', systems: null })).toBe('최근 30일 · 감리 범위(기관 전체 · 승인 완료 문서)');
    expect(exportToast(12, '최근 30일 · 감리 범위(ERP · 승인 완료 문서)')).toBe('감사 로그 12건을 엑셀로 내려받았습니다 — 필터: 최근 30일 · 감리 범위(ERP · 승인 완료 문서) (파일 첫 줄에 기록)');
  });

  it('[BH-audit-020] 내려받기 질의 = 목록과 같은 기간 · 종류 · 검색, 커서 · 건수 한도 없음', () => {
    expect(exportQuery({ q: ' 고객 ', f: 'self', per: '365' })).toEqual({ period: '365', kind: 'self', q: '고객' });
    expect(exportQuery({ q: '', f: '', per: '0' })).toEqual({ period: 'all' });
  });

  it('[BH-audit-003][R-12][R-15] 감리 범위 판정은 rules auditRowVisible — 관리 기록 · 담당 밖 · 끝나지 않은 문서는 안 보임(화면은 서버 행을 다시 거르지 않음)', () => {
    const aud: AuditScopeR = { kind: 'auditor', systems: ['ERP'] };
    expect(auditRowVisible(aud, { kind: 'admin', sysCode: null, act: '설정 변경', docStep: null })).toBe(false);
    expect(auditRowVisible(aud, { kind: 'work', sysCode: 'RQMS', act: '내려받기 — DDL', docStep: null })).toBe(false);
    expect(auditRowVisible(aud, { kind: 'work', sysCode: 'ERP', act: '내려받기 — DDL', docStep: null })).toBe(true);
    expect(auditRowVisible(aud, { kind: 'work', sysCode: null, act: 'DA 반려', docStep: 'rejected' })).toBe(false);
    expect(auditRowVisible(aud, { kind: 'work', sysCode: null, act: 'DA 승인', docStep: 'done' })).toBe(true);
    expect(auditRowVisible({ kind: 'all' }, { kind: 'admin', sysCode: null, act: '설정 변경', docStep: null })).toBe(true);
  });
});
