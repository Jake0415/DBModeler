// 서비스 준비 상태 묻기(T-P6-201, 04 §8.3 · §8.5) — 상태 API가 요청 때 각 서비스 /readyz를 함께 묻는다. 전체 2초(OPS_LIMITS.statusTimeoutMs),
// 답 없음(시간 초과)은 unk ‘확인 안 됨’, 오류 응답 · 연결 거절은 fail ‘응답 없음’, 2xx는 ok. 주소를 정하지 않은 서비스는 unk(부분 응답).
// 주소: OPS_READYZ_URLS="neodb-web=http://neodb-web/readyz,neodb-api-1=http://neodb-api-1:3000/readyz,…"(운영 compose 서비스 이름 — infra 할 일).
// neodb-postgres는 따로 묻지 않는다 — 상태 API가 DB를 읽었으면 ok(서비스가 채운다).
import { OPS_LIMITS, OPS_SERVICES } from '@neodb/domain';
import type { OpsProbeLevel } from './ops-status.js';

const NAMES = new Set<string>(OPS_SERVICES.map((s) => s.name));

/** 환경 값 → 서비스 이름 → 주소(모르는 이름 · http(s) 아닌 주소는 버린다) */
export function parseReadyzUrls(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (raw ?? '').split(',')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    const url = part.slice(i + 1).trim();
    if (!NAMES.has(name)) continue;
    try { const u = new URL(url); if (u.protocol === 'http:' || u.protocol === 'https:') out[name] = u.toString(); } catch { /* 버림 */ }
  }
  return out;
}

export type FetchLike = (url: string, init: { signal: AbortSignal; redirect: 'manual' }) => Promise<{ ok: boolean; status: number; body?: { cancel?: () => unknown } | null }>;

/** 모두 함께 묻고 totalMs 안에 끝낸다(남은 것은 unk) */
export async function probeServices(urls: Readonly<Record<string, string>>, totalMs: number = OPS_LIMITS.statusTimeoutMs, f: FetchLike = fetch as unknown as FetchLike): Promise<Record<string, OpsProbeLevel>> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), totalMs);
  try {
    const entries = await Promise.all(Object.entries(urls).map(async ([name, url]): Promise<[string, OpsProbeLevel]> => {
      try {
        const r = await f(url, { signal: ac.signal, redirect: 'manual' });
        void r.body?.cancel?.();
        return [name, r.ok ? 'ok' : 'fail'];
      } catch {
        return [name, ac.signal.aborted ? 'unk' : 'fail'];
      }
    }));
    return Object.fromEntries(entries);
  } finally {
    clearTimeout(timer);
  }
}

/** 상태 API가 쓰는 묻기 — 시험은 바꿔 끼운다 */
export class OpsProbe {
  constructor(private readonly urls: Readonly<Record<string, string>> = parseReadyzUrls(process.env.OPS_READYZ_URLS), private readonly f?: FetchLike) {}
  run(totalMs: number = OPS_LIMITS.statusTimeoutMs): Promise<Record<string, OpsProbeLevel>> { return probeServices(this.urls, totalMs, this.f); }
}
