// T-P4-003 사전 화면 남은 것 — 손으로 친 /dictionary?redo=<공통표준 문서>를 막는다(F-1228).
import { describe, expect, it } from "vitest";
import { canRedo, redoDenyText } from "../src/pages/dictionary/request/redo";

const doc = (o: Record<string, unknown> = {}) => ({
  id: "REQ-2026-0031",
  type: "dict" as const,
  req: "tda",
  step: "rejected" as const,
  ...o,
});

describe("보완해서 다시 신청(?redo) 판정", () => {
  it("[F-1228] 내가 올린 사전 문서가 반려 · 회수로 끝났을 때만 — 공통표준 새 판 문서 · 엑셀 일괄 문서는 사전 바구니로 다시 열지 않는다", () => {
    expect(canRedo(doc(), "tda")).toBe(true);
    expect(canRedo(doc({ step: "withdrawn" }), "tda")).toBe(true);
    expect(canRedo(doc({ step: "da" }), "tda")).toBe(false);
    expect(canRedo(doc(), "tmod")).toBe(false);
    // 공통표준 새 판 신청(common) — 공통표준 화면에서 다시 고른다
    const common = doc({ common: { ver: "2026.05", round: 9 } });
    expect(canRedo(common, "tda")).toBe(false);
    expect(redoDenyText(common)).toBe(
      "REQ-2026-0031는 공통표준 새 판 신청이라 여기서 다시 신청할 수 없습니다 — 공통표준 화면에서 원본을 다시 고르세요",
    );
    // 엑셀 일괄(batch) — 업로드 묶음에서 이어서 한다
    const batch = doc({ batch: { id: "b1", no: "UP-2026-0007" } });
    expect(canRedo(batch, "tda")).toBe(false);
    expect(redoDenyText(batch)).toBe(
      "REQ-2026-0031는 엑셀 일괄 신청이라 여기서 다시 신청할 수 없습니다 — 업로드 이력에서 그 묶음을 이어서 고치세요",
    );
    expect(redoDenyText(doc({ step: "da" }))).toBe(
      "REQ-2026-0031는 내가 보완할 수 있는 상태가 아닙니다(DA 승인)",
    );
  });
});
