import { describe, expect, it } from 'vitest';
import { alignWatch, type JudgeBasis, type StdAlignWizardChange } from '@neodb/domain';
import { alignFingerprint, bulkRequest, modelChangesOf } from '../../src/std-align/std-align-calc.js';
import { parseApply, parsePreview } from '../../src/std-align/std-align-input.js';

/* T-P3-602b — 용어 자동분석 ⑤(source wizard)를 표준 맞추기 길에 태운다 */
const basis: JudgeBasis = { srcSeq: 1, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 6 };
const was = Object.fromEntries(alignWatch('attr', 'name_only').map((k) => [k, null]));
const pick = { itemId: 'a1', kind: 'attr', action: 'name_only', proposal: { name: '고객번호' } };
const err = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as { getResponse(): unknown }).getResponse(); } return null; };
const change: StdAlignWizardChange = { itemId: 'a1', kind: 'attr', entityId: 'e1', action: 'name_only', fields: { name: { before: '가', after: '나' } }, was: {} };

describe('[MD-56] source wizard', () => {
  it('name_only는 source wizard에서만', () => {
    expect(parsePreview({ source: 'wizard', picks: [pick] })).toMatchObject({ source: 'wizard', picks: [{ action: 'name_only' }] });
    expect(parsePreview({ picks: [{ ...pick, action: 'relink' }] }).source).toBe('align');
    for (const o of [{}, { source: 'align' }]) {
      expect(err(() => parsePreview({ ...o, picks: [pick] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'picks[0].action' });
      expect(err(() => parseApply({ ...o, basis, picks: [{ ...pick, was }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'picks[0].action' });
    }
    expect(err(() => parsePreview({ source: 'x', picks: [pick] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'source' });
  });
  it('적용 was — 비교 필드가 하나라도 빠지면 400', () => {
    expect(parseApply({ source: 'wizard', basis, picks: [{ ...pick, was }] }).source).toBe('wizard');
    for (const k of Object.keys(was)) {
      const less = { ...was };
      delete less[k];
      // F-750 — 빠진 비교 칸은 wasGap으로 돌려준다(서비스가 기존 결과를 찾은 뒤 던짐)
      expect(parseApply({ source: 'wizard', basis, picks: [{ ...pick, was }] }).wasGap).toBeNull();
      expect(err(() => { throw parseApply({ source: 'wizard', basis, picks: [{ ...pick, was: less }] }).wasGap; }), k).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'picks[0].was' });
    }
  });
  it('name_only도 모델 변경으로 센다', () => expect(modelChangesOf([change])).toHaveLength(1));
  it('되돌릴 시점 · 감사 이름이 다르고, 표준 맞추기 것은 그대로', () => {
    const b = (source: 'align' | 'wizard') => bulkRequest({ areaId: 'A', ver: 1, areaName: '인사', sysCode: 'HR', idemKey: 'k', actor: { id: 'u', name: 'u' }, origin: { ip: null, rev: 1 }, basis, changes: [change], wasOf: () => was, fp: 'f', review: [], source });
    expect([b('wizard').payload.label, b('wizard').audit.act]).toEqual(['용어 자동분석 반영 직전 · 1건', '용어 자동분석 반영']);
    expect([b('align').payload.label, b('align').audit.act]).toEqual(['표준 맞추기 적용 직전 · 1건', '표준 맞추기 적용']);
    expect(b('wizard').payload.items[0]!.action).toBe('name_only');
  });
  it('같은 키에 화면만 달라도 다른 요청 · 예전 지문은 그대로', () => {
    expect(alignFingerprint(basis, [], 'wizard')).not.toBe(alignFingerprint(basis, []));
    expect(alignFingerprint(basis, [], 'align')).toBe(alignFingerprint(basis, []));
  });
});
