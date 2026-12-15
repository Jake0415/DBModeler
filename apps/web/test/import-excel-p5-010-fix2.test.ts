// @vitest-environment jsdom
/**
 * T-P5-010 수정 2 — 재리뷰 1 높음(TP5010-01 · 02 · 03 · 04).
 * 기대 근거: 설계 §13.7(압축 해제 상한 · 좌표 — MODEL_DEF_LIMITS) · 목업 import-excel.html 781(10MB) · 787(raw:false — 보이는 글자) · 799 ~ 808(결과 파일) · F-1553.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { MODEL_DEF_HEADER_SPEC, MODEL_DEF_LIMITS } from '@neodb/domain';
import { mapHeaders } from '@neodb/rules';
import type { SheetMapping } from '@neodb/api-client';
import { issue } from './modelImportServer';
import { formatNumber } from '../src/pages/import-excel/numFmt';
import { INFLATE_CHUNK, XlsxLimitError, inflate, makeResult, readXlsx, resultXlsx, rowValues } from '../src/pages/import-excel/resultFile';
import { T, errxText } from '../src/pages/import-excel/importRules';
import { NS, bookZip, colLetters, dense, independentCells, sheetOf } from './import-excel-raw';

afterEach(() => vi.unstubAllGlobals());

/** 섞인 바이트(압축이 거의 안 됨) — 압축 입력이 여러 청크가 되게 */
const noisy = (n: number) => {
  const b = new Uint8Array(n);
  let x = 12345;
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    b[i] = x >>> 24;
  }
  return b;
};

/** 실제 DecompressionStream 앞에 끼워 공급되는 압축 입력 청크 크기를 적는다 */
function tapDecompression(onChunk: (n: number, i: number) => void, onOutput?: (n: number) => void): number[] {
  const Real = globalThis.DecompressionStream;
  const sizes: number[] = [];
  vi.stubGlobal(
    'DecompressionStream',
    class {
      readable: ReadableStream<Uint8Array>;
      writable: WritableStream<Uint8Array>;
      constructor(fmt: CompressionFormat) {
        const real = new Real(fmt);
        const writer = real.writable.getWriter();
        this.writable = new WritableStream({
          write(ch) {
            sizes.push(ch.length);
            onChunk(ch.length, sizes.length);
            return writer.write(ch as Uint8Array<ArrayBuffer>);
          },
          close: () => writer.close(),
          abort: (e) => writer.abort(e),
        });
        this.readable = real.readable as unknown as ReadableStream<Uint8Array>;
        if (onOutput) this.readable = this.readable.pipeThrough(new TransformStream({
          transform(chunk, c) {
            onOutput(chunk.length);
            c.enqueue(chunk);
          },
        }));
      }
    },
  );
  return sizes;
}

