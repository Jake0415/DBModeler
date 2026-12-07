import { index, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './schema.js';
import { areas } from './schema-catalog.js';

/**
 * T-P2-605a — 할당 업무 영역(업무 담당자 biz의 업무 검토 결재 범위, FB-7 §1 · §5 · 15-rbac appr.biz 범위 area).
 * 판정 입력 Actor.areas를 이 표에서 채운다 — 판정 자체(할당 영역 + 그 영역 시스템이 담당 시스템 안, F7-04)는 @neodb/rules canUser.
 * - 사용자를 지우면 할당도 함께 지운다(CASCADE). 영역 행은 지우지 않고 deleted_at으로 숨기므로 영역 외래 키는 기본(NO ACTION).
 * - ‘할당 영역 시스템 ⊂ 담당 시스템’은 DB 제약으로 두지 않는다: 담당 시스템을 줄여도 할당 행은 남고 rules(F7-04)가 무효로 본다
 *   (06-fb7-contract §7). 넓히기 확인(D-017 · F7-01)과 설정 화면 검증은 API 몫.
 * - 행은 바꾸지 않는다(앱 계정 UPDATE 없음 — 바꾸면 지우고 넣는다, replaceUserAreas). 권한은 마이그레이션 0010 손으로 쓴 부분.
 */
/** schema.ts의 iam과 같은 PostgreSQL 스키마 — schema.ts가 이 파일을 다시 내보내 순환 import라, 모듈을 읽을 때 쓰는 값(iam)은 여기서 따로 만든다 */
const iamSchema = pgSchema('iam');

export const userAreas = iamSchema.table(
  'user_areas',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    areaId: uuid('area_id').notNull().references(() => areas.id),
    /** 할당한 사람(로그인 ID) */
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.areaId] }), index('user_areas_area_idx').on(t.areaId)],
);
