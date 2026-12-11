import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckItem, type RuleLevel } from '@neodb/domain';
import { addValues, changeSet, normalizeSecurityAfter } from '../../src/approvals/apply.sql.js';
import { parseApprovalCreate } from '../../src/approvals/approvals-input.js';
import { runChecks, toCheckItem, type CheckEnv } from '../../src/dict/dict-check.ctx.js';
import { parseCheckRequest } from '../../src/dict/dict-check.input.js';

// T-P3-804 — 도메인 보안 값(D-111): 신청 값을 옛 칸 · 새 칸이 맞게 만들고, 신청 검사가 고유식별 · 민감 + 암호화 없음을 알린다

const create = (after: Record<string, unknown>) =>
  parseApprovalCreate({ type: 'dict', basket: 'b', title: 't', why: '사유 시험', items: [{ key: 'd', kind: 'domain', op: 'add', name: '번호V13', abbr: '', after }] });

describe('[T-P3-804] 도메인 신청 값 — 새 칸 · 옛 칸 맞추기', () => {
  it('새 칸만 보내면 옛 칸도 만든다(rules securityAfter) · 적힌 암호화 방법은 지킨다', () => {
    expect(normalizeSecurityAfter('domain', { privacyKind: 'unique', encrypted: true, privacyBasis: ' 법 제24조 ' }))
      .toEqual({ privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '법 제24조' });
    expect(normalizeSecurityAfter('domain', { privacyKind: 'unique', encrypted: true, encryptMethod: '양방향(ARIA)' })).toMatchObject({ encryptMethod: '양방향(ARIA)' });
  });
  it('구분만 바꾸면 암호화는 건드리지 않는다 · 암호화를 끄면 방법도 비운다 · 없음이면 근거를 비운다', () => {
    expect(normalizeSecurityAfter('domain', { privacyKind: 'sensitive' })).toEqual({ privacyKind: 'sensitive', personal: true });
    expect(normalizeSecurityAfter('domain', { privacyKind: 'general', encrypted: false, encryptMethod: '양방향' })).toMatchObject({ encrypted: false, encryptMethod: null });
    expect(normalizeSecurityAfter('domain', { privacyKind: 'none', privacyBasis: '남은 글' })).toMatchObject({ personal: false, privacyBasis: null });
  });
  it('옛 칸만 보내는 옛 화면 · 다른 종류 · 빈 값은 그대로', () => {
    const old = { personal: true, encrypted: true, encryptMethod: '단방향' };
    expect(normalizeSecurityAfter('domain', old)).toEqual(old);
    expect(normalizeSecurityAfter('word', { privacyKind: 'unique' })).toEqual({ privacyKind: 'unique' });
    expect(normalizeSecurityAfter('domain', null)).toBeNull();
  });
  it('신청 입력에 반영되고, 반영(pickAfter)도 같은 값을 쓴다', () => {
    expect(create({ privacyKind: 'unique', encrypted: true }).items[0]!.after).toMatchObject({ personal: true, encryptMethod: '양방향' });
    const fin = { nameAbbr: null } as never, refs = { domainId: null, wordIds: [] };
    expect(addValues('domain', { privacyKind: 'unique', encrypted: true }, fin, 'D-1', refs)).toMatchObject({ privacyKind: 'unique', personal: true, encryptMethod: '양방향' });
    expect(changeSet('domain', { privacyKind: 'unique', encrypted: true }, fin, refs)).toEqual({ privacyKind: 'unique', personal: true, encrypted: true });
  });
  it('변경에서 암호화 방법을 생략하면(비어 있어도) 지금 방법을 지킨다 — 기본 방법은 신규에만', () => {
    for (const m of [{}, { encryptMethod: null }, { encryptMethod: ' ' }]) {
      expect(normalizeSecurityAfter('domain', { privacyKind: 'unique', encrypted: true, ...m }, 'change')).toEqual({ privacyKind: 'unique', personal: true, encrypted: true });
    }
    expect(normalizeSecurityAfter('domain', { privacyKind: 'unique', encrypted: true, encryptMethod: '단방향' }, 'change')).toMatchObject({ encryptMethod: '단방향' });
    expect(normalizeSecurityAfter('domain', { privacyKind: 'unique', encrypted: false }, 'change')).toMatchObject({ encrypted: false, encryptMethod: null });
    const chg = parseApprovalCreate({ type: 'dict', basket: 'b', title: 't', why: '사유 시험', items: [{ key: 'd', kind: 'domain', op: 'change', itemId: 'D-1', itemVer: 1, name: '번호V13', abbr: '', after: { privacyKind: 'unique', encrypted: true } }] });
    expect(chg.items[0]!.after).toEqual({ privacyKind: 'unique', personal: true, encrypted: true });
  });
  it('모르는 구분 · 500자 넘는 근거 · personal과 어긋나는 구분은 400', () => {
    const field = (after: Record<string, unknown>) => { try { create(after); return null; } catch (e) { return (e as { getResponse(): { field?: string } }).getResponse().field; } };
    expect(field({ privacyKind: '민감정보' })).toBe('items[0].after.privacyKind');
    expect(field({ privacyKind: 'unique', privacyBasis: '가'.repeat(501) })).toBe('items[0].after.privacyBasis');
    expect(field({ privacyKind: 'unique', personal: false })).toBe('items[0].after.privacyKind');
  });
});

