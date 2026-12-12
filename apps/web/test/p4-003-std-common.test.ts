// @vitest-environment jsdom
// T-P4-003 공통표준 행정표준코드 목록(BH-std-common-004 ~ 008 · F-1262 화면 몫) — 계약 칸(codeValueCount · partial · orgName · linkedTermCount · supplemented ·
// commonCodeSummary · 질의 match=list · org · part)을 가짜 서버 응답으로 정하고 화면을 단언한다. 서버 구현은 T-P4-002.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { DictSearchItem } from "@neodb/api-client";
import type { CommonCodeSummary } from "@neodb/domain";
import { renderApp } from "./render";
import { fakeAuth } from "./authServer";
import { meOf } from "./fixtures";
import { detailOf, fakeDict, searchItem } from "./dictServer";

configure({ asyncUtilTimeout: 4000 });
const location = () => screen.getByTestId("location").textContent ?? "";
const lh = () => document.querySelector("#lh")?.textContent ?? "";
const rowsText = () =>
  [...document.querySelectorAll("#rows tr")].map((tr) => tr.textContent ?? "");

type Row = DictSearchItem & {
  codeValueCount?: number;
  partial?: boolean;
  orgName?: string | null;
  linkedTermCount?: number;
  supplemented?: boolean;
};
const CODES: Row[] = [
  {
    ...searchItem({
      id: "C-1",
      kind: "code",
      src: "common",
      name: "성별코드",
      abbr: "SEX_CD",
      domainName: "코드C1",
    }),
    enactRound: "8차",
    codeValueCount: 3,
    partial: false,
    orgName: "행정안전부",
    linkedTermCount: 2,
  },
  {
    ...searchItem({
      id: "C-2",
      kind: "code",
      src: "common",
      name: "가족관계코드",
      abbr: "FAM_CD",
      domainName: "코드C2",
    }),
    pending: true,
    codeValueCount: 12,
    partial: true,
    orgName: null,
    linkedTermCount: 0,
    supplemented: true,
  },
];
const SUM: CommonCodeSummary = {
  codes: 2,
  partial: 1,
  full: 1,
  linkedTerms: 2,
  orgs: [
    { org: "행정안전부", count: 1 },
    { org: null, count: 1 },
  ],
};

