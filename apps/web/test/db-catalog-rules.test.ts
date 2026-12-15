// DB 카탈로그(SC-50) 화면 규칙 — 목업 db-catalog.html 문구 · 판정(T-P5-205)
import { describe, expect, it } from 'vitest';
import { dbcatCheckSchemas } from '@neodb/domain';
import {
  NO_COLLECT,
  SRC_STOPPED,
  SRC_STOPPED_ASK,
  SYS_DELETED,
  SYS_OFF,
  cmpOrder,
  collectWhy,
  countText,
  diffText,
  fmtAt,
  freeEnvs,
  isAccepted,
  keysOf,
  methodText,
  pickSrc,
  readUrl,
  redirText,
  refText,
  serverDenies,
  splitSchemas,
  splitSel,
  srcLabel,
  warnHead,
  writeUrl,
  pct,
  filterMatch,
  filterConf,
  exRuleText,
  exChanged,
  exPlan,
  matchCsvName,
  alterName,
  confCsvName,
  noConfText,
} from '../src/pages/db-catalog/rules';
import { DETAIL, src } from './db-catalog-server';

const on = { code: 'RQMS', off: false, deleted: false };

describe('주소 상태', () => {
  it('[BH-db-catalog-001][BH-db-catalog-006] system · src · tab · snap · q · sel · f를 읽고 쓴다 — 모르는 탭 · 필터는 기본값', () => {
    expect(readUrl('?system=RQMS&tab=nope&f=x')).toEqual({ system: 'RQMS', src: '', tab: 'collect', snap: '', q: '', sel: '', f: '', basis: 'conf', mf: '', mq: '', cf: '', cq: '', archive: false });
    const s = readUrl('?system=RQMS&src=SRC-RQMS-OP&tab=tables&snap=CAT-RQMS-OP-1&q=prj&sel=RQMS.PRJ_M&f=nopk&as=lee');
    expect(s).toMatchObject({ tab: 'tables', f: 'nopk', sel: 'RQMS.PRJ_M' });
    expect(writeUrl('?as=lee', s)).toBe('?as=lee&system=RQMS&src=SRC-RQMS-OP&tab=tables&snap=CAT-RQMS-OP-1&q=prj&sel=RQMS.PRJ_M&f=nopk');
    // 테이블 탭이 아니면 sel을 남기지 않는다
    expect(writeUrl('', { ...s, tab: 'hist' })).not.toContain('sel=');
  });
});

describe('원천', () => {
  it('[BH-db-catalog-001] 원천 이름 ‘환경 · 스키마’, 중지면 ‘(수집 중지)’ — 주소 src → 서버가 고른 원천 → 첫 원천', () => {
    const a = src({ id: 'SRC-RQMS-OP', schemas: ['RQMS', 'RQ2'] });
    const b = src({ id: 'SRC-RQMS-DV', env: '개발', status: '중지' });
    expect(srcLabel(a)).toBe('운영 · RQMS, RQ2');
    expect(srcLabel(b)).toBe('개발 · RQMS (수집 중지)');
    expect(pickSrc([a, b], 'SRC-RQMS-DV', 'SRC-RQMS-OP')?.id).toBe('SRC-RQMS-DV');
    expect(pickSrc([a, b], 'SRC-X', 'SRC-RQMS-OP')?.id).toBe('SRC-RQMS-OP');
    expect(pickSrc([a, b], '', null)?.id).toBe('SRC-RQMS-OP');
    expect(pickSrc([], '', null)).toBeNull();
  });
  it('[BH-db-catalog-029][BH-db-catalog-032] 남은 환경만 고를 수 있고, 모두 있으면 빈 목록', () => {
    expect(freeEnvs([src({ id: 'SRC-RQMS-OP' })])).toEqual(['검증', '개발']);
    expect(freeEnvs([src({ id: 'SRC-RQMS-OP' }), src({ id: 'SRC-RQMS-QA', env: '검증' }), src({ id: 'SRC-RQMS-DV', env: '개발' })])).toEqual([]);
    expect(splitSchemas(' rqms , ,RQ2 ')).toEqual(['rqms', 'RQ2']);
  });
  it('[BH-db-catalog-030] 스키마 규칙 — 빈 칸 · DBMS 이름 규칙 · 시스템 스키마는 오류, Oracle은 대문자 · PostgreSQL은 그대로(domain dbcatCheckSchemas)', () => {
    expect(dbcatCheckSchemas('Oracle', splitSchemas(' , '))).toEqual({ ok: false, why: '대상 스키마를 하나 이상 입력하세요', field: 'schemas' });
    const bad = dbcatCheckSchemas('Oracle', ['1ABC']);
    expect(bad.ok === false && bad.why).toMatch(/^스키마 이름 규칙\(Oracle\)에 맞지 않습니다 — 1ABC/);
    const sy = dbcatCheckSchemas('PostgreSQL', ['pg_catalog']);
    expect(sy.ok === false && sy.why).toBe('시스템 스키마는 수집 대상이 될 수 없습니다 — pg_catalog');
    expect(dbcatCheckSchemas('Oracle', ['rqms'])).toEqual({ ok: true, schemas: ['RQMS'] });
    expect(dbcatCheckSchemas('PostgreSQL', ['Sales'])).toEqual({ ok: true, schemas: ['Sales'] });
  });
});

