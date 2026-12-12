// @vitest-environment jsdom
// T-P4-003 사전 엑셀 일괄 남은 화면 — 올리기 전 기준본 배너(BH-excel-import-003 · F-1272) · 기준본 범위 밖 안내(BH-excel-import-052 · F-1271).
// 계약 칸(GET /dict-baselines/latest · DictBatch.baseline · outOfScope — T-P4-001)을 가짜 서버로 정한다. 서버 구현은 T-P4-002.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { DictBaseline } from "@neodb/domain";
import { renderApp } from "./render";
import { meOf } from "./fixtures";
import { fakeBatches, rowOf, type FakeBatches } from "./dictBatchServer";
import type { DictBatchRow } from "../src/pages/excel-import/types";
import { blText } from "../src/pages/excel-import/excelRules";

const $ = <E extends HTMLElement = HTMLElement>(sel: string) =>
  document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const onStep = () => $(".stepview.on")?.getAttribute("data-step");
const next = () => fireEvent.click($("#next")!);
const xlsx = () => {
  const f = new File(["x"], "요구사항관리_용어_2차.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  Object.defineProperty(f, "size", { value: 38 * 1024 });
  return f;
};
// 이 기기 시간대로 11/16 09:05(목업 BL.at ‘MM/DD HH:mm’)
const AT = new Date(2026, 10, 16, 9, 5).toISOString();
const BL: DictBaseline = {
  id: "BL-20261116-0905",
  kind: "term",
  at: AT,
  by: "kim",
  byName: "김데이터",
  itemsN: 13,
  scopeLabel: "용어 · 검색 결과(요구사항)",
  narrowed: true,
};
const ROWS = (): DictBatchRow[] => [
  rowOf({
    n: 1,
    values: {
      name: "산출물승인일자",
      abbr: "DLVRBL_APRV_YMD",
      dom: "연월일C8",
      desc: "승인한 날짜",
    },
  }),
  rowOf({
    n: 2,
    st: "same",
    itemId: "T-0101",
    why: "바뀐 것 없음",
    values: {
      name: "요구사항ID",
      abbr: "DEMND_MATER_ID",
      dom: "ID V10",
      desc: "요구사항 식별자",
    },
  }),
];

interface Opts {
  latest?: DictBaseline | null | "fail";
  batchBaseline?: DictBaseline | null;
  outOfScope?: number;
}
function setup(o: Opts, path = "/excel-import") {
  const f = fakeBatches(meOf("tmod"));
  f.readSteps = 1;
  f.rows = ROWS();
  f.countRows = true;
  const inner = f.responder;
  const asked: URLSearchParams[] = [];
  f.responder = async (url, init) => {
    const u = new URL(url, "http://x");
    if (u.pathname === "/api/v1/dict-baselines/latest") {
      asked.push(u.searchParams);
      if (o.latest === "fail")
        return {
          status: 500,
          body: {
            code: "SERVER_INTERNAL",
            message:
              "요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요",
          },
        };
      return o.latest
        ? { status: 200, body: o.latest }
        : new Response(null, { status: 204 });
    }
    const r = await inner(url, init);
    // 묶음 응답(DictBatch · 상세 { batch })에 계약 칸 baseline · outOfScope를 얹는다
    const add = (b: object) => ({
      ...b,
      baselineId: o.batchBaseline?.id ?? null,
      baseline: o.batchBaseline ?? null,
      outOfScope: o.outOfScope ?? 0,
    });
    if (
      u.pathname.startsWith("/api/v1/dict-batches") &&
      r &&
      !(r instanceof Response) &&
      r.body &&
      typeof r.body === "object"
    ) {
      const body = r.body as Record<string, unknown>;
      if ("fileName" in body) return { ...r, body: add(body) };
      if (body.batch && typeof body.batch === "object")
        return { ...r, body: { ...body, batch: add(body.batch) } };
    }
    return r;
  };
  renderApp(path, f.responder);
  return { f, asked };
}
async function toFile() {
  await findEl("#next");
  next();
  const input = await findEl<HTMLInputElement>("#file-in");
  Object.defineProperty(input, "files", {
    value: [xlsx()],
    configurable: true,
  });
  fireEvent.change(input);
  await waitFor(() =>
    expect($<HTMLButtonElement>("#next")!.disabled).toBe(false),
  );
}
async function toReview() {
  await toFile();
  next();
  await waitFor(() => expect(onStep()).toBe("3"));
  await findEl("#map-body tr");
  next();
  await waitFor(() => expect(onStep()).toBe("5"));
  await waitFor(() => expect($("#rows-loading")).toBeNull());
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("기준본 배너 · 범위(T-P4-003)", () => {
  it("[BH-excel-import-003] 올리기 전 — 내가 내려받은 가장 최근 기준본(GET dict-baselines/latest?kind)으로 ‘기준본 {ID} — {시각} {이름}이 내려받은 편집용 파일 기준입니다(범위 · n건)’", async () => {
    const { asked } = setup({ latest: BL });
    await toFile();
    await waitFor(() =>
      expect($("#bl-t")!.textContent).toBe(
        "기준본 BL-20261116-0905 — 11/16 09:05 김데이터이 내려받은 편집용 파일 기준입니다(용어 · 검색 결과(요구사항) · 13건). 이 서버 기록으로 바뀐 것과 빠진 것을 판정합니다.",
      ),
    );
    expect(asked.at(-1)!.get("kind")).toBe("term");
  });

  it("[BH-excel-import-003] 기준본 기록이 없거나(204) 읽지 못하면 숨김 열 기준 안내", async () => {
    setup({ latest: null });
    await toFile();
    await waitFor(() =>
      expect($("#bl-t")!.textContent).toContain(
        "편집용 파일의 숨김 열(항목 ID·버전·기준본)로 내려받은 기준본을 찾아",
      ),
    );
    cleanup();
    setup({ latest: "fail" });
    await toFile();
    await waitFor(() =>
      expect($("#bl-t")!.textContent).toContain(
        "편집용 파일의 숨김 열(항목 ID·버전·기준본)로 내려받은 기준본을 찾아",
      ),
    );
  });

  it("[BH-excel-import-003] 묶음이 고정한 기준본 — ‘이 묶음이 고정한 편집용 파일 기준입니다({범위})’", () => {
    expect(blText("roundtrip", { baselineId: BL.id, baseline: BL }, null)).toBe(
      "<b>기준본 BL-20261116-0905</b> — 이 묶음이 고정한 편집용 파일 기준입니다(용어 · 검색 결과(요구사항)). 이 서버 기록으로 바뀐 것과 빠진 것을 판정합니다.",
    );
    expect(blText("init", null, BL)).toBe(
      "<b>초기 적재</b> — 기준본 없이 새 항목만 등록합니다. 빠짐·충돌 판정은 하지 않습니다.",
    );
  });

  it("[BH-excel-import-052] 좁힌 기준본 범위 밖 행 — 5단계 도구 줄에 ‘기준본 {ID} 범위({범위}) 밖 n행은 비교·신청에서 뺐습니다’, 0이면 없음", async () => {
    setup({ latest: BL, batchBaseline: BL, outOfScope: 3 });
    await toReview();
    await waitFor(() =>
      expect($(".scope-note")?.textContent).toBe(
        " 기준본 BL-20261116-0905 범위(용어 · 검색 결과(요구사항)) 밖 3행은 비교·신청에서 뺐습니다",
      ),
    );
    cleanup();
    setup({ latest: BL, batchBaseline: BL, outOfScope: 0 });
    await toReview();
    expect($(".scope-note")).toBeNull();
  });
});

describe("검증 진행 막대 표본(F-1279)", () => {
  it("[ST-R04] 검증이 짧아도(약 1.2초) 화면 진행 막대가 0과 100 사이 값을 둘 이상 보인다 — 4단계는 서버 진행 기록 간격보다 촘촘히 묻는다", async () => {
    const { f } = setup({ latest: null });
    const VERIFY_MS = 1200;
    let t0 = 0;
    const inner = f.responder;
    // 서버 흉내 — [검증 시작]부터 VERIFY_MS 동안 rowsDone이 시간에 따라 오른다(worker가 1초 · 5%마다 기록하는 것보다 촘촘)
    f.responder = async (url, init) => {
      const r = await inner(url, init);
      const u = new URL(url, "http://x");
      if (
        t0 &&
        u.pathname === "/api/v1/dict-batches/b-new" &&
        !(r instanceof Response) &&
        r.body &&
        typeof r.body === "object" &&
        "batch" in r.body
      ) {
        const el = Date.now() - t0;
        if (el < VERIFY_MS) {
          const body = r.body as { batch: Record<string, unknown> };
          const pct = Math.floor((100 * el) / VERIFY_MS);
          return {
            ...r,
            body: {
              ...body,
              batch: {
                ...body.batch,
                status: "reading",
                state: "검증 중",
                progress: pct,
                rowsDone: Math.round((30000 * pct) / 100),
                rowsTotal: 30000,
              },
            },
          };
        }
      }
      return r;
    };
    cleanup();
    renderApp("/excel-import", f.responder);
    await toFile();
    next();
    await waitFor(() => expect(onStep()).toBe("3"));
    await findEl("#map-body tr");
    const seen: number[] = [];
    const tick = setInterval(() => {
      const v = Number($("#prog-bar")?.getAttribute("aria-valuenow") ?? NaN);
      if (Number.isFinite(v) && v !== seen.at(-1)) seen.push(v);
    }, 20);
    t0 = Date.now();
    next();
    await waitFor(() => expect(onStep()).toBe("5"), { timeout: 6000 });
    clearInterval(tick);
    const mid = seen.filter((n) => n > 0 && n < 100);
    expect(
      mid.length,
      `화면 진행 막대 표본 ${seen.join(" → ")}`,
    ).toBeGreaterThanOrEqual(2);
    expect(
      [...seen].sort((a, b) => a - b),
      "줄지 않음",
    ).toEqual(seen);
  }, 15000);
});

export type { FakeBatches };
