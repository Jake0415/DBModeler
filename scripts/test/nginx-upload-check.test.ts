// [F-1580] 실제 nginx 올리기 확인 도구(scripts/nginx-upload-check.mjs — 명시 실행 전용)의 조립 · 판정 부분. docker는 쓰지 않는다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { CASES, MIB, PROJECT, RECEIVER_JS, composeYaml, judge, multipart, nginxImage } from '../nginx-upload-check.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('[F-1580] 실제 nginx 올리기 확인 도구', () => {
  it('[F-1580] nginx 이미지 = web.Dockerfile 실행 단계 기반(다이제스트 고정) · 없으면 오류', () => {
    expect(nginxImage(read('infra/docker/web.Dockerfile'))).toMatch(/^nginx:1\.30-alpine@sha256:[0-9a-f]{64}$/);
    expect(() => nginxImage('FROM nginx:latest AS runtime')).toThrow(/nginx 기반 이미지/);
  });

  it('[F-1580] compose — 이 확인 전용 프로젝트 · 저장소 nginx.conf · neodb 조각을 읽기 전용으로 · 비루트 101 · 읽기 전용 루트 · 받는 서버는 api · erd-collab 이름', () => {
    const y = composeYaml({ root: 'C:\\repo', dir: 'C:\\tmp\\x', port: 18443, nginx: 'nginx:1@sha256:aa' }) as string;
    expect(y).toContain(`name: ${PROJECT}`);
    expect(y).toMatch(/C:\/repo\/infra\/nginx\/nginx\.conf:\/etc\/nginx\/nginx\.conf:ro/);
    expect(y).toMatch(/C:\/repo\/infra\/nginx\/neodb:\/etc\/nginx\/neodb:ro/);
    expect(y).toContain('user: "101:101"');
    expect(y.match(/read_only: true/g)).toHaveLength(2);
    expect(y).toContain('aliases: [api, erd-collab]');
    expect(y).toContain('"127.0.0.1:18443:8443"');
    expect(RECEIVER_JS).toMatch(/for \(const p of \[4310, 4320\]\)/);
  });

  it('[F-1580] 확인 항목 — dbcat 100 MiB 닿음 · 102 MiB 413 · 일반 API 1 MiB 닿음 · 3 MiB 413(경로는 nginx.conf의 dbcat 위치 정규식에 맞는다)', () => {
    expect(CASES.map((c: { id: string; want: number }) => [c.id, c.want])).toEqual([['dbcat-100', 200], ['dbcat-102', 413], ['api-1', 200], ['api-3', 413]]);
    const loc = /location ~ (\^\/api\/v1\/dbcat\/sources\/\[\^\/\]\+\/previews\$) \{/.exec(read('infra/nginx/nginx.conf'))![1]!;
    expect(new RegExp(loc).test(CASES[0].path)).toBe(true);
    expect(new RegExp(loc).test(CASES[2].path)).toBe(false);
    expect(CASES[0].fileBytes).toBe(100 * MIB);
  });

  it('[F-1580] 멀티파트 길이 = 머리 + 파일 + 꼬리', () => {
    const m = multipart(10, 'b');
    expect(m.length).toBe(m.head.length + 10 + m.tail.length);
    expect(m.contentType).toBe('multipart/form-data; boundary=b');
  });

  it('[F-1580] 판정 — 200은 받은 바이트 = 보낸 Content-Length · 경로가 같을 때만, 413은 받는 서버에 닿지 않았을 때만, 요청 오류는 실패', () => {
    const c200 = CASES[0];
    const c413 = CASES[1];
    expect(judge(c200, { status: 200, sent: 5, body: { path: c200.path, bytes: 5, contentLength: 5 } }).ok).toBe(true);
    expect(judge(c200, { status: 200, sent: 5, body: { path: c200.path, bytes: 4, contentLength: 5 } }).ok).toBe(false);
    expect(judge(c200, { status: 413, sent: 5, body: null }).ok).toBe(false);
    expect(judge(c413, { status: 413, sent: 5, body: null })).toMatchObject({ ok: true });
    expect(judge(c413, { status: 413, sent: 5, body: { bytes: 5 } }).ok).toBe(false);
    // nginx 413의 /api/ 오류 JSON(받는 서버 꼴 아님)은 ‘닿지 않음’
    expect(judge(c413, { status: 413, sent: 5, body: { code: 'PAYLOAD_TOO_LARGE', message: 'x' } })).toMatchObject({ ok: true, line: expect.stringContaining('닿지 않음') });
    expect(judge(c413, { error: 'ECONNRESET' })).toMatchObject({ ok: false, line: expect.stringContaining('요청 오류') });
  });
});
