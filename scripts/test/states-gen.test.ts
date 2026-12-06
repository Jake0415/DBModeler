import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateStates, renderStateSpec } from '../states-gen.mjs';
import { testDecls } from '../trace-lib.mjs';

const state = {
  id: 'MS-login-1',
  screen: 'login.html',
  title: '로그인 — 처음 로그인',
  url: 'login.html',
  phase: 'P1',
  tasks: ['T-P1-08', 'T-P1-16'],
};

describe('목업 상태 시험 생성', () => {
  it('상태와 계정마다 추적 가능한 제목으로 활성 시험을 만든다', () => {
    const source = renderStateSpec(state, ['tadm', 'tmulti']);

    expect(source).toContain('test("[MS-login-1] 로그인 — 처음 로그인 @tadm"');
    expect(source).toContain('test("[MS-login-1] 로그인 — 처음 로그인 @tmulti"');
    expect(source).not.toContain('test.fixme');
  });

  it('같은 상태를 뒤 단계에 배정하면 단계와 작업을 적어 fixme로 생성한다', () => {
    const source = renderStateSpec({ ...state, phase: 'P4', tasks: ['T-P4-01', 'T-P1-16'] }, ['tadm']);

    expect(source).toContain('test.fixme("[MS-login-1] 로그인 — 처음 로그인 @tadm"');
    expect(source).toContain('P4');
    expect(source).toContain('T-P4-01');
  });

  it('계정의 입력 순서와 무관하게 같은 소스를 생성한다', () => {
    expect(renderStateSpec(state, ['tadm', 'tmulti'])).toBe(renderStateSpec(state, ['tmulti', 'tadm']));
  });

  it('목업 주소의 계정과 복귀 경로를 앱 주소로 바꾼다', () => {
    const source = renderStateSpec({ ...state, url: 'login.html?as=kim&from=model.html%3Farea%3Drq' }, ['tmulti']);
    expect(source).toContain('"url":"/login?as=tmulti&from=%2Fmodel%3Farea%3Drq"');
    expect(source).toContain('"anonymous":true');
  });

  it('추적 수집기가 전체 상태의 기대 계정과 활성·fixme 선언을 인식한다', () => {
    const read = (file: string) => JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'));
    const { rows } = read('docs/impl/trace/requirements.json');
    const manifest = read('docs/impl/screen-manifest.json');
    const roles = read('e2e/states/expected-roles.json');
    const source = generateStates(rows, manifest, roles);
    const decls = testDecls(source, 'e2e/states/mockup-states.spec.ts');

    const generated = readFileSync(new URL('../../e2e/states/mockup-states.spec.ts', import.meta.url), 'utf8');
    expect(source).toBe(generated.replace(/\r\n/g, '\n'));
    expect(decls).toHaveLength(Object.values(roles).flat().length);
    for (const row of rows.filter(({ kind }: { kind: string }) => kind === 'MS')) {
      for (const account of roles[row.id]) {
        const title = `[${row.id}] ${row.title} @${account}`;
        expect(decls.find((test: { title: string }) => test.title === title)).toMatchObject({
          mods: row.phase === 'P1' ? [] : ['fixme'],
        });
      }
    }
    expect(() => generateStates(rows, manifest, {})).toThrow('수가 다릅니다');
  });
});
