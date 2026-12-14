// T-P4-303 — 메일 받는 사람(결재선 담당자만) · 재시도 간격 · 비밀 참조 읽기 · SMTP 전송 옵션 · SMTP 종료 기한 · 만료 예정 알림 일수(순수 함수).
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import net from 'node:net';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MAIL_RETRY, type Actor, type NotifyPrefs } from '@neodb/domain';
import type { NotifyApprDoc, NotifyApprEvent, RulesCtx } from '@neodb/rules';
import { apprMailTo, mailRetryDelaySec, priorApprovers, readSecretRef, smtpTransportOptions } from '../../src/notify/mail.js';
import { expiryNoticeDays } from '../../src/jobs/expiry.js';
import { MAIL_SMTP_DEADLINE_MS, MailUnconfirmedError, sendWithin, smtpDeadlineMs, smtpTransport, type MailMessage } from '../../src/notify/mail-send.js';

const user = (id: string, roles: Actor['roles'], o: Partial<Actor> = {}): Actor => ({ id, name: id, roles, systems: ['ERP'], areas: [], status: 'active', kind: 'in', ...o } as Actor);
const ctx = (users: Actor[]): RulesCtx => ({
  today: '2026-12-13', users, systemOfArea: () => null,
  org: { finalDict: true, selfAppr: false, finalModel: {} },
});
const doc = (o: Partial<NotifyApprDoc> = {}): NotifyApprDoc => ({ id: 'D-1', type: 'dict', step: 'final', req: 'tmod', cc: ['tcc'], line: ['da', 'final'], title: '고객 용어', hist: [], ...o } as NotifyApprDoc);
const ev = (act: NotifyApprEvent['act'], actor: string, from: string | null, to: string): NotifyApprEvent => ({ act, from, to, actor: { id: actor, name: actor }, reqName: 'tmod', why: '' } as NotifyApprEvent);
const USERS = [user('tmod', ['modeler']), user('tda', ['da']), user('tda2', ['da']), user('town', ['owner']), user('tcc', ['biz']), user('tstop', ['da'], { status: 'stopped' })];

describe('결재선 메일 받는 사람(목업 settings 91줄 — 결재선 담당자만)', () => {
  it('결재 요청은 지금 차례 결재자에게만 — 참조 · 신청자 · 중지 계정은 받지 않는다', () => {
    const to = apprMailTo(ctx(USERS), doc({ step: 'da' }), ev('submit', 'tmod', null, 'da'), [], new Map());
    expect(to.map((t) => t.userId).sort()).toEqual(['tda', 'tda2']);
    expect(to.every((t) => t.kind === 'appr')).toBe(true);
  });
  it('승인은 신청자와 앞 단계 결재자에게 — 실행한 사람 · 참조는 받지 않는다', () => {
    const to = apprMailTo(ctx(USERS), doc({ step: 'done' }), ev('approve', 'town', 'final', 'done'), ['tda', 'town'], new Map());
    expect(to.map((t) => t.userId).sort()).toEqual(['tda', 'tmod']);
  });
  it('회수는 앞 단계 결재자에게(신청자 본인이 회수) · 의견 · 실행 취소는 메일 없음', () => {
    const c = ctx(USERS);
    expect(apprMailTo(c, doc({ step: 'withdrawn' }), ev('withdraw', 'tmod', 'final', 'withdrawn'), ['tda'], new Map()).map((t) => t.userId)).toEqual(['tda']);
    expect(apprMailTo(c, doc({ step: 'final' }), ev('comment', 'tda', 'final', 'final'), ['tda'], new Map())).toEqual([]);
    expect(apprMailTo(c, doc({ step: 'final' }), ev('reject', 'town', 'final', 'rejected'), ['tstop'], new Map()).map((t) => t.userId)).toEqual(['tmod']);
  });
  it('신청자가 ‘내 신청 결과’ 메일을 끄면 신청자는 빠진다(결재 요청 메일은 끌 수 없다)', () => {
    const prefs = new Map<string, NotifyPrefs>([['tmod', { appOff: [], mailOff: ['res'] }], ['tda', { appOff: [], mailOff: ['res'] }]]);
    expect(apprMailTo(ctx(USERS), doc({ step: 'rejected' }), ev('reject', 'town', 'final', 'rejected'), [], prefs)).toEqual([]);
    expect(apprMailTo(ctx(USERS), doc({ step: 'da' }), ev('submit', 'tmod', null, 'da'), [], prefs).map((t) => t.userId).sort()).toEqual(['tda', 'tda2']);
  });
});

