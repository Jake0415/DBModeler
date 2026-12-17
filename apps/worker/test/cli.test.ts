import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { runInstall, runWorker } from '../src/cli.js';
import { createLogger } from '../src/log.js';
import { productionJobs, productionOutboxHandlers, productionRegistry } from '../src/jobs/index.js';
import { OUTBOX_LIMITS } from '../src/jobs/outbox.js';

const sink = () => {
  const lines: string[] = [];
  return { lines, log: createLogger({ write: (s: string) => { lines.push(s); return true; } }) };
};

describe('명령 본체', () => {
  it('[T-P2-200] worker 설정이 틀리면 이유를 로그에 남기고 종료 코드 1', async () => {
    const { lines, log } = sink();
    const exits: number[] = [];
    const w = await runWorker({ env: { WORKER_CONCURRENCY: '0' }, proc: new EventEmitter(), exit: (c) => { exits.push(c); }, log });
    expect(w).toBeUndefined();
    expect(exits).toEqual([1]);
    expect(JSON.parse(lines.at(-1)!).msg).toMatch(/DATABASE_URL이 없습니다.*WORKER_CONCURRENCY=0/);
  });

  it('[T-P2-200] 설치 명령은 소유 계정 주소가 없으면 1 + 이유', async () => {
    const { lines, log } = sink();
    expect(await runInstall({ env: { DATABASE_URL: 'postgres://neodb_app:x@h/d' }, log })).toBe(1);
    expect(JSON.parse(lines.at(-1)!).msg).toMatch(/worker 설치 실패: .*DATABASE_OWNER_URL이 없습니다/);
  });

  it('[T-P2-200] 제품 등록표 — T-P2-201 outbox 전달 · T-P2-302 엑셀 정의서 읽기 · T-P2-702 테이블 정의서 · T-P2-502 판정 훑기 · 짓기', () => {
    expect(productionJobs.map((j) => j.name)).toEqual(['outbox.dispatch', 'intake.read_model_def', 'outputs.table_def', 'judge.scan', 'judge.build', 'intake.dict_batch', 'dict.rediag', 'notify.purge', 'rules.impact', 'intake.common_read', 'intake.common_apply', 'intake.common_watch', 'notify.mail_send', 'iam.users_expire', 'org.admin_requests_expire', 'iam.delegations_end', 'iam.expiry_notice', 'catalog.areas_purge', 'intake.dbcat_preview', 'dbcat.preview_purge', 'ops.check', 'ops.retention']);
    expect(productionRegistry().list().map((j) => j.name)).toEqual(['outbox.dispatch', 'intake.read_model_def', 'outputs.table_def', 'judge.scan', 'judge.build', 'intake.dict_batch', 'dict.rediag', 'notify.purge', 'rules.impact', 'intake.common_read', 'intake.common_apply', 'intake.common_watch', 'notify.mail_send', 'iam.users_expire', 'org.admin_requests_expire', 'iam.delegations_end', 'iam.expiry_notice', 'catalog.areas_purge', 'intake.dbcat_preview', 'dbcat.preview_purge', 'ops.check', 'ops.retention']);
  });

  it('[TP4303-04] 제품 outbox 처리기 — 토픽마다 하나(auth.break_glass 포함, 처리기 없이 전달 완료로 끝나는 토픽이 없다)', () => {
    expect(Object.keys(productionOutboxHandlers).sort()).toEqual([...OUTBOX_LIMITS.topics].sort());
  });

  it('[F-1715] 제품 outbox 처리기 항목은 모두 함수(소스 글자가 아니라 실제 등록 값) · 토픽 목록과 같은 순서 없는 집합 · 빠진 토픽 · 남는 키 없음', () => {
    const entries = Object.entries(productionOutboxHandlers);
    expect(entries.length).toBe(OUTBOX_LIMITS.topics.length);
    for (const [topic, h] of entries) {
      expect(OUTBOX_LIMITS.topics as readonly string[], topic).toContain(topic);
      expect(typeof h, topic).toBe('function');
    }
    for (const t of OUTBOX_LIMITS.topics) expect(Object.hasOwn(productionOutboxHandlers, t), t).toBe(true);
  });
});
