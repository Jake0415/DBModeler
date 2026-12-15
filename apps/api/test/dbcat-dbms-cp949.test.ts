import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dbcatDecode } from '@neodb/domain';
import { CSV_DECODE_ERR, CsvRowCounter, readCsvBounded } from '../src/dbcat/dbcat-files.js';
import { CsvRowCounter as WorkerCounter } from '../../worker/src/dbcat/csv-count.js';

// T-P5-211 — CSV 표본(e2e/fixtures/dbcat/cp949) 시험에서 찾은 버그: Node의 TextDecoder('euc-kr')는 CP949 확장 영역(UHC — 앞 0x81 ~ 0xC6,
// 뒤 0x41 ~ 0xA0)을 모르고 앞 바이트를 C1 제어 글자(U+0080 ~ U+009F)로 바꿔 오류 없이 넘긴다(‘똠’ 8C 63 → "\u008Cc").
// 그대로 판에 저장되어 한글이 조용히 깨졌다. 수정 1(TP5211-01): 확장 글자를 의존성 없이 바르게 풀어 원문 그대로 읽는다(cp949.ts) — 0x80 · 정의 없는 바이트만 읽기 오류.
const H = 'SCHEMA_NAME,TABLE_NAME,COLUMN_NAME,DATA_TYPE,COMMENTS\r\n';
const cp949 = (...parts: Array<string | number[]>) => Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
// ‘가’ B0 A1(KS X 1001 — EUC-KR 범위), ‘똠’ 8C 63 · ‘갂’ 81 41(CP949 확장)
const GA = [0xb0, 0xa1], DDOM = [0x8c, 0x63], GAKK = [0x81, 0x41];

describe('CP949 확장 글자를 원문대로 읽는다(T-P5-211 · 수정 1 TP5211-01)', () => {
  let dir: string;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-cp949-')); });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (name: string, b: Buffer) => { const p = path.join(dir, name); fs.writeFileSync(p, b); return p; };

  it('KS X 1001 범위 CP949(가)는 그대로 읽는다', async () => {
    const r = await readCsvBounded(file('ok.csv', cp949(H, 'S,T,C,V,', GA, '\r\n')), 10);
    expect(r).toEqual({ text: `${H}S,T,C,V,가\r\n` });
  });

  it('[TP5211-01] 확장 글자(똠 · 갂)가 든 파일 — C1 제어 글자 없이 원문 복원', async () => {
    for (const [n, b, ch] of [['ddom', DDOM, '똠'], ['gakk', GAKK, '갂']] as const) {
      const r = await readCsvBounded(file(`${n}.csv`, cp949(H, 'S,T,C,V,', GA, ' ', b, '\r\n')), 10);
      expect(r, n).toEqual({ text: `${H}S,T,C,V,가 ${ch}\r\n` });
    }
  });

  it('[TP5211-01] 세 사본(api CsvRowCounter · worker CsvRowCounter · domain dbcatDecode)이 같은 판정 — 확장 글자 · KS X 1001 = 글, 0x80 = 읽기 오류', () => {
    const cases: Array<[string, Buffer, boolean]> = [
      ['ddom', cp949(H, 'S,T,C,V,', DDOM, '\r\n'), true],
      ['gakk', cp949(H, 'S,T,C,V,', GAKK, '\r\n'), true],
      ['x80', cp949(H, 'S,T,C,V,', GA, [0x80, 0x80], '\r\n'), false],
      ['ga', cp949(H, 'S,T,C,V,', GA, '\r\n'), true],
    ];
    for (const [n, b, ok] of cases) {
      const got = [CsvRowCounter, WorkerCounter].map((C) => { const c = new C(10); c.feed(b); c.end(); return c.decode(new Uint8Array(b)); });
      const d = dbcatDecode(new Uint8Array(b));
      const dom = 'err' in d ? { err: d.err } : { text: d.text };
      expect(got, n).toEqual([dom, dom]);
      expect('text' in dom, n).toBe(ok);
      if (ok) expect((dom as { text: string }).text, n).not.toMatch(/[\u0080-\u009f]/);
      if (!ok) expect(dom, n).toEqual({ err: CSV_DECODE_ERR });
    }
  });

  it('UTF-8 파일 안의 U+0080 ~ U+009F는 그대로(CP949로 읽은 경우만 깨짐 신호)', async () => {
    const r = await readCsvBounded(file('u8.csv', Buffer.from(`${H}S,T,C,V,a\u0085b\r\n`, 'utf8')), 10);
    expect(r).toEqual({ text: `${H}S,T,C,V,a\u0085b\r\n` });
  });
});
