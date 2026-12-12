import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MESSAGES, formatMessage, type MessageDef, type MessageKey } from '../src/index.js';

/** 목업 = 사양(조정자 판정 TP103-01). 같은 상황 문구는 목업 글자 그대로 — 코드 옆 근거(mockup 파일 · 줄)를 실제 목업과 글자 단위로 맞춰 본다. */
const MOCKUPS = fileURLToPath(new URL('../../../docs/ux/mockups/', import.meta.url));
const linesOf = (file: string): string[] => readFileSync(MOCKUPS + file, 'utf8').split(/\r?\n/);
/**
 * 줄 번호가 아니라 글자로 찾는다(T-P4-001 — 목업을 고칠 때마다 줄이 밀려 깨지던 것). 맞는 줄 번호(1부터) 목록.
 * 코드 옆 근거의 줄 번호(mockup.line)는 사람이 찾아가는 안내로 남고, 비교는 그 글자가 목업 파일에 그대로 있는지로 한다.
 */
const hitLines = (file: string, hit: (line: string) => boolean): number[] => linesOf(file).flatMap((l, i) => (hit(l) ? [i + 1] : []));

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 문구 원문 → 목업 소스 줄에서 찾을 정규식. 자리표시는 목업의 `${…}` 식이나 목업에 박힌 값과 맞는다 */
const sourcePattern = (text: string): RegExp =>
  new RegExp(
    text
      .split(/(\{\w+\})/)
      .map((part) => (/^\{\w+\}$/.test(part) ? "(?:\\$\\{.*?\\}|[^'`\"]+?)" : escape(part)))
      .join(''),
  );

const entries = Object.entries(MESSAGES) as [MessageKey, MessageDef][];
const withMockup = entries.filter(([, m]) => m.mockup);

describe('목업 문구와 글자 단위 비교(TP103-01)', () => {
  it.each(withMockup.map(([k, m]) => [k, m] as const))('[TP103-01] %s — 근거 줄에 같은 글자가 있다', (_k, m) => {
    const ref = m.mockup!;
    if (ref.quote) expect(m.text).toContain(ref.quote);
    const re = sourcePattern(m.text);
    const hits = hitLines(ref.file, (l) => (ref.quote ? l.includes(ref.quote) : re.test(l)));
    expect(hits.length, `${ref.file}에 ‘${ref.quote ?? m.text}’ 글자 그대로(안내 줄 ${ref.line})`).toBeGreaterThan(0);
  });

  it('[TP103-01] 목업에 같은 상황 문구가 있는 키는 모두 목업 근거(전문 일치)를 가진다', () => {
    const verbatim = [
      'error.auth.invalidCredentials',
      'error.auth.accountLocked',
      'error.auth.accountStopped',
      'error.auth.accountExpired',
      'error.auth.tempPasswordExpired',
      'error.permission.changed',
      'error.permission.selfRoleChange',
      'error.lock.held',
      'error.server.auditFailed',
    ] as const;
    for (const k of verbatim) {
      const m: MessageDef = MESSAGES[k];
      expect(m.mockup, k).toBeDefined();
      expect(m.mockup!.quote, k).toBeUndefined();
      expect(m.kind, k).toBe('notice');
    }
  });

  it.each([
    ['error.permission.selfRoleChange', 'assets/app.js', '자기 역할은 스스로 바꿀 수 없습니다'],
    ['error.lock.held', 'assets/app.js', '결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요'],
    ['error.permission.changed', 'assets/app.js', '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요'],
  ] as const)('[TP103-01] %s = 목업 %s 문구 그대로', (key, file, text) => {
    expect(formatMessage(key)).toBe(text);
    expect(hitLines(file, (l) => l.includes(text)).length, text).toBeGreaterThan(0);
  });

  it('[TP103-01] 목업 ‘다른 탭에서 …’ 토스트는 브라우저 storage 이벤트 알림 — 서버 오류 문구로 쓰지 않는다', () => {
    // 목업: storage 이벤트 처리(addEventListener('storage')) 안의 토스트(다른 탭 알림). 서버가 거절하는 상황(설계 §6 · §13.4)과 다르다
    const toast = hitLines('assets/app.js', (l) => l.includes('다른 탭에서 상태가 바뀌었습니다 — 최신 상태로 다시 불러오세요'));
    expect(toast).toHaveLength(1);
    const listen = hitLines('assets/app.js', (l) => l.includes("addEventListener('storage'"));
    expect(listen.some((n) => n < toast[0]! && toast[0]! - n <= 10), 'storage 처리 안의 토스트').toBe(true);
    const toastLine = linesOf('assets/app.js')[toast[0]! - 1]!;
    for (const [k, m] of entries) {
      expect(m.text, k).not.toContain('다른 탭');
      // 어떤 문구의 목업 근거도 그 토스트 줄이 아니다(글자로 찾은 줄 기준)
      if (m.mockup?.file === 'assets/app.js') expect(sourcePattern(m.text).test(toastLine), k).toBe(false);
    }
  });

  it('[TP103-01] 감사 로그 실패 되돌림 = 목업 문장 구조(app.js 지우기 실패 토스트), 값만 채움', () => {
    const mock = '감사 로그를 남기지 못했습니다 — 지우지 않았습니다(원래대로 되돌렸습니다)';
    expect(hitLines('assets/app.js', (l) => l.includes(mock)).length).toBeGreaterThan(0);
    expect(formatMessage('error.server.auditFailed', { verb: '지우' })).toBe(mock);
    expect(formatMessage('error.server.auditFailed', { verb: '역할을 바꾸' })).toBe(
      '감사 로그를 남기지 못했습니다 — 역할을 바꾸지 않았습니다(원래대로 되돌렸습니다)',
    );
  });
});
