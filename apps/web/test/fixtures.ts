// 시험용 Me — packages/domain TEST_ACCOUNTS(시드와 같은 목록)에서 만든다. 서버(authGetMe)가 주는 모양 그대로.
import type { Me } from '@neodb/api-client';
import { TEST_ACCOUNTS } from '@neodb/domain';

export const TODAY = '2026-12-03';

const addDays = (ymd: string, days: number): string => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const ROLE_KO: Record<string, string> = { modeler: '모델러', biz: '업무 담당자', da: 'DA', owner: '기관 담당자', admin: 'Admin', auditor: '감리' };

/** 시험 계정 id → 서버가 돌려줄 Me */
export function meOf(id: string, today = TODAY): Me {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정이 없습니다: ${id}`);
  return {
    id: a.id,
    name: a.name,
    roles: [...a.roles],
    roleNames: a.roles.map((r) => ROLE_KO[r] ?? r),
    systems: [...a.systems],
    kind: a.kind ?? 'in',
    until: a.untilDays === undefined ? null : addDays(today, a.untilDays),
    pwChangeRequired: !!a.pwTemp,
    can: [],
  };
}