describe('메일 재시도 간격(domain MAIL_RETRY — 60초부터 두 배, 상한 1시간)', () => {
  it('1 → 60초, 2 → 120초, 상한', () => {
    expect(mailRetryDelaySec(1)).toBe(MAIL_RETRY.delaySec);
    expect(mailRetryDelaySec(2)).toBe(MAIL_RETRY.delaySec * 2);
    expect(mailRetryDelaySec(20)).toBe(3600);
  });
});

describe('SMTP 비밀번호 참조 읽기(D-136 ③ — 같은 범위 함수)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-sec-'));
  const sec = join(dir, 'secrets');
  mkdirSync(sec);
  writeFileSync(join(sec, 'smtp'), 'pw-from-file\nnext-line');
  writeFileSync(join(dir, 'outside'), 'nope');
  const posix = (p: string) => p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '');
  it('env: 허용 이름만 · 값이 없으면 던진다(값은 메시지에 없다)', () => {
    expect(readSecretRef('env:SMTP_PASSWORD', { SMTP_PASSWORD: 's3cret' })).toBe('s3cret');
    expect(() => readSecretRef('env:HOME', { HOME: 'x' })).toThrow(/범위/);
    expect(() => readSecretRef('env:NEODB_SECRET_SMTP', {})).toThrow(/비어/);
  });
  it('file: 비밀 폴더 아래 파일만 — 첫 줄', () => {
    if (process.platform === 'win32') {
      // Windows 시험 기계: 경로가 드라이브로 시작해 file:/ 참조 모양이 될 수 없다 — 읽기 함수에 파일 읽기를 넘겨 검사만 본다
      const env = { NEODB_SECRETS_DIR: '/run/secrets' };
      const read = (p: string) => (p === '/run/secrets/smtp' ? 'pw-from-file\nx' : (() => { throw new Error('없음'); })());
      expect(readSecretRef('file:/run/secrets/smtp', env, { readFile: read, realpath: (p) => p })).toBe('pw-from-file');
      expect(() => readSecretRef('file:/etc/passwd', env, { readFile: read, realpath: (p) => p })).toThrow(/범위/);
      expect(() => readSecretRef('file:/run/secrets/link', env, { readFile: read, realpath: () => '/etc/shadow' })).toThrow(/범위/);
      return;
    }
    const env = { NEODB_SECRETS_DIR: posix(sec) };
    expect(readSecretRef(`file:${posix(join(sec, 'smtp'))}`, env)).toBe('pw-from-file');
    expect(() => readSecretRef(`file:${posix(join(dir, 'outside'))}`, env)).toThrow(/범위/);
    symlinkSync(join(dir, 'outside'), join(sec, 'link'));
    expect(() => readSecretRef(`file:${posix(join(sec, 'link'))}`, env)).toThrow(/범위/);
  });
  it('[TP4303-02] Windows 실제 경로 — 볼륨(드라이브)까지 같아야 한다: 다른 드라이브의 같은 하위 경로 · 다른 볼륨을 가리키는 바로가기 · 이름이 비슷한 옆 폴더는 거부', () => {
    const env = { NEODB_SECRETS_DIR: '/run/secrets' };
    const read = () => 'pw-win\nx';
    const io = (map: Record<string, string>) => ({ readFile: read, realpath: (p: string) => { const v = map[p]; if (v === undefined) throw new Error('없음'); return v; } });
    const dirC = { '/run/secrets': 'C:\\run\\secrets' };
    expect(readSecretRef('file:/run/secrets/smtp', env, io({ ...dirC, '/run/secrets/smtp': 'C:\\run\\secrets\\smtp' }))).toBe('pw-win');
    expect(readSecretRef('file:/run/secrets/smtp', env, io({ ...dirC, '/run/secrets/smtp': 'c:\\run\\secrets\\smtp' }))).toBe('pw-win'); // 드라이브 문자 대소문자는 같은 볼륨
    expect(() => readSecretRef('file:/run/secrets/smtp', env, io({ ...dirC, '/run/secrets/smtp': 'D:\\run\\secrets\\smtp' }))).toThrow(/범위/);
    expect(() => readSecretRef('file:/run/secrets/link', env, io({ ...dirC, '/run/secrets/link': 'E:\\run\\secrets\\link' }))).toThrow(/범위/);
    expect(() => readSecretRef('file:/run/secrets/link', env, io({ ...dirC, '/run/secrets/link': '\\\\server\\share\\run\\secrets\\link' }))).toThrow(/범위/);
    expect(() => readSecretRef('file:/run/secrets/link', env, io({ ...dirC, '/run/secrets/link': '/run/secrets/link' }))).toThrow(/범위/); // 볼륨 있음 ↔ 없음
    expect(() => readSecretRef('file:/run/secrets/link', env, io({ ...dirC, '/run/secrets/link': 'C:\\run\\secrets2\\link' }))).toThrow(/범위/);
  });
});

