// 타입 검사 전용 파일 — 실행하지 않는다. packages/db/test/audit-tx-type.test.ts가 TypeScript 컴파일러로 이 파일을 검사한다.
// 리뷰 TP103b-02: insertAudit는 업무 변경을 커밋하는 트랜잭션 핸들만 받는다(루트 DB를 넘기면 감사가 따로 커밋될 수 있다).
import type { Db } from '../../src/index.js';
import { insertAudit } from '../../src/audit.js';

/** 트랜잭션 핸들 — 받는다 */
export async function inTransaction(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await insertAudit(tx, { act: '타입 시험', actor: null });
  });
}

/** 저장점(중첩 트랜잭션) 핸들 — 받는다 */
export async function inSavepoint(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.transaction(async (sp) => {
      await insertAudit(sp, { act: '타입 시험', actor: null });
    });
  });
}

/** 루트 DB — 받지 않는다 */
export async function rootDb(db: Db): Promise<void> {
  // @ts-expect-error 루트 DB는 트랜잭션이 아니다 — 업무 변경과 따로 커밋될 수 있어 받지 않는다
  await insertAudit(db, { act: '타입 시험', actor: null });
}
