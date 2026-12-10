import { describe, expect, it } from 'vitest';
import { impactRows, type ImpactFacts, type ImpactItem } from '../../src/approvals/doc-impact.js';
import { AFTER_WARN_KEY, publicAfter, submitClash, warnAtSubmitOf } from '../../src/approvals/approvals.service.js';
import { isOpenClash, warnsOf } from '../../src/approvals/item-check.port.js';

/*
 * T-P2-G6F11 2번 — 사전 문서 ‘영향’ 자료(목업 approvals.html 480 ~ 497줄 impactOf) 계산. 응답 노출(ApprovalDetail.impact)은 계약 작업 G6F15 뒤.
 * 추적: BH-approvals-053 · 058 · 087 · 088 · BH-dictionary-197 · 198.
 */
const it0 = (o: Partial<ImpactItem> & Pick<ImpactItem, 'key' | 'kind' | 'op' | 'name'>): ImpactItem => ({ itemId: null, abbr: '', before: null, after: null, status: 'pending', ...o });
const facts = (o: Partial<ImpactFacts> = {}): ImpactFacts => ({ use: new Map(), deps: new Map(), ...o });

describe('[BH-approvals-087] 영향 — 항목별 사용처 수 · 기대는 항목', () => {
  it('[T-P3-112][F-1016] 항목 수에 비례해 읽는다 — 항목마다 다른 항목 전부를 훑지 않는다(10만 항목 신청이 끝나지 않던 것)', () => {
    const N = 1000;
    let reads = 0;
    const items = Array.from({ length: N }, (_, i) => {
      const x = it0({ key: `w${i}`, kind: 'word', op: 'add', name: `단어${i}` });
      return Object.defineProperty(x, 'op', { get: () => { reads += 1; return 'add' as const; } });
    });
    expect(impactRows(items, facts())).toHaveLength(N);
    expect(reads).toBeLessThan(N * 20);
  });

  it('[T-P3-112] 이 신청의 기대는 항목 — parts로 고른 것 · 이름에 든 것이 섞여도 문서 순서 · 한 번씩, 자기 자신은 뺀다', () => {
    const rows = impactRows([
      it0({ key: 'w', kind: 'word', op: 'add', name: '고객' }),
      it0({ key: 't1', kind: 'term', op: 'add', name: '고객등급' }),
      it0({ key: 't2', kind: 'term', op: 'add', name: '우수회원', after: { parts: ['고객', '고객'] } }),
      it0({ key: 't3', kind: 'entity-term', op: 'add', name: '고객기본' }),
      it0({ key: 't4', kind: 'term', op: 'add', name: '고객무관', after: { parts: ['무관'] } }),
      it0({ key: 'd', kind: 'domain', op: 'add', name: '번호V30', after: { dom: '번호V30' } }),
    ], facts());
    expect(rows[0]!.deps).toEqual(['고객등급 (이 신청)', '우수회원 (이 신청)', '고객기본 (이 신청)']);
    expect(rows[5]!.deps).toEqual([]);
  });

  it('[BH-approvals-087] 새 단어 + 그 단어로 된 새 용어 — 단어 행: 신규 · 사용 0곳 · ‘{용어} (이 신청)’ 1건, 용어 행: 신규 · 기대는 항목 없음', () => {
    const rows = impactRows([
      it0({ key: 'w', kind: 'word', op: 'add', name: '영향' }),
      it0({ key: 't', kind: 'term', op: 'add', name: '영향코드', after: { parts: ['영향', '코드'], dom: '코드C2' } }),
    ], facts());
    expect(rows).toEqual([
      { key: 'w', isNew: true, use: 0, deps: ['영향코드 (이 신청)'], warn: [] },
      { key: 't', isNew: true, use: 0, deps: [], warn: [] },
    ]);
  });

  it('[BH-approvals-087] 기존 단어 — 사전에서 이 단어를 쓰는 용어 이름 + 이 신청의 용어, 반려된 항목은 ‘이 신청’에서 뺀다 · parts가 없으면 이름에 든 단어로', () => {
    const rows = impactRows([
      it0({ key: 'c', kind: 'word', op: 'change', name: '고객', itemId: 'W-1', before: { name: '고객', abbr: 'CUST' }, after: { eng: 'Customer' } }),
      it0({ key: 't1', kind: 'term', op: 'add', name: '고객등급' }),
      it0({ key: 't2', kind: 'entity-term', op: 'add', name: '고객기본', status: 'rejected' }),
      it0({ key: 't3', kind: 'term', op: 'change', name: '고객번호', itemId: 'T-1' }),
    ], facts({ use: new Map([['c', { n: 3, work: 3, review: 0, conf: 0 }]]), deps: new Map([['c', ['고객번호', '고객이름']]]) }));
    expect(rows[0]).toEqual({ key: 'c', isNew: false, use: 3, deps: ['고객번호', '고객이름', '고객등급 (이 신청)'], warn: ['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요'] }); // 영문명도 다시 판정 칸(목업 492줄)
  });

  it('[BH-approvals-058] 도메인 — 이 도메인을 쓰는 용어 + 이 신청에서 그 도메인을 고른 항목', () => {
    const rows = impactRows([
      it0({ key: 'd', kind: 'domain', op: 'add', name: '번호V30' }),
      it0({ key: 't', kind: 'term', op: 'add', name: '주문번호', after: { dom: '번호V30' } }),
    ], facts());
    expect(rows[0]!.deps).toEqual(['주문번호 (이 신청)']);
    // [TPG6F11-07] 같은 신청에서 그 도메인을 고른 항목은 종류와 상관없이(엔터티 용어 포함 — 목업 approvals.html 489줄) · 사전 쪽 이름 뒤에
    const more = impactRows([
      it0({ key: 'd', kind: 'domain', op: 'change', name: '번호V20', itemId: 'D-1' }),
      it0({ key: 'e', kind: 'entity-term', op: 'add', name: '주문기본', after: { dom: '번호V20' } }),
      it0({ key: 't', kind: 'term', op: 'add', name: '주문번호', after: { dom: '번호V20' } }),
      it0({ key: 'r', kind: 'term', op: 'add', name: '반려용어', after: { dom: '번호V20' }, status: 'rejected' }),
    ], facts({ deps: new Map([['d', ['고객번호']]]) }));
    expect(more[0]!.deps).toEqual(['고객번호', '주문기본 (이 신청)', '주문번호 (이 신청)']);
  });
});

