// 표준 맞추기 순수 규칙(SC-34) — 주소 풀기 · 돌아갈 주소 · 칩 · 할 일 · 기본 선택 · 처리 흐리게 · 일괄 줄 숫자 · 용어 신청 묶기(U-13) · was 비교 · 결과 문구 · 실패 해석.
import { describe, expect, it } from 'vitest';
import {
  actionDim,
  applyFlash,
  barSummary,
  chipCount,
  defaultChecked,
  firstAction,
  parseStdSearch,
  rowMatches,
  safeBack,
  excludedAll,
  stateFailure,
  termRequestItems,
  wasDiff,
  listWasDiff,
} from '../../src/pages/standardize/rules';
import { ROWS, countsOf, row } from './stdServer';
import { rowKey } from '../../src/pages/standardize/port';

describe('주소 매개변수', () => {
  it('[SC-34][BH-standardize-001] area · ver · f · e · a · from · imp · redo · back 를 푼다', () => {
    const s = parseStdSearch('?area=a1&ver=4&f=todo&e=E1&a=at1&from=import&imp=x-1&redo=REQ-1&back=%2Fmodel%3Farea%3Da1');
    expect(s).toEqual({ area: 'a1', ver: 4, f: 'todo', e: 'E1', a: 'at1', from: 'import', imp: 'x-1', redo: 'REQ-1', back: '/model?area=a1' });
  });
  it('[BH-standardize-022] f는 칩 값과 글자로 비교 — 모르는 값 · 이상한 ver는 버림, 목업 apply = 사전에 있음', () => {
    expect(parseStdSearch('?area=a1&f=apply').f).toBe('okapply');
    expect(parseStdSearch('?area=a1&f=zz&ver=-1').f).toBe('');
    expect(parseStdSearch('?area=a1&ver=x').ver).toBeNull();
    expect(parseStdSearch('').area).toBeNull();
  });
  it('[BH-standardize-051] back은 같은 출처 경로만 — //밖 · 스킴 · 역슬래시는 버림', () => {
    expect(safeBack('/model?area=a1&focus=E1')).toBe('/model?area=a1&focus=E1');
    expect(safeBack('//evil.example/x')).toBeNull();
    expect(safeBack('https://evil.example')).toBeNull();
    expect(safeBack('/\\evil')).toBeNull();
    expect(safeBack(null)).toBeNull();
  });
});

describe('칩 · 할 일 · 선택', () => {
  const c = countsOf(ROWS);
  it('[BH-standardize-018] 칩 수는 서버 head.counts — 전체 = total, 할 일 = todo', () => {
    expect(chipCount(c, '')).toBe(8);
    expect(chipCount(c, 'todo')).toBe(c.todo);
    expect(chipCount(c, 'okapply')).toBe(2);
  });
  it('[BH-standardize-018] 할 일 = 사전에 있음 · 조합 가능 · 미등록 · 검수 위반(신청 중 제외)', () => {
    const todo = ROWS.filter((r) => rowMatches(r, 'todo')).map((r) => r.st);
    expect(todo).toEqual(['comb', 'okapply', 'okapply', 'unreg', 'rule']);
    expect(ROWS.filter((r) => rowMatches(r, 'req')).length).toBe(1);
    expect(ROWS.filter((r) => rowMatches(r, '')).length).toBe(8);
  });
  it('[BH-standardize-016] 기본 체크 = 사전에 있음 · 맞출 수 있는 신청 중만(조합 가능은 아님)', () => {
    expect(ROWS.filter(defaultChecked).map((r) => r.itemId)).toEqual(['at1', 'at2', 'at7']);
  });
  it('[BH-standardize-015] 처리 기본값 = 서버 actions 중 흐리지 않은 첫 것', () => {
    expect(firstAction(ROWS[1]!, true)).toBe('apply_term');
    expect(firstAction(ROWS[3]!, true)).toBe('cand_register');
    expect(firstAction(ROWS[3]!, false)).toBe('keep_ex');
    expect(firstAction(ROWS[0]!, false)).toBe('keep_ex');
    expect(firstAction(row({ itemId: 'x', actions: [] }), true)).toBeNull();
  });
  it('[SC-34] dict.request 없으면 후보 등록 · 용어 신청 흐리게 + 이유', () => {
    expect(actionDim('cand_register', true)).toBeNull();
    expect(actionDim('wait_prior', true)).toBeNull();
    expect(actionDim('cand_register', false)).toBe('후보 등록 권한이 없습니다');
    expect(actionDim('request_term', false)).toBe('용어 신청 권한이 없습니다');
    expect(actionDim('decompose_request', false)).toBe('용어 신청 권한이 없습니다');
    expect(actionDim('request_term', true)).toBeNull();
    expect(actionDim('apply_term', false)).toBeNull();
  });
});