describe('쓰기 판정 → 흐림 이유', () => {
  it('[BH-db-catalog-010] 수집 권한이 없으면 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’', () => {
    expect(collectWhy({ can: false, sys: on, redir: '', status: '사용', admin: false })).toBe(NO_COLLECT);
    expect(NO_COLLECT).toBe('Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다');
    expect(serverDenies({ ok: false, reason: 'forbidden', why: 'x' })).toBe(true);
    expect(serverDenies({ ok: false, reason: 'sys_off', why: 'x' })).toBe(false);
    expect(serverDenies(undefined)).toBe(false);
  });
  it('[BH-db-catalog-011] 원천 수집 중지 — Admin은 ‘원천 관리에서 다시 사용으로’, 그 밖은 ‘Admin에게 요청’(F-038)', () => {
    expect(collectWhy({ can: true, sys: on, redir: '', status: '중지', admin: true })).toBe(SRC_STOPPED);
    expect(SRC_STOPPED).toBe('이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요');
    expect(collectWhy({ can: true, sys: on, redir: '', status: '중지', admin: false })).toBe(SRC_STOPPED_ASK);
    expect(collectWhy({ can: true, sys: on, redir: '', status: '사용', admin: false })).toBe('');
  });
  it('[BH-db-catalog-039][BH-db-catalog-040] 시스템 사용 중지 · 삭제 · 대체 시스템이 원천 중지보다 앞선다', () => {
    expect(collectWhy({ can: true, sys: { ...on, off: true }, redir: '', status: '중지', admin: true })).toBe(SYS_OFF);
    expect(collectWhy({ can: true, sys: { ...on, deleted: true }, redir: '', status: '사용', admin: true })).toBe(SYS_DELETED);
    const r = redirText('요구사항관리', '통합ERP', 'stopped');
    expect(r).toBe('요청한 시스템 ‘요구사항관리’은(는) 사용 중지됨 — 지금 보는 것은 ‘통합ERP’입니다. ‘통합ERP’에 수집하려면 시스템 홈에서 다시 여세요');
    expect(collectWhy({ can: true, sys: on, redir: r, status: '사용', admin: false })).toBe(r);
    // 권한이 없으면 그 이유가 먼저
    expect(collectWhy({ can: false, sys: { ...on, off: true }, redir: r, status: '중지', admin: false })).toBe(NO_COLLECT);
  });
});

