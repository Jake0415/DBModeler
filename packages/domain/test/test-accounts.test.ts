import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TEMP_PASSWORD_HOURS, TEST_ACCOUNTS } from '../src/index.js';

// T-P1-13s — 시험 계정 전화번호 · 임시 비밀번호 기한(시험 데이터 보완).
// 전화번호 형식: 목업 settings.html 590줄 problems() 의 정규식 = apps/api/src/iam/user-input.ts PHONE_RE.
const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const read = (rel: string) => readFileSync(`${ROOT}/${rel}`, 'utf8');
const PHONE_SRC = String.raw`^(02-\d{3,4}|0\d{2}-\d{3,4})-\d{4}$`;
const PHONE_RE = new RegExp(PHONE_SRC);

describe('[S-13] 시험 계정 전화번호 — 사용자 편집 양식 필수 칸을 채운 상태로 시드', () => {
  it('[S-13][T-P1-13s] 형식 규칙 원문 대조 — 목업 settings.html 과 API user-input.ts 가 같은 정규식', () => {
    expect(read('docs/ux/mockups/settings.html')).toContain(`/${PHONE_SRC}/.test(v('phone'))`);
    expect(read('apps/api/src/iam/user-input.ts')).toContain(`export const PHONE_RE = /${PHONE_SRC}/;`);
  });

  it('[S-13][T-P1-13s] 계정마다 전화번호가 있고 형식에 맞으며 서로 다르다 — 분명히 가짜인 010-0000-00NN', () => {
    const phones = TEST_ACCOUNTS.map((a) => a.phone);
    for (const p of phones) {
      expect(p).toMatch(PHONE_RE);
      expect(p).toMatch(/^010-0000-00\d{2}$/);
    }
    expect(new Set(phones).size).toBe(TEST_ACCOUNTS.length);
  });
});

describe('[S-09] 임시 비밀번호 사용 기한 — 한 곳의 값', () => {
  it('[S-09][T-P1-13s] 24시간 — 문구(messages.ts) · API 발급 값(users.service.ts)과 같다', () => {
    expect(TEMP_PASSWORD_HOURS).toBe(24);
    expect(read('packages/domain/src/messages.ts')).toContain(`임시 비밀번호의 사용 기한(${TEMP_PASSWORD_HOURS}시간)`);
    expect(read('apps/api/src/iam/users.service.ts')).toMatch(new RegExp(`const TEMP_PASSWORD_HOURS = ${TEMP_PASSWORD_HOURS};`));
  });

  it('[S-09][T-P1-13s] 임시 비밀번호 시험 계정은 tdatmp 하나', () => {
    expect(TEST_ACCOUNTS.filter((a) => a.pwTemp).map((a) => a.id)).toEqual(['tdatmp']);
  });
});
