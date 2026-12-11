import { describe, expect, it } from 'vitest';
import {
  ENCRYPT_KINDS, ENCRYPT_KIND_NAME, EXPORT_PRIVACY_HEADERS, NO_SECURITY, PRIVACY_KINDS, PRIVACY_KIND_NAME, PRIVACY_LIMITS,
  attrSecurityFrom, domainSecurityOf, encryptKindOf, isPrivacyKind,
} from '@neodb/domain';

/** T-P3-801 개인정보 보호조치(R5 · D-111) — 값 · 이름 · 저장 값 읽기 */
describe('구분 · 암호화 값', () => {
  it('구분 넷 · 암호화 셋과 한글 이름(D-111 1)', () => {
    expect(PRIVACY_KINDS.map((k) => PRIVACY_KIND_NAME[k])).toEqual(['없음', '일반 개인정보', '고유식별정보', '민감정보']);
    expect(ENCRYPT_KINDS.map((k) => ENCRYPT_KIND_NAME[k])).toEqual(['없음', '양방향', '단방향']);
    expect([isPrivacyKind('unique'), isPrivacyKind('personal'), isPrivacyKind(null)]).toEqual([true, false, false]);
  });
  it('산출물 열 — 개인정보 구분 · 암호화 · 출처', () => {
    expect(EXPORT_PRIVACY_HEADERS).toEqual(['개인정보 구분', '암호화', '출처']);
  });
});

describe('도메인 보안 값 읽기 — 새 열이 있으면 새 열, 없으면 옛 열(D-111 5)', () => {
  const row = { personal: false, encrypted: false };
  it.each([
    ['아무것도 없음', row, 'none'],
    ['옛 값 개인정보', { ...row, personal: true }, 'general'],
    ['옛 값 · 보호등급 민감정보', { ...row, personal: true, protectLevel: ' 민감정보 ' }, 'sensitive'],
    ['옛 값 · 보호등급 고유식별정보', { ...row, personal: true, protectLevel: '고유식별정보' }, 'unique'],
    ['보호등급만 있고 개인정보 아님', { ...row, protectLevel: '민감정보' }, 'none'],
    ['새 값이 옛 값보다 먼저', { ...row, personal: true, privacyKind: 'unique' }, 'unique'],
    ['모르는 새 값은 옛 값으로', { ...row, personal: true, privacyKind: 'x' }, 'general'],
  ] as const)('%s', (_n, r, kind) => expect(domainSecurityOf(r).kind).toBe(kind));
  it('암호화 방법 글은 그대로 남기고 종류를 읽는다 — 방법이 없으면 양방향(지금 화면과 같음)', () => {
    expect(domainSecurityOf({ personal: true, encrypted: true, encryptMethod: '양방향(ARIA)', privacyBasis: ' 법 제24조 ' })).toEqual({ kind: 'general', enc: 'two', method: '양방향(ARIA)', basis: '법 제24조' });
    expect([encryptKindOf(false, '단방향'), encryptKindOf(true, null), encryptKindOf(true, '단방향(SHA-256)'), encryptKindOf(true, 'one-way')]).toEqual(['none', 'two', 'one', 'one']);
    expect(domainSecurityOf({ personal: false, encrypted: false, encryptMethod: '단방향' }).method).toBeNull();
    expect(domainSecurityOf(row)).toEqual(NO_SECURITY);
  });
});

describe('속성 보안 값(model-doc 속성 sec 칸)', () => {
  it.each([undefined, null, {}, [], 'x', 1, { kind: 'none', enc: 'none', why: '사유' }, { kind: 'x', enc: 3 }])('칸이 없거나 뜻이 없으면 도메인 상속(null): %j', (v) => {
    expect(attrSecurityFrom(v)).toBeNull();
  });
  it('직접 지정 — 아는 칸만 읽고, 사유가 없어도 표시는 잃지 않는다(사유 없음은 검증이 막는다)', () => {
    expect(attrSecurityFrom({ kind: 'sensitive', enc: 'one', basis: ' 법 ', why: ' 진료 ', z: 1 })).toEqual({ kind: 'sensitive', enc: 'one', basis: '법', why: '진료' });
    expect(attrSecurityFrom({ kind: 'unique' })).toEqual({ kind: 'unique', enc: null, basis: null, why: '' });
    expect(attrSecurityFrom({ kind: 'x', enc: 'two', why: 3 })).toEqual({ kind: null, enc: 'two', basis: null, why: '' });
    expect(PRIVACY_LIMITS).toEqual({ basis: 500, why: 500 });
  });
});
