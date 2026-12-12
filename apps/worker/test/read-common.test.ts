import { afterAll, describe, expect, it } from 'vitest';
import { commonDiff } from '@neodb/rules';
import { codeValuesOf, readCommonFile } from '../src/intake/read-common.js';
import { composeWordIds } from '../src/jobs/common-apply.js';
import { COMMON_READ_LIMITS, commonToken, enqueueCommon } from '../src/jobs/common-read.js';
import { bookRows, seedCurrent, seedEdition, writeCommonBook } from './common-book.js';
import { tmpDir, writeBook } from './xlsx-helpers.js';

// T-P3-602a — 공통표준 원본 읽기(순수 · 파일). 반영 · 저장은 integration/common-editions.test.ts
const t = tmpDir('neodb-common-');
afterAll(() => t.clean());
const opt = { limits: COMMON_READ_LIMITS };

describe('공통표준 원본 읽기', () => {
  it('[BH-std-common-037] 지금 판 원본을 그대로 다시 읽으면 바뀐 것이 없다 — 제정차수에 ‘(폐기)’인데 사용 중으로 적재된 것만 나온다', async () => {
    const seed = seedEdition();
    const r = await readCommonFile(await writeCommonBook(t.file(), bookRows(seed)), opt);
    expect(r.rows).toBe(seed.words.length + seed.domains.length + seed.terms.length);
    const { rows } = commonDiff(seedCurrent(seed), r.items, []);
    const odd = rows.filter((x) => x.change !== 'retire');
    // 시드가 틀린 두 건만 바로잡힘으로 나온다 — 소유구분 코드값이 쉼표에서 잘림 · 지붕구조구분코드는 ‘(폐기후제정)’인데 사용 중지로 적재됨
    expect(odd.map((x) => [x.change, x.kind, x.name, Object.keys(x.fields ?? {})])).toEqual([['change', 'code', '소유구분', ['values']], ['change', 'code', '지붕구조구분코드', ['status']]]);
    const flagged = [...seed.words, ...seed.domains, ...seed.terms].filter((x) => x.status === 'active' && /\(폐기\)/.test(x.enactRound)).length;
    expect(rows.length).toBe(flagged + odd.length);
  }, 60_000);

  it('시트마다 이름으로 잇는다 — 제목 줄 아래 머리글 · 열 순서 · 이음동의어 목록 · 형식단어 · 길이', async () => {
    const f = await writeBook(t.file(), {
      용어: [['용어명', '영문약어명', '도메인명', '제정차수', '허용값', '행정표준코드명', '소관기관명'], ['가구코드', 'HSHD_CD', '코드C2', '9차(2026-05)', '01 : 1인, 02 : 다인 …', '가구', '통계청']],
      단어: [['공공데이터 공통표준'], ['단어명', '제정차수', '영문약어명', '형식단어 여부', '이음동의어'], ['가구', '9차(2026-05)', 'HSHD', 'Y', '세대, 집'], ['옛말', '1차(2020-08)(폐기)', 'OLD', 'N', '-']],
      도메인: [['제정차수', '도메인그룹명', '도메인분류명', '도메인명', '데이터타입', '데이터길이', '소수점길이'], ['9차(2026-05)', '코드', '코드', '코드C2', 'CHAR', 2, '']],
    });
    const { items, rows } = await readCommonFile(f, opt);
    expect(rows).toBe(4);
    expect(items.map((x) => [x.kind, x.name, x.abbr, x.retired])).toEqual([['word', '가구', 'HSHD', false], ['word', '옛말', 'OLD', true], ['domain', '코드C2', '', false], ['term', '가구코드', 'HSHD_CD', false], ['code', '가구', 'HSHD', false]]);
    expect(items[0]!.values).toEqual({ enactRound: '9차(2026-05)', isFormat: true, synonyms: ['세대', '집'] });
    expect(items[2]!.values).toMatchObject({ dataType: 'CHAR', length: 2, scale: null });
    expect(items[4]!.values).toEqual({ domain: '코드C2', enactRound: '9차(2026-05)', allowedRaw: '01 : 1인, 02 : 다인 …', orgName: '통계청', values: [{ value: '01', meaning: '1인', sort: 1, status: 'active' }, { value: '02', meaning: '다인', sort: 2, status: 'active' }] });
  });

  it('[F-1243] 읽는 동안 (지나간 행, 전체 행)을 알린다 — 처음은 0, 줄지 않고, 분자 · 분모 모두 세 시트의 행 수(머리글 포함)', async () => {
    const book = bookRows(seedEdition());
    const got: Array<[number, number]> = [];
    const r = await readCommonFile(await writeCommonBook(t.file(), book), { ...opt, onRows: (n, total) => { got.push([n, total]); } });
    expect(got[0]).toEqual([0, r.rows + 3]);
    expect(new Set(got.map(([, total]) => total)).size).toBe(1);
    // [F-1243] 분자도 분모와 같은 기준(지나간 행 — 머리글 · 빈 행 포함)이라 분모를 넘지 않고 같은 눈금으로 오른다
    const all = r.rows + 3;
    expect(got.map(([n]) => n)).toEqual(Array.from({ length: Math.floor(all / 1000) + 1 }, (_, i) => i * 1000));
    expect(got.every(([n, total]) => n <= total)).toBe(true);
  }, 60_000);

  it('시트 · 필수 열이 없으면 HEADER_MISSING, 행 상한을 넘으면 FILE_TOO_MANY_ROWS', async () => {
    const none = await writeBook(t.file(), { 단어: [['단어명']] });
    await expect(readCommonFile(none, opt)).rejects.toMatchObject({ code: 'HEADER_MISSING', message: expect.stringContaining('제정차수') });
    const two = await writeBook(t.file(), { 단어: [['제정차수', '단어명', '영문약어명'], ['1차', 'ㄱ', 'A']] });
    await expect(readCommonFile(two, opt)).rejects.toMatchObject({ code: 'HEADER_MISSING', message: expect.stringContaining('도메인 시트') });
    const f = await writeCommonBook(t.file(), bookRows({ ...seedEdition(), terms: [] }));
    await expect(readCommonFile(f, { ...opt, maxRows: 10 })).rejects.toMatchObject({ code: 'FILE_TOO_MANY_ROWS' });
  });

  it('코드값 — 일부 표시 · 같은 값은 첫 줄 · 설명 글은 코드값으로 읽지 않는다 · 원본에 없는 상위 값 칸은 싣지 않는다', () => {
    expect(codeValuesOf('001 : 본인, 002 : 처 …')).toEqual({ partial: true, values: [{ value: '001', meaning: '본인', sort: 1, status: 'active' }, { value: '002', meaning: '처', sort: 2, status: 'active' }] });
    expect(codeValuesOf('1 : 가, 1 : 나').values.map((x) => x.meaning)).toEqual(['가']);
    expect(codeValuesOf('코드 10자리 중 앞자리(22:가교리, 42:가학리 …)').values).toEqual([]);
    expect(codeValuesOf('').values).toEqual([]);
  });

  it('코드값의 ‘(미사용)’ 상태를 지킨다', () => {
    expect(codeValuesOf('01 : 가 (미사용), 02 : 나').values.map((v) => [v.value, v.meaning, v.status])).toEqual([['01', '가', 'retired'], ['02', '나', 'active']]);
  });

  it('구성 단어 — 약어 조각과 이름이 함께 맞는 단어', () => {
    const m = new Map([['FAM', [{ id: 'W-1', name: '가족' }]], ['REL', [{ id: 'W-2', name: '관련' }, { id: 'W-3', name: '관계' }]]]);
    expect(composeWordIds('가족관계', 'FAM_REL', m)).toEqual(['W-1', 'W-3']);
    expect(composeWordIds('가족번호', 'FAM_NO', m)).toEqual([]);
  });

  it('작업 갈래 — run은 반영 · rev는 읽기 · 둘 다 없으면 오류', async () => {
    const sent: string[] = [];
    const sender = { send: (name: string, d: object, o: { singletonKey?: string }) => { sent.push(`${name} ${JSON.stringify(d)} ${o.singletonKey}`); return Promise.resolve('1'); } };
    const { createCommonReadJob } = await import('../src/jobs/common-read.js');
    const { createCommonApplyJob } = await import('../src/jobs/common-apply.js');
    const jobs = { read: createCommonReadJob(() => ({}) as never), apply: createCommonApplyJob(() => ({}) as never) };
    await enqueueCommon(sender, jobs, { commonBatchId: 'b', rev: 1 });
    await enqueueCommon(sender, jobs, { commonBatchId: 'b', run: 2 });
    await expect(enqueueCommon(sender, jobs, { commonBatchId: 'b' })).rejects.toThrow(/회차/);
    expect(sent).toEqual(['intake.common_read {"batchId":"b","rev":1} b:1', 'intake.common_apply {"batchId":"b","run":2} b:2']);
    expect(commonToken({ fileSha256: 'a', dictRev: 1, baseVer: null })).toMatch(/^[0-9a-f]{64}$/);
  });
});