describe('표시', () => {
  it('[BH-db-catalog-019] 판 시각은 KST, 방식 글', () => {
    expect(fmtAt('2026-11-17T05:02:00.000Z')).toBe('2026-11-17 14:02');
    expect(fmtAt('bad')).toBe('bad');
    expect([methodText('file'), methodText('ddl'), methodText('conn')]).toEqual(['파일', 'DDL 파일', '접속 수집']);
  });
  it('[BH-db-catalog-022] 판 대비 요약 · 비교 순서(F-039 — 이전 = 순번 작은 판)', () => {
    expect(diffText(null)).toBe('');
    expect(diffText({ tAdd: [], tDel: [], cAdd: [], cDel: [], cChg: [], total: 0 })).toBe('바뀐 것 없음');
    expect(diffText({ tAdd: ['a'], tDel: ['b'], cAdd: ['c'], cDel: [], cChg: [{ key: 'k', from: 'x', to: 'y', fields: ['타입'] }], total: 4 })).toBe('테이블 +1 · 테이블 −1 · 컬럼 +1 · 컬럼 변경 1');
    expect(cmpOrder({ id: 'B', seq: 2 }, { id: 'A', seq: 1 })).toEqual(['A', 'B']);
    expect(cmpOrder({ id: 'A', seq: 1 }, { id: 'B', seq: 2 })).toEqual(['A', 'B']);
    expect(cmpOrder(undefined, { id: 'B', seq: 2 })).toEqual(['', 'B']);
  });
  it('[BH-db-catalog-024] 목록 건수 — 거르면 ‘n개 중 m개’', () => {
    expect(countText(4, 4, false)).toBe('4개');
    expect(countText(1, 4, true)).toBe('4개 중 1개');
  });
  it('[BH-db-catalog-016] 경고 띠 머리 — 막음과 함께면 ‘막는 문제를 풀면 저장할 수 있습니다’(F-042)', () => {
    expect(warnHead(2, false)).toBe('경고 2종 — 저장할 수 있습니다');
    expect(warnHead(2, true)).toBe('경고 2종 — 막는 문제를 풀면 저장할 수 있습니다');
  });
  it('[BH-db-catalog-012] 받는 파일은 CSV · 엑셀(.xlsx)', () => {
    expect([isAccepted('a.CSV'), isAccepted('b.xlsx'), isAccepted('c.zip'), isAccepted('d.sql'), isAccepted('e.DDL')]).toEqual([true, true, false, true, true]);
  });
  it('[BH-db-catalog-026] 키 표 — 제약 이름(__proto__ 포함)별로 묶고, 다른 스키마 참조는 ‘스키마.테이블(컬럼)’', () => {
    const K = keysOf(DETAIL.cons);
    expect(K.map((k) => [k.k, k.cols.join(',')])).toEqual([
      ['PK_PRJ_MBR_D', 'PRJ_ID,MBR_ID'],
      ['FK_MBR_PRJ', 'PRJ_ID'],
      ['__proto__', 'MBR_ID'],
    ]);
    expect(refText(K[1]!, 'RQMS')).toBe('PRJ_M(PRJ_ID) · CASCADE');
    expect(refText(K[2]!, 'RQMS')).toBe('HR.EMP_M(EMP_NO)');
    expect(refText(K[0]!, 'RQMS')).toBe('');
    expect(splitSel('RQMS.PRJ_MBR_D')).toEqual({ s: 'RQMS', t: 'PRJ_MBR_D' });
    expect([splitSel('x'), splitSel('.a'), splitSel('a.')]).toEqual([null, null, null]);
  });
});

