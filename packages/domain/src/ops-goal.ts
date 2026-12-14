/**
 * 운영 목표(T-P4-201 · F-1357 · D-132 ①) — 목표 준수율 · 결재 기한. 홈 현황 · 통계의 목표선과 ‘기한 넘김’ 기준(목업 settings.html 85 ~ 88 · 267 · 473 ~ 494줄).
 * 저장 = 결재 정책 판(appr.org_policies goal_pct · sla_days — 0038)과 함께. 세지는 쪽도 느슨해지는 쪽도 없는 값이라 바로 적용(BH-settings-039),
 * 결재 기한은 **현재 기관 설정 하나를 진행 중 문서 모두에 적용**한다(D-144 ⑥ · 목업 app.js 2708줄 — 문서별 정책 판을 쓰지 않음): 저장하면 rules apprStats의 slaDays가
 * 바로 바뀌어 진행 중 문서의 ‘기한 넘김’도 새 기한으로 다시 센다. 화면은 T-P4-105가 그린다.
 */
import { APPR_SLA_DAYS } from './notify.js';

export const OPS_GOAL_FIELDS = ['goalPct', 'slaDays'] as const;
export type OpsGoalField = (typeof OPS_GOAL_FIELDS)[number];
export const OPS_GOAL_LIMITS: Record<OpsGoalField, { min: number; max: number; unit: string }> = {
  goalPct: { min: 50, max: 100, unit: '%' },
  slaDays: { min: 1, max: 30, unit: '일' },
};
/** 저장 전(판 0) · 칸이 없던 판의 값(목업 settings.html 273줄 org.goal || 90 · org.sla || 3) */
export const OPS_GOAL_DEFAULT: Readonly<Record<OpsGoalField, number>> = Object.freeze({ goalPct: 90, slaDays: APPR_SLA_DAYS });
export type OpsGoal = Record<OpsGoalField, number>;

const rangeText = (f: OpsGoalField): string => `${OPS_GOAL_LIMITS[f].min}~${OPS_GOAL_LIMITS[f].max}${OPS_GOAL_LIMITS[f].unit}`;

/** 칸 검사(BH-settings-025 ~ 028) — 입력 글자 그대로(자동으로 고치지 않는다). 맞으면 null */
export function opsGoalError(f: OpsGoalField, raw: string): string | null {
  const t = raw.trim();
  if (!t) return `값을 입력하세요 (${rangeText(f)})`;
  if (!/^-?\d+$/.test(t)) return `정수로 입력하세요 (${rangeText(f)})`;
  const n = Number(t);
  const { min, max, unit } = OPS_GOAL_LIMITS[f];
  return n < min || n > max ? `${rangeText(f)} 사이로 입력하세요 — 지금 ${n}${unit}` : null;
}
/** 범위 밖 값이 있는 채 저장(BH-settings-029) — 아무것도 저장하지 않는다 */
export const opsGoalSaveBlocked = (n: number): string => `저장하지 않았습니다 — 허용 범위를 벗어난 값 ${n}건을 고쳐 주세요`;

/** 범위 밖 · 형식 틀린 칸 목록(BH-settings-029 — 첫 칸의 탭을 열어 포커스, 건수 = 길이) — 입력 글자 그대로 */
export const opsGoalBadFields = (raw: Readonly<Record<OpsGoalField, string>>): OpsGoalField[] => OPS_GOAL_FIELDS.filter((f) => opsGoalError(f, raw[f]) !== null);

type GFail = { ok: false; field: OpsGoalField; code: 'VALIDATION_FORMAT'; message: string };
/** 서버 입력 검사 — 본문에서 두 칸만 본다(없는 칸 = 바꾸지 않음). 정수 · 범위 밖은 400 VALIDATION_FORMAT(field) */
export function parseOpsGoal(o: Record<string, unknown>): { ok: true; value: Partial<OpsGoal> } | GFail {
  const value: Partial<OpsGoal> = {};
  for (const f of OPS_GOAL_FIELDS) {
    const v = o[f];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, field: f, code: 'VALIDATION_FORMAT', message: `정수로 입력하세요 (${rangeText(f)})` };
    const msg = opsGoalError(f, String(v));
    if (msg) return { ok: false, field: f, code: 'VALIDATION_FORMAT', message: msg };
    value[f] = v;
  }
  return { ok: true, value };
}

/** 감사 ‘설정 변경 — 운영 목표’(목업 settings.html 494줄) */
export const OPS_GOAL_AUDIT_ACT = '설정 변경 — 운영 목표';
/** 감사 사유 — 바뀐 칸만, 바뀐 것이 없으면 null(감사를 남기지 않는다) */
export function opsGoalAuditWhy(b: OpsGoal, a: OpsGoal): string | null {
  const parts = [b.goalPct !== a.goalPct ? `준수율 ${b.goalPct}% → ${a.goalPct}%` : '', b.slaDays !== a.slaDays ? `결재 기한 ${b.slaDays}일 → ${a.slaDays}일` : ''].filter(Boolean);
  return parts.length ? `운영 목표: ${parts.join(' · ')}` : null;
}