function server() {
  const s = fakeDict(fakeAuth(meOf("tda")), CODES, [
    detailOf("code", { id: "C-1" }),
  ]);
  const inner = s.responder;
  // 계약대로: org · part로 거르고 commonCodeSummary는 조건과 상관없이 같은 값
  s.responder = async (url, init) => {
    const u = new URL(url, "http://x");
    if (
      u.pathname === "/api/v1/dictionary/search" &&
      u.searchParams.get("src") === "common"
    ) {
      s.searches.push(u.searchParams);
      const org = u.searchParams.get("org");
      const part = u.searchParams.get("part");
      const q = (u.searchParams.get("q") ?? "").trim();
      const items = CODES.filter(
        (c) =>
          (!org || (c.orgName ?? "-") === org) &&
          (!part || (part === "p" ? c.partial : !c.partial)) &&
          (!q || c.name.includes(q)),
      );
      return {
        status: 200,
        body: {
          items,
          total: items.length,
          totalCapped: false,
          nextCursor: null,
          mode: q ? "contains" : "all",
          commonCodeSummary: SUM,
        },
      };
    }
    return inner(url, init);
  };
  return s;
}
const listCalls = (s: ReturnType<typeof server>) =>
  s.searches
    .filter((q) => q.get("limit") === "200")
    .map((q) => Object.fromEntries(q.entries()));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("공통표준 행정표준코드 목록(T-P4-003)", () => {
  it("[BH-std-common-004] 코드명(신청 중) · 영문 · 도메인 · 코드값 수(원문 일부 · 보완 담음) · 소관기관(없으면 —) · 제정차수 · 연결 용어 수", async () => {
    const s = server();
    renderApp("/std-common", s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(2));
    expect(rowsText()).toEqual([
      "성별코드SEX_CD코드C13행정안전부8차2",
      "가족관계코드 신청 중FAM_CD코드C212 원문 일부 보완 담음——0",
    ]);
    const c2 = document.querySelector('#rows tr[data-id="C-2"]')!;
    expect(c2.querySelector(".badge.b-warning")?.textContent).toBe("원문 일부");
    expect(
      [...c2.querySelectorAll("td")][3]!.querySelector(".badge.b-info")
        ?.textContent,
    ).toBe("보완 담음");
  });

  it("[BH-std-common-005] 검색은 목록 표준 name 갈래(match=list — 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어)로 보낸다", async () => {
    const s = server();
    renderApp("/std-common?q=가족", s.responder);
    await waitFor(() =>
      expect(listCalls(s).at(-1)).toEqual({
        kind: "code",
        src: "common",
        q: "가족",
        match: "list",
        limit: "200",
      }),
    );
    await waitFor(() =>
      expect(rowsText()).toEqual([expect.stringContaining("가족관계코드")]),
    );
  });

  it("[BH-std-common-006] 소관기관 고르기 — ‘소관기관 전체’ · ‘{기관} · {건수}’ · 끝에 ‘(소관기관 표기 없음)’, 고르면 org 질의 · 주소", async () => {
    const s = server();
    renderApp("/std-common", s.responder);
    const sel = (await screen.findByRole("combobox", {
      name: "소관기관",
    })) as HTMLSelectElement;
    await waitFor(() =>
      expect([...sel.options].map((o) => o.textContent)).toEqual([
        "소관기관 전체",
        "행정안전부 · 1",
        "(소관기관 표기 없음) · 1",
      ]),
    );
    expect([...sel.options].map((o) => o.value)).toEqual([
      "",
      "행정안전부",
      "-",
    ]);
    fireEvent.change(sel, { target: { value: "-" } });
    await waitFor(() =>
      expect(listCalls(s).at(-1)).toEqual({
        kind: "code",
        src: "common",
        org: "-",
        limit: "200",
      }),
    );
    await waitFor(() =>
      expect(rowsText()).toEqual([expect.stringContaining("가족관계코드")]),
    );
    await waitFor(() => expect(location()).toBe("/std-common?org=-"));
    expect(lh()).toContain("소관기관: 표기 없음");
  });

  it("[BH-std-common-007] 원문 칩 — 전체 · 원문 일부 n · 원문 전체 n, 누르면 part 질의 · 그 코드만", async () => {
    const s = server();
    renderApp("/std-common", s.responder);
    const grp = await screen.findByRole("group", { name: "원문 코드값" });
    await waitFor(() =>
      expect(grp.textContent).toBe("전체원문 일부 1원문 전체 1"),
    );
    fireEvent.click(within(grp).getByRole("button", { name: /^원문 일부/ }));
    await waitFor(() =>
      expect(listCalls(s).at(-1)).toEqual({
        kind: "code",
        src: "common",
        part: "p",
        limit: "200",
      }),
    );
    await waitFor(() =>
      expect(rowsText()).toEqual([expect.stringContaining("가족관계코드")]),
    );
    expect(
      within(grp)
        .getByRole("button", { name: /^원문 일부/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    cleanup();
    const s2 = server();
    renderApp("/std-common?part=f", s2.responder);
    await waitFor(() => expect(listCalls(s2).at(-1)?.part).toBe("f"));
    await waitFor(() =>
      expect(rowsText()).toEqual([expect.stringContaining("성별코드")]),
    );
  });

  it("[BH-std-common-008] 결과 줄 — 조건 없으면 ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’, 있으면 ‘n종 중 m종’ + 칩 · [모두 지우기], 칩 ×는 다음 칩(없으면 검색칸)으로 포커스 · 낭독기 건수", async () => {
    const s = server();
    renderApp("/std-common?part=p&org=-", s.responder);
    await waitFor(() =>
      expect(lh()).toBe("2종 중 1종 소관기관: 표기 없음원문 일부모두 지우기"),
    );
    expect(document.querySelector('[role="status"]')?.textContent).toBe("1종");
    fireEvent.click(
      screen.getByRole("button", { name: "소관기관: 표기 없음 필터 지우기" }),
    );
    await waitFor(() => expect(lh()).toBe("2종 중 1종 원문 일부모두 지우기"));
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe(
        "원문 일부 필터 지우기",
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "원문 일부 필터 지우기" }),
    );
    await waitFor(() =>
      expect(lh()).toBe("행정표준코드 2종 · 원문 일부 1종 · 연결 용어 2건"),
    );
    await waitFor(() => expect(document.activeElement?.id).toBe("q"));
    expect(
      (screen.getByRole("combobox", { name: "소관기관" }) as HTMLSelectElement)
        .value,
    ).toBe("");
    await waitFor(() => expect(location()).toBe("/std-common"));
  });
});