describe('[BH-approvals-088] 영향 — 주의 문구(목업 490 ~ 494줄)', () => {
  it('[BH-approvals-088] 이름 · 약어 · 규격이 바뀌고 쓰는 곳(사용처 또는 기대는 항목)이 있으면 ‘이름·약어·규격이 바뀜 — 사용처 다시 판정 필요’, 쓰는 곳이 없으면 없음', () => {
    const chg = it0({ key: 'c', kind: 'word', op: 'change', name: '고객', itemId: 'W-1', before: { name: '고객', abbr: 'CUST' }, after: { abbr: 'CSTM' } });
    expect(impactRows([chg], facts({ deps: new Map([['c', ['고객번호']]]) }))[0]!.warn).toEqual(['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요']);
    expect(impactRows([chg], facts({ use: new Map([['c', { n: 1, work: 1, review: 0, conf: 0 }]]) }))[0]!.warn).toEqual(['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요']);
    expect(impactRows([chg], facts())[0]!.warn).toEqual([]);
    // 값이 그대로인 칸(before와 같음) · 설명만 바꾼 변경은 주의가 아니다
    const same = it0({ key: 'c', kind: 'word', op: 'change', name: '고객', itemId: 'W-1', before: { name: '고객', abbr: 'CUST' }, after: { abbr: 'CUST', description: '설명만' } });
    expect(impactRows([same], facts({ deps: new Map([['c', ['고객번호']]]) }))[0]!.warn).toEqual([]);
    const dom = it0({ key: 'd', kind: 'domain', op: 'change', name: '번호V20', itemId: 'D-1', before: { name: '번호V20' }, after: { length: 30 } });
    expect(impactRows([dom], facts({ deps: new Map([['d', ['고객번호']]]) }))[0]!.warn).toEqual(['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요']);
  });

  it('[BH-approvals-088] 허용 값 변경 · 쓰는 용어 삭제(FB-4) · 쓰는 곳이 남은 사용 중지', () => {
    const allowed = it0({ key: 'd', kind: 'domain', op: 'change', name: '등급C1', itemId: 'D-2', before: { name: '등급C1' }, after: { allowed: 'A,B' } });
    expect(impactRows([allowed], facts())[0]!.warn).toEqual(['허용 값이 바뀜 — 기존 데이터 위반 가능. 반영 전 운영 데이터 점검 필요']);
    const del = it0({ key: 'x', kind: 'term', op: 'delete', name: '고객번호', itemId: 'T-1' });
    expect(impactRows([del], facts({ use: new Map([['x', { n: 4, work: 2, review: 1, conf: 1 }]]) }))[0]!.warn)
      .toEqual(['삭제되면 작업본 2곳 · 결재 중 1건 · 확정본 1버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)']);
    const retire = it0({ key: 'r', kind: 'word', op: 'retire', name: '고객', itemId: 'W-1' });
    expect(impactRows([retire], facts({ deps: new Map([['r', ['고객번호']]]) }))[0]!.warn).toEqual(['사용 중지 대상인데 아직 쓰는 곳이 있음']);
    expect(impactRows([{ ...retire, op: 'delete' }], facts({ deps: new Map([['r', ['고객번호']]]) }))[0]!.warn).toEqual(['삭제 대상인데 아직 쓰는 곳이 있음']);
    expect(impactRows([retire], facts())[0]!.warn).toEqual([]);
    // [TPG6F11-07] 지금 사용처(n)가 0이어도 이전 확정본 · 결재 중 사본에 남아 있으면 삭제 주의를 낸다
    expect(impactRows([del], facts({ use: new Map([['x', { n: 0, work: 0, review: 1, conf: 2 }]]) }))[0])
      .toEqual({ key: 'x', isNew: false, use: 0, deps: [], warn: ['삭제되면 작업본 0곳 · 결재 중 1건 · 확정본 2버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)'] });
  });
});