describe('[TP4303-05] 결과 메일의 앞 단계 결재자 = 그 사건 시점까지 유효한 승인 이력만', () => {
  const H = (id: number, act: string, who: string, step = 'da') => ({ id, act, who, step, why: '', items: [] as string[] });
  it('뒷 단계 승인이 먼저 기록돼 있어도 그 사건 앞의 승인만 센다', () => {
    const hist = [H(1, 'submit', 'tmod'), H(2, 'approve', 'tda'), H(3, 'approve', 'town', 'final')];
    expect(priorApprovers(hist, 2)).toEqual([]);
    expect(priorApprovers(hist, 3)).toEqual(['tda']);
  });
  it('실행 취소된 승인은 후보가 아니다', () => {
    const hist = [H(1, 'submit', 'tmod'), H(2, 'approve', 'tda'), H(3, 'undo', 'tda'), H(4, 'approve', 'tda2'), H(5, 'reject', 'town', 'final')];
    expect(priorApprovers(hist, 5)).toEqual(['tda2']);
  });
  it('사건 행을 찾지 못하면 아무도 아니다', () => {
    expect(priorApprovers([H(1, 'submit', 'tmod'), H(2, 'approve', 'tda')], 9)).toEqual([]);
  });
});

describe('SMTP 전송 옵션(보안 칸)', () => {
  const base = { host: 'mail.example.org', port: 587, from: 'neodb@example.org', user: null, pass: null } as const;
  it('tls = 처음부터 TLS, starttls = 반드시 STARTTLS, none = TLS 안 씀', () => {
    expect(smtpTransportOptions({ ...base, security: 'tls', port: 465 })).toMatchObject({ host: 'mail.example.org', port: 465, secure: true });
    expect(smtpTransportOptions({ ...base, security: 'starttls' })).toMatchObject({ secure: false, requireTLS: true });
    expect(smtpTransportOptions({ ...base, security: 'none', port: 25 })).toMatchObject({ secure: false, ignoreTLS: true });
  });
  it('사용자가 있으면 인증, 없으면 인증 없음', () => {
    expect(smtpTransportOptions({ ...base, security: 'starttls', user: 'neodb', pass: 'pw' }).auth).toEqual({ user: 'neodb', pass: 'pw' });
    expect(smtpTransportOptions({ ...base, security: 'starttls' }).auth).toBeUndefined();
  });
});

