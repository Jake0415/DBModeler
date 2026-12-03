import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MIN_DEFAULT,
  PASSWORD_PROBLEM_SEPARATOR,
  PASSWORD_RULES,
  passwordProblems,
  type PasswordRule,
} from '../src/index.js';

const rules = (pw: string, opts?: { id?: string; min?: number }): PasswordRule[] =>
  passwordProblems(pw, opts).map((p) => p.rule);
const texts = (pw: string, opts?: { id?: string; min?: number }): string[] =>
  passwordProblems(pw, opts).map((p) => p.text);

describe('비밀번호 규칙 — 기본값 · 순서', () => {
  it('최소 길이 기본값은 목업 AUTH0.pwMin과 같은 9', () => {
    expect(PASSWORD_MIN_DEFAULT).toBe(9);
  });

  it('규칙 코드 7개가 목업 검사 순서대로 있다', () => {
    expect(PASSWORD_RULES).toEqual([
      'min_length',
      'letter',
      'digit',
      'symbol',
      'whitespace',
      'contains_id',
      'triple_repeat',
    ]);
  });

  it('문구 구분자는 목업 p.join(" · ")와 같다', () => {
    expect(PASSWORD_PROBLEM_SEPARATOR).toBe(' · ');
  });

  it('모두 지킨 값은 빈 배열(통과)', () => {
    expect(passwordProblems('Abcdef12!')).toEqual([]);
    expect(passwordProblems('Abcdef12!', { id: 'kim' })).toEqual([]);
  });

  it('여러 규칙이 함께 틀리면 표 순서대로 — 빈 값', () => {
    expect(texts('').join(PASSWORD_PROBLEM_SEPARATOR)).toBe('9자 이상 · 영문 포함 · 숫자 포함 · 특수문자(!@#$ 등) 포함');
    expect(rules('')).toEqual(['min_length', 'letter', 'digit', 'symbol']);
  });

  it('일곱 규칙이 모두 틀리면 일곱 문구가 순서대로', () => {
    // 'kkk ' + ID 'K' — 영문만 있고 나머지 여섯 규칙이 틀림
    const out = passwordProblems('kkk ', { id: 'K' });
    expect(out).toEqual([
      { rule: 'min_length', text: '9자 이상' },
      { rule: 'digit', text: '숫자 포함' },
      { rule: 'symbol', text: '특수문자(!@#$ 등) 포함' },
      { rule: 'whitespace', text: '공백 불가' },
      { rule: 'contains_id', text: 'ID를 포함하면 안 됨' },
      { rule: 'triple_repeat', text: '같은 문자 3번 연속 금지' },
    ]);
    expect(rules('가가가 ', { id: '가' })).toEqual([
      'min_length',
      'letter',
      'digit',
      'symbol',
      'whitespace',
      'contains_id',
      'triple_repeat',
    ]);
  });
});

describe('비밀번호 규칙 — 규칙마다 실패 · 통과', () => {
  it('min_length: 8자 실패 · 9자 통과', () => {
    expect(rules('Abcde12!')).toEqual(['min_length']);
    expect(texts('Abcde12!')).toEqual(['9자 이상']);
    expect(rules('Abcdef12!')).toEqual([]);
  });

  it('min_length: min 12면 문구가 12자 이상 · 12자는 통과', () => {
    expect(texts('Abcdef12!xy', { min: 12 })).toEqual(['12자 이상']);
    expect(rules('Abcdef12!xyz', { min: 12 })).toEqual([]);
  });

  it('min_length: 길이는 UTF-16 단위(.length)', () => {
    // 😀는 .length 2 — 'Ab1!😀xy' 는 .length 8, 'Ab1!😀xyz'는 9
    expect(rules('Ab1!😀xy')).toEqual(['min_length']);
    expect(rules('Ab1!😀xyz')).toEqual([]);
  });

  it('letter: 영문 없음 실패 · 영문 하나 통과 · 한글만 = 영문 없음', () => {
    expect(rules('123456789!')).toEqual(['letter']);
    expect(rules('12345678a!')).toEqual([]);
    expect(rules('가나다라마바사아1!')).toEqual(['letter']);
  });

  it('digit: 숫자 없음 실패 · 숫자 하나 통과', () => {
    expect(rules('Abcdefgh!')).toEqual(['digit']);
    expect(rules('Abcdefg1!')).toEqual([]);
  });

  it('symbol: ASCII 문장 부호 없음 실패 · 하나 있으면 통과', () => {
    expect(rules('Abcdefg12')).toEqual(['symbol']);
    for (const s of ['!', '/', ':', '@', '[', '`', '{', '~']) {
      expect(rules(`Abcdefg12${s}`), s).toEqual([]);
    }
    // 전각 문장 부호는 ASCII가 아니다
    expect(rules('Abcdefg12！')).toEqual(['symbol']);
  });

  it('whitespace: 공백 · 탭 · 전각 공백 · NBSP · 줄바꿈 실패 · 없으면 통과', () => {
    for (const ws of [' ', '\t', '　', ' ', '\n']) {
      expect(rules(`Abcd12!${ws}xy`), JSON.stringify(ws)).toEqual(['whitespace']);
    }
    expect(rules('Abcd12!_xy')).toEqual([]);
  });

  it('contains_id: ID 포함 실패(대소문자 무시) · 없으면 통과', () => {
    expect(rules('xxKIMxx1!', { id: 'Kim' })).toEqual(['contains_id']);
    expect(texts('xxKIMxx1!', { id: 'Kim' })).toEqual(['ID를 포함하면 안 됨']);
    expect(rules('xxLEExx1!', { id: 'Kim' })).toEqual([]);
  });

  it('contains_id: ID가 비었거나 없으면 검사하지 않음', () => {
    expect(rules('Abcdef12!', { id: '' })).toEqual([]);
    expect(rules('Abcdef12!', {})).toEqual([]);
    expect(rules('Abcdef12!')).toEqual([]);
  });

  it('triple_repeat: aaa 실패 · aAa 통과 · 줄바꿈은 3연속이 아님', () => {
    expect(rules('Xaaa1234!')).toEqual(['triple_repeat']);
    expect(rules('XaAa1234!')).toEqual([]);
    expect(rules('111Abcd!x')).toEqual(['triple_repeat']);
    // a\na\na: . 는 줄바꿈 제외라 3연속 아님 — 줄바꿈은 공백 규칙으로 잡힘
    expect(rules('Xa\na\na1234!')).toEqual(['whitespace']);
    expect(rules('Ab1!\n\n\nxyz')).toEqual(['whitespace']);
  });
});

