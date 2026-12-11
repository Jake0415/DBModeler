import { describe, expect, it } from 'vitest';
import { applyLockKeys, computeFinals, dupKey, finalNameAbbr, lockPlan, lockPlanCovers, recheckApply, factKey, type ApplyFacts, type ItemFinal, type RecheckItem } from '../../src/approvals/apply-recheck.js';
import { ORG_ID, addValues, applyBizKey, changeSet, nextOrgIdSql, orgId, pickAfter, snap, beforeFields } from '../../src/approvals/apply.sql.js';

// T-P2-203 단위 — 반영 직전 재검사 판정(설계 §13.4 · 목업 app.js checkDictDoc 1283 ~ 1338줄) · 사전 반영 값 만들기(종류 5개 × add · change · retire · delete)

let seq = 0;
const it0 = (o: Partial<RecheckItem> & Pick<RecheckItem, 'kind' | 'op' | 'name'>): RecheckItem => ({
  key: `k${++seq}`, seq, itemId: null, itemVer: null, abbr: '', after: null, ...o,
});
const facts = (o: Partial<ApplyFacts> = {}): ApplyFacts => ({
  current: new Map(), liveDup: new Map(), words: new Map(), domains: new Map(), dependents: new Map(), ...o,
});
const cur = (kind: RecheckItem['kind'], id: string, ver: number, status: 'active' | 'retired' = 'active') =>
  [factKey(kind, id), { id, kind, ver, status, name: `이름${id}`, abbr: id }] as const;