describe('[TP4303-R04] SMTP 시도 전체 종료 기한(D-148 ②) — 기한에 전송 취소', () => {
  const msg = { from: 'neodb@example.org', to: 'tda@example.org', subject: '제목', text: '본문' };
  it('기본 5초 · 환경 변수 MAIL_SMTP_DEADLINE_MS(1 ~ 60초 정수 ms)로 바꾼다 — 범위 밖 · 틀린 값은 기본', () => {
    expect(MAIL_SMTP_DEADLINE_MS).toBe(5000);
    expect(smtpDeadlineMs({})).toBe(5000);
    expect(smtpDeadlineMs({ MAIL_SMTP_DEADLINE_MS: ' 2500 ' })).toBe(2500);
    expect(['999', '60001', 'abc', '1.5', ''].map((v) => smtpDeadlineMs({ MAIL_SMTP_DEADLINE_MS: v }))).toEqual([5000, 5000, 5000, 5000, 5000]);
  });
  it('기한 안에 끝나면 그대로 · 전송에 취소 신호를 넘긴다', async () => {
    let got: AbortSignal | undefined;
    await sendWithin({ sendMail: async (m) => { got = m.signal; } }, msg, 1000);
    expect(got).toBeInstanceOf(AbortSignal);
    expect(got!.aborted).toBe(false);
  });
  it('기한을 넘기면 신호를 취소하고 실패로 끝낸다 — 전송이 취소에 답하지 않아도 기한에 끝난다', async () => {
    let got: AbortSignal | undefined;
    const t0 = Date.now();
    await expect(sendWithin({ sendMail: (m) => { got = m.signal; return new Promise(() => undefined); } }, msg, 80)).rejects.toThrow(/종료 기한.*\(deadline\)/);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(got!.aborted).toBe(true);
  });
  it('전송 실패는 그 오류 그대로(기한 문구 아님)', async () => {
    await expect(sendWithin({ sendMail: async () => { throw new Error('535 auth failed'); } }, msg, 1000)).rejects.toThrow('535 auth failed');
  });
  it('바깥 신호(정기 작업 중지)가 오면 바로 취소', async () => {
    const outer = new AbortController();
    let got: AbortSignal | undefined;
    const p = sendWithin({ sendMail: (m) => { got = m.signal; return new Promise(() => undefined); } }, msg, 60_000, outer.signal);
    outer.abort();
    await expect(p).rejects.toThrow(/중지/);
    expect(got!.aborted).toBe(true);
  });
});

describe('[TP4303-R06] 서버가 DATA를 받아들인(354) 뒤는 수락 미확인(D-148 ⑤ · D-151) — 다시 보내지 않는다', () => {
  const msg = { from: 'neodb@example.org', to: 'tda@example.org', subject: '제목', text: '본문' };
  /** 서버가 DATA를 받아들인 뒤(onDataAccepted) 최종 응답을 기다리는 전송 — reply로 최종 응답을 정한다 */
  const afterData = (reply: () => Promise<unknown> = () => new Promise(() => undefined)) => ({
    sendMail: async (m: MailMessage) => { m.onDataAccepted?.(); return reply(); },
  });
  it('354 뒤 기한이 지나면 수락 미확인(unconfirmed) — 기한 오류(deadline)가 아니다', async () => {
    const p = sendWithin(afterData(), msg, 80);
    await expect(p).rejects.toBeInstanceOf(MailUnconfirmedError);
    await expect(p).rejects.toThrow(/\(unconfirmed\)/);
  });
  it('354 전(연결 · 인사 · MAIL FROM · RCPT TO)에 기한이 지나면 지금처럼 기한 오류(deadline) — 다시 시도 대상', async () => {
    const p = sendWithin({ sendMail: () => new Promise(() => undefined) }, msg, 80);
    await expect(p).rejects.toThrow(/\(deadline\)/);
    await expect(p).rejects.not.toBeInstanceOf(MailUnconfirmedError);
  });
  it('354 뒤 최종 응답 없이 연결이 끊기면 수락 미확인 · SMTP 응답 코드가 있는 거절은 그 오류 그대로(다시 시도)', async () => {
    const lost = Object.assign(new Error('Connection closed unexpectedly'), { code: 'ECONNECTION' });
    await expect(sendWithin(afterData(async () => { throw lost; }), msg, 1000)).rejects.toBeInstanceOf(MailUnconfirmedError);
    const rejected = Object.assign(new Error('554 5.7.1 rejected'), { code: 'EMESSAGE', responseCode: 554 });
    const p = sendWithin(afterData(async () => { throw rejected; }), msg, 1000);
    await expect(p).rejects.toBe(rejected);
  });
  it('354 뒤 바깥 신호(작업 중지)로 취소해도 수락 미확인', async () => {
    const outer = new AbortController();
    const p = sendWithin(afterData(), msg, 60_000, outer.signal);
    await Promise.resolve();
    outer.abort();
    await expect(p).rejects.toBeInstanceOf(MailUnconfirmedError);
  });
  it('[TP4303-R11] 354 뒤면 본문 · 끝 표시를 얼마나 넘겼는지와 상관없이 수락 미확인 — 기한 · 응답 코드 없는 연결 끊김 모두(D-151 ②)', async () => {
    // 본문을 쓰기 전(354 직후) 기한 — 쓰기가 밀려 끝 표시가 아직 안 나갔어도 취소 뒤 나갈 수 있다
    const early = { sendMail: (m: MailMessage) => { m.onDataAccepted?.(); return new Promise(() => undefined); } };
    await expect(sendWithin(early, msg, 80)).rejects.toBeInstanceOf(MailUnconfirmedError);
    const lost = Object.assign(new Error('Connection closed unexpectedly'), { code: 'ECONNECTION' });
    await expect(sendWithin({ sendMail: async (m: MailMessage) => { m.onDataAccepted?.(); throw lost; } }, msg, 1000)).rejects.toBeInstanceOf(MailUnconfirmedError);
    // 354 전 연결 끊김은 그 오류 그대로(다시 시도)
    await expect(sendWithin({ sendMail: async () => { throw lost; } }, msg, 1000)).rejects.toBe(lost);
  });
  it('최종 250을 받으면 그대로 끝난다', async () => {
    await expect(sendWithin(afterData(async () => ({ response: '250 ok' })), msg, 1000)).resolves.toBeUndefined();
  });
});

