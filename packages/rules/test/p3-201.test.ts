import { describe, expect, it } from 'vitest';
import { CAND_STATES, type Actor } from '@neodb/domain';
import {
  candConvertNotices, candDecideNotices, candLinkable, candLinksAllowed, candNewPlaces, candPlaceView, candRegisterNotices, candRequesters, candState, candTransition, dictLifeOf, dictPublishedNotices, dictRefBlock, dictRefText, dictRelated,
  finishNotices, judgeDictOf, purgeBlock, publishSummary, publishTargetHash, rediagTargets, similarStandard, type DictRelatedInput, type RulesCtx,
} from '../src/index.js';

/** T-P3-201 — 후보 상태 · 공표 요약 · 생애 · 영구 삭제 조건 · 연관 재진단(순수). 기준 = 목업 app.js candState · dictionary.html related/purge/b-pub */
const actor = (o: Partial<Actor> = {}): Actor => ({ id: 'kim', name: '김모델', roles: ['modeler'], systems: ['ERP'], status: 'active', kind: 'in', ...o }) as Actor;
const da = actor({ id: 'lee', name: '이데이터', roles: ['da'] });
const ctx: RulesCtx = { today: '2026-12-11', org: { finalDict: true, finalModel: {} }, users: [actor(), da, actor({ id: 'off', roles: ['da'], status: 'stopped' })], systemOfArea: () => null };

