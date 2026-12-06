import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PERMS } from '../../packages/rules/src/perms';
import { actions, generateStates, renderStateSpec, stateCases } from '../states-gen.mjs';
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
  it('[TP116-02] 실제 실행 조건이 같은 상태 쌍은 근거가 없으면 생성하지 않는다', () => {
    const first = { ...state, kind: 'MS' };
    const second = { ...first, id: 'MS-login-01' };
    const entry = { url: first.url, label: '처음 로그인' };
    const manifest = { screens: [{ file: first.screen, name: '로그인', states: [entry, entry] }] };
    expect(() => generateStates([first, second], manifest, { [first.id]: ['tmulti'], [second.id]: ['tmulti'] }))
      .toThrow(/겹침.*MS-login-1.*MS-login-01/);
  });

  it('[TP116-02] ERP 카탈로그의 두 상태는 판 준비와 이력 단언이 다르다', () => {
    const catalog = { ...state, screen: 'db-catalog.html' };
    const [withSnapshot] = stateCases({ ...catalog, id: 'MS-db-catalog-1', url: 'db-catalog.html?system=RQMS' }, ['tmulti']);
    const [withoutSnapshot] = stateCases({ ...catalog, id: 'MS-db-catalog-6', url: 'db-catalog.html?system=ERP' }, ['tmulti']);
    expect(withSnapshot).toMatchObject({ url: '/db-catalog?system=ERP', setup: 'catalog-with-snapshot', history: ['button', '테이블 보기'] });
    expect(withoutSnapshot).toMatchObject({ url: '/db-catalog?system=ERP', setup: 'catalog-without-snapshot', history: '아직 수집한 판이 없습니다' });
  });

  it('[TP116-02] F-238 대상 상태는 대기 근거와 배정 단계를 함께 기록한다', () => {
    for (const ordinal of [1, 2]) {
      const source = renderStateSpec({ ...state, id: `MS-term-wizard-${ordinal}`, screen: 'term-wizard.html',
        url: 'term-wizard.html?area=e_hr', phase: 'P2', tasks: ['T-P1-16'] }, ['tmulti']);
      expect(source).toContain('test.fixme(');
      expect(source).toContain('P2 배정 · T-P1-16 · F-238 결정 대기 — 두 업무 영역 계정 필요');
    }
  });

  it('[TP116-03] 동작 대응표는 실제 PERMS ID와 목업 동작을 연결한다', () => {
    const source = renderStateSpec({ ...state, id: 'MS-db-catalog-5', screen: 'db-catalog.html', url: 'db-catalog.html' }, ['town']);
    expect(source).toContain(JSON.stringify(['dbcat.collect', '파일 고르기', 'disabled', 'system']));
    expect(source).toContain(JSON.stringify(['dbcat.source', '원천 관리', 'hidden']));
    const ids = new Set(PERMS.map(({ id }) => id));
    for (const controls of Object.values(actions)) {
      for (const [id] of controls as [typeof PERMS[number]['id'], string][]) expect(ids.has(id), id).toBe(true);
    }
    expect(actions['db-catalog']).toContainEqual(['dbcat.collect', '파일 고르기', 'disabled', 'system']);
    expect(actions.settings).toContainEqual(['users', '사용자 등록', 'hidden']);
  });

  it.each([
    [2, 'hist', '수집 이력', '수집 시각'], [3, 'tables', '테이블 · 컬럼', '행 수(추정)'],
    [9, 'conform', '표준 준수', '표준 용어 · 도메인 타입'],
  ])('[TP116-01] MS-db-catalog-%i에 선택 탭과 패널 고유 요소를 생성한다', (ordinal, queryTab, tab, element) => {
    const source = renderStateSpec({ ...state, id: `MS-db-catalog-${ordinal}`, screen: 'db-catalog.html', url: `db-catalog.html?tab=${queryTab}` }, ['tmulti']);
    expect(source).toContain(`"tab":${JSON.stringify(tab)}`);
    expect(source).toContain(`"panel":${JSON.stringify(['columnheader', element])}`);
    expect(source).not.toContain('"otherPanels":');
    expect(source).not.toContain('파일 고르기');
  });

  it('[TP116-04][MS-login-2] 만료 안내의 화면명과 로그인 뒤 복귀할 원래 주소를 생성한다', () => {
    const source = renderStateSpec({ ...state, id: 'MS-login-2',
      url: 'login.html?from=model.html%3Farea%3Drq&expired=1' }, ['tmulti']);
    expect(source).toContain('"url":"/login?from=%2Fmodel%3Farea%3Drq&expired=1"');
    expect(source).toContain('"loginReturn":{"screen":"모델","url":"/model?area=rq"}');
  });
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
    expect(decls).toHaveLength(84);
    expect(decls.filter(({ mods }: { mods: string[] }) => mods.includes('fixme'))).toHaveLength(75);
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