describe('[T-P2-203] 반영 직전 재검사(recheckApply)', () => {
  it('[ARCH-13.4] 수정 · 사용 중지 · 삭제 — 사전 행 버전이 신청 때 버전(item_ver)과 다르면 막는다(다른 변경이 먼저 반영됨)', () => {
    const items = [
      it0({ kind: 'word', op: 'change', name: '단어', itemId: 'W-O0001', itemVer: 1, after: { description: '새 설명' } }),
      it0({ kind: 'domain', op: 'retire', name: '도메인', itemId: 'D-O001', itemVer: 2 }),
      it0({ kind: 'term', op: 'delete', name: '용어', itemId: 'T-O00001', itemVer: 1 }),
    ];
    const r = recheckApply(items, facts({ current: new Map([cur('word', 'W-O0001', 2), cur('domain', 'D-O001', 2), cur('term', 'T-O00001', 1)]) }));
    expect(r.problems).toEqual([{ key: items[0]!.key, message: '다른 변경이 먼저 반영됨 — 신청 때 V1 · 지금 V2' }]);
  });

  it('[ARCH-13.4] 대상 항목이 없거나 이미 사용 중지면 막는다', () => {
    const a = it0({ kind: 'word', op: 'change', name: '없음', itemId: 'W-X', itemVer: 1, after: { eng: 'x' } });
    const b = it0({ kind: 'word', op: 'retire', name: '중지', itemId: 'W-R', itemVer: 3 });
    const r = recheckApply([a, b], facts({ current: new Map([cur('word', 'W-R', 3, 'retired')]) }));
    expect(r.problems).toEqual([
      { key: a.key, message: '대상 항목 W-X가 사전에 없음' },
      { key: b.key, message: '이미 사용 중지된 항목' },
    ]);
  });

  it('[ARCH-13.4] 신규 — 같은 종류의 살아 있는 행과 이름 · 약어가 둘 다 같으면 막는다(MD-01)', () => {
    const a = it0({ kind: 'word', op: 'add', name: '고객 ', abbr: 'cust' });
    const r = recheckApply([a], facts({ liveDup: new Map([[factKey('word', '고객', 'CUST'), 'W-C0009']]) }));
    expect(r.problems).toEqual([{ key: a.key, message: '같은 이름 · 약어의 단어가 이미 있음(W-C0009)' }]);
  });

  it('[ARCH-13.4] 신규 — 이름만 같고 약어가 다르면(한쪽만 겹침) 막지 않는다', () => {
    const a = it0({ kind: 'word', op: 'add', name: '고객', abbr: 'CSTMR' });
    const r = recheckApply([a], facts({ liveDup: new Map([[factKey('word', '고객', 'CUST'), 'W-C0009']]) }));
    expect(r.problems).toEqual([]);
  });

  it('[ARCH-13.4] 용어 — 분해 단어 · 도메인이 사전에 없으면 막는다(구성 단어 미승인 · 도메인 없음)', () => {
    const t = it0({ kind: 'term', op: 'add', name: '리스크대응일자', abbr: 'RISK_RSPNS_DT', after: { dom: '일자D', parts: ['리스크', '대응', '일자'] } });
    const r = recheckApply([t], facts({ words: new Map([['일자', 'W-C0001']]) }));
    expect(r.problems).toEqual([
      { key: t.key, message: "도메인 '일자D'이 사전에 없음" },
      { key: t.key, message: '구성 단어 미승인: 리스크, 대응' },
    ]);
  });

  it('[ARCH-13.4] 용어 — 같은 문서 앞 순서의 새 단어 · 새 도메인으로 풀리면 통과(항목별 반려된 앞 항목은 세지 않음 — pending만 넘어온다)', () => {
    const w1 = it0({ kind: 'word', op: 'add', name: '리스크', abbr: 'RISK' });
    const w2 = it0({ kind: 'word', op: 'add', name: '대응', abbr: 'RSPNS' });
    const d = it0({ kind: 'domain', op: 'add', name: '일자D', after: { dataType: 'DATE' } });
    const t = it0({ kind: 'term', op: 'add', name: '리스크대응일자', abbr: 'RISK_RSPNS_DT', after: { dom: '일자D', parts: ['리스크', '대응', '일자'] } });
    const e = it0({ kind: 'entity-term', op: 'add', name: '리스크대응', abbr: 'RISK_RSPNS', after: { parts: ['리스크', '대응'] } });
    expect(recheckApply([w1, w2, d, t, e], facts({ words: new Map([['일자', 'W-C0001']]) })).problems).toEqual([]);
    // 앞 순서 항목이 빠지면(반려) 다시 막힌다
    expect(recheckApply([w2, d, t], facts({ words: new Map([['일자', 'W-C0001']]) })).problems).toEqual([{ key: t.key, message: '구성 단어 미승인: 리스크' }]);
  });

  it('[ARCH-13.4] 신규 용어에 도메인이 없으면 막는다 · 신규 도메인에 데이터 타입이 없으면 막는다(사전 표 필수 칸)', () => {
    const d = it0({ kind: 'domain', op: 'add', name: '무타입' });
    const t = it0({ kind: 'term', op: 'add', name: '무도메인', abbr: 'NODOM' });
    expect(recheckApply([d, t], facts()).problems).toEqual([
      { key: d.key, message: '데이터 타입이 없음' },
      { key: t.key, message: '도메인이 없음' },
    ]);
  });

  it('[ARCH-13.4] 코드값 중복 · 형식이 틀린 신청 값은 막는다', () => {
    const c = it0({ kind: 'code', op: 'add', name: '상태코드', abbr: 'STTS_CD', after: { values: [{ value: '01', meaning: '접수' }, { value: '01', meaning: '중복' }, { value: '02', meaning: '완료' }] } });
    const bad = it0({ kind: 'word', op: 'add', name: '형식', abbr: 'FMT', after: { synonyms: '문자열' } });
    expect(recheckApply([c, bad], facts()).problems).toEqual([
      { key: c.key, message: '코드값 중복: 01' },
      { key: bad.key, message: '신청 값 형식이 맞지 않음: synonyms' },
    ]);
  });

  it('[MD-11] 수정 대상 단어 · 도메인을 쓰는 용어가 있으면 영향 목록을 담는다(변경 · 사용 중지는 막지 않음)', () => {
    const w = it0({ kind: 'word', op: 'change', name: '고객', itemId: 'W-O0001', itemVer: 1, after: { eng: 'Customer' } });
    const d = it0({ kind: 'domain', op: 'retire', name: '번호V10', itemId: 'D-O001', itemVer: 1 });
    const r = recheckApply([w, d], facts({
      current: new Map([cur('word', 'W-O0001', 1), cur('domain', 'D-O001', 1)]),
      dependents: new Map([[factKey('word', 'W-O0001'), { n: 2, names: ['고객명', '고객번호'] }], [factKey('domain', 'D-O001'), { n: 1, names: ['고객번호'] }]]),
    }));
    expect(r.problems).toEqual([]);
    expect(r.impacts).toEqual([
      { key: w.key, kind: 'word', itemId: 'W-O0001', name: '고객', dependents: 2, names: ['고객명', '고객번호'] },
      { key: d.key, kind: 'domain', itemId: 'D-O001', name: '번호V10', dependents: 1, names: ['고객번호'] },
    ]);
  });

  it('[MD-11] 쓰는 용어가 있는 단어 · 도메인의 삭제는 막는다(목업 FB-4 — 사용 중지를 쓰세요)', () => {
    const w = it0({ kind: 'word', op: 'delete', name: '고객', itemId: 'W-O0001', itemVer: 1 });
    const r = recheckApply([w], facts({ current: new Map([cur('word', 'W-O0001', 1)]), dependents: new Map([[factKey('word', 'W-O0001'), { n: 2, names: ['고객명', '고객번호'] }]]) }));
    expect(r.problems).toEqual([{ key: w.key, message: '이 단어를 쓰는 항목 2개(고객명, 고객번호)가 있어 삭제할 수 없음 — 사용 중지를 쓰세요' }]);
  });

  it('[ARCH-13.4] 이름을 바꾸는 변경은 다른 살아 있는 행과 이름 · 약어가 겹치면 막는다(자기 자신은 제외)', () => {
    const a = it0({ kind: 'word', op: 'change', name: '고객', itemId: 'W-O0001', itemVer: 1, abbr: 'CUST', after: { name: '손님', abbr: 'CUST' } });
    const own = recheckApply([a], facts({ current: new Map([cur('word', 'W-O0001', 1)]), liveDup: new Map([[factKey('word', '손님', 'CUST'), 'W-O0001']]) }));
    expect(own.problems).toEqual([]);
    const other = recheckApply([a], facts({ current: new Map([cur('word', 'W-O0001', 1)]), liveDup: new Map([[factKey('word', '손님', 'CUST'), 'W-O0002']]) }));
    expect(other.problems).toEqual([{ key: a.key, message: '같은 이름 · 약어의 단어가 이미 있음(W-O0002)' }]);
  });
});

