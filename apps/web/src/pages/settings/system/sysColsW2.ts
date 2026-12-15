/**
 * 시스템 컬럼 세트(T-P5-406 · PH-R05 · D-159 ⑧) — 목업 settings.html 112 ~ 117 · 398 ~ 416줄(drawSc · sc-add), 33-w2-mockup §3-1.
 * 화면 판정 · 문구만 둔다(순수 함수 — 단위 시험). 규칙 · 토스트 · 감사 글은 @neodb/domain · @neodb/rules 그대로.
 * - 기관 공통 세트 하나: 추가 · 빼기는 바로 저장(systemLifeAddColumn · systemLifeRemoveColumn — 저장 바 아님)
 * - ‘제외할 테이블 유형’ 한 칸은 다른 설정처럼 저장 바(systemLifeUpdateColumns excl)
 */
import { ENTITY_TYPE_NAME, SYSCOL_EXCLUDABLE, SYSCOL_EXCL_PRESETS, SYSCOL_TEXT, type SyscolExcludable } from '@neodb/domain';
import { syscolsExcl } from '@neodb/rules';

/** 제외 유형 비교 · 고르기 값 — SYSCOL_EXCLUDABLE 순서로 정규화한 ‘external,virtual’ 꼴(빈 글자 = 없음) */
export const exclKey = (xs: readonly string[] | null | undefined): string =>
  syscolsExcl((xs ?? []).filter((x): x is SyscolExcludable => (SYSCOL_EXCLUDABLE as readonly string[]).includes(x))).join(',');
/** 고르기 값 → 저장 값 */
export const exclOf = (key: string): SyscolExcludable[] => syscolsExcl(key.split(',').filter((x): x is SyscolExcludable => (SYSCOL_EXCLUDABLE as readonly string[]).includes(x)));
/** 고르기 칸의 선택지(목업 W2_EXCL — 없음 · 외부 · 외부 · 가상 · 외부 · 가상 · 폐기) — 프리셋에 없는 저장 값이면 그 값도 한 줄 더한다(서버는 어떤 부분집합이든 받는다) */
export function exclOptions(cur: string): Array<{ v: string; label: string }> {
  const label = (key: string) => (key ? exclOf(key).map((x) => ENTITY_TYPE_NAME[x]).join(' · ') : '없음');
  const L = SYSCOL_EXCL_PRESETS.map((p) => p.join(','));
  if (!L.includes(cur)) L.push(cur);
  return L.map((v) => ({ v, label: label(v) }));
}
/** 목업 문구(settings.html 116 · 400줄) */
export const EXCL_HELP = '이 유형의 테이블(모델 › 엔터티 탭 › 유형)에는 시스템 컬럼을 붙이지 않습니다 · 유형별 세트는 두지 않습니다(기관 공통 세트 하나)';
export const SYSCOL_EMPTY = '시스템 컬럼이 없습니다 — [용어로 추가]로 사전 표준 용어를 고르세요';
export const ADD_TITLE = '시스템 컬럼 추가 — 사전 표준 용어에서 고르기';
export const ALREADY = '이미 시스템 컬럼에 있습니다';
/** [추가]를 막는 이유 — 고르기 전(BH-settings-051) */
export const addWhy = (pick: { dup: boolean } | null): string | null => (!pick ? SYSCOL_TEXT.pick : pick.dup ? ALREADY : null);
/** 후보 한 줄의 ‘도메인 · 타입’ 칸(목업 `${dom} · ${t}`) */
export const candType = (c: { domain: string; type: string }): string => `${c.domain} · ${c.type}`;
