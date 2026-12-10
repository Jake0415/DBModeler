import { describe, expect, it } from 'vitest';
import {
  APPROVAL_SUBMIT_META_VER, MODEL_DIFF_KEYS, approvalModelFields, parseApprovalModelSubmitMeta, type ApprovalModelSubmitMeta,
} from '@neodb/domain';

/**
 * T-P2-602a2(F-455) — 결재 문서 모델 칸. 신청 시점 기록(appr.documents.submit_meta, 0012)은 표시용 · 승인 판정은 사본 재검사(§13.3).
 * 603 포트 ModelDocExtra 이름 그대로(ver · snapshotId · snapshotHash · snapshotLegacy · check · rate · bad · exList) + linkedReqs · diffCount.
 */
const HEX = 'a'.repeat(64);
const meta: ApprovalModelSubmitMeta = {
  v: 1,
  check: { block: 0, warn: 2, rulesVer: 3 },
  rate: 96.5,
  bad: 1,
  exList: [{ at: 'TB_CUST', item: 'CUST_TMP', why: '외부 연계' }],
  linkedReqs: [{ item: '고객.고객등급코드', entityId: 'e1', attrId: 'a3', docId: 'AP-2026-0007' }, { item: '주문기본', entityId: 'e2', attrId: null, docId: null }],
  diffCount: { addE: 1, delE: 0, chgE: 0, addA: 2, delA: 0, chgA: 1, addR: 0, delR: 0, chgR: 0, total: 4 },
};

describe('신청 시점 기록(submit_meta) 형 검사', () => {
  it('[F-455][BH-approvals-086] 맞는 기록은 그대로 · 판 번호 1 · 비교 수 키는 목업 docDiffCount 9칸 + total', () => {
    expect(APPROVAL_SUBMIT_META_VER).toBe(1);
    expect(MODEL_DIFF_KEYS).toEqual(['addE', 'delE', 'chgE', 'addA', 'delA', 'chgA', 'addR', 'delR', 'chgR']);
    expect(parseApprovalModelSubmitMeta(JSON.parse(JSON.stringify(meta)))).toEqual(meta);
    expect(parseApprovalModelSubmitMeta({ ...meta, diffCount: null })).toEqual({ ...meta, diffCount: null });
  });

  it('[F-792] 평가 대상이 없어 준수율이 미산정(null)인 기록도 받는다 — 문서 칸도 null, 다른 기록은 그대로', () => {
    expect(parseApprovalModelSubmitMeta({ ...meta, rate: null, bad: 0 })).toEqual({ ...meta, rate: null, bad: 0 });
    const f = approvalModelFields({ type: 'model', modelVer: 1, snapshotId: null, snapshotHash: HEX, snapshotLegacy: false, submitMeta: { ...meta, rate: null } }, {});
    expect(f).toMatchObject({ rate: null, check: meta.check });
    const { rate: _r, ...noRate } = meta;
    expect(parseApprovalModelSubmitMeta(noRate)).toBeNull();
  });

  it('[F-455][BH-approvals-076] 틀린 기록은 null — 판 · 음수 · 준수율 범위 · 예외 칸 · 연결 용어 칸 · 비교 수 합계', () => {
    const bads: unknown[] = [
      null, [], 'x', { ...meta, v: 2 }, { ...meta, check: { block: -1, warn: 0, rulesVer: 1 } }, { ...meta, check: { block: 0, warn: 0, rulesVer: 0 } },
      { ...meta, rate: 101 }, { ...meta, rate: -1 }, { ...meta, bad: 1.5 }, { ...meta, exList: [{ at: 'x', item: 'y' }] }, { ...meta, exList: 'x' },
      { ...meta, linkedReqs: [{ item: '', entityId: 'e1', attrId: null, docId: null }] }, { ...meta, linkedReqs: [{ item: 'a', entityId: 'e1', attrId: 3, docId: null }] },
      { ...meta, diffCount: { ...meta.diffCount, total: 9 } }, { ...meta, diffCount: { ...meta.diffCount, addE: -1, total: 2 } },
    ];
    for (const b of bads) expect(parseApprovalModelSubmitMeta(b), JSON.stringify(b)?.slice(0, 80)).toBeNull();
  });
});