describe('후보 상태', () => {
  const doc = (step: string, status: 'pending' | 'rejected' | 'applied' | null = 'pending') => ({ closed: null, doc: { step, itemStatus: status } });
  it('[MD-43] 연결된 결재 문서를 따른다 — 결재 중 = 신청 전환, 반영 = 등록 완료, 반려 · 회수 · 항목 반려 = 다시 대기', () => {
    expect(candState({ closed: null, doc: null })).toBe('open');
    for (const s of ['da', 'biz', 'final']) expect(candState(doc(s))).toBe('converting');
    expect(candState(doc('done', 'applied'))).toBe('done');
    for (const x of [doc('rejected'), doc('withdrawn'), doc('da', 'rejected'), doc('done', 'rejected'), doc('da', null)]) expect(candState(x)).toBe('open');
    expect(candState({ closed: 'rejected', doc: { step: 'da', itemStatus: 'pending' } })).toBe('rejected');
    expect(candState({ closed: 'guided', doc: null })).toBe('guided');
  });

  it('[MD-43] 전이 — 처리는 대기에서만, 다시 열기는 DA가 닫은 것만', () => {
    const table = Object.fromEntries(CAND_STATES.map((s) => [s, (['convert', 'link', 'reject', 'guide', 'reopen'] as const).map((a) => candTransition(s, a))]));
    expect(table).toEqual({
      open: ['converting', 'converting', 'rejected', 'guided', null],
      converting: [null, null, null, null, null],
      done: [null, null, null, null, null],
      rejected: [null, null, null, null, 'open'],
      guided: [null, null, null, null, 'open'],
    });
  });

  it('[MD-42] 다시 등록 — 새 발생 위치가 생기면 닫힌 후보는 대기로, 등록 완료는 사전에서 사라졌을 때만 다시 대기', () => {
    expect(candTransition('rejected', 'register', { newPlaces: 1 })).toBe('open');
    expect(candTransition('rejected', 'register', { newPlaces: 0 })).toBe('rejected');
    expect(candTransition('converting', 'register', { newPlaces: 2 })).toBe('converting');
    expect(candTransition('done', 'register', { newPlaces: 1, live: true })).toBe('done');
    expect(candTransition('done', 'register', { newPlaces: 1, live: false })).toBe('open');
  });

  it('[MD-42] 발생 위치는 (영역, 엔터티, 속성)으로 합치고 요청자는 겹치지 않게', () => {
    const p = (entId: string, attrId: string | null, by = 'kim') => ({ areaId: 'A', entId, attrId, by });
    expect(candNewPlaces([p('e1', 'a1')], [p('e1', 'a1', 'park'), p('e1', null), p('e1', null), p('e2', 'a1')])).toEqual([p('e1', null), p('e2', 'a1')]);
    expect(candRequesters('kim', [p('e1', 'a1', 'park'), p('e1', 'a2', 'kim')])).toEqual(['kim', 'park']);
  });

  it('[MD-43] 신청에 연결할 수 있는 것 — 결재 중 문서의 같은 종류 · 같은 이름 추가 항목', () => {
    const c = { kind: 'word' as const, name: '수령자' };
    const it0 = { kind: 'word' as const, op: 'add' as const, name: ' 수령자', status: 'pending' as const };
    expect(candLinkable(c, 'da', it0)).toBe(true);
    for (const bad of [{ ...it0, kind: 'term' as const }, { ...it0, op: 'change' as const }, { ...it0, name: '수신자' }, { ...it0, status: 'rejected' as const }]) expect(candLinkable(c, 'da', bad)).toBe(false);
    for (const step of ['done', 'rejected', 'withdrawn']) expect(candLinkable(c, step, it0)).toBe(false);
    expect(candLinkable({ kind: 'term', name: '고객' }, 'da', { ...it0, kind: 'entity-term', name: '고객' })).toBe(true);
  });

  it('[MD-43] 유사 표준어 — 이음동의어 · 금칙어 > 같은 약어 > 한 글자 차이(첫 글자 같음), 공통 먼저', () => {
    const e = (id: string, name: string, abbr: string, o: object = {}) => ({ id, kind: 'word' as const, src: 'org' as const, status: 'active' as const, name, abbr, synonyms: [], forbidden: [], ...o });
    const D = [e('2', '수신자', 'RCVR', { src: 'common' }), e('1', '수취자', 'RCV'), e('3', '인수인', 'TKR', { synonyms: ['수령자'] }), e('4', '받는이', 'RCPNT')];
    const c = { kind: 'word' as const, name: '수령자', abbr: 'RCPNT' };
    expect(similarStandard(c, D)?.id).toBe('3');
    expect(similarStandard(c, D.filter((x) => x.id !== '3'))?.id).toBe('4');
    expect(similarStandard({ ...c, abbr: '' }, D.slice(0, 2))?.id).toBe('2');
    expect(similarStandard({ kind: 'word', name: '검수', abbr: '' }, [e('9', '검사', 'INSP')])?.id).toBe('9');
    expect(similarStandard({ kind: 'term', name: '수령자', abbr: '' }, D)).toBeNull();
    expect(similarStandard(c, [e('5', '수령인', 'X', { status: 'retired' })])).toBeNull();
    // 용어는 한 글자 차이로 보지 않는다
    expect(similarStandard({ kind: 'term', name: '변경사유내용', abbr: '' }, [e('7', '변경사유내역', 'Y', { kind: 'term' })])).toBeNull();
  });

  it('[MD-43] 신청에 후보를 잇는 것(candLinks)은 cand.decide — 모델러 · 멈춘 DA · 임시 비밀번호 DA는 안 되고, 연결이 없으면 묻지 않는다', () => {
    const one = [{ candId: 'C', itemKey: 'i1' }];
    expect(candLinksAllowed(ctx, da, one)).toBe(true);
    for (const u of [actor(), { ...da, status: 'stopped' as const }, { ...da, pwTemp: true }, undefined]) expect(candLinksAllowed(ctx, u, one), JSON.stringify(u)).toBe(false);
    for (const none of [undefined, []]) expect(candLinksAllowed(ctx, actor(), none)).toBe(true);
  });

  it('발생 위치 — 볼 수 없는 시스템은 영역 · 시스템을 싣지 않는다', () => {
    const p = { areaId: 'A', areaName: '요구사항', systemCode: 'HR', systemName: '인사시스템', ver: 3, entId: 'e1', entName: '교재배부', attrId: 'a1', attrName: '수령자명' };
    expect(candPlaceView(ctx, actor(), p)).toEqual({ areaId: 'A', areaName: '요구사항', systemName: '인사시스템', ver: 3, entId: 'e1', entName: '교재배부', attrId: 'a1', attrName: '수령자명' });
    const hidden = { areaId: null, areaName: null, systemName: null, ver: null, entId: null, entName: '교재배부', attrId: null, attrName: '수령자명' };
    expect(candPlaceView(ctx, actor({ kind: 'out' }), p)).toEqual(hidden);
    expect(candPlaceView(ctx, actor(), { ...p, areaId: null, systemCode: null, systemName: null })).toEqual(hidden);
    // 덧붙은 칸(내부 id · 후보 id)은 보든 못 보든 내보내지 않는다(R1-01)
    const extra = { ...p, id: 7, candId: 'C', by: 'kim' };
    expect(candPlaceView(ctx, actor(), extra)).toEqual(candPlaceView(ctx, actor(), p));
    expect(candPlaceView(ctx, actor({ kind: 'out' }), extra)).toEqual(hidden);
  });

  it('[MD-43] 알림 — 등록은 살아 있는 DA(등록한 사람 제외), 처리는 요청자', () => {
    const c = { id: 'C', kind: 'word' as const, name: '수령자' };
    const reg = candRegisterNotices(ctx, c, { by: actor(), places: 1, place: null });
    expect(finishNotices(ctx, reg, 'cand:C:1', new Map()).map((r) => [r.userId, r.kind, r.eventKey])).toEqual([['lee', 'cand', 'cand:C:1#cand']]);
    expect(candRegisterNotices(ctx, c, { by: da, places: 1, place: null })).toEqual([]);
    expect(candDecideNotices(c, 'rejected', da, ['kim'])[0]).toMatchObject({ to: ['kim'], kind: 'cand', title: '후보 ‘수령자’ — 반려' });
    // 신청 전환 — 요청자마다 자기 위치 수, 신청한 사람은 빼고
    expect(candConvertNotices(c, 'REQ-1', 'lee', 'kim', [{ by: 'park' }, { by: 'park' }, { by: 'lee' }]).map((n) => [n.to, n.body])).toEqual([[['kim'], 'REQ-1 · 내가 등록한 후보 1건'], [['park'], 'REQ-1 · 내가 등록한 후보 2건']]);
    expect(dictPublishedNotices(ctx, 13, '정기', 'lee')[0]).toMatchObject({ to: ['kim'], kind: 'sys', target: { t: 'org' } });
  });
});

