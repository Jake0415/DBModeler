import { describe, expect, it } from 'vitest';
import {
  DDL_BASIS_KINDS, DDL_DOWNLOADABLE_BASIS, DDL_ENDED_STEPS, DDL_ENDED_STEP_NAME, EXPORT_QUEUE_CHANNEL, MODEL_VERSION_STATE_CHANNEL, DDL_PRESETS, DDL_RENDERER_VER, DDL_SCOPES, ERRORS, EXPORT_KINDS, GATE_B_LEVELS, GATE_B_MESSAGES, GATE_B_RULES,
  MESSAGES, STD_COMPLIANT, STD_STATUSES, apiError, checkMessage, ddlFileName, gateBMessage, httpStatusOf, type MessageKey,
} from '../src/index.js';

describe('outputs 상수(T-P2-701)', () => {
  it('[OUT-R02] 게이트 B 규칙 id가 유일하고 문구 키가 모두 있다 · 수준은 차단 · 경고 · 정책', () => {
    const ids = GATE_B_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of GATE_B_RULES) {
      expect(r.id).toMatch(/^GB-[A-Z-]+$/);
      expect([...GATE_B_LEVELS, 'policy']).toContain(r.lvl);
      for (const k of r.keys) expect(Object.keys(GATE_B_MESSAGES)).toContain(k);
    }
    // 모든 문구 키가 어떤 규칙에 쓰인다
    expect(Object.keys(GATE_B_MESSAGES).sort()).toEqual(GATE_B_RULES.flatMap((r) => [...r.keys]).sort());
    expect(GATE_B_LEVELS).toEqual(['block', 'warn']);
  });

  it('[OUT-R02][BH-ddl-008][BH-ddl-009] 문구 틀이 목업 그대로 · 자리표시 채우기', () => {
    expect(gateBMessage('GB-SCOPE-SYS')).toBe('시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요');
    expect(gateBMessage('GB-EMPTY')).toBe('출력할 테이블이 없습니다 — 범위를 고르세요');
    expect(gateBMessage('GB-TBL-PHYS', { entity: '고객', state: '없음' })).toBe('고객: 테이블 물리명 없음');
    expect(gateBMessage('GB-RENAME-ORDER', { entity: '고객', from: 'A', to: 'B' })).toBe('고객: A 이름 변경이 먼저 필요합니다 — 범위에 포함하세요(A → B)');
    expect(gateBMessage('GB-COL-TYPE', { entity: '고객', attr: '이름' })).toBe('고객.이름: 타입 없음');
  });

  it('값 목록 — 프리셋 · 범위 · 기준 · 표준 상태 · 산출물 종류 · 렌더러 판', () => {
    expect(DDL_PRESETS).toEqual(['create', 'alter']);
    expect(DDL_SCOPES).toEqual(['area', 'pick', 'sys']);
    expect(DDL_BASIS_KINDS).toEqual(['confirmed', 'review', 'work', 'ended']);
    expect(DDL_DOWNLOADABLE_BASIS).toEqual(['confirmed', 'review']);
    expect(STD_STATUSES).toEqual(['ok', 'ex', 'req', 'comb', 'unreg', 'na']);
    expect(STD_COMPLIANT).toEqual(['ok', 'ex', 'req']);
    expect(EXPORT_KINDS).toEqual(['ddl', 'table_def', 'compliance', 'term_usage', 'pii_cols', 'erd', 'model_review', 'change_log']);
    expect(Number.isInteger(DDL_RENDERER_VER) && DDL_RENDERER_VER >= 1).toBe(true);
  });

  it('[OUT-R02] 내려받기 파일 이름 <스키마>_<영역>_v<버전>(_REVIEW)(_ALTER).sql', () => {
    expect(ddlFileName({ schema: 'ERP', area: 'ORD', ver: 3, basis: 'confirmed', preset: 'create' })).toBe('ERP_ORD_v3.sql');
    expect(ddlFileName({ schema: 'ERP', area: 'ORD', ver: 4, basis: 'review', preset: 'alter' })).toBe('ERP_ORD_v4_REVIEW_ALTER.sql');
  });

  it('[OUT-R02] 새 오류 코드 CONFLICT_GATE_BLOCKED — 409 · ERROR_DEFS · messages 둘 다 · 문구 형식', () => {
    expect(httpStatusOf('CONFLICT_GATE_BLOCKED')).toBe(409);
    const key = ERRORS.CONFLICT_GATE_BLOCKED.key as MessageKey;
    expect(Object.keys(MESSAGES)).toContain(key);
    expect(checkMessage(key)).toEqual([]);
    expect(apiError('CONFLICT_GATE_BLOCKED', { count: 3 }).message).toContain('차단 항목 3건');
  });
});

describe('T-P2-702a — 반려 · 회수 단계 · 테이블 정의서 작업 깨우기 채널', () => {
  it('[OUT-R04][F-439] DDL_ENDED_STEPS = 단계 이름 표의 키(rejected · withdrawn)', () => {
    expect(DDL_ENDED_STEPS).toEqual(['rejected', 'withdrawn']);
    expect(Object.keys(DDL_ENDED_STEP_NAME)).toEqual([...DDL_ENDED_STEPS]);
  });

  it('[OUT-R04] worker 깨우기 채널 — pg 식별자(소문자 · 63바이트 안) · 모델 버전 알림 채널과 다름', () => {
    expect(EXPORT_QUEUE_CHANNEL).toBe('outputs_export_queued');
    expect(EXPORT_QUEUE_CHANNEL).toMatch(/^[a-z_][a-z0-9_]{0,62}$/);
    expect(EXPORT_QUEUE_CHANNEL).not.toBe(MODEL_VERSION_STATE_CHANNEL);
  });
});