describe('[BH-dictionary-197][BH-dictionary-198] 신청 도우미', () => {
  it('[BH-dictionary-197] 신청 시점 경고 — 경고만 모으고(막음 제외), 문서 항목에서 [{ key, name, problems }]로 되읽는다 · 응답 after에서는 뺀다', () => {
    const w = warnsOf([
      { key: 'a', problems: [{ f: 'fmt', msg: '형식단어 경고', lvl: 'warn' }, { f: 'name', msg: '막음', lvl: 'block' }] },
      { key: 'b', problems: [] },
    ]);
    expect([...w]).toEqual([['a', ['형식단어 경고']]]);
    const items = [
      { key: 'a', name: '시험형말', after: { isFormat: true, [AFTER_WARN_KEY]: ['형식단어 경고'] } },
      { key: 'b', name: '시험올말', after: { eng: 'x' } },
      { key: 'c', name: '빈값', after: null },
      { key: 'd', name: '깨진값', after: { [AFTER_WARN_KEY]: 'x' } },
    ];
    expect(warnAtSubmitOf(items)).toEqual([{ key: 'a', name: '시험형말', problems: ['형식단어 경고'] }]);
    expect(publicAfter(items[0]!.after)).toEqual({ isFormat: true });
    expect(publicAfter(items[1]!.after)).toBe(items[1]!.after);
    expect(publicAfter(null)).toBeNull();
  });

  it('[BH-dictionary-198] 다른 신청과 겹침 판별 · 오류 — 볼 수 있는 문서(번호) · 볼 수 없는 문서(번호 없음) 둘 다 충돌, 다른 막음 · 경고는 아니다', () => {
    expect(isOpenClash({ f: 'name', msg: 'REQ-2026-0001에서 같은 이름을 신청 중', lvl: 'block' })).toBe(true);
    expect(isOpenClash({ f: 'name', msg: '같은 이름으로 다른 신청이 진행 중입니다', lvl: 'block' })).toBe(true);
    expect(isOpenClash({ f: 'name', msg: '같은 이름이 사전에 있음(W-1)', lvl: 'block' })).toBe(false);
    expect(isOpenClash({ f: 'name', msg: 'REQ-2026-0001에서 같은 이름을 신청 중', lvl: 'warn' })).toBe(false);
    const e = submitClash(['시험충말', '둘째'], ['w1', 'w2']);
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toEqual({ code: 'CONFLICT_DUPLICATE', message: '다른 신청이 먼저 들어왔습니다 — 시험충말, 둘째. 그 항목을 바구니에서 빼고 다시 신청하세요', field: 'items', detail: { items: ['w1', 'w2'] } });
  });
});