describe('[BH-import-excel-053][BH-import-excel-064] TP5010-01 압축 입력을 작은 청크로 나눠 공급 — 청크 사이마다 상한 · 취소', () => {
  const raw = noisy(600 * 1024);
  const z = deflateRawSync(raw);
  it(`청크는 ${64}KiB 이하로 나눠 공급되고, 다 풀면 원래 바이트`, async () => {
    expect(INFLATE_CHUNK).toBe(64 * 1024);
    const sizes = tapDecompression(() => undefined);
    const out = await inflate(z, raw.length, { left: 10 * 1024 * 1024 });
    expect(Buffer.from(out).equals(Buffer.from(raw))).toBe(true);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(INFLATE_CHUNK);
    expect(sizes.length).toBe(Math.ceil(z.length / INFLATE_CHUNK));
    expect(sizes.reduce((s, n) => s + n, 0)).toBe(z.length);
  });
  it('도중 취소 — 둘째 청크 공급 때 취소하면 남은 압축 입력을 더 공급하지 않고 AbortError', async () => {
    const ac = new AbortController();
    const sizes = tapDecompression((_, i) => {
      if (i === 2) ac.abort();
    });
    await expect(inflate(z, raw.length, { left: 10 * 1024 * 1024, signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
    const all = Math.ceil(z.length / INFLATE_CHUNK);
    expect(all).toBeGreaterThanOrEqual(9);
    expect(sizes.length).toBeLessThanOrEqual(4);
  });
  it('도중 상한 — 누적 해제량 상한(128KiB)을 넘으면 남은 입력을 공급하지 않고 XlsxLimitError', async () => {
    const sizes = tapDecompression(() => undefined);
    await expect(inflate(z, raw.length, { left: 128 * 1024 })).rejects.toBeInstanceOf(XlsxLimitError);
    expect(sizes.length).toBeLessThanOrEqual(4);
  });
  it.each([
    ['항목', 128, 4096],
    ['누적', 4096, 128],
    ['시작부터 소진', 4096, 0],
  ] as const)('[BH-import-excel-053][BH-import-excel-064] %s 예산 소진 뒤 입력 0회, 출력 초과는 한 청크 이하', async (_, declared, left) => {
    const limit = Math.min(declared, left);
    const outputChunk = 32;
    let produced = 0;
    let feedsAfterLimit = 0;
    // 입력 하나에서 여러 출력을 만드는 해제기를 계측한다. 운영 크기의 파일이나 메모리 할당은 필요 없다.
    vi.stubGlobal('DecompressionStream', class extends TransformStream<Uint8Array, Uint8Array> {
      constructor() {
        super({
          transform(input, controller) {
            if (produced >= limit) feedsAfterLimit++;
            for (let i = 0; i < input.length * 4; i += outputChunk) {
              const chunk = new Uint8Array(Math.min(outputChunk, input.length * 4 - i));
              produced += chunk.length;
              controller.enqueue(chunk);
            }
          },
        });
      }
    });
    await expect(inflate(new Uint8Array(256), declared, { left })).rejects.toBeInstanceOf(XlsxLimitError);
    expect(feedsAfterLimit).toBe(0);
    expect(produced).toBeGreaterThanOrEqual(limit);
    expect(produced).toBeLessThanOrEqual(limit + outputChunk);
  });
  it('[BH-import-excel-064] 실제 deflate 출력이 남은 예산을 넘는 첫 청크에서 멈춘다', async () => {
    const text = new TextEncoder().encode('테이블 정의서\n'.repeat(200));
    const compressed = deflateRawSync(text);
    const limit = 127;
    let produced = 0;
    let lastChunk = 0;
    let feedsAfterLimit = 0;
    tapDecompression(() => {
      if (produced >= limit) feedsAfterLimit++;
    }, (size) => {
      produced += size;
      lastChunk = size;
    });
    await expect(inflate(compressed, text.length, { left: limit })).rejects.toBeInstanceOf(XlsxLimitError);
    expect(feedsAfterLimit).toBe(0);
    expect(produced).toBeGreaterThan(limit);
    expect(produced - lastChunk).toBeLessThanOrEqual(limit);
  });
  it('[BH-import-excel-053] 실제 해제 크기와 항목·누적 상한이 같으면 마지막 바이트까지 복원한다', async () => {
    // 이 정상 문서는 압축 바이트 17개 중 16개만으로 출력이 전부 나오고, 마지막 바이트에 종료 코드가 걸친다.
    const source = Buffer.from('model row '.repeat(29));
    const out = await inflate(deflateRawSync(source), source.length, { left: source.length });
    expect(Buffer.from(out).equals(source)).toBe(true);
  });
  it('readXlsx도 같은 공급 — 시트 항목이 여러 청크로', async () => {
    const sizes = tapDecompression(() => undefined);
    const body = `<worksheet ${NS}><!--${Buffer.from(noisy(300 * 1024)).toString('base64')}--><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>가</t></is></c></row></sheetData></worksheet>`;
    const book = await readXlsx(bookZip('', { sheetBody: body }));
    expect(dense(book[0]!)).toEqual([['가']]);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(INFLATE_CHUNK);
    expect(sizes.length).toBeGreaterThan(3);
  });
});

describe('[BH-import-excel-053] TP5010-02 명시된 잘못된 칸 주소는 저장 전에 거부(주소 생략일 때만 다음 열)', () => {
  const sheet = (cells: string) => bookZip(`<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c>${cells}</row>`);
  const cell = (r: string | null) => `<c${r === null ? '' : ` r="${r}"`} t="inlineStr"><is><t>x</t></is></c>`;
  it.each(['A0', '1A', 'a1', '', 'B', 'A1B', 'XFE1', 'A1048577'])('r="%s" → 읽기 실패(값을 다음 열에 두지 않음)', async (r) => {
    await expect(readXlsx(sheet(cell(r)))).rejects.toThrow();
  });
  it('r 생략 → 앞 칸 다음 열(B1)', async () => {
    expect(dense((await readXlsx(sheet(cell(null))))[0]!)).toEqual([['a', 'x']]);
  });
  it('명시된 바른 주소는 그 자리(D1)', async () => {
    expect(dense((await readXlsx(sheet(cell('D1'))))[0]!)).toEqual([['a', '', '', 'x']]);
  });
});

describe('[BH-import-excel-064][BH-import-excel-065] TP5010-03 결과 파일 — 압축 해제 크기(서버 상한 100MiB)도 누적 확인', () => {
  const big = [sheetOf('테이블 설계', [['A'], ...Array.from({ length: 200 }, (_, i) => [`값${i}`.padEnd(200, 'x')])])];
  it('누적 비압축 바이트가 상한을 넘으면 XlsxLimitError — 넘는 항목을 압축하기 전에 멈춤', async () => {
    let made = 0;
    const Real = globalThis.CompressionStream;
    vi.stubGlobal(
      'CompressionStream',
      class extends Real {
        constructor(f: CompressionFormat) {
          super(f);
          made++;
        }
      },
    );
    await expect(resultXlsx(big, { unzippedBytes: 20 * 1024 })).rejects.toBeInstanceOf(XlsxLimitError);
    // 항목 6개([Content_Types] · rels · workbook · rels · 시트 · 공유 문자열) — 긴 값이 모인 공유 문자열(마지막)은 압축하기 전에 멈춤
    expect(made).toBe(5);
  });
  it('makeResult — 해제 상한을 넘으면 why: unzip(압축 후 크기는 10MB 안이어도)', async () => {
    const r = await makeResult(big, new Set(['테이블 설계']), [], MODEL_DEF_LIMITS.fileBytes, 20 * 1024);
    expect(r).toEqual({ ok: false, why: 'unzip' });
    const ok = await makeResult(big, new Set(['테이블 설계']), [], MODEL_DEF_LIMITS.fileBytes, 1024 * 1024);
    expect(ok.ok).toBe(true);
  });
  it('기본 해제 상한은 읽기 쪽과 같은 상수(MODEL_DEF_LIMITS.unzippedBytes)', async () => {
    const at = MODEL_DEF_LIMITS.unzippedBytes;
    expect(at).toBe(100 * 1024 * 1024);
    expect((await makeResult(big, new Set(['테이블 설계']), [])).ok).toBe(true);
  });
  it('안내 — big은 10MB, unzip은 100MB, 그 밖은 실패 문구', () => {
    expect(errxText('big')).toBe(T.errxBig);
    expect(errxText('unzip')).toBe('결과 파일의 압축을 푼 크기가 100MB를 넘어 내려받지 않았습니다 — 다시 올릴 수 없는 크기입니다. 문제 탭의 위치를 보고 고치세요');
    expect(errxText('fail')).toBe(T.errxFail);
  });
});

describe('[BH-import-excel-053][BH-import-excel-064][BH-import-excel-065] TP5010-04 경과 시간 서식 [h] · [m] · [s] — 누적', () => {
  it.each([
    [1.5, '[h]:mm:ss', '36:00:00'],
    [2.25, '[hh]:mm', '54:00'],
    [1.5, '[mm]:ss', '2160:00'],
    [1.5, '[ss]', '129600'],
    [1 / 24 + 1 / 1440 + 1 / 86400, '[h]:mm:ss', '1:01:01'],
    [0.25, '[h]:mm:ss', '6:00:00'],
    [1.5, 'h:mm:ss', '12:00:00'], // 경과가 아닌 시각은 그대로
  ])('%s · %s → %s', (v, code, want) => {
    expect(formatNumber(v, code)).toBe(want);
  });
  it('기본 서식 46([h]:mm:ss) 원본 1.5 → 행 보기 · 결과 파일(독립 리더) · 다시 읽기 모두 36:00:00', async () => {
    const K = MODEL_DEF_HEADER_SPEC.keys;
    const labels = K.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
    const dv = K.indexOf('default_value');
    const t = (r: number, c: number, v: string) => `<c r="${colLetters(c)}${r}" t="inlineStr"><is><t>${v}</t></is></c>`;
    const styles = `<styleSheet ${NS}><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="46"/></cellXfs></styleSheet>`;
    const rows = `<row r="1">${labels.map((h, c) => t(1, c, h)).join('')}</row><row r="2">${t(2, K.indexOf('table_name'), 'T_M')}${t(2, K.indexOf('column_name'), 'C')}<c r="${colLetters(dv)}2" s="1"><v>1.5</v></c></row>`;
    const raw = await readXlsx(bookZip(rows, { styles }));
    expect(raw[0]!.rows.get(2)!.get(dv)).toBe('36:00:00');
    const m = mapHeaders(labels, MODEL_DEF_HEADER_SPEC);
    const map: SheetMapping[] = [{ sheet: '테이블 설계', data: true, columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy }];
    expect(rowValues(raw, map, '테이블 설계', 2)).toContainEqual([MODEL_DEF_HEADER_SPEC.labels.default_value, '36:00:00']);
    const r = await makeResult(raw, new Set(['테이블 설계']), [issue({ sheet: '테이블 설계', row: 2, col: 'PK', msg: 'PK 없음' })]);
    if (!r.ok) throw new Error(r.why);
    expect(independentCells(r.bytes, 1).get(`${colLetters(dv)}2`)).toBe('36:00:00');
    expect((await readXlsx(r.bytes))[0]!.rows.get(2)!.get(dv)).toBe('36:00:00');
  });
});
