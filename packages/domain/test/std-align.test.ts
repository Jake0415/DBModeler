import { describe, expect, it } from 'vitest';
import {
  ALIGN_BASIS_PARTS, ERRORS, JUDGE_GEN_KINDS, JUDGE_HEAD_STATES, JUDGE_ITEM_REF_KINDS, JUDGE_REF_KINDS, JUDGE_RULES_VER, JUDGE_SRC_KINDS, MESSAGES,
  STD_ALIGN_ACTION_LABEL, STD_ALIGN_ACTIONS, STD_ALIGN_FIELDS, STD_ALIGN_MODEL_ACTIONS, STD_ALIGN_REVIEW_WHY, STD_JUDGE_CODES, STD_REASON_LABEL, STD_REASONS,
  alignBasisChanged, alignWasMissing, alignWatch, alignWrites, apiError, checkMessage, httpStatusOf, judgeBasisNewer, judgeIdKey, judgeNameKey, stdReasonOf,
  type JudgeBasis,
} from '../src/index.js';

/**
 * T-P2-501 판정 투영 · 표준 맞추기 계약 상수(설계 §13.3 · §13.1 316줄 · 목업 standardize.html procOpts 253줄 · wcF 218줄).
 * 502(투영 worker) · 503(미리보기 · 적용) · 504(SC-34 · PN-33)가 같은 값을 쓴다.
 */
const B = (o: Partial<JudgeBasis> = {}): JudgeBasis => ({ srcSeq: 10, dictGen: 3, typeGen: 2, policyGen: 1, rulesVer: JUDGE_RULES_VER, ...o });

describe('판정 투영 상수', () => {
  it('[ARCH-13.3] 세대 셋(dict · type · policy) · 머리 상태 · 원본 종류 · 바뀐 참조 종류 · 규칙 판', () => {
    expect(JUDGE_GEN_KINDS).toEqual(['dict', 'type', 'policy']);
    expect(JUDGE_HEAD_STATES).toEqual(['building', 'fresh', 'stale', 'failed']);
    expect(JUDGE_SRC_KINDS).toEqual(['work', 'snap']);
    expect(JUDGE_REF_KINDS).toEqual(['word', 'term', 'domain', 'entity_term', 'code', 'type_map', 'policy']);
    // 역참조 색인(judge_refs)에 들어가는 것은 사전 항목 다섯만 — 타입 매핑 · 정책은 영역 · 전체 단위로 다시 판정
    expect(JUDGE_ITEM_REF_KINDS).toEqual(['word', 'term', 'domain', 'entity_term', 'code']);
    expect(JUDGE_RULES_VER).toBe(7); // 7 = T-P3-G6F4 수정 1 테이블명 있는 엔터티 행 T-HAVE · T-WAIT · 6 = T-P3-014b T-GONE · 엔터티 행 · 2 = TP2602s-05 문서 표시 확인(D-057) · 3 = F-636 W-UNREG 행 cand(미등록 단어) · 4 = 엔터티 역참조 · 엔터티 사유 · 5 = 판정 입력 지문 sig(T-P2-G6F26) 건수(TPG6F11-R1-03)
  });

  it('[ARCH-13.3] 참조 키 — id:<id> · name:<NFC · 앞뒤 공백 제거 · 라틴 소문자>(한글 · 다른 문자는 그대로)', () => {
    expect(judgeIdKey('W-0012')).toBe('id:W-0012');
    expect(judgeNameKey('  고객번호 ')).toBe('name:고객번호');
    expect(judgeNameKey('Cust_NO')).toBe('name:cust_no');
    // NFD(자모 분리)로 들어와도 NFC로 같은 키
    expect(judgeNameKey('고객'.normalize('NFD'))).toBe(judgeNameKey('고객'));
    // 라틴 대문자만 내린다(그리스 문자 등은 그대로 — DB 함수 translate와 같은 결과)
    expect(judgeNameKey('ΑB')).toBe('name:Αb');
    // 탭 · 줄바꿈도 앞뒤에서 지운다(DB btrim 문자 목록과 같음), 가운데 공백은 남긴다
    expect(judgeNameKey('\t고객 번호\r\n')).toBe('name:고객 번호');
  });

  it('[ARCH-13.3] 오래된 결과는 새 결과를 덮지 못함 — 원본 seq · 세대 셋 · 규칙 판이 모두 같거나 크고 하나라도 클 때만 새것', () => {
    const cur = B();
    expect(judgeBasisNewer(B({ srcSeq: 11 }), cur)).toBe(true);
    expect(judgeBasisNewer(B({ dictGen: 4 }), cur)).toBe(true);
    expect(judgeBasisNewer(B({ rulesVer: JUDGE_RULES_VER + 1 }), cur)).toBe(true);
    expect(judgeBasisNewer(B(), cur)).toBe(false); // 같은 값은 쓰지 않는다
    expect(judgeBasisNewer(B({ srcSeq: 9, dictGen: 9 }), cur)).toBe(false); // 하나라도 작으면(섞임) 덮지 못함
    expect(judgeBasisNewer(B({ typeGen: 1 }), cur)).toBe(false);
    // 확정본(원본 seq 없음)끼리는 세대 · 규칙 판만
    expect(judgeBasisNewer(B({ srcSeq: null, policyGen: 2 }), B({ srcSeq: null }))).toBe(true);
    expect(judgeBasisNewer(B({ srcSeq: null }), B({ srcSeq: null }))).toBe(false);
  });

  it('[ARCH-13.3] 미리보기 기준이 바뀐 부분 — 사전 · 타입 · 정책 세대 · 규칙 판(원본 seq는 항목별 재검토로 다룬다)', () => {
    expect(ALIGN_BASIS_PARTS).toEqual(['dict', 'type', 'policy', 'rules']);
    expect(alignBasisChanged(B(), B({ srcSeq: 99 }))).toEqual([]);
    expect(alignBasisChanged(B(), B({ dictGen: 4, rulesVer: JUDGE_RULES_VER + 1 }))).toEqual(['dict', 'rules']);
    expect(alignBasisChanged(B({ typeGen: 5 }), B())).toEqual(['type']);
    expect(alignBasisChanged(B(), B({ policyGen: 2 }))).toEqual(['policy']);
  });
});

