import { Injectable } from '@nestjs/common';
import type { DbTx } from '@neodb/db';
import type { DictRequestItemInput } from './approvals-input.js';

/**
 * 신청 검사 포트(D-036) — 사전 신청 항목의 rules 신청 검사(checkItem — 목업 app.js 1183줄: 중복 · 분해 · 금칙어 · 형식단어 · 명명)를 부르는 곳은 여기 하나.
 * checkItem 계약은 T-P2-201b가 만든다. 그 전까지는 NoItemCheck(막음 없음) — 신청은 예약 · DB 중복만 검사한다(apps/api에서 규칙을 손으로 다시 만들지 않는다).
 * 201b 병합 뒤: git merge origin/main → 이 포트 구현을 rules checkItem으로 바꾸고, 막음 결과는 400(detail = 칸별 문제)으로 돌려준다.
 * 부르는 시점: 신청 트랜잭션 안, 예약 키 잠금 · 실행자 재검사 뒤 · INSERT 전(같은 tx로 사전을 읽는다).
 */
export const APPR_ITEM_CHECK = Symbol('APPR_ITEM_CHECK');

export interface ItemCheckProblem {
  /** 문서 안 항목 키 */
  key: string;
  /** 문제 칸(예 name · abbr) */
  field: string;
  message: string;
}

export interface ItemCheckPort {
  /** 막는 문제 목록(없으면 빈 배열) — 경고(📝 사유로 허용)는 넣지 않는다 */
  check(tx: DbTx, items: readonly DictRequestItemInput[]): Promise<ItemCheckProblem[]>;
}

/** D-036 — checkItem 계약(T-P2-201b) 전 임시: 막음 없음 */
@Injectable()
export class NoItemCheck implements ItemCheckPort {
  async check(): Promise<ItemCheckProblem[]> {
    return [];
  }
}
