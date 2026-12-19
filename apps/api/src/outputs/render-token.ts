/**
 * 공식 ERD 렌더 일회 토큰(T-P3-502 · D-095 ③ · TP3501-01) — 서명 · 검사. 발급은 worker(apps/worker/src/outputs/erd-render.ts — 같은 규칙),
 * 사용은 렌더 입력 API(GET /api/v1/exports/{id}/render-input — 요청 헤더 X-NeoDB-Render-Token, F-1054). 토큰 모양 · 서명 문자열 · 수명은 @neodb/domain(erdRenderSigningInput 등) 한 곳.
 * 비밀 값은 로그 · 응답 · 오류 문구에 싣지 않는다.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  checkErdRenderClaims, erdRenderSigningInput, formatErdRenderToken, parseErdRenderToken, type ErdRenderTokenClaims, type ErdRenderTokenReject,
} from '@neodb/domain';

/** 비밀 최소 길이(글자) — 짧은 값은 쓰지 않는다 */
export const ERD_RENDER_SECRET_MIN = 32;

/**
 * 서버 비밀 — ERD_RENDER_SECRET(32자 이상, api · worker 같은 값). 운영(NODE_ENV=production)에서 없거나 짧으면 null = 렌더 입력 API는 모든 토큰을 401로,
 * worker는 ERD 작업을 failed로(조용히 약한 비밀을 쓰지 않는다). 개발 · 시험에서 없으면 DATABASE_URL에서 끌어낸 고정 값(api · worker가 같은 DB 주소를 쓴다 —
 * 원문은 담지 않고 sha256만).
 */
export function erdRenderSecret(env: Record<string, string | undefined> = process.env): Buffer | null {
  const v = env.ERD_RENDER_SECRET?.trim();
  if (v && v.length >= ERD_RENDER_SECRET_MIN) return Buffer.from(v, 'utf8');
  if (env.NODE_ENV === 'production') return null;
  const url = env.DATABASE_URL?.trim();
  if (!url) return null;
  return createHash('sha256').update(`neodb-erd-render.dev|${url}`).digest();
}

const hmac = (c: ErdRenderTokenClaims, secret: Buffer) => createHmac('sha256', secret).update(erdRenderSigningInput(c)).digest('base64url');

/** 토큰 만들기(worker와 같은 규칙 — 시험 · 대조용) */
export function signErdRenderToken(c: ErdRenderTokenClaims, secret: Buffer): string {
  return formatErdRenderToken(c, hmac(c, secret));
}

export type ErdRenderVerify = { ok: true; claims: ErdRenderTokenClaims } | { ok: false; reason: Extract<ErdRenderTokenReject, 'missing' | 'malformed' | 'signature' | 'mismatch' | 'expired'> };

/** 행을 읽기 전 검사 — 없음 · 모양 → 서명(시간 일정 비교) → 경로 id · 만료. 비밀이 없으면 서명 실패와 같게 */
export function verifyErdRenderToken(rt: string | null | undefined, pathId: string, secret: Buffer | null, nowSec: number): ErdRenderVerify {
  if (!rt) return { ok: false, reason: 'missing' };
  const p = parseErdRenderToken(rt);
  if (!p) return { ok: false, reason: 'malformed' };
  if (!secret) return { ok: false, reason: 'signature' };
  const want = Buffer.from(hmac(p.claims, secret), 'utf8');
  const got = Buffer.from(p.sig, 'utf8');
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: 'signature' };
  const bad = checkErdRenderClaims(p.claims, pathId, nowSec);
  if (bad) return { ok: false, reason: bad };
  return { ok: true, claims: p.claims };
}