describe('[T-P2-203] 사전 반영 값(apply.sql)', () => {
  it('[PN-21] 수정 신청 before — 신청 값에 든 칸만 지금 값(camelCase ← 표 snake_case) · dom은 도메인 이름 · 참조 · 머리 칸은 빼기(G6F37)', () => {
    const row = { id: 'T-1', name: '고객번호', abbr: 'CUST_NO', description: '옛 설명', store_fmt: '9', eng: 'Customer No', domain_id: 'D-1' };
    expect(beforeFields('term', 'change', ['description', 'storeFmt', 'dom', 'parts', 'name', 'warnAtSubmit', 'nope'], row, '번호V20')).toEqual({ description: '옛 설명', storeFmt: '9', dom: '번호V20' });
    expect(beforeFields('term', 'change', ['dom'], row, null)).toEqual({ dom: '' });
    expect(beforeFields('term', 'change', [], row, null)).toEqual({});
  });
  it('[PN-21] before는 종류별 허용 칸만(pickAfter와 같은 목록) — 표에 있어도 내부 칸(domain_class_id · source)은 싣지 않는다(TPG6F37-02)', () => {
    const row = { id: 'W-1', name: '고객', abbr: 'CUST', description: '옛 설명', domain_class_id: 'DC-1', source: 'org', store_fmt: '9', is_format: false };
    expect(beforeFields('word', 'change', ['description', 'domainClassId', 'source', 'domainId', 'storeFmt', 'isFormat'], row, null)).toEqual({ description: '옛 설명', isFormat: false });
    // 도메인을 참조하지 않는 종류(단어)는 dom도 싣지 않는다
    expect(beforeFields('word', 'change', ['dom'], row, null)).toEqual({});
  });
  it('[PN-21] 사용 중지 · 삭제 신청의 before는 머리 칸만(신청 값의 칸은 싣지 않는다 — 바뀌는 칸이 없음)(TPG6F37-02)', () => {
    const row = { id: 'T-1', name: '고객번호', abbr: 'CUST_NO', description: '옛 설명', domain_id: 'D-1' };
    expect(beforeFields('term', 'retire', ['description', 'dom'], row, '번호V20')).toEqual({});
    expect(beforeFields('term', 'delete', ['description', 'dom'], row, '번호V20')).toEqual({});
  });
  it('[ARCH-13.4] 기관 항목 id — 종류별 접두어 · 자리 수(공통 W-C0001 · D-C001 · T-C00001 · C-S001과 같은 모양, 기관 = O)', () => {
    expect(['word', 'domain', 'term', 'entity-term', 'code'].map((k) => orgId(k as never, 7))).toEqual(['W-O0007', 'D-O007', 'T-O00007', 'E-O00007', 'C-O007']);
    expect(nextOrgIdSql('term')).toMatchObject({ table: 'terms', pattern: '^T-O[0-9]+$', prefixLen: 3 });
    expect(Object.keys(ORG_ID)).toHaveLength(5);
  });

  it('[ARCH-13.4] 신청 값 → 사전 칸 — 종류별로 아는 칸만, 형식이 틀리면 문제로', () => {
    expect(pickAfter('word', { eng: 'Customer', description: '설명', synonyms: ['손님'], forbidden: [], isFormat: false, dupReason: '동음이의', zzz: 1 })).toEqual({
      fields: { eng: 'Customer', description: '설명', synonyms: ['손님'], forbidden: [], isFormat: false, dupReason: '동음이의' }, problems: [],
    });
    expect(pickAfter('domain', { dataType: 'VARCHAR', length: 10, personal: true, encrypted: 'Y' }).problems).toEqual(['encrypted']);
    expect(pickAfter('code', { scope: 'system', targetSystem: 'ERP', values: [{ value: '1', meaning: '하나', sort: 2 }] })).toEqual({
      fields: { scope: 'system', targetSystem: 'ERP' }, values: [{ value: '1', meaning: '하나', sort: 2, parentValue: null, status: 'active' }], problems: [],
    });
    expect(pickAfter('code', { values: [{ value: 1 }] }).problems).toEqual(['values']);
    expect(pickAfter('term', null)).toEqual({ fields: {}, problems: [] });
  });

  const refs = { domainId: 'D-O001', wordIds: ['W-O0001', 'W-C0002'] };
  const add = (kind: 'word' | 'domain' | 'term' | 'entity-term' | 'code', after: Record<string, unknown> = {}) =>
    addValues(kind, after, { nameAbbr: { name: '고객번호', abbr: 'CUST_NO' }, missingWords: [] }, 'ID-1', refs);
  /** 쓰기 값은 최종 값(computeFinals와 같은 finalNameAbbr)에서 — 칸 목록만 신청 값 */
  const cs = (kind: 'word' | 'domain' | 'term' | 'entity-term' | 'code', it: { name: string; abbr: string; after: Record<string, unknown> | null }, op: 'change' | 'retire' | 'delete' = 'change') =>
    changeSet(kind, it.after, { nameAbbr: finalNameAbbr({ op, ...it }), missingWords: [] }, refs, op);

  it('[ARCH-13.4] add × 종류 5개 — 새 행(기관 출처 · V1 · 사용 · 초성) + 종류별 칸', () => {
    const common = { id: 'ID-1', src: 'org', editionVer: null, status: 'active', ver: 1, name: '고객번호', abbr: 'CUST_NO', chosung: 'ㄱㄱㅂㅎ' };
    expect(add('word', { isFormat: true })).toMatchObject({ ...common, isFormat: true });
    expect(add('domain', { dataType: 'NUMBER', length: 10 })).toMatchObject({ ...common, dataType: 'NUMBER', length: 10 });
    expect(add('term', { allowed: '0~9' })).toMatchObject({ ...common, domainId: 'D-O001', wordIds: ['W-O0001', 'W-C0002'], allowed: '0~9' });
    expect(add('entity-term')).toMatchObject({ ...common, wordIds: ['W-O0001', 'W-C0002'] });
    expect(add('entity-term')).not.toHaveProperty('domainId');
    expect(add('code', { codeType: '자체' })).toMatchObject({ ...common, domainId: 'D-O001', codeType: '자체' });
    expect(add('word')).not.toHaveProperty('wordIds');
  });

  it('[ARCH-13.4] change × 종류 5개 — 신청 값의 칸만 바꾼다(이름이 바뀌면 초성도) · ver는 서비스가 +1', () => {
    expect(cs('word', { name: '고객', abbr: 'CUST', after: { eng: 'Customer' } })).toEqual({ eng: 'Customer' });
    expect(cs('word', { name: '고객', abbr: 'CUST', after: { name: '손님', abbr: 'GUEST' } })).toEqual({ name: '손님', abbr: 'GUEST', chosung: 'ㅅㄴ' });
    expect(cs('domain', { name: 'd', abbr: '', after: { length: 20 } })).toEqual({ length: 20 });
    expect(cs('term', { name: 't', abbr: 'T', after: { dom: '번호V10', parts: ['고객'] } })).toEqual({ domainId: 'D-O001', wordIds: ['W-O0001', 'W-C0002'] });
    expect(cs('entity-term', { name: 'e', abbr: 'E', after: { parts: ['고객'] } })).toEqual({ wordIds: ['W-O0001', 'W-C0002'] });
    expect(cs('code', { name: 'c', abbr: 'C', after: { orgName: '기관', dom: '코드C2' } })).toEqual({ orgName: '기관', domainId: 'D-O001', ownType: null, ownLength: null });
  });

  it('[ARCH-13.4] retire · delete × 종류 5개 — 상태만 사용 중지(물리 삭제 없음 · 영구 삭제는 P3)', () => {
    for (const kind of ['word', 'domain', 'term', 'entity-term', 'code'] as const) {
      for (const op of ['retire', 'delete'] as const) expect(cs(kind, { name: 'x', abbr: 'X', after: null }, op)).toEqual({ status: 'retired' });
    }
  });

  it('[ARCH-13.4] 반영 전후 값(before · after) — 시각은 ISO 문자열 · 검색용 칸(chosung · search_extra) · 만든 때는 뺀다', () => {
    const at = new Date('2026-12-07T01:02:03.000Z');
    expect(snap({ id: 'W-O0001', name: '고객', ver: 2, chosung: 'ㄱㄱ', searchExtra: 'x', createdAt: at, updatedAt: at, synonyms: ['손님'] }))
      .toEqual({ id: 'W-O0001', name: '고객', ver: 2, updatedAt: '2026-12-07T01:02:03.000Z', synonyms: ['손님'] });
  });

  it('[ARCH-13.5] outbox 업무 키 — dict.applied:<문서 id>(202의 appr:<문서>:<rev>:notify와 겹치지 않음)', () => {
    expect(applyBizKey('REQ-2026-0001')).toBe('dict.applied:REQ-2026-0001');
  });
});