describe('판정 사유(보조 칸 reason)', () => {
  it('[MD-53] 컬럼 판정 사유 12개 · [MD-54] 엔터티 사유 3개 — 이름표가 SWS 사유 이름 그대로', () => {
    expect(STD_REASONS).toHaveLength(15);
    expect(STD_REASONS.map((r) => STD_REASON_LABEL[r])).toEqual([
      '이름 누락', '용어 미지정', '용어 없음', '용어 연결 오류', '연결 기준 변경', '용어명·약어 불일치', '미승인·미사용', '컬럼명≠용어', '도메인 없음', '도메인 정의 변경',
      'DB 타입≠도메인', '코드 그룹 불일치', '엔터티 용어 미지정', '테이블명≠엔터티 용어 물리명', '분류어 접미 불일치',
    ]);
  });

  it('[MD-53] 판정 코드 → 컬럼 사유 — 대응이 있는 코드만, 표준 · 예외 · 비대상은 사유 없음', () => {
    expect(stdReasonOf('T-HAVE', false)).toBe('term_unset');
    expect(stdReasonOf('T-COMB', false)).toBe('term_missing');
    expect(stdReasonOf('W-UNREG', false)).toBe('term_missing');
    expect(stdReasonOf('T-GONE', false)).toBe('term_link_error');
    expect(stdReasonOf('T-WAIT', false)).toBe('term_unapproved');
    expect(stdReasonOf('T-ENDED', false)).toBe('term_unapproved');
    for (const c of ['OK', 'T-DONE', 'X-EX', 'X-NA', 'X-NA-RULE', 'P-RULE'] as const) expect(stdReasonOf(c, false), c).toBeNull();
    for (const c of STD_JUDGE_CODES) {
      const r = stdReasonOf(c, false);
      if (r !== null) expect(STD_REASONS).toContain(r);
    }
  });

  it('[MD-54] 판정 코드 → 엔터티 사유 — 테이블명 미정 · 사전에 엔터티 용어 있음 · 신청 중 = 엔터티 용어 미지정', () => {
    expect(stdReasonOf('E-NAME', true)).toBe('entity_term_unset');
    expect(stdReasonOf('T-HAVE', true)).toBe('entity_term_unset');
    expect(stdReasonOf('T-WAIT', true)).toBe('entity_term_unset');
    expect(stdReasonOf('T-ENDED', true)).toBe('entity_term_unset');
    expect(stdReasonOf('T-DONE', true)).toBeNull();
  });
});

