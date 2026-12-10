import type { ExecutionContext } from '@nestjs/common';

/**
 * 세션을 확인하되 마지막 사용 시각은 늘리지 않는 경로(T-P3-702) — 사람이 한 활동이 아닌 요청(SSE 연결 · 자동 재연결).
 * 유휴 만료(설계 §13.6)가 열어 둔 화면 때문에 미뤄지지 않게 한다. 허용 · 거부 판정은 그대로다.
 * 권한 표시(perm-meta.ts)가 아니라서 따로 둔다 — 가드가 읽는 권한 표시 키는 OpenAPI 내보내기와 같아야 한다(TP102b-01).
 */
const passive = new WeakSet<object>();

export const PassiveSession = (): MethodDecorator => (_target, _key, desc) => {
  passive.add((desc as PropertyDescriptor).value as object);
};

export const isPassiveSession = (ctx: Pick<ExecutionContext, 'getHandler'>): boolean => passive.has(ctx.getHandler());