describe('C2 규칙(T-P5-206)', () => {
  it('[BH-db-catalog-046][BH-db-catalog-047][BH-db-catalog-053] 주소 basis · mf · mq · cf · cq — 그 탭에서만 남기고(basis는 작업본만), 모르는 칩 값은 무시', () => {
    const u = readUrl('?system=RQMS&tab=match&basis=work&mf=diff&mq=rq&cf=word&cq=x');
    expect([u.basis, u.mf, u.mq, u.cf, u.cq]).toEqual(['work', 'diff', 'rq', 'word', 'x']);
    expect(writeUrl('', u)).toBe('?system=RQMS&tab=match&basis=work&mf=diff&mq=rq');
    expect(writeUrl('', { ...u, tab: 'conform' })).toBe('?system=RQMS&tab=conform&cf=word&cq=x');
    expect(writeUrl('', { ...u, basis: 'conf' })).toBe('?system=RQMS&tab=match&mf=diff&mq=rq');
    const b = readUrl('?basis=x&mf=zz&cf=ok2');
    expect([b.basis, b.mf, b.cf]).toEqual(['conf', '', '']);
  });
  it('[BH-db-catalog-043][BH-db-catalog-051] 일치율 · 준수율은 소수 한 자리, 없으면 ‘—’', () => {
    expect([pct(56.666), pct(0), pct(100), pct(null)]).toEqual(['56.7%', '0.0%', '100.0%', '—']);
  });
  it('[BH-db-catalog-046][BH-db-catalog-053] 거르기 — 구분 · 판정 칩 + 찾기(대소문자 무시, 준수는 코멘트도)', () => {
    const M = [{ kind: 'diff', t: 'RQRM_D', c: 'A' }, { kind: 'db', t: 'CD_M', c: 'CD' }];
    expect(filterMatch(M, 'db', '').map((r) => r.t)).toEqual(['CD_M']);
    expect(filterMatch(M, '', 'rqrm').map((r) => r.t)).toEqual(['RQRM_D']);
    const C = [{ st: 'ok', t: 'E', c: 'X', cm: '사원명' }, { st: 'term', t: 'E', c: 'Y', cm: '' }];
    expect(filterConf(C, '', '사원').map((r) => r.c)).toEqual(['X']);
    expect(filterConf(C, 'term', '').map((r) => r.c)).toEqual(['Y']);
  });
  it('[BH-db-catalog-048][BH-db-catalog-055] 제외 규칙 줄 · 바뀜 판정(공백 · 대소문자 · 중복 무시)', () => {
    const r = { tables: ['*_BAK'], cols: [], views: false };
    expect(exRuleText(r)).toBe('비교 제외 규칙 — 테이블 *_BAK · 시스템 컬럼 없음 · 뷰 포함');
    expect(exChanged({ tables: [' *_bak', '*_BAK', ''], cols: [], views: false }, r)).toBe(false);
    expect(exChanged({ tables: ['*_BAK'], cols: [], views: true }, r)).toBe(true);
    expect(exChanged({ tables: ['*_BAK'], cols: ['REG_DT'], views: false }, r)).toBe(true);
    expect([matchCsvName('CAT-X-1', 'conf'), alterName('CAT-X-1'), confCsvName('CAT-X-1')]).toEqual(['neodb-model-db-match-CAT-X-1-conf.csv', 'neodb-alter-CAT-X-1.sql', 'neodb-db-conform-CAT-X-1.csv']);
    expect(noConfText(['가', '나'])).toBe('확정본이 없어 뺀 업무 영역: 가, 나 — [기준 모델]을 작업본으로 바꾸면 함께 비교합니다');
  });
  it('[BH-db-catalog-055][TP5206-01] 금지 문자 | 가 든 단일 패턴은 여러 패턴과 같다고 보지 않고, 먼저 검사해 거절한다(C2X-11)', () => {
    const r = { tables: ['A', 'B'], cols: ['X', 'Y'], views: true };
    // 항목별 비교 — 'A|B' 한 개 ≠ 'A' · 'B' 두 개
    expect(exChanged({ tables: ['A|B'], cols: ['X', 'Y'], views: true }, r)).toBe(true);
    expect(exChanged({ tables: ['A', 'B'], cols: ['X|Y'], views: true }, r)).toBe(true);
    expect(exChanged({ tables: [' a', 'B', 'b'], cols: ['x', 'Y'], views: true }, r)).toBe(false);
    // 저장 계획 — 검사 먼저(바뀌었는지와 상관없이 금지 문자 거절 안내)
    expect(exPlan({ tables: ['A|B'], cols: ['X', 'Y'], views: true }, r)).toEqual({ ok: false, why: '테이블 패턴은 영문 · 숫자 · _ $ # 와 * 만 씁니다 — A|B' });
    expect(exPlan({ tables: ['A', 'B'], cols: ['X|Y'], views: true }, r)).toEqual({ ok: false, why: '시스템 컬럼은 이름을 그대로 씁니다(영문 · 숫자 · _ $ #) — X|Y' });
    expect(exPlan({ tables: ['a ', 'B'], cols: ['X', 'Y'], views: true }, r)).toEqual({ ok: true, changed: false, ex: { tables: ['A', 'B'], cols: ['X', 'Y'], views: true } });
    expect(exPlan({ tables: ['A'], cols: ['X', 'Y'], views: true }, r)).toEqual({ ok: true, changed: true, ex: { tables: ['A'], cols: ['X', 'Y'], views: true } });
  });
});