describe('표준 맞추기 처리 방법 · 필드', () => {
  it('[ARCH-13.3] 처리 방법 = 목업 procOpts · 일괄 줄 문구 그대로, 모델을 바꾸는 것은 다섯', () => {
    expect(STD_ALIGN_ACTIONS.map((a) => STD_ALIGN_ACTION_LABEL[a])).toEqual([
      '용어 적용', '신청 중 용어로 맞춤', '다른 용어로 연결', '예외로 유지', '비대상 지정', '용어 신청 묶음', '분해 확인 후 용어 신청', '후보 등록', '선행 승인 대기',
    ]);
    expect(STD_ALIGN_MODEL_ACTIONS).toEqual(['apply_term', 'wait_term', 'relink', 'keep_ex', 'mark_na']);
    expect(STD_ALIGN_FIELDS).toEqual(['name', 'phys', 't', 'len', 'scale', 'domain', 'term', 's', 'doc', 'cand', 'why']);
    expect(STD_ALIGN_REVIEW_WHY).toEqual(['changed', 'gone']);
  });

  it('[ARCH-13.3] 쓰는 필드 — 모델을 안 바꾸는 처리는 없음, 엔터티 행은 테이블명 · 용어 · 신청 문서 · 예외만', () => {
    expect(alignWrites('attr', 'apply_term')).toEqual(['name', 'phys', 't', 'len', 'scale', 'domain', 'term', 's', 'doc', 'cand']);
    expect(alignWrites('attr', 'keep_ex')).toEqual(['s', 'cand', 'why']);
    expect(alignWrites('attr', 'mark_na')).toEqual(['s', 'why']);
    expect(alignWrites('entity', 'apply_term')).toEqual(['phys', 'term', 'doc']); // TPG6F19-04 · D-082 덧붙임 2 — 승인 완료 행 반영은 신청 연결도 지운다
    expect(alignWrites('entity', 'wait_term')).toEqual(['phys', 'doc']);
    expect(alignWrites('entity', 'keep_ex')).toEqual(['s', 'why']);
    expect(alignWrites('entity', 'mark_na')).toEqual([]);
    for (const a of ['request_term', 'decompose_request', 'cand_register', 'wait_prior'] as const) expect(alignWrites('attr', a), a).toEqual([]);
  });

  it('[ARCH-13.3] 비교 필드(목업 wcF) = 쓰는 필드 + 이름(속성은 + 표준 상태) — 다른 필드는 비교하지 않음', () => {
    expect(alignWatch('attr', 'mark_na')).toEqual(['name', 's', 'why']);
    expect(alignWatch('attr', 'request_term')).toEqual(['name', 's']);
    expect(alignWatch('entity', 'keep_ex')).toEqual(['name', 's', 'why']);
    expect(alignWatch('entity', 'apply_term')).toEqual(['name', 'phys', 'term', 'doc']);
  });
});

describe('오류 코드 ALIGN_BASIS_CHANGED', () => {
  it('[ARCH-13.3] 409 충돌 · 문구가 ERROR_DEFS · MESSAGES 둘 다 있고 §11.2 실패 형식', () => {
    expect(httpStatusOf('ALIGN_BASIS_CHANGED')).toBe(409);
    expect(ERRORS.ALIGN_BASIS_CHANGED.area).toBe('conflict');
    expect(Object.keys(MESSAGES)).toContain(ERRORS.ALIGN_BASIS_CHANGED.key);
    expect(checkMessage(ERRORS.ALIGN_BASIS_CHANGED.key)).toEqual([]);
    const e = apiError('ALIGN_BASIS_CHANGED', {}, { detail: { changed: ['dict'], basis: B() } });
    expect(e.message).toMatch(/^적용하지 않았습니다\./);
  });
});

describe("적용 요청 was — 항목 종류 · 처리 방법별 비교 필드 전체 필수(TP2501-07)", () => {
  it("[ARCH-13.3] alignWasMissing = alignWatch 중 was에 없는 필드(null 값은 있는 것) — 하나라도 빠지면 적용 요청 400", () => {
    for (const kind of ["attr", "entity"] as const) {
      for (const action of STD_ALIGN_ACTIONS) {
        const keys = alignWatch(kind, action);
        const full = Object.fromEntries(keys.map((k) => [k, null]));
        expect(alignWasMissing({ kind, action, was: full }), `${kind} ${action}`).toEqual([]);
        expect(alignWasMissing({ kind, action, was: {} }), `${kind} ${action}`).toEqual(keys);
        const { [keys[0]!]: _drop, ...rest } = full;
        expect(alignWasMissing({ kind, action, was: rest }), `${kind} ${action}`).toEqual([keys[0]]);
      }
    }
    expect(alignWasMissing({ kind: "attr", action: "keep_ex" })).toEqual(["name", "s", "cand", "why"]);
  });
});
