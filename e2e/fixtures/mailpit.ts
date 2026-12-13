// Mailpit 메일 확인 도우미(T-P4-306) — 개발 compose(infra/dev/compose.sso-mail.yml)의 로컬 SMTP 수신기. E2E(307)가 확인 요청 · 결재선 메일 수신을 본다.
// MAILPIT_URL(기본 http://localhost:18025)의 REST API(/api/v1)만 쓴다. 받는 사람 · 제목으로 찾고, 본문을 읽고, 시험 앞에서 비운다.
// 동시에 도는 다른 worktree 시험도 같은 수신기를 쓸 수 있으니 clearMail은 이 시험이 단독일 때만 쓰고, 보통은 받는 사람 · 제목 · since로 좁힌다.

export interface MailConn { baseUrl?: string }
export interface MailSummary { id: string; subject: string; to: string[]; from: string; created: string }
export interface MailBody extends MailSummary { text: string; html: string }
export interface MailQuery { to?: string; subject?: string; since?: Date }

class MailTimeout extends Error {}
export const mailpitUrl = (): string => (process.env.MAILPIT_URL ?? 'http://localhost:18025').replace(/\/+$/, '');
const base = (c?: MailConn) => (c?.baseUrl ?? mailpitUrl()).replace(/\/+$/, '');

/** 요청 하나의 제한 시간(기본 10초) — 서버가 응답을 미뤄도 기다림이 끝나게(TP4306-06) */
const REQ_TIMEOUT_MS = 10_000;
async function api(path: string, c?: MailConn, init?: RequestInit, timeoutMs = REQ_TIMEOUT_MS): Promise<unknown> {
  let r: Response;
  let t: string;
  try {
    r = await fetch(`${base(c)}/api/v1${path}`, { ...init, signal: AbortSignal.timeout(Math.max(1, timeoutMs)) });
    t = await r.text();
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new MailTimeout(`Mailpit ${init?.method ?? 'GET'} ${path} — ${timeoutMs}ms 안에 응답이 없습니다`);
    throw new Error(`Mailpit(${base(c)})에 닿지 않습니다 — infra/dev/compose.sso-mail.yml을 띄웠는지 확인: ${(e as Error).message}`);
  }
  if (!r.ok) throw new Error(`Mailpit ${init?.method ?? 'GET'} ${path} → ${r.status}`);
  try { return JSON.parse(t); } catch { return t; }
}
/** Mailpit 검색어 값 따옴표(큰따옴표 · 역슬래시는 뺀다 — 주소 · 제목 조각에는 없다) */
const qv = (s: string) => `"${s.replace(/["\\]/g, '')}"`;

interface RawMsg { ID: string; Subject: string; To: Array<{ Address: string }> | null; From: { Address: string } | null; Created: string }
const toSummary = (m: RawMsg): MailSummary => ({ id: m.ID, subject: m.Subject, to: (m.To ?? []).map((x) => x.Address), from: m.From?.Address ?? '', created: m.Created });

/** 받은 메일 찾기(최근 것 먼저) — to는 받는 주소 그대로, subject는 제목 조각 */
export async function findMail(q: MailQuery, c?: MailConn & { timeoutMs?: number }): Promise<MailSummary[]> {
  const terms = [q.to ? `to:${qv(q.to)}` : '', q.subject ? `subject:${qv(q.subject)}` : ''].filter(Boolean).join(' ');
  const res = (await api(terms ? `/search?query=${encodeURIComponent(terms)}&limit=200` : '/messages?limit=200', c, undefined, c?.timeoutMs)) as { messages?: RawMsg[] };
  const list = (res.messages ?? []).map(toSummary)
    // 서버 검색은 넓게 맞출 수 있으므로 여기서 다시 정확히 거른다
    .filter((m) => (!q.to || m.to.some((t) => t.toLowerCase() === q.to!.toLowerCase())) && (!q.subject || m.subject.includes(q.subject)) && (!q.since || new Date(m.created) >= q.since));
  return list;
}
/** 메일 한 통 본문(텍스트 · HTML) */
export async function readMail(id: string, c?: MailConn): Promise<MailBody> {
  const m = (await api(`/message/${encodeURIComponent(id)}`, c)) as RawMsg & { Text?: string; HTML?: string };
  return { ...toSummary(m), text: m.Text ?? '', html: m.HTML ?? '' };
}
/** 조건에 맞는 메일이 올 때까지 기다린다(기본 15초 — 요청마다 남은 시간을 제한 시간으로 준다). 안 오면 받는 사람 · 제목을 넣은 오류 */
export async function waitForMail(q: MailQuery, c?: MailConn & { timeoutMs?: number; intervalMs?: number }): Promise<MailSummary> {
  const until = Date.now() + (c?.timeoutMs ?? 15_000);
  const fail = (why = '') => new Error(`메일이 오지 않았습니다 — 받는 사람 ${q.to ?? '(아무나)'} · 제목 ${q.subject ?? '(아무거나)'}${why ? ` (${why})` : ''}`);
  for (;;) {
    const left = until - Date.now();
    if (left <= 0) throw fail();
    let found: MailSummary[];
    try {
      found = await findMail(q, { ...c, timeoutMs: Math.min(left, REQ_TIMEOUT_MS) });
    } catch (e) {
      if (e instanceof MailTimeout) throw fail(e.message);
      throw e;
    }
    if (found[0]) return found[0];
    if (Date.now() >= until) throw fail();
    await new Promise((ok) => setTimeout(ok, Math.min(c?.intervalMs ?? 500, Math.max(0, until - Date.now()))));
  }
}
/** 받은 메일 모두 지우기(단독 시험에서만) */
export async function clearMail(c?: MailConn): Promise<void> {
  await api('/messages', c, { method: 'DELETE' });
}
