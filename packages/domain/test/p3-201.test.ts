import { describe, expect, it } from 'vitest';
import {
  CAND_LIMITS, CAND_STATE_NAME, CAND_STATES, candConvertedText, candDecidedText, candRegisteredText, checkCandGuideBody, checkCandLinkBody, checkCandRegisterBody, checkCandWhyBody,
  checkDictPublishBody, checkDictPurgeBody, dictPublishedText, dictPublishRowName, dictPurgeAudit, dictRediagOutbox, isNotifyHref, parseCandListQuery, parseDictRediagPayload, parsePublishRound,
} from '../src/index.js';

/** T-P3-201 — 후보 큐 · 공표 · 영구 삭제 · 재진단 계약의 형 · 파서 · 문구 */
const U1 = '0b0f6a52-3c2b-4b5e-9d55-0c3a0f4f7a01';
const place = { areaId: U1, ver: 3, entId: 'e1', entName: '산출물기본', attrId: 'a1', attrName: '산출물수령자명' };

describe('후보 큐', () => {
  it('[MD-43] 상태 이름은 목업 칩 글자 그대로 — 대기 · 신청 전환 · 등록 완료 · 반려 · 기존 표준어 안내', () => {
    expect(CAND_STATES.map((s) => CAND_STATE_NAME[s])).toEqual(['대기', '신청 전환', '등록 완료', '반려', '기존 표준어 안내']);
  });

  it('[MD-42] 등록 본문 — 이름 · 약어 · 사유를 다듬고, 발생 위치 없이도 · 여러 건도 받는다', () => {
    expect(checkCandRegisterBody({ items: [{ kind: 'word', name: ' 수령자 ', abbr: 'rcpnt ', why: ' 미등록 ', places: [place] }, { kind: 'term', name: '변경사유' }] })).toEqual({
      ok: true,
      value: { items: [{ kind: 'word', name: '수령자', abbr: 'rcpnt', why: '미등록', places: [place] }, { kind: 'term', name: '변경사유', abbr: '', why: '', places: [] }] },
    });
    expect(checkCandRegisterBody({ items: [{ kind: 'word', name: '가', places: [{ ...place, attrId: null, attrName: null }] }] }).ok).toBe(true);
  });

  it.each([
    ['items', { items: [] }], ['items', null], ['items', { items: Array.from({ length: CAND_LIMITS.items + 1 }, () => ({ kind: 'word', name: '가' })) }],
    ['kind', { items: [{ kind: 'domain', name: '가' }] }], ['name', { items: [{ kind: 'word', name: ' ' }] }], ['name', { items: [{ kind: 'word', name: 'ㄱ'.repeat(CAND_LIMITS.name + 1) }] }],
    ['abbr', { items: [{ kind: 'word', name: '가', abbr: 3 }] }], ['why', { items: [{ kind: 'word', name: '가', why: 'x'.repeat(CAND_LIMITS.why + 1) }] }],
    ['places', { items: [{ kind: 'word', name: '가', places: {} }] }], ['areaId', { items: [{ kind: 'word', name: '가', places: [{ ...place, areaId: 'x' }] }] }],
    ['ver', { items: [{ kind: 'word', name: '가', places: [{ ...place, ver: 0 }] }] }], ['entId', { items: [{ kind: 'word', name: '가', places: [{ ...place, entId: '' }] }] }],
    ['attrId', { items: [{ kind: 'word', name: '가', places: [{ ...place, attrName: null }] }] }], ['x', { items: [], x: 1 }], ['x', { items: [{ kind: 'word', name: '가', x: 1 }] }],
    ['x', { items: [{ kind: 'word', name: '가', places: [{ ...place, x: 1 }] }] }],
  ])('[MD-42] 등록 본문이 틀리면 칸 이름 %s', (field, body) => {
    expect(checkCandRegisterBody(body)).toEqual({ ok: false, field });
  });

  it('[MD-43] 반려 · 안내 · 연결 본문 — 사유는 비울 수 없다', () => {
    expect(checkCandWhyBody({ why: ' 중복 ' })).toEqual({ ok: true, value: { why: '중복' } });
    for (const b of [{}, { why: '  ' }, { why: 'x'.repeat(CAND_LIMITS.why + 1) }, null]) expect(checkCandWhyBody(b)).toEqual({ ok: false, field: 'why' });
    expect(checkCandWhyBody({ why: 'x', y: 1 })).toEqual({ ok: false, field: 'y' });
    expect(checkCandGuideBody({ why: '쓰세요', itemId: 'W-C0001' })).toEqual({ ok: true, value: { why: '쓰세요', itemId: 'W-C0001' } });
    expect(checkCandGuideBody({ why: '쓰세요' })).toEqual({ ok: false, field: 'itemId' });
    expect(checkCandGuideBody({ why: '', itemId: 'W' })).toEqual({ ok: false, field: 'why' });
    expect(checkCandLinkBody({ docId: 'REQ-1', itemKey: 'i1' })).toEqual({ ok: true, value: { docId: 'REQ-1', itemKey: 'i1' } });
    expect(checkCandLinkBody({ docId: 'REQ-1' })).toEqual({ ok: false, field: 'itemKey' });
    expect(checkCandLinkBody({ itemKey: 'i1' })).toEqual({ ok: false, field: 'docId' });
  });

  it('목록 쿼리 — 기본 대기, 영역 · 쪽 크기', () => {
    expect(parseCandListQuery({})).toEqual({ ok: true, value: { state: 'open', area: null, limit: 50, cursor: null } });
    expect(parseCandListQuery({ state: 'all', area: U1, limit: '200', cursor: 'c' })).toEqual({ ok: true, value: { state: 'all', area: U1, limit: 200, cursor: 'c' } });
    for (const [f, v] of [['state', 'x'], ['area', 'x'], ['limit', '0'], ['limit', '201'], ['cursor', '']] as const) expect(parseCandListQuery({ [f]: v })).toEqual({ ok: false, field: f });
  });

  it('알림 문구 — 목업 글자, 앱 안 경로', () => {
    const c = { id: U1, kind: 'word' as const, name: '수령자' };
    const a = candRegisteredText(c, { places: 4, byName: '김모델', place: { entName: '산출물기본', attrName: '수령자명' } });
    expect([a.title, a.body, a.href]).toEqual(["후보 '수령자' 등록 — 발생 위치 4곳", '김모델 · 산출물기본.수령자명', `/candidates?c=${U1}`]);
    expect(candRegisteredText(c, { places: 0, byName: '김모델', place: null }).body).toBe('김모델');
    expect(candDecidedText(c, 'rejected', '이데이터')).toEqual({ title: '후보 ‘수령자’ — 반려', body: '이데이터 처리', href: `/candidates?c=${U1}` });
    expect(candDecidedText(c, { linkedTo: 'REQ-1' }, '이데이터').title).toBe('후보 ‘수령자’ — REQ-1에 연결');
    expect(candConvertedText(c, 'REQ-1', 2)).toEqual({ title: "후보 '수령자'가 단어 신청으로 전환됐습니다", body: 'REQ-1 · 내가 등록한 후보 2건', href: '/approvals?doc=REQ-1' });
    for (const t of [a, candConvertedText(c, 'REQ-1', 2)]) expect(isNotifyHref(t.href)).toBe(true);
  });
});

