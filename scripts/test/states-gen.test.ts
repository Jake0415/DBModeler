import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PERMS } from '../../packages/rules/src/perms';
import { MOCK, actions, activePhases, generateStates, mergedTasks, mockIds, phaseTasksMerged, renderStateSpec, stateCases } from '../states-gen.mjs';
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

  it('[TP116-02][F-238] 용어 자동분석 두 상태는 준비한 서로 다른 영역(ERP)을 열고 화면 경로의 영역 이름으로 가른다', () => {
    const of = (ordinal: number, area: string) => stateCases({ ...state, id: `MS-term-wizard-${ordinal}`, screen: 'term-wizard.html', url: `term-wizard.html?area=${area}` }, ['tmulti'])[0];
    expect(of(1, 'rq')).toMatchObject({ url: '/term-wizard', ids: { area: 'rq' }, system: 'ERP', checks: ['대상 선택'], scoped: [['#crumb-area', [MOCK.rq]]] });
    expect(of(2, 'e_hr')).toMatchObject({ url: '/term-wizard', ids: { area: 'hr' }, system: 'ERP', checks: ['대상 선택'], scoped: [['#crumb-area', [MOCK.hr]]] });
    expect(MOCK.hr).toBe('인사관리');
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
  describe('목업 예시 데이터 상태(T-P2-G6F13)', () => {
    const msRows: Array<typeof state & { kind: string }> = JSON.parse(
      readFileSync(new URL('../../docs/impl/trace/requirements.json', import.meta.url), 'utf8'),
    ).rows.filter(({ kind }: { kind: string }) => kind === 'MS');
    const row = (id: string) => msRows.find((r) => r.id === id)!;
    const one = (id: string, account = 'tmulti') => stateCases(row(id), [account])[0];

    it('[TPG6B15-07] 결재 문서 상태는 상세 패널 안에서 준비한 문서 번호 · 종류 · 단계 · 상태를 보고, 없는 문서 안내가 없음을 본다', () => {
      const panel = ['complementary', '결재 문서'];
      const cases = {
        'MS-approvals-2': ['excel', ['{doc}', '사전 신청', '엑셀 일괄']],
        'MS-approvals-3': ['risk-v2', ['{doc}', '모델 확정', MOCK.risk, 'v2 모델 보기', '내 차례']],
        'MS-approvals-4': ['final-turn', ['{doc}', '사전 신청', MOCK.finalDomain, '내 차례']],
        'MS-approvals-5': ['done', ['{doc}', '사전 신청', MOCK.doneWord, '완료']],
      } as const;
      for (const [id, [key, checks]] of Object.entries(cases)) {
        const s = one(id, id === 'MS-approvals-4' ? 'town' : 'tmulti');
        expect(s.ids, id).toEqual({ doc: key });
        expect(s.url, id).not.toContain('doc=');
        expect(s.checks, id).toEqual([]);
        expect(s.scoped, id).toEqual([[panel, checks]]);
        expect(s.absent, id).toEqual(['문서를 찾을 수 없습니다']);
      }
    });

    it('[TPG6F13-01] 결재 중인 문서는 상세 패널 결재선의 현재 단계(aria-current="step") 이름을 본다', () => {
      const panel = ['complementary', '결재 문서'];
      expect(one('MS-approvals-3').currentStep).toEqual([panel, 'DA 승인']);
      expect(one('MS-approvals-4', 'town').currentStep).toEqual([panel, '최종 승인']);
      // 완료 · 엑셀 일괄(신청 직후 화면) 문서는 현재 단계 단언이 없다
      expect(one('MS-approvals-5').currentStep).toBeUndefined();
      // ‘최종 승인’ 글만으로 통과하지 않는다 — 단계 이름은 현재 단계 항목 안에서만 본다
      expect(JSON.stringify(one('MS-approvals-4', 'town').scoped)).not.toContain('최종 승인');
    });

    it('[TPG6B15-08] 요구사항·프로젝트 상태는 e_hr이 아니라 준비한 같은 이름 영역(ERP)을 연다', () => {
      for (const id of ['MS-model-1', 'MS-standardize-1', 'MS-standardize-2', 'MS-standardize-3']) {
        const s = one(id);
        expect(s.ids, id).toEqual({ area: 'rq' });
        expect(s.url, id).not.toContain('e_hr');
        expect(s.url, id).not.toContain('area=');
        expect(s.system, id).toBe('ERP');
        expect(JSON.stringify(s.checks), id).not.toContain('인사관리');
      }
      expect(one('MS-model-1').checks).toEqual([MOCK.rq, '모델 검증']);
      expect(one('MS-standardize-1').checks).toEqual([MOCK.rq]);
      expect(one('MS-model-2')).toMatchObject({ ids: { area: 'risk' }, checks: [MOCK.risk, '검토 중'] });
      expect(one('MS-standardize-4')).toMatchObject({ ids: { area: 'risk' }, url: '/standardize', checks: ['확정 결재 중이라 고칠 수 없습니다'] });
    });

    it('[TPG6B15-09] v4 사본은 문서 번호 · v4 확정본을, 미준수 해결 후 예시는 예시 안내 · 편집 · 확정 신청 제한을 본다', () => {
      expect(one('MS-model-3')).toMatchObject({ ids: { area: 'rq', snap: 'rq-v4' }, url: '/model', checks: ['{snap} · v4 확정본'] });
      expect(one('MS-model-4')).toMatchObject({
        ids: { area: 'rq' }, url: '/model?state=resolved',
        checks: ['미준수 해결 후', '저장·확정 신청·판정 기록이 되지 않습니다'],
      });
    });

    it('[TPG6F13-02] 미준수 해결 후 예시는 모델 머리의 [확정 신청]이 보이고 흐림인지 본다(없어서 통과하는 길 없음)', () => {
      // 목업 · 구현 공통 id #confirm-btn으로 찾는다(‘확정 신청 계속’ 같은 다른 버튼으로 통과하지 않음)
      expect(one('MS-model-4').blocked).toEqual([['#confirm-btn', 'dim'], ['모델 편집', 'hidden-or-dim']]);
      // 앱 · 목업에 없는 이름(‘모델 확정 신청’)으로 찾지 않는다
      expect(JSON.stringify(one('MS-model-4').blocked)).not.toContain('모델 확정 신청');
    });

    it('[TPG6B15-10] 주소 조건의 결과(도메인 신청 폼 · 산출 검색 결과 · 예외 필터 · 가져오기 띠)를 본다', () => {
      const domain = one('MS-dictionary-2');
      expect(domain.url).toBe('/dictionary?req=domain');
      // TPG6F13-03: 선택 버튼만이 아니라 도메인 폼 고유 입력란(도메인 그룹 · 논리 타입)을 바구니 안에서 본다
      expect(domain.scoped).toEqual([[['complementary', '바구니 · 신청하기'], [
        ['group', '새 항목 종류'], ['combobox', '도메인 그룹 *'], ['combobox', '논리 타입 *'],
      ]]]);
      expect(domain.pressed).toEqual([['새 항목 종류', '도메인']]);
      // TPG6F13-04: 사전 결과 표에 검색 대상이 있고 모든 행이 검색어에 맞는다
      expect(one('MS-dictionary-4', 'tview')).toMatchObject({
        ids: {}, checks: ['‘산출’ 검색', MOCK.doneWord], rows: { table: '영문명·설명', has: [MOCK.doneWord], prefix: [['이름', '영문약어'], '산출'] },
      });
      // TPG6F13-04: 예외 필터 결과 표의 모든 행 상태가 ‘예외’
      expect(one('MS-standardize-2')).toMatchObject({
        url: '/standardize?f=ex', checks: [MOCK.exAttr], pressed: [['판정 상태', '예외']], absent: [MOCK.keepAttr],
        rows: { table: '진단', has: [MOCK.exAttr], every: ['상태', '예외'] },
      });
      // TPG6F13-04: 완료 문구는 페이지 어디가 아니라 가져오기 띠(#from-import) 안에서
      const imported = one('MS-standardize-3');
      expect(imported).toMatchObject({ url: '/standardize?from=import', checks: [] });
      expect(imported.scoped).toEqual([['#from-import', ['가져오기가 끝나 열었습니다', `가져온 구조를 ‘${MOCK.rq}’ 영역`]]]);
    });

    it('준비 데이터를 쓰는 P2 상태는 실행하고 뒤 단계는 fixme로 남긴다', () => {
      const p2 = renderStateSpec(row('MS-system-1'), ['tmulti']);
      expect(p2).toMatch(/^test\("\[MS-system-1\]/);
      expect(p2).toContain('"heading":"통합ERP"');
      expect(p2).toContain('"ids":{}');
      expect(p2).toContain('mockData');
      expect(activePhases.has('P3')).toBe(false);
      // 뒤 단계(P4) 상태는 배정 작업이 병합되기 전 fixme — MS-home은 T-P4-107(TP4107-05), MS-mypage는 T-P4-203 · 204(TP4G6S6-01)로 실행, MS-db-catalog는 아직 fixme
      expect(renderStateSpec(row('MS-mypage-1'), ['tmulti'])).toMatch(/^test\("/);
      expect(renderStateSpec(row('MS-db-catalog-1'), ['tmulti'])).toMatch(/^test\.fixme\(/);
      // MS-settings-1 — 제품 결함(G6S6 해시 없는 /settings 기본 탭)이 고쳐져 stateOptions.fixme를 뺐다(T-P5-007) — 이제 실행한다
      expect(renderStateSpec(row('MS-settings-1'), ['tadm'])).toMatch(/^test\("\[MS-settings-1\]/);
      expect(renderStateSpec(row('MS-home-1'), ['tmulti'])).toMatch(/^test\("/);
      // 준비한 영역 이름은 mock-data.ts와 같은 파일(e2e/states/mock-names.json)
      // P3 배정 상태(D-091 덧붙임 13 — MS-approvals-2 · MS-dictionary-1)는 데이터만 미리 준비하고, 배정 P3 작업이 모두 병합되기 전에는 단계 판정으로 fixme(F-970)
      for (const id of Object.keys(mockIds)) {
        const phase = row(id)?.phase;
        expect(phase, id).toMatch(/^P[234]$/);
        if (phase === 'P3') expect(renderStateSpec(row(id), ['tmulti']), id).toMatch(phaseTasksMerged(row(id)) ? /^test\("/ : /^test\.fixme\(.*"P3 배정/);
      }
    });

    it('뒤 단계 상태도 배정 작업이 모두 main에 병합됐으면 실행한다(F-970)', () => {
      // MS-dictionary-1 = P3 · T-P3-009(병합) — 실행
      expect(mergedTasks.has('T-P3-009')).toBe(true);
      expect(phaseTasksMerged(row('MS-dictionary-1'))).toBe(true);
      expect(renderStateSpec(row('MS-dictionary-1'), ['tview'])).toMatch(/^test\("\[MS-dictionary-1\]/);
      // 배정 작업 하나라도 병합 전이면 fixme(예: 같은 상태에 미병합 작업을 더함)
      const pending = { ...row('MS-dictionary-1'), tasks: ['T-P3-009', 'T-P3-999', 'T-P1-16'] };
      expect(phaseTasksMerged(pending)).toBe(false);
      expect(renderStateSpec(pending, ['tview'])).toMatch(/^test\.fixme\(.*T-P3-999/);
      // 그 단계 작업이 없으면(앞 단계 작업만) 병합으로 보지 않는다
      expect(phaseTasksMerged({ ...row('MS-dictionary-1'), tasks: ['T-P1-16'] })).toBe(false);
      // F-238 — 두 영역을 준비해 실행(T-P3-054)
      for (const id of ['MS-term-wizard-1', 'MS-term-wizard-2']) expect(renderStateSpec(row(id), ['tmulti']), id).toMatch(/^test\("/);
      // T-P3-107 병합 — 편집용 내려받기 상태도 실행
      expect(renderStateSpec(row('MS-dictionary-3'), ['tmulti'])).toMatch(/^test\("\[MS-dictionary-3\]/);
    });

    it('[T-P3-116] 업로드 묶음 상태는 목업의 없는 번호가 아니라 준비한 묶음 번호를 본다', () => {
      expect(one('MS-excel-import-3')).toMatchObject({ url: '/excel-import', ids: { resume: 'excel' }, checks: [`{resume} · ${MOCK.excelFile}`, '신청된 묶음은 조회 전용'] });
      expect(one('MS-excel-import-4')).toMatchObject({ url: '/excel-import', ids: { verify: 'excel' } });
      expect(one('MS-uploads-2')).toMatchObject({ url: '/uploads', ids: { b: 'excel' }, scoped: [['#pn-up', ['{b}', MOCK.excelFile]]] });
      expect(one('MS-outputs-1')).toMatchObject({ url: '/outputs?k=tbl', ids: { area: 'rq' } });
    });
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
    expect(decls).toHaveLength(90);
    // D-091 덧붙임 13 세 상태는 trace:extract가 P3로 배정해 단계 판정으로 fixme —
    // 배정 작업(T-P3-009 · T-P3-107)이 모두 병합돼 실행한다(F-970 · T-P3-116)
    const lateAssigned = new Map([['MS-approvals-2', true], ['MS-dictionary-1', true], ['MS-dictionary-3', true]]);
    // 배정 작업이 병합됐어도 제품 결함으로 fixme인 상태(stateOptions.fixme — TP4G6S6-01). 지금은 없음 — MS-settings-1은 고쳐져 실행(T-P5-007)
    const productDefect = new Set<string>();
    const isActive = (row: { id: string; phase: string; tasks: string[] }) =>
      (activePhases.has(row.phase) || phaseTasksMerged(row)) && !productDefect.has(row.id);
    const msRows = rows.filter(({ kind }: { kind: string }) => kind === 'MS');
    for (const [id, active] of lateAssigned) {
      const row = msRows.find((r: { id: string }) => r.id === id);
      expect(row?.phase).toBe('P3');
      expect(isActive(row), id).toBe(active);
    }
    const activeCount = msRows.filter(isActive).reduce((n: number, row: { id: string }) => n + roles[row.id].length, 0);
    // P1 9 + P2 23 + 병합된 P3 23(MS-dictionary-1 2 + T-P3-116에서 풀린 14 + T-P3-303 MS-domain-groups 2 + T-P3-304 MS-rules 2 + T-P3-403 MS-datatypes 3) 실행(T-P2-G6F13 · G6F34 · F-970), 나머지 뒤 단계 fixme
    // + T-P3-604 MS-std-common 1 + T-P3-603 MS-term-wizard 2(F-238 — T-P3-054) + T-P4-107 MS-home 3(TP4107-05)
    // + TP4G6S6-01 P4 병합 7(MS-audit-1 · login-3 · mypage-1 ~ 3 · settings-2 · 3) + settings-1(제품 결함 고쳐져 실행 — T-P5-007) 1
    expect(activeCount).toBe(69);
    expect(decls.filter(({ mods }: { mods: string[] }) => mods.includes('fixme'))).toHaveLength(90 - activeCount);
    for (const row of msRows) {
      for (const account of roles[row.id]) {
        const title = `[${row.id}] ${row.title} @${account}`;
        const active = isActive(row);
        expect(decls.find((test: { title: string }) => test.title === title)).toMatchObject({ mods: active ? [] : ['fixme'] });
      }
    }
    expect(() => generateStates(rows, manifest, {})).toThrow('수가 다릅니다');
  });
});