describe('ApprovalDetail 모델 칸(approvalModelFields)', () => {
  const row = { type: 'model' as const, modelVer: 3, snapshotId: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a', snapshotHash: HEX, snapshotLegacy: false, submitMeta: meta };

  it('[F-455][BH-approvals-076][BH-approvals-047] 모델 문서 — 칸 있음 · 해시는 sha256: 꼴 · 연결 용어 신청은 읽을 때 지금 단계', () => {
    const f = approvalModelFields(row, { 'AP-2026-0007': 'rejected' });
    expect(f).toEqual({
      ver: 3, snapshotId: row.snapshotId, snapshotHash: `sha256:${HEX}`, snapshotLegacy: false,
      check: meta.check, rate: 96.5, bad: 1, exList: meta.exList, diffCount: meta.diffCount,
      linkedReqs: [{ ...meta.linkedReqs[0], step: 'rejected' }, { ...meta.linkedReqs[1], step: null }],
    });
  });

  it('[F-455][BH-approvals-086] 이전 판(legacy) 문서 — 사본 id 없음 · 해시만 · 신청 시점 기록 없음이면 기록 칸은 null(화면 ‘신청 시점 기록 없음’)', () => {
    expect(approvalModelFields({ ...row, snapshotId: null, snapshotLegacy: true, submitMeta: null }, {})).toEqual({
      ver: 3, snapshotId: null, snapshotHash: `sha256:${HEX}`, snapshotLegacy: true, check: null, rate: null, bad: null, exList: null, linkedReqs: null, diffCount: null,
    });
    // 저장된 기록이 깨졌으면 없는 것과 같다(표시용 — 승인 판정에 쓰지 않는다)
    expect(approvalModelFields({ ...row, submitMeta: { v: 9 } }, {}).check).toBeNull();
  });

  it('[TP2602a2-01][ARCH-13.2] 연결 사전 문서를 볼 수 없거나 없으면 docId · step 모두 null — 숨겨진 사전 결재의 존재 · 진행 상태를 싣지 않는다', () => {
    const m2 = { ...meta, linkedReqs: [...meta.linkedReqs, { item: '고객.비밀코드', entityId: 'e1', attrId: 'a9', docId: 'AP-2026-0099' }] };
    // 두 번째 인자 = 열람자가 볼 수 있는(canUserSeeDoc) 연결 문서만 → 지금 단계. AP-2026-0099는 못 보거나 없는 문서
    const f = approvalModelFields({ ...row, submitMeta: m2 }, { 'AP-2026-0007': 'da' }) as { linkedReqs: Array<{ docId: string | null; step: string | null }> };
    expect(f.linkedReqs.map((l) => [l.docId, l.step])).toEqual([['AP-2026-0007', 'da'], [null, null], [null, null]]);
    expect(JSON.stringify(f)).not.toContain('AP-2026-0099');
  });

  it('[F-455] 사전 문서 — 모델 칸 없음(빈 객체)', () => {
    expect(approvalModelFields({ type: 'dict', modelVer: null, snapshotId: null, snapshotHash: null, snapshotLegacy: false, submitMeta: null }, {})).toEqual({});
  });
});

describe('[T-P2-G6F18] 신청 시점 검증 묶음별 수(model.html 1524 — struct · std · name · sync 각각 { block, warn })', () => {
  const grp = { struct: { block: 1, warn: 0 }, std: { block: 0, warn: 1 }, name: { block: 0, warn: 1 }, sync: { block: 0, warn: 0 } };
  const withGrp = { ...meta, check: { block: 1, warn: 2, rulesVer: 3, ...grp } };
  it('[BH-model-535] 묶음 칸은 버리지 않고 남긴다 · 옛 기록(칸 없음)은 그대로', () => {
    expect(parseApprovalModelSubmitMeta(JSON.parse(JSON.stringify(withGrp)))).toEqual(withGrp);
    expect(parseApprovalModelSubmitMeta(meta)!.check).toEqual({ block: 0, warn: 2, rulesVer: 3 });
    const f = approvalModelFields({ type: 'model', modelVer: 2, snapshotId: 's1', snapshotHash: HEX, snapshotLegacy: false, submitMeta: withGrp }, {});
    expect('check' in f && f.check).toEqual(withGrp.check);
  });
  it('[BH-model-535][F-734] 틀린 묶음 칸이면 묶음 칸만 뺀다 — 일부만 · 모양 · 음수 · 합계가 전체 수와 다름(나머지 기록은 그대로)', () => {
    const { sync: _s, ...three } = grp;
    const bads: Array<{ block: number; warn: number; extra: Record<string, unknown> }> = [
      { block: 1, warn: 2, extra: three },
      { block: 1, warn: 2, extra: { ...grp, std: { block: 0 } } },
      { block: 1, warn: 2, extra: { ...grp, std: { block: -1, warn: 2 } } },
      { block: 1, warn: 2, extra: { ...grp, std: 'x' } },
      { block: 2, warn: 2, extra: grp },
      { block: 1, warn: 3, extra: grp },
    ];
    for (const b of bads) {
      const got = parseApprovalModelSubmitMeta({ ...meta, check: { block: b.block, warn: b.warn, rulesVer: 3, ...b.extra } });
      expect(got, JSON.stringify(b).slice(0, 120)).toEqual({ ...meta, check: { block: b.block, warn: b.warn, rulesVer: 3 } });
    }
  });
  it('[F-734] 묶음 칸 바깥이 틀리면 지금처럼 기록 전체가 null — block · warn · rulesVer', () => {
    for (const check of [{ warn: 2, rulesVer: 3, ...grp }, { block: 1, warn: -1, rulesVer: 3, ...grp }, { block: 1, warn: 2, rulesVer: 0, ...grp }]) {
      expect(parseApprovalModelSubmitMeta({ ...meta, check })).toBeNull();
    }
  });
});
