// T-P5-408 F-1688 — 감사 화면 보안 속성 직접 지정 · 도메인으로 되돌림 행(BH-model-557 · 558)의 내용 칸.
// 형식 = 목업 model.html 1331줄 pushAudit ‘개인정보 구분 <새> · 암호화 <새>[ · 법정 근거 <근거>]’(null = ‘도메인 값’) · 사유는 사유 칸.
// 되돌림 행 = ‘도메인 값으로 되돌림 (이전: …)’ — 조정자 답(안 A, 목업 보강은 followup). 이름은 @neodb/domain PRIVACY_KIND_NAME · ENCRYPT_KIND_NAME.
import { describe, expect, it } from 'vitest';
import { ATTR_SECURITY_AUDIT } from '@neodb/domain';
import { toRow } from '../src/pages/audit/rows';
import { auditItem as item } from './fixtures';

const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' };
const TARGET = '보안 › 주문 › 전화번호(TELNO)';

describe('[T-P5-408] 감사 화면 보안 값(F-1688)', () => {
  it('[BH-model-557] 직접 지정 행 — 내용 = 새 구분 · 암호화 · 법정 근거, 사유 칸 = 서버 why', () => {
    const r = toRow(item({ act: ATTR_SECURITY_AUDIT.set, target: TARGET, why: SEC.why, changed: [], sec: { before: null, after: SEC } }));
    expect(r.content).toBe('개인정보 구분 민감정보 · 암호화 단방향 · 법정 근거 개인정보 보호법 제23조');
    expect(r.why).toBe(SEC.why);
    expect(r.target.text).toBe(TARGET);
    // 값이 null이면 도메인 값 · 근거 없으면 붙이지 않음
    const r2 = toRow(item({ act: ATTR_SECURITY_AUDIT.set, target: TARGET, why: 'x', changed: [], sec: { before: SEC, after: { kind: null, enc: 'two', basis: null, why: 'x' } } }));
    expect(r2.content).toBe('개인정보 구분 도메인 값 · 암호화 양방향');
  });
  it('[BH-model-558] 되돌림 행 — 내용 = ‘도메인 값으로 되돌림 (이전: …)’', () => {
    const r = toRow(item({ act: ATTR_SECURITY_AUDIT.reset, target: TARGET, why: '', changed: [], sec: { before: SEC, after: null } }));
    expect(r.content).toBe('도메인 값으로 되돌림 (이전: 개인정보 구분 민감정보 · 암호화 단방향 · 법정 근거 개인정보 보호법 제23조)');
    expect(r.why).toBe('');
    const r2 = toRow(item({ act: ATTR_SECURITY_AUDIT.reset, target: TARGET, why: '', changed: [], sec: { before: null, after: null } }));
    expect(r2.content).toBe('도메인 값으로 되돌림');
  });
  it('보안 행이 아니거나 sec가 없으면 그대로(changed)', () => {
    expect(toRow(item({ act: '설정 변경', changed: ['a', 'b'], sec: null })).content).toBe('a · b');
    expect(toRow(item({ act: ATTR_SECURITY_AUDIT.set, changed: [] })).content).toBe('—');
  });
});