describe('공표', () => {
  const H = 'a'.repeat(64);
  it('공표 본문 — 사유 필수 · 확인한 대상 해시', () => {
    expect(checkDictPublishBody({ why: ' 정기 ', targetHash: H })).toEqual({ ok: true, value: { why: '정기', targetHash: H } });
    expect(checkDictPublishBody({ why: ' ', targetHash: H })).toEqual({ ok: false, field: 'why' });
    expect(checkDictPublishBody({ why: 'x', targetHash: 'A' })).toEqual({ ok: false, field: 'targetHash' });
    expect(checkDictPublishBody({ why: 'x', targetHash: H, z: 1 })).toEqual({ ok: false, field: 'z' });
    expect(checkDictPublishBody(1)).toEqual({ ok: false, field: 'why' });
  });
  it('차수 읽기 — 1 이상 정수(따옴표 ETag 포함), 처음 공표 전은 0', () => {
    expect(['0', '12', '"12"', 'W/"3"', '', '-1', '1.5', 'x', undefined].map(parsePublishRound)).toEqual([0, 12, 12, 3, null, null, null, null, null]);
  });
  it('행 이름 · 알림 문구', () => {
    expect(dictPublishRowName(13)).toBe('제정 13차 공표');
    expect(dictPublishedText(13, '정기 공표')).toEqual({ title: '기관 사전 제정 13차 공표', body: '정기 공표', href: '/dict-history?pub=13' });
  });
});

describe('영구 삭제 · 재진단', () => {
  it('[MD-24] 본문 — 이름은 그대로(다듬지 않음), 사유 필수', () => {
    expect(checkDictPurgeBody({ confirmName: ' 결과물품', why: ' 정리 ' })).toEqual({ ok: true, value: { confirmName: ' 결과물품', why: '정리' } });
    expect(checkDictPurgeBody({ confirmName: '', why: 'x' })).toEqual({ ok: false, field: 'confirmName' });
    expect(checkDictPurgeBody({ confirmName: 'x', why: ' ' })).toEqual({ ok: false, field: 'why' });
    expect(checkDictPurgeBody({ confirmName: 'x', why: 'x', q: 1 })).toEqual({ ok: false, field: 'q' });
  });
  it('[MD-24] 감사 행 — 영구 삭제 · 이름(ID) · 사유 · 근거 문서', () => {
    expect(dictPurgeAudit({ kind: 'word', id: 'W-O0096', name: '결과물품', ver: 3, why: '정리', docId: 'REQ-9' })).toEqual({
      act: '영구 삭제', target: '결과물품 (W-O0096)', why: '정리', before: { kind: 'word', id: 'W-O0096', name: '결과물품', ver: 3, docId: 'REQ-9' }, after: null,
    });
  });
  it('[MD-35] 재진단 작업 본문 — 바뀐 항목 목록, 모양이 틀리면 null', () => {
    const w = dictRediagOutbox('dict.purged:word:W-O1', [{ kind: 'word', id: 'W-O1' }]);
    expect(w).toEqual({ bizKey: 'dict.purged:word:W-O1', topic: 'dict.applied', payload: { rediag: [{ kind: 'word', id: 'W-O1' }] } });
    expect(parseDictRediagPayload(w.payload)).toEqual([{ kind: 'word', id: 'W-O1' }]);
    // 결재 반영이 쓰던 본문(docId만) — 재진단 목록이 없으면 빈 목록
    expect(parseDictRediagPayload({ docId: 'REQ-1' })).toEqual([]);
    for (const p of [null, { rediag: 1 }, { rediag: [{ kind: 'x', id: '1' }] }, { rediag: [{ kind: 'word', id: '' }] }]) expect(parseDictRediagPayload(p)).toBeNull();
  });
});