describe('[T-P2-203 수정 1] 재검사 보강', () => {
  it('[TP2203-01][ARCH-13.4] 같은 문서 안 두 항목의 반영 뒤 이름 · 약어가 같으면 뒤 항목을 막는다(신규 + 변경 · 변경 + 변경)', () => {
    const a = it0({ kind: 'word', op: 'add', name: '새이름', abbr: 'NEW' });
    const b = it0({ kind: 'word', op: 'change', name: '옛이름', abbr: 'OLD', itemId: 'W-O0001', itemVer: 1, after: { name: '새이름', abbr: 'NEW' } });
    const c = it0({ kind: 'word', op: 'change', name: '옛이름2', abbr: 'NEW', itemId: 'W-O0002', itemVer: 1, after: { name: '새 이름' } });
    const r = recheckApply([a, b, c], facts({ current: new Map([cur('word', 'W-O0001', 1), [factKey('word', 'W-O0002'), { id: 'W-O0002', kind: 'word', ver: 1, status: 'active', name: '옛이름2', abbr: 'NEW' }]]) }));
    expect(r.problems).toEqual([
      { key: b.key, message: `같은 신청의 ${a.key}와 반영 뒤 이름 · 약어가 같음` },
      { key: c.key, message: `같은 신청의 ${a.key}와 반영 뒤 이름 · 약어가 같음` },
    ]);
  });

  it('[TP2203-01][TP2203-03] 잠금 키 — 채번 종류 · 반영 뒤 최종 키(신규 · 이름 변경)를 정렬해 한 번씩', () => {
    const items = [
      it0({ kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', after: { dom: 'D' } }),
      it0({ kind: 'word', op: 'change', name: '옛', abbr: 'OLD', itemId: 'W-1', itemVer: 1, after: { name: '고객' } }),
      it0({ kind: 'word', op: 'change', name: '설명만', abbr: 'X', itemId: 'W-2', itemVer: 1, after: { eng: 'e' } }),
      it0({ kind: 'word', op: 'add', name: '고객', abbr: 'old' }),
    ];
    expect(applyLockKeys(items)).toEqual(['dict.final:term:abbr:CUST_NO', 'dict.final:term:name:고객번호', 'dict.final:word:abbr:OLD', 'dict.final:word:name:고객', 'dict.org_id:term', 'dict.org_id:word']); // 이름 키 · 약어 키 따로(TP2203b-03)
  });

  it('[TP2203-02] 같은 문서에서 참조를 새로 만드는 항목이 있으면 그 도메인 · 단어의 사용 중지 · 삭제를 막는다(반영 뒤 참조 기준)', () => {
    const t = it0({ kind: 'term', op: 'add', name: '고객일자', abbr: 'CUST_DT', after: { dom: '일자D', parts: ['고객'] } });
    const d = it0({ kind: 'domain', op: 'retire', name: '일자D', itemId: 'D-O001', itemVer: 1 });
    const w = it0({ kind: 'word', op: 'delete', name: '고객', itemId: 'W-O0001', itemVer: 1 });
    const r = recheckApply([t, d, w], facts({
      current: new Map([[factKey('domain', 'D-O001'), { id: 'D-O001', kind: 'domain', ver: 1, status: 'active', name: '일자D', abbr: '' }], [factKey('word', 'W-O0001'), { id: 'W-O0001', kind: 'word', ver: 1, status: 'active', name: '고객', abbr: 'CUST' }]]),
      words: new Map([['고객', 'W-O0001']]), domains: new Map([['일자D', 'D-O001']]),
    }));
    expect(r.problems).toEqual([
      { key: d.key, message: `같은 신청의 ${t.key}가 이 도메인을 참조 — 사용 중지 · 삭제할 수 없음` },
      { key: w.key, message: `같은 신청의 ${t.key}가 이 단어를 참조 — 사용 중지 · 삭제할 수 없음` },
    ]);
  });

  it('[TP2203-04] 코드 적용 범위 — 기존 값과 합친 최종 scope · targetSystem이 맞지 않으면 막는다', () => {
    const a = it0({ kind: 'code', op: 'add', name: '시스템코드', abbr: 'S_CD', after: { scope: 'system' } });
    const b = it0({ kind: 'code', op: 'change', name: '코드', abbr: 'C', itemId: 'C-O001', itemVer: 1, after: { targetSystem: null } });
    const c = it0({ kind: 'code', op: 'change', name: '코드2', abbr: 'C2', itemId: 'C-O002', itemVer: 1, after: { targetSystem: 'ERP' } });
    const row = (id: string, scope: 'common' | 'system', targetSystem: string | null) => [factKey('code', id), { id, kind: 'code' as const, ver: 1, status: 'active' as const, name: id, abbr: id, scope, targetSystem }] as const;
    const r = recheckApply([a, b, c], facts({ current: new Map([row('C-O001', 'system', 'ERP'), row('C-O002', 'common', null)]) }));
    expect(r.problems).toEqual([
      { key: a.key, message: '시스템 코드인데 대상 시스템이 없음' },
      { key: b.key, message: '시스템 코드인데 대상 시스템이 없음' },
      // T-P3-008 — 신청 검사와 같은 함수 · 같은 문구(@neodb/rules dictScopeProblems)
      { key: c.key, message: '기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요' },
    ]);
  });
});

describe('[T-P3-008] 적용 범위 다섯 종류 · 반영 칸 표 = @neodb/rules(finalDictScope · dictScopeProblems · DICT_AFTER_FIELDS)', () => {
  const wrow = (id: string, scope: 'common' | 'system', targetSystem: string | null) => [factKey('word', id), { id, kind: 'word' as const, ver: 1, status: 'active' as const, name: id, abbr: id, scope, targetSystem }] as const;

  it('[F-801 · D-073] 단어 · 용어 · 도메인 신규도 적용 범위 판정 — 시스템 전용인데 대상 없음 · 공통인데 대상 있음(F-414) 막음', () => {
    const a = it0({ kind: 'word', op: 'add', name: '시스템단어', abbr: 'SW', after: { scope: 'system' } });
    const b = it0({ kind: 'term', op: 'add', name: '공통용어', abbr: 'CT', after: { dom: '번호V10', targetSystem: 'ERP' } });
    const c = it0({ kind: 'domain', op: 'add', name: '시스템도메인', abbr: '', after: { dataType: 'VARCHAR', scope: 'system', targetSystem: 'ERP' } });
    const r = recheckApply([a, b, c], facts({ domains: new Map([['번호V10', 'D-1']]) }));
    expect(r.problems).toEqual([
      { key: a.key, message: '시스템 전용인데 대상 시스템이 없음' },
      { key: b.key, message: '기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요' },
    ]);
    expect(addValues('domain', c.after, computeFinals([c], facts()).get(c.key)!, 'D-9', { domainId: null, wordIds: [] })).toMatchObject({ scope: 'system', targetSystem: 'ERP' });
  });

  it('[F-952] common으로 바꾸며 대상 생략 = 대상 없음(finalDictScope — 신청 검사와 같은 최종값) · 쓰기도 둘 다', () => {
    const c = it0({ kind: 'word', op: 'change', name: 'W-1', abbr: 'W-1', itemId: 'W-1', itemVer: 1, after: { scope: 'common' } });
    const f = facts({ current: new Map([wrow('W-1', 'system', 'ERP')]) });
    const fin = computeFinals([c], f).get(c.key)!;
    expect(fin).toMatchObject({ scope: 'common', targetSystem: null });
    expect(recheckApply([c], f).problems).toEqual([]);
    expect(changeSet('word', c.after, fin, { domainId: null, wordIds: [] })).toEqual({ scope: 'common', targetSystem: null });
    // 대상만 명시적으로 비움 → 시스템 전용인데 대상 없음(TP3007-01)
    const d = it0({ kind: 'word', op: 'change', name: 'W-1', abbr: 'W-1', itemId: 'W-1', itemVer: 1, after: { targetSystem: null } });
    expect(recheckApply([d], f).problems).toEqual([{ key: d.key, message: '시스템 전용인데 대상 시스템이 없음' }]);
  });

  it('[F-402 · F-398] 반영 칸 = DICT_AFTER_FIELDS — 정수 상한(2147483647) 넘으면 형식 문제 · 도메인 groupId · classId 반영(빈 값 = null) · 모든 종류 scope', () => {
    expect(pickAfter('domain', { length: 2147483648, scale: 2147483647 }).problems).toEqual(['length']);
    expect(pickAfter('domain', { groupId: ' G-1 ', classId: '' }).fields).toEqual({ groupId: 'G-1', classId: null });
    expect(pickAfter('word', { scope: 'system', targetSystem: 'ERP' }).fields).toEqual({ scope: 'system', targetSystem: 'ERP' });
    expect(pickAfter('term', { groupId: 'G-1' }).fields).toEqual({});
  });
});

describe('[T-P2-203 수정 2] 최종 값 하나(computeFinals · lockPlan)', () => {
  it('[R1-01] 이름만 바꾸는 변경의 최종 키는 사전 원본 약어(요청 약어가 아님) — 잠금 키도 같은 값', () => {
    const c = it0({ kind: 'word', op: 'change', name: '옛', abbr: 'WRONG', itemId: 'W-1', itemVer: 1, after: { name: '새' } });
    const f = facts({ current: new Map([[factKey('word', 'W-1'), { id: 'W-1', kind: 'word', ver: 1, status: 'active', name: '옛', abbr: 'REAL' }]]) });
    const fin = computeFinals([c], f);
    expect(fin.get(c.key)!.nameAbbr).toEqual({ name: '새', abbr: 'REAL' });
    expect(lockPlan([c], fin)).toEqual({ keys: ['dict.final:word:abbr:REAL', 'dict.final:word:name:새'], rows: [{ kind: 'word', id: 'W-1', update: true }] });
  });

  it('[R1-02] 참조는 최종 참조 ID로 비교 — 동명 도메인 중 참조하지 않는 쪽의 사용 중지는 막지 않는다', () => {
    const t = it0({ kind: 'term', op: 'add', name: '동명용어', abbr: 'SN_T', after: { dom: '동명D' } });
    const d = it0({ kind: 'domain', op: 'retire', name: '동명D', itemId: 'D-2', itemVer: 1 });
    const f = facts({ current: new Map([[factKey('domain', 'D-2'), { id: 'D-2', kind: 'domain', ver: 1, status: 'active', name: '동명D', abbr: '' }]]), domains: new Map([['동명D', 'D-1']]) });
    expect(recheckApply([t, d], f).problems).toEqual([]);
    expect(lockPlan([t, d], computeFinals([t, d], f)).rows).toEqual([{ kind: 'domain', id: 'D-1', update: false }, { kind: 'domain', id: 'D-2', update: true }]);
  });

  it('[R1-03] 잠금 뒤 다시 계산한 참조 후보가 잡은 잠금 밖이면 lockPlanCovers가 거짓', () => {
    const t = it0({ kind: 'term', op: 'add', name: '후보용어', abbr: 'CAND_T', after: { dom: '후보D' } });
    const held = lockPlan([t], computeFinals([t], facts({ domains: new Map([['후보D', 'D-1']]) })));
    expect(lockPlanCovers(held, lockPlan([t], computeFinals([t], facts({ domains: new Map([['후보D', 'D-1']]) }))))).toBe(true);
    expect(lockPlanCovers(held, lockPlan([t], computeFinals([t], facts({ domains: new Map([['후보D', 'D-2']]) }))))).toBe(false);
  });

  it('[R1-04] 코드 대상 시스템 공백은 최종 값에서 null로 한 번 정규화 — 공통 코드 공백 입력은 통과', () => {
    const c = it0({ kind: 'code', op: 'add', name: '공백코드', abbr: 'BLANK_CD', after: { scope: 'common', targetSystem: '  ' } });
    expect(computeFinals([c], facts()).get(c.key)).toMatchObject({ scope: 'common', targetSystem: null });
    expect(recheckApply([c], facts()).problems).toEqual([]);
  });
});

describe('[T-P2-203 수정 3] 쓰기 · 신규 중복 재검사 · scope도 최종 값 하나만 쓴다(R2-01)', () => {
  const refs0 = { domainId: null, wordIds: [] };
  const word1 = (name: string, abbr: string) => [factKey('word', 'W-1'), { id: 'W-1', kind: 'word' as const, ver: 1, status: 'active' as const, name, abbr }] as const;

  it('[R2-01] 신규 이름 · 약어의 앞뒤 공백(전각 공백 포함)은 최종 값에서 다듬고, 쓰기 값 = 최종 값(전각 글자는 그대로 · 비교만 NFKC)', () => {
    const a = it0({ kind: 'word', op: 'add', name: '　 고객ＡＢ ', abbr: ' CUST_AB　' });
    const fin = computeFinals([a], facts()).get(a.key)!;
    expect(fin.nameAbbr).toEqual({ name: '고객ＡＢ', abbr: 'CUST_AB' });
    expect(addValues('word', a.after, fin, 'W-O0001', refs0)).toMatchObject({ name: '고객ＡＢ', abbr: 'CUST_AB', chosung: 'ㄱㄱＡＢ' });
    expect(lockPlan([a], computeFinals([a], facts())).keys).toEqual(expect.arrayContaining(['dict.final:word:name:고객AB', 'dict.final:word:abbr:CUST_AB']));
  });

  it('[R2-01] 신규 중복 재검사는 최종 값의 이름 · 약어로 판정한다(요청 이름 · 약어를 다시 읽지 않는다)', () => {
    const a = it0({ kind: 'word', op: 'add', name: '요청이름', abbr: 'REQ' });
    const finals = new Map<string, ItemFinal>([[a.key, { nameAbbr: { name: '최종이름', abbr: 'FIN' }, missingWords: [] }]]);
    expect(recheckApply([a], facts({ liveDup: new Map([[dupKey('word', '최종이름', 'FIN'), 'W-C0001']]) }), finals).problems.map((p) => p.message)).toEqual([expect.stringContaining('(W-C0001)')]);
    expect(recheckApply([a], facts({ liveDup: new Map([[dupKey('word', '요청이름', 'REQ'), 'W-C0002']]) }), finals).problems).toEqual([]);
    const b = it0({ kind: 'word', op: 'add', name: ' Ｒ２고객　', abbr: 'ｒ２＿ｃｕｓｔ' });
    expect(recheckApply([b], facts({ liveDup: new Map([[dupKey('word', 'R2고객', 'R2_CUST'), 'W-C0003']]) })).problems.map((p) => p.message)).toEqual([expect.stringContaining('(W-C0003)')]);
  });

  it('[R2-01] 코드 scope 공백 · 빈 문자열 · null은 기본값(신규 common · 변경은 사전 원본), 앞뒤 공백은 다듬는다 — 재검사 통과 · 쓰기 값도 같은 값', () => {
    const a = it0({ kind: 'code', op: 'add', name: '공백범위', abbr: 'BS', after: { scope: '  ' } });
    const b = it0({ kind: 'code', op: 'add', name: '시스템범위', abbr: 'SS', after: { scope: ' system ', targetSystem: ' ERP ' } });
    const n = it0({ kind: 'code', op: 'add', name: '널범위', abbr: 'NS', after: { scope: null } });
    const c = it0({ kind: 'code', op: 'change', name: '기존', abbr: 'EX', itemId: 'C-1', itemVer: 1, after: { scope: '' } });
    const f = facts({ current: new Map([[factKey('code', 'C-1'), { id: 'C-1', kind: 'code', ver: 1, status: 'active', name: '기존', abbr: 'EX', scope: 'system', targetSystem: 'ERP' }]]) });
    const fin = computeFinals([a, b, n, c], f);
    expect(fin.get(a.key)).toMatchObject({ scope: 'common', targetSystem: null });
    expect(fin.get(b.key)).toMatchObject({ scope: 'system', targetSystem: 'ERP' });
    expect(fin.get(n.key)).toMatchObject({ scope: 'common', targetSystem: null });
    expect(fin.get(c.key)).toMatchObject({ scope: 'system', targetSystem: 'ERP' });
    expect(recheckApply([a, b, n, c], f, fin).problems).toEqual([]);
    expect(addValues('code', a.after, fin.get(a.key)!, 'C-O001', refs0)).toMatchObject({ scope: 'common', targetSystem: null });
    expect(addValues('code', b.after, fin.get(b.key)!, 'C-O002', refs0)).toMatchObject({ scope: 'system', targetSystem: 'ERP' });
    expect(changeSet('code', c.after, fin.get(c.key)!, refs0)).toEqual({ scope: 'system', targetSystem: 'ERP' }); // 범위 칸이 있으면 범위 · 대상 둘 다 최종 값으로(T-P3-008)
    // 정규화로도 맞출 수 없는 값은 형식 오류(recheck_fail — 500 아님)
    const bad = it0({ kind: 'code', op: 'add', name: '틀린범위', abbr: 'BAD', after: { scope: 'global' } });
    // T-P3-008 — 적용 범위 판정(dictScopeProblems)도 모르는 값을 막는다(신청 검사와 같은 문구). 목록 전체를 정확히(TP3008-06 · D-091 — 단언 약화 금지)
    expect(recheckApply([bad], facts()).problems).toEqual([
      { key: bad.key, message: '적용 범위는 기관 공통(common) · 시스템 전용(system) 중 하나' },
      { key: bad.key, message: '신청 값 형식이 맞지 않음: scope' },
    ]);
  });

  it('[R2-01] 부분 변경 — 갱신 칸 목록은 요청에 있는 칸만, 그 칸의 값은 최종 값(이름만 바꾸면 약어 칸은 쓰지 않는다)', () => {
    const f = facts({ current: new Map([word1('옛', 'REAL')]) });
    const c = it0({ kind: 'word', op: 'change', name: '옛', abbr: 'WRONG', itemId: 'W-1', itemVer: 1, after: { name: ' 새　' } });
    const fin = computeFinals([c], f).get(c.key)!;
    expect(fin.nameAbbr).toEqual({ name: '새', abbr: 'REAL' });
    expect(changeSet('word', c.after, fin, refs0)).toEqual({ name: '새', chosung: 'ㅅ' });
    const d = it0({ kind: 'word', op: 'change', name: '옛', abbr: 'WRONG', itemId: 'W-1', itemVer: 1, after: { abbr: ' NEW ' } });
    const finD = computeFinals([d], f).get(d.key)!;
    expect(finD.nameAbbr).toEqual({ name: '옛', abbr: 'NEW' });
    expect(changeSet('word', d.after, finD, refs0)).toEqual({ abbr: 'NEW' });
  });
});
