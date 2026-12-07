import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETRY, JobDefinitionError, createRegistry, defineJob, queueOptions, sendJob,
} from '../src/jobs/registry.js';

const ok = async () => {};
const base = { name: 'outbox.deliver', timeoutSec: 60, handler: ok };

describe('작업 등록 규칙 — 이름', () => {
  it.each([
    ['대문자', 'Outbox.deliver'],
    ['점 없음', 'outboxdeliver'],
    ['점 둘', 'outbox.deliver.mail'],
    ['빈 이름', ''],
    ['앞이 숫자', '1outbox.deliver'],
    ['빈 동작', 'outbox.'],
  ])('[T-P2-200] 이름 규칙 위반(%s)이면 등록 단계에서 실패한다', (_why, name) => {
    expect(() => defineJob({ ...base, name })).toThrow(JobDefinitionError);
    expect(() => defineJob({ ...base, name })).toThrow(/<모듈>\.<동작>/);
  });

  it('[T-P2-200] 소문자 · 점 하나 이름은 받는다', () => {
    expect(defineJob({ ...base, name: 'projection.model_tables' }).name).toBe('projection.model_tables');
  });
});

describe('작업 등록 규칙 — 시간 제한 · 재시도', () => {
  it('[T-P2-200] 시간 제한이 없으면 실패한다', () => {
    const spec = { name: 'outbox.deliver', handler: ok } as unknown as Parameters<typeof defineJob>[0];
    expect(() => defineJob(spec)).toThrow(/시간 제한\(timeoutSec\)/);
  });

  it.each([0, -1, 3601, 1.5, Number.NaN])('[T-P2-200] 시간 제한 범위 밖(%s)이면 실패한다', (timeoutSec) => {
    expect(() => defineJob({ ...base, timeoutSec })).toThrow(/timeoutSec.*1 ~ 3600/);
  });

  it.each([
    ['횟수 음수', { limit: -1 }, /retry\.limit.*0 ~ 10/],
    ['횟수 초과', { limit: 11 }, /retry\.limit.*0 ~ 10/],
    ['횟수 소수', { limit: 1.5 }, /retry\.limit/],
    ['지연 음수', { delaySec: -1 }, /retry\.delaySec.*0 ~ 3600/],
    ['지연 초과', { delaySec: 3601 }, /retry\.delaySec/],
    ['최대 지연이 지연보다 작음', { delaySec: 60, delayMaxSec: 10 }, /retry\.delayMaxSec/],
    ['백오프 없이 최대 지연(TP2200-02)', { backoff: false, delaySec: 10, delayMaxSec: 60 }, /retry\.delayMaxSec.*backoff/],
  ])('[T-P2-200] 재시도 범위 밖(%s)이면 실패한다', (_why, retry, msg) => {
    expect(() => defineJob({ ...base, retry })).toThrow(msg);
  });

  it('[T-P2-200] handler가 함수가 아니면 실패한다', () => {
    const spec = { ...base, handler: 'x' } as unknown as Parameters<typeof defineJob>[0];
    expect(() => defineJob(spec)).toThrow(/handler/);
  });

  it('[T-P2-200] 재시도를 주지 않으면 기본값(3회 · 30초 · 백오프)을 쓴다', () => {
    const def = defineJob(base);
    expect(def.retry).toEqual(DEFAULT_RETRY);
    expect(DEFAULT_RETRY).toEqual({ limit: 3, delaySec: 30, backoff: true });
    expect(Object.isFrozen(def)).toBe(true);
  });

  it('[T-P2-200] 정의가 pg-boss 큐 설정으로 옮겨진다 — 업무 키가 있으면 exclusive 정책', () => {
    const plain = queueOptions(defineJob({ ...base, retry: { limit: 0, backoff: false } }));
    expect(plain).toEqual({ policy: 'standard', retryLimit: 0, retryDelay: 30, retryBackoff: false, expireInSeconds: 60 });
    const keyed = queueOptions(defineJob({ ...base, retry: { delayMaxSec: 600 }, dedupeKey: (d: { id: string }) => d.id }));
    expect(keyed).toEqual({ policy: 'exclusive', retryLimit: 3, retryDelay: 30, retryBackoff: true, retryDelayMax: 600, expireInSeconds: 60 });
  });
});

describe('등록표', () => {
  it('[T-P2-200] 같은 이름을 두 번 등록하면 실패한다', () => {
    expect(() => createRegistry([defineJob(base), defineJob(base)])).toThrow(/outbox\.deliver.*두 번/);
  });

  it('[T-P2-200] 등록표는 이름으로 찾고 목록을 돌려준다', () => {
    const a = defineJob(base);
    const b = defineJob({ ...base, name: 'projection.refresh' });
    const reg = createRegistry([a, b]);
    expect(reg.list().map((d) => d.name)).toEqual(['outbox.deliver', 'projection.refresh']);
    expect(reg.get('projection.refresh')).toBe(b);
    expect(reg.get('none.here')).toBeUndefined();
  });

  it('[T-P2-200] defineJob을 거치지 않은 객체는 등록표가 받지 않는다', () => {
    const fake = { ...base, retry: DEFAULT_RETRY } as unknown as ReturnType<typeof defineJob>;
    expect(() => createRegistry([fake])).toThrow(/defineJob/);
  });
});

describe('sendJob', () => {
  it('[T-P2-200] 업무 키를 singletonKey로 실어 보낸다', async () => {
    const calls: unknown[][] = [];
    const boss = { send: async (...a: unknown[]) => { calls.push(a); return 'id-1'; } };
    const def = defineJob({ ...base, dedupeKey: (d: { eventId: string }) => `ev:${d.eventId}` });
    expect(await sendJob(boss, def, { eventId: '7' })).toBe('id-1');
    expect(calls).toEqual([['outbox.deliver', { eventId: '7' }, { singletonKey: 'ev:7' }]]);
  });

  it('[T-P2-200] 업무 키가 빈 문자열이면 보내지 않고 실패한다', async () => {
    const boss = { send: async () => 'x' };
    const def = defineJob({ ...base, dedupeKey: () => '' });
    await expect(sendJob(boss, def, {})).rejects.toThrow(/업무 키/);
  });

  it('[T-P2-200] 업무 키가 없는 작업은 옵션 없이 보낸다', async () => {
    const calls: unknown[][] = [];
    const boss = { send: async (...a: unknown[]) => { calls.push(a); return null; } };
    expect(await sendJob(boss, defineJob(base), { a: 1 })).toBeNull();
    expect(calls).toEqual([['outbox.deliver', { a: 1 }, {}]]);
  });
});