describe('판정 입력 — 후보 대기열 단어', () => {
  it('[MD-42] rows.cands가 있으면 dict.cands로, 없으면 빈 목록(옛 호출 그대로)', () => {
    const rows = { words: [], terms: [], entityTerms: [], deleted: [], open: [], docs: [] };
    expect(judgeDictOf(rows).dict.cands).toEqual([]);
    expect(judgeDictOf({ ...rows, cands: ['수령자'] }).dict.cands).toEqual(['수령자']);
  });
});

describe('공표 요약', () => {
  const row = (docId: string, itemKey: string, itemId: string | null, act: 'add' | 'change' | 'retire' | 'delete') => ({ docId, itemKey, kind: 'word' as const, itemId, name: `n${itemKey}`, act });
  it('항목마다 한 번 — 마지막이 사용 중지 · 삭제면 사용 중지, 그 사이 추가가 있으면 추가, 아니면 변경', () => {
    // 최근 순
    const rows = [row('D3', 'a', 'W1', 'change'), row('D2', 'a', 'W2', 'retire'), row('D2', 'b', 'W3', 'delete'), row('D1', 'a', 'W1', 'add'), row('D1', 'b', 'W2', 'add'), row('D1', 'c', 'W4', 'change')];
    expect(publishSummary(rows)).toEqual({ changes: 6, items: 4, adds: 1, chgs: 1, rets: 2 });
    expect(publishSummary([])).toEqual({ changes: 0, items: 0, adds: 0, chgs: 0, rets: 0 });
  });
  it('대상 해시 — 순서와 상관없이 같고 하나만 달라도 다르다', () => {
    const a = row('D1', 'a', 'W1', 'add'), b = row('D1', 'b', 'W2', 'add');
    expect(publishTargetHash([a, b])).toBe(publishTargetHash([b, a]));
    expect(publishTargetHash([a, b])).not.toBe(publishTargetHash([a]));
    expect(publishTargetHash([{ ...a, docId: 'D', itemKey: '1"2' }])).not.toBe(publishTargetHash([{ ...a, docId: 'D"1', itemKey: '2' }]));
    expect(publishTargetHash([])).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('생애 · 영구 삭제 조건', () => {
  const none = { models: 0, terms: 0, domains: 0, codes: 0, archived: 0 };
  it('[MD-12][MD-24] 미사용은 삭제 보관이 아니다 — 삭제 보관 = 폐기 행 + 반영된 삭제 항목(011 연결 끊김과 같은 원천)', () => {
    expect([dictLifeOf('active', true), dictLifeOf('retired', false), dictLifeOf('retired', true)]).toEqual(['active', 'retired', 'archived']);
  });
  it('[MD-24] 참조가 남으면 막는다 — 글은 목업 순서(모델 · 용어 · 도메인 · 코드)', () => {
    expect(dictRefText({ ...none, models: 2, terms: 3, codes: 1 })).toBe('모델 2곳 · 용어 3개 · 코드 1개');
    expect(dictRefText({ ...none, archived: 1 })).toBe('삭제 보관 항목 1개');
    const p = (o: object = {}) => purgeBlock({ kind: 'word', life: 'archived', pending: false, refs: none, ...o });
    expect(p()).toBeNull();
    expect(p({ life: 'retired' })).toBe('not_archived');
    expect(p({ pending: true })).toBe('pending');
    for (const k of ['word', 'domain', 'code']) expect(p({ kind: k, refs: { ...none, models: 1 } })).toBe('referenced');
    expect(p({ refs: { ...none, archived: 1 } })).toBe('referenced');
    // 용어는 막지 않는다(FB-4)
    for (const k of ['term', 'entity-term']) expect(p({ kind: k, refs: { ...none, models: 9 } })).toBeNull();
  });
  it('[MD-24] 삭제 신청 조건 — 단어 · 도메인은 사전 참조, 코드는 모델 사용처, 용어는 막지 않음', () => {
    expect(dictRefBlock('word', { ...none, models: 5 })).toBe(false);
    expect(dictRefBlock('word', { ...none, terms: 1 })).toBe(true);
    expect(dictRefBlock('domain', { ...none, codes: 1 })).toBe(true);
    expect(dictRefBlock('code', { ...none, models: 1 })).toBe(true);
    expect(dictRefBlock('code', { ...none, terms: 1 })).toBe(false);
    expect(dictRefBlock('term', { ...none, models: 1 })).toBe(false);
  });
});

describe('연관 · 재진단', () => {
  const it0 = (id: string, kind: 'word' | 'term' | 'domain', name: string, abbr = '', life: 'active' | 'retired' | 'archived' = 'active') => ({ id, kind, name, abbr, life });
  const whys = (i: DictRelatedInput) => dictRelated(i).items.map((r) => [r.relation, r.name, r.why]);
  it('[MD-35] 단어 → 쓰는 용어: 단어가 사용 중지 · 삭제 보관이거나 약어가 용어 약어에 없으면 재검토(재검토 먼저)', () => {
    const terms = [it0('T1', 'term', '고객번호', 'CUST_NO'), it0('T2', 'term', '고객명', 'CLNT_NM')];
    expect(whys({ item: it0('W1', 'word', '고객', 'CUST'), terms })).toEqual([['이 단어를 쓰는 용어', '고객명', '약어 CUST가 용어 약어에 없음'], ['이 단어를 쓰는 용어', '고객번호', null]]);
    expect(whys({ item: it0('W1', 'word', '고객', 'CUST', 'retired'), terms }).map((x) => x[2])).toEqual(['단어가 사용 중지 — 용어 재검토', '단어가 사용 중지 — 용어 재검토']);
    expect(whys({ item: it0('W1', 'word', '고객', 'CUST', 'archived'), terms })[0]![2]).toBe('단어가 삭제 보관 — 용어 재검토');
  });
  it('[MD-35] 도메인 · 코드 → 용어', () => {
    const terms = [it0('T1', 'term', '고객번호', 'CUST_NO')];
    expect(whys({ item: it0('D1', 'domain', '번호V10', '', 'retired'), terms })).toEqual([['이 도메인의 용어', '고객번호', '도메인이 사용 중지']]);
    expect(whys({ item: { ...it0('C1', 'word', '성별코드'), kind: 'code' }, terms })).toEqual([['같은 도메인의 코드 용어', '고객번호', null]]);
  });
  it('[MD-35] 용어 → 구성 단어 · 도메인: 없는 단어 · 없는 도메인, 도메인이 없으면 후보', () => {
    const d = dictRelated({
      item: it0('T1', 'term', '고객번호', 'CUST_NO'), parts: [{ name: '고객', word: it0('W1', 'word', '고객', 'CUST', 'retired') }, { name: '번호', word: null }], domain: null, domainName: '번호V10',
      domainCandidates: [it0('D2', 'domain', '번호V20')],
    });
    expect(d.items.map((r) => [r.relation, r.id, r.name, r.why])).toEqual([
      ['구성 단어', 'W1', '고객', '단어가 사용 중지'], ['구성 단어', null, '번호', '사전에 없는 단어'], ['도메인', null, '번호V10', '도메인이 사전에 없음'],
    ]);
    expect([d.total, d.bad, d.domainCandidates.map((x) => x.id)]).toEqual([3, 3, ['D2']]);
    expect(whys({ item: it0('T1', 'term', '고객', 'CUST'), parts: [{ name: '고객', word: it0('W1', 'word', '고객', 'CUST') }], domain: it0('D1', 'domain', '명V10', '', 'archived') })).toEqual([
      ['도메인', '명V10', '도메인이 삭제 보관'], ['구성 단어', '고객', null],
    ]);
    // 엔터티 용어는 도메인이 없다
    expect(whys({ item: { ...it0('E1', 'term', '고객'), kind: 'entity-term' }, parts: [] })).toEqual([]);
  });
  it('[MD-35] 목록은 상한까지 싣고 수는 전부 센다', () => {
    const terms = Array.from({ length: 250 }, (_, i) => it0(`T${i}`, 'term', `용어${i}`, i === 249 ? 'X' : 'CUST'));
    const d = dictRelated({ item: it0('W1', 'word', '고객', 'CUST'), terms });
    expect([d.items.length, d.total, d.bad, d.items[0]!.id]).toEqual([200, 250, 1, 'T249']);
  });
  it('[MD-35] 다시 진단할 것 = 바뀐 항목 + 그 항목과 이어진 항목(겹침 없이)', () => {
    expect(rediagTargets([{ kind: 'word', id: 'W1' }], [{ kind: 'term', id: 'T1' }, { kind: 'term', id: 'T1' }, { kind: 'word', id: 'W1' }])).toEqual([{ kind: 'word', id: 'W1' }, { kind: 'term', id: 'T1' }]);
  });
});