describe('[T-P3-804] 도메인 신청 검사 — 고유식별 · 민감인데 암호화 없음', () => {
  const orig = (o: Record<string, unknown>): CheckItem => ({ kind: 'domain', id: 'D-1', op: 'change', name: '번호V13', abbr: '', ...o }) as CheckItem;
  const env = (lvl?: RuleLevel, o?: CheckItem): CheckEnv => {
    const p = defaultCheckPolicy();
    return {
      ctx: { dict: [], open: [], policy: lvl ? { ...p, modelInput: { ...p.modelInput, privacyEnc: lvl } } : p }, common: new Set(),
      ...(o ? { orig: new Map([['domain:D-1', o]]) } : {}),
    };
  };
  const found = (after: Record<string, unknown>, o: { lvl?: RuleLevel; orig?: CheckItem } = {}) => {
    const it = toCheckItem({ key: 'd', kind: 'domain', op: o.orig ? 'change' : 'add', ...(o.orig ? { itemId: 'D-1' } : {}), name: '번호V13', after });
    return runChecks([it], env(o.lvl, o.orig))[0]!.problems.filter((p) => p.rule === 'privacy.enc').map((p) => p.lvl);
  };
  it('기준(막음 · 경고 · 끔)대로, 기준이 없으면 경고', () => {
    expect(found({ privacyKind: 'unique' })).toEqual(['warn']);
    expect(found({ privacyKind: 'unique' }, { lvl: 'block' })).toEqual(['block']);
    expect(found({ privacyKind: 'unique' }, { lvl: 'off' })).toEqual([]);
    expect(found({ privacyKind: 'unique', encrypted: true })).toEqual([]);
    expect(found({ privacyKind: 'general' })).toEqual([]);
  });
  it('옛 칸(개인정보 + 보호등급)도 같은 뜻으로 읽는다', () => {
    expect(found({ personal: true, protectLevel: '민감정보', encrypted: false })).toEqual(['warn']);
    expect(found({ personal: true, encrypted: false })).toEqual([]);
  });
  it('변경은 바뀐 뒤 값 — 원본 구분에 암호화만 끄면 알리고, 암호화를 켜거나 다른 칸만 바꾸면 알리지 않는다', () => {
    const o = orig({ privacyKind: 'unique', encrypted: true });
    expect(found({ encrypted: false }, { orig: o })).toEqual(['warn']);
    expect(found({ personal: true, encrypted: false }, { orig: o })).toEqual(['warn']); // 옛 화면 저장 — 구분은 남는다(0032 트리거)
    expect(found({ personal: false, encrypted: false }, { orig: o })).toEqual([]);
    expect(found({ description: '설명' }, { orig: orig({ privacyKind: 'unique', encrypted: false }) })).toEqual([]);
    expect(found({ privacyKind: 'sensitive' }, { orig: orig({ privacyKind: 'none', encrypted: false }) })).toEqual(['warn']);
    expect(found({ privacyKind: 'sensitive' }, { orig: orig({ privacyKind: 'none', encrypted: true }) })).toEqual([]);
    expect(found({ protectLevel: '민감정보' }, { orig: orig({ privacyKind: 'general', encrypted: false }) })).toEqual(['warn']);
  });
  it('미리 검사 입력 — 새 칸을 받고 틀린 값은 400', () => {
    const parse = (o: Record<string, unknown>) => parseCheckRequest({ items: [{ key: 'd', kind: 'domain', name: '번호V13', ...o }] }).items[0]!;
    expect(runChecks([parse({ privacyKind: 'unique', encrypted: false })], env())[0]!.problems.filter((p) => p.rule === 'privacy.enc')).toHaveLength(1);
    expect(() => parse({ privacyKind: '민감' })).toThrow();
    expect(() => parse({ encrypted: 'Y' })).toThrow();
  });
});