describe('일괄 줄 숫자(목업 352줄)', () => {
  it('[BH-standardize-024][BH-standardize-025] 모델 변경 · 결재 신청 · 후보 · 남는 미준수 · 물리명', () => {
    // F-1212 — 고른 행 열쇠는 rowKey(종류, 엔터티, 항목)
    const k = (itemId: string) => rowKey(ROWS.find((r) => r.itemId === itemId)!);
    const picks = new Map([
      [k('at1'), { action: 'apply_term' as const }],
      [k('E2'), { action: 'request_term' as const }],
      [k('at3'), { action: 'cand_register' as const }],
      [k('at4'), { action: 'keep_ex' as const, why: '외부' }],
    ]);
    const s = barSummary(ROWS, picks);
    expect(s).toEqual({ n: 4, mod: 3, req: 1, cand: 1, left: 2, phys: 1 });
  });
  it('[BH-standardize-025] 선택이 없으면 모두 0 · 남는 미준수 = 할 일 행 수', () => {
    expect(barSummary(ROWS, new Map())).toEqual({ n: 0, mod: 0, req: 0, cand: 0, left: 5, phys: 0 });
  });
});

describe('용어 신청 묶기(U-13)', () => {
  it('[BH-standardize-042] 같은 이름 + 약어는 한 번 — 키 · 종류 · 약어 · 도메인', () => {
    const a = { kind: 'entity' as const, name: '배송기본', phys: 'DLV_M', domainId: null };
    const r = termRequestItems([a, { ...a }, { kind: 'attr', name: '주문상세', phys: 'ORD_D', domainId: 'D-1' }], new Map([['D-1', '번호V20']]));
    expect(r.blank).toBe(0);
    expect(r.noDom).toEqual([]);
    expect(r.items).toEqual([
      { key: 't1', kind: 'entity-term', op: 'add', name: '배송기본', abbr: 'DLV_M' },
      { key: 't2', kind: 'term', op: 'add', name: '주문상세', abbr: 'ORD_D', dom: '번호V20' },
    ]);
  });
  it('[F-659][BH-standardize-025] 신청 항목 dom = 사전 도메인 이름(rules dict-check가 이름으로 비교) — id를 넣지 않음 · 이름을 모르면 noDom으로 뺌', () => {
    const r = termRequestItems(
      [
        { kind: 'attr', name: '고객번호', phys: 'CUST_NO', domainId: 'D-C055' },
        { kind: 'attr', name: '고객메모', phys: 'CUST_MEMO', domainId: 'D-GONE' },
      ],
      new Map([['D-C055', '번호V20']]),
    );
    expect(r.items).toEqual([{ key: 't1', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' }]);
    expect(r.noDom).toEqual(['고객메모']);
    // 이름표 없이(건수만 셀 때)는 dom을 싣지 않는다 — id를 dom에 넣지 않음
    expect(termRequestItems([{ kind: 'attr', name: '고객번호', phys: 'CUST_NO', domainId: 'D-C055' }]).items).toEqual([{ key: 't1', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO' }]);
  });
  it('[BH-standardize-042] 이름 · 약어가 비었거나 ‘—’면 blank로 센다', () => {
    expect(termRequestItems([{ kind: 'entity', name: '—', phys: 'X', domainId: null }, { kind: 'entity', name: 'A', phys: ' ', domainId: null }]).blank).toBe(2);
  });
  it('[TP2504-02] 속성 용어는 도메인 필수 — 비면 noDom(이름)으로 빼고 항목을 만들지 않음 · 엔터티 용어는 도메인 없음', () => {
    const r = termRequestItems([{ kind: 'attr', name: '고객메모', phys: 'CUST_MEMO', domainId: null }, { kind: 'entity', name: '고객메모', phys: 'CUST_MEMO', domainId: 'D-1' }]);
    expect(r.noDom).toEqual(['고객메모']);
    expect(r.items).toEqual([{ key: 't1', kind: 'entity-term', op: 'add', name: '고객메모', abbr: 'CUST_MEMO' }]);
  });
});

describe('was 비교(재검토)', () => {
  it('[BH-standardize-065] 같이 가진 필드만 비교 — 바뀐 필드의 전 → 지금', () => {
    expect(wasDiff({ name: 'a', phys: 'X' }, { name: 'a', phys: 'Y', s: 'ok' })).toEqual({ phys: { before: 'X', after: 'Y' } });
    expect(wasDiff({ name: 'a', s: null }, { name: 'a', s: null })).toBeNull();
    expect(wasDiff({ name: 'a' }, { name: 'a', doc: 'R1' })).toBeNull();
  });
  it('[TP3018-01] 목록 당시 값 ↔ 첫 미리보기 was — 이름 · 물리명 · 타입 · 길이 · 소수만, 빈 값 = null, was에 없는 필드 · 판정 칸은 견주지 않음', () => {
    const r = row({ itemId: 'd1', phys: '', len: 20 });
    expect(listWasDiff(r, { name: 'd1', phys: null, t: 'V', len: 20, scale: null, s: 'req', term: 'T-1', domain: 'D-1', doc: 'R1', cand: true })).toBeNull();
    expect(listWasDiff(r, { name: 'd1x', len: 30 })).toEqual({ name: { before: 'd1', after: 'd1x' }, len: { before: 20, after: 30 } });
  });
});

describe('결과 문구 · 실패 해석', () => {
  it('[BH-standardize-067] 적용 n · 재검토 m · 시점 · 신청 접수', () => {
    expect(applyFlash({ applied: 3, kept: 1, confirmed: 0, requested: 0, docId: null })).toBe('표준 맞추기 — 적용 3건 · 재검토로 남김 1건 · 적용 직전 시점을 작업본 기록에 남겼습니다');
    expect(applyFlash({ applied: 2, kept: 0, confirmed: 1, requested: 2, docId: 'REQ-1' })).toBe(
      '표준 맞추기 — 적용 2건 · 재검토로 남김 0건(바뀐 대상 중 확인해 적용 1건) · 적용 직전 시점을 작업본 기록에 남겼습니다 · 용어 신청 2건은 접수됨(REQ-1)',
    );
    expect(applyFlash({ applied: 0, kept: 2, confirmed: 0, requested: 0, docId: null })).toBe('표준 맞추기 — 적용 0건 · 재검토로 남김 2건');
  });
  it('[TP2504-03] 빠진 행과 사유를 결과 문구에 — 3건까지 이름, 나머지는 ‘외 n건’', () => {
    const ex = (label: string, why: string) => ({ label, why });
    expect(applyFlash({ applied: 1, kept: 1, confirmed: 0, requested: 0, docId: null, excluded: [ex('고객기본.고객명', 'gone')] })).toBe(
      '표준 맞추기 — 적용 1건 · 재검토로 남김 1건 · 적용 직전 시점을 작업본 기록에 남겼습니다 · 빠진 행: 고객기본.고객명(삭제됨)',
    );
    expect(
      applyFlash({ applied: 1, kept: 4, confirmed: 0, requested: 0, docId: null, excluded: [ex('a', 'not_allowed'), ex('b', 'changed'), ex('c', 'no_term'), ex('d', 'no_doc')] }),
    ).toBe('표준 맞추기 — 적용 1건 · 재검토로 남김 4건 · 적용 직전 시점을 작업본 기록에 남겼습니다 · 빠진 행: a(고를 수 없는 처리), b(그사이 바뀜 — 확인 안 함), c(연결할 용어 없음) 외 1건');
  });
  it('[TP2504-03] 빠진 행 전부와 사유(‘외 n건 보기’로 여는 전체 목록)', () => {
    expect(excludedAll([{ label: 'a', why: 'gone' }, { label: 'b', why: 'changed' }, { label: 'c', why: 'no_term' }, { label: 'd', why: 'not_allowed' }])).toBe(
      '표준 맞추기 — 빠진 행 4건: a(삭제됨), b(그사이 바뀜 — 확인 안 함), c(연결할 용어 없음), d(고를 수 없는 처리)',
    );
  });
  it('[BH-standardize-043] 결재 중 · 확정본 · 고정 · 권한 바뀜 → 문구 + 조회 전용, 그 밖은 null', () => {
    expect(stateFailure(409, { code: 'LOCK_HELD', message: 'm' })).toEqual({ text: '지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다', readOnly: true });
    expect(stateFailure(409, { code: 'CONFLICT_STATE', message: 'm' })?.readOnly).toBe(true);
    expect(stateFailure(409, { code: 'CONFLICT_FROZEN', message: 'm' })?.readOnly).toBe(true);
    expect(stateFailure(403, { code: 'FORBIDDEN_STALE_PERMISSION', message: 'm' })).toEqual({ text: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', readOnly: true });
    expect(stateFailure(403, { code: 'FORBIDDEN', message: 'm' })?.readOnly).toBe(true);
    expect(stateFailure(500, { code: 'SERVER_INTERNAL', message: 'm' })).toBeNull();
  });
});