/**
 * 실제 nodemailer SMTP 전송(smtpTransport) + 모의 SMTP 서버(TP4303-R10 · D-148 ⑤).
 * stallBody = 서버가 DATA를 받으면(354를 보내기 전) 보내는 쪽 소켓 쓰기를 멈춘다 — 쓰기를 붙잡아 두어 본문 · 끝 표시가 Node 소켓 쓰기 버퍼에 남는다(쓰기 밀림 · 느린 망).
 * resume()을 부르면 붙잡은 쓰기를 원래대로 내보낸다(기한 뒤 쓰기 재개 — TP4303-R11).
 * final = DATA 끝 표시를 받은 뒤 최종 응답(없으면 답하지 않음). greet = false면 인사(220)를 보내지 않는다. muteRcpt = RCPT TO에 답하지 않는다.
 */
const smtpWire = async (o: { stallBody?: boolean; final?: string; greet?: boolean; muteRcpt?: boolean } = {}) => {
  const held: Array<() => void> = [];
  const restore: Array<() => void> = [];
  type W = (...a: unknown[]) => void;
  const stall = (c: net.Socket) => {
    const sock = c as unknown as { _write: W; _writev: W };
    const w = sock._write, wv = sock._writev;
    Object.assign(c, { _write: (...a: unknown[]) => { held.push(() => w.apply(c, a)); }, _writev: (...a: unknown[]) => { held.push(() => wv.apply(c, a)); } });
    restore.push(() => Object.assign(c, { _write: w, _writev: wv }));
  };
  const clients: net.Socket[] = [];
  const connect = net.connect;
  const spy = vi.spyOn(net, 'connect').mockImplementation(((...a: unknown[]) => {
    const s = (connect as (...x: unknown[]) => net.Socket).apply(net, a);
    clients.push(s);
    return s;
  }) as typeof net.connect);
  const st = { messages: 0, stalled: 0 };
  /** 서버가 받은 명령 줄 전체(CRLF 뺀) 차례 — RCPT · DATA 경계 · 주소 확인용(F-1422 · F-1436) */
  const cmds: string[] = [];
  const socks = new Set<net.Socket>();
  const srv = net.createServer((s) => {
    socks.add(s);
    s.on('error', () => undefined);
    const say = (x: string) => { if (!s.destroyed) s.write(`${x}\r\n`); };
    let buf = '';
    let data = false;
    if (o.greet !== false) say('220 fake.neodb.test ESMTP');
    s.on('data', (d: Buffer) => {
      buf += d.toString('latin1');
      for (;;) {
        if (data) {
          const end = buf.indexOf('\r\n.\r\n');
          if (end < 0) return;
          buf = buf.slice(end + 5);
          data = false;
          st.messages++;
          if (o.final) say(o.final);
          continue;
        }
        const nl = buf.indexOf('\r\n');
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        const cmd = line.slice(0, 4).toUpperCase();
        buf = buf.slice(nl + 2);
        cmds.push(line);
        if (cmd === 'EHLO') say('250-fake.neodb.test\r\n250 8BITMIME');
        else if (cmd === 'DATA') {
          if (o.stallBody) {
            // 보내는 쪽은 354를 받아야 본문을 쓴다 — 그 전에 쓰기를 멈춘다(붙잡은 쓰기 = 콜백 전, 소켓 쓰기 버퍼에 남음)
            clients.forEach(stall);
            st.stalled = clients.length;
          }
          say('354 go ahead');
          data = true;
        } else if (cmd === 'RCPT' && o.muteRcpt) { /* 답하지 않는다 — 354 전 단계 */ }
        else if (cmd === 'QUIT') { say('221 bye'); s.end(); }
        else say('250 ok');
      }
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const port = (srv.address() as net.AddressInfo).port;
  return {
    st,
    cmds,
    clients,
    /** 붙잡은 쓰기를 원래대로 내보낸다 */
    resume: () => { restore.splice(0).forEach((f) => f()); held.splice(0).forEach((f) => f()); },
    transport: smtpTransport({ host: '127.0.0.1', port, security: 'none', from: 'neodb@example.org', user: null, pass: null }),
    close: async () => {
      spy.mockRestore();
      clients.forEach((c) => c.destroy());
      socks.forEach((s) => s.destroy());
      await new Promise<void>((r) => srv.close(() => r()));
    },
  };
};

describe('[TP4303-R10] [TP4303-R11] 수락 미확인은 서버가 DATA를 받아들인(354) 뒤 전부(D-148 ⑤ · D-151 ②) — 실제 nodemailer SMTP 전송', () => {
  const msg = { from: 'neodb@example.org', to: 'tda@example.org', subject: '제목', text: '본문' };
  it('354 뒤 쓰기가 밀려 끝 표시가 소켓 쓰기 버퍼에 남은 채 기한이 지나도 수락 미확인(unconfirmed) — 다시 보내지 않는다', async () => {
    const w = await smtpWire({ stallBody: true });
    try {
      const p = sendWithin(w.transport, msg, 800);
      await expect(p).rejects.toBeInstanceOf(MailUnconfirmedError);
      await expect(p).rejects.toThrow(/\(unconfirmed\)/);
      expect(w.st.stalled).toBe(1); // 실제로 본문 쓰기를 멈췄다
      expect(w.st.messages).toBe(0); // 이 순간 서버는 끝 표시를 받지 못했다 — 그래도 취소 뒤 나갈 수 있으므로 다시 보내지 않는다
    } finally {
      w.transport.close?.();
      await w.close();
    }
  });
  it('기한 뒤 쓰기가 재개되면 서버는 메일을 한 통 받는다 — 판정은 수락 미확인(다시 보냈다면 두 통)', async () => {
    const w = await smtpWire({ stallBody: true });
    try {
      const p = sendWithin(w.transport, msg, 800);
      await expect(p).rejects.toBeInstanceOf(MailUnconfirmedError);
      expect(w.st.messages).toBe(0);
      w.resume(); // 취소(socket.end) 뒤 붙잡은 쓰기가 나간다 — 본문 · 끝 표시가 서버에 닿는다
      await vi.waitFor(() => expect(w.st.messages).toBe(1), { timeout: 3000 });
      await new Promise((r) => setTimeout(r, 200));
      expect(w.st.messages).toBe(1);
    } finally {
      w.transport.close?.();
      await w.close();
    }
  });
  it('354 전(RCPT TO 무응답) 기한은 기한 오류(deadline) — 다시 시도 대상, 서버는 메일을 받지 않았다', async () => {
    const w = await smtpWire({ muteRcpt: true, final: '250 ok' });
    try {
      const p = sendWithin(w.transport, msg, 600);
      await expect(p).rejects.toThrow(/종료 기한.*\(deadline\)/);
      await expect(p).rejects.not.toBeInstanceOf(MailUnconfirmedError);
      expect(w.st.messages).toBe(0);
      // D-151 ②·③ 경계: 서버는 RCPT TO까지 받았고(무응답) DATA는 받지 않았다 — 354 전 단계에서 기한이 지났다(F-1422)
      // 명령 줄 전체로 본다(F-1436) — 보낸 주소 · 받는 주소가 틀린 RCPT 명령 · 앞 네 글자만 같은 명령은 통과하지 않는다
      expect(w.cmds.filter((c) => /^MAIL /i.test(c)), 'MAIL FROM 줄').toEqual([expect.stringMatching(/^MAIL FROM:<neodb@example\.org>(?: .*)?$/)]);
      expect(w.cmds.filter((c) => /^RCPT /i.test(c)), 'RCPT TO 줄').toEqual(['RCPT TO:<tda@example.org>']);
      expect(w.cmds.filter((c) => /^DATA$/i.test(c.trim())), 'DATA 받지 않음').toEqual([]);
      expect(w.cmds.map((c) => c.slice(0, 4).toUpperCase()), '받은 명령 차례').toEqual(['EHLO', 'MAIL', 'RCPT']);
    } finally {
      w.transport.close?.();
      await w.close();
    }
  });
  it('끝 표시가 소켓에서 넘어간 뒤 최종 응답 없이 기한이 지나면 수락 미확인(unconfirmed) — 다시 보내지 않는다', async () => {
    const w = await smtpWire();
    try {
      const p = sendWithin(w.transport, msg, 800);
      await expect(p).rejects.toBeInstanceOf(MailUnconfirmedError);
      await expect(p).rejects.toThrow(/\(unconfirmed\)/);
      expect(w.st.messages).toBe(1); // 서버는 끝 표시까지 받았다
    } finally {
      w.transport.close?.();
      await w.close();
    }
  });
  it('끝 표시 뒤 554 거절은 SMTP 오류 그대로(다시 시도 분기) · 인사 단계 기한 초과는 기한 오류(deadline) — 기존 분기 그대로', async () => {
    const rej = await smtpWire({ final: '554 5.7.1 rejected' });
    try {
      const p = sendWithin(rej.transport, msg, 2000);
      await expect(p).rejects.toMatchObject({ responseCode: 554 });
      await expect(p).rejects.not.toBeInstanceOf(MailUnconfirmedError);
    } finally {
      rej.transport.close?.();
      await rej.close();
    }
    const mute = await smtpWire({ greet: false });
    try {
      const p = sendWithin(mute.transport, msg, 500);
      await expect(p).rejects.toThrow(/종료 기한.*\(deadline\)/);
      await expect(p).rejects.not.toBeInstanceOf(MailUnconfirmedError);
    } finally {
      mute.transport.close?.();
      await mute.close();
    }
  });
  it('최종 250이면 보냄', async () => {
    const w = await smtpWire({ final: '250 2.0.0 queued' });
    try {
      await expect(sendWithin(w.transport, msg, 2000)).resolves.toBeUndefined();
      expect(w.st.messages).toBe(1);
    } finally {
      w.transport.close?.();
      await w.close();
    }
  });
});

describe('만료 예정 알림 일수(domain EXPIRY_NOTICE_DAYS 30 · 7 · 1)', () => {
  it('남은 날이 들어가는 가장 작은 단계 — 늦게 돌아도 한 번', () => {
    expect([31, 30, 8, 7, 2, 1, 0, -1].map(expiryNoticeDays)).toEqual([null, 30, 30, 7, 7, 1, 1, null]);
  });
});