// ── 목업 대조 — 목업 = 사양. 목업이 바뀌면 이 시험이 깨져야 한다 ──
const APP_JS = fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url));
const appSrc = readFileSync(APP_JS, 'utf8');
const pwLine = appSrc.split(/\r?\n/).find((l) => l.includes('window.pwProblems =')) ?? '';

const MOCK_TEXT: Record<PasswordRule, string> = {
  min_length: '자 이상',
  letter: '영문 포함',
  digit: '숫자 포함',
  symbol: '특수문자(!@#$ 등) 포함',
  whitespace: '공백 불가',
  contains_id: 'ID를 포함하면 안 됨',
  triple_repeat: '같은 문자 3번 연속 금지',
};

describe('목업 app.js window.pwProblems와 대조', () => {
  it('목업 줄을 찾는다', () => {
    expect(pwLine.length).toBeGreaterThan(0);
  });

  it('문구 7개가 목업 줄에 글자 그대로 있고 p.push 순서가 PASSWORD_RULES 순서와 같다', () => {
    const pushes = [...pwLine.matchAll(/p\.push\(([`'])(.*?)\1\)/g)].map((m) => m[2]);
    expect(pushes).toHaveLength(PASSWORD_RULES.length);
    expect(pushes[0]).toBe('${a.pwMin}자 이상');
    PASSWORD_RULES.forEach((rule, i) => {
      expect(pushes[i], rule).toContain(MOCK_TEXT[rule]);
    });
    // 이 함수가 내는 문구가 목업 문구와 같다(min 자리는 목업 식 → 숫자)
    const all = passwordProblems('가가가 ', { id: '가' }).map((p) => p.text);
    expect(all).toEqual(pushes.map((t) => t.replace('${a.pwMin}', String(PASSWORD_MIN_DEFAULT))));
  });

  it('목업 기본값 AUTH0.pwMin이 PASSWORD_MIN_DEFAULT와 같다', () => {
    expect(appSrc).toMatch(new RegExp(`const AUTH0 = \\{[^}]*pwMin: ${PASSWORD_MIN_DEFAULT}[,\\s}]`));
  });

  it('목업 함수를 직접 실행해 고정 씨앗 무작위 값 수백 개에서 결과가 같다', () => {
    const m = /window\.pwProblems = (\(id, pw, name\) => \{.*?return p; \});/.exec(pwLine);
    expect(m, '목업 함수 떼어 내기').not.toBeNull();
    const make = new Function('getAuth', `return ${m![1]};`) as (
      g: () => { pwMin: number },
    ) => (id: string, pw: string, name?: string) => string[];

    let seed = 20261203;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return (seed >>> 8) % n;
    };
    const pool: string[] = [];
    for (let c = 0x20; c < 0x7f; c++) pool.push(String.fromCharCode(c));
    pool.push('\t', '\n', '　', ' ', '가', '한', '글', 'a', 'a', 'a', '1', '1');
    const ids = ['', 'kim', 'Ab', 'A', '1'];
    let n = 0;
    for (const min of [9, 6, 12]) {
      const mock = make(() => ({ pwMin: min }));
      for (let i = 0; i < 300; i++) {
        const len = rnd(16);
        let pw = '';
        for (let j = 0; j < len; j++) pw += pool[rnd(pool.length)];
        const id = ids[rnd(ids.length)]!;
        const opts = id ? { id, min } : { min };
        expect(texts(pw, opts), JSON.stringify({ pw, id, min })).toEqual(mock(id, pw));
        n++;
      }
    }
    expect(n).toBe(900);
  });
});
