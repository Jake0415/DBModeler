// nodemailer(301이 잠금 파일에 넣음 — 타입 묶음 없음) — 이 worker가 쓰는 모양만 적는다(notify/mail.ts).
declare module 'nodemailer' {
  /**
   * signal = 전송 취소(nodemailer 10.x SMTP 전송은 취소하면 연결을 닫는다).
   * 알 수 없는 키는 mail.data에 그대로 남는다 — onDataAccepted(서버가 DATA를 받아들인 순간 알림)는 이 worker의 stream 플러그인이 읽는다(notify/mail-send.ts smtpTransport)
   */
  export interface SendMailOptions { from: string; to: string; subject: string; text: string; headers?: Record<string, string>; signal?: AbortSignal; onDataAccepted?: () => void }
  export interface SentMessageInfo { messageId?: string; message?: unknown; [k: string]: unknown }
  /** 플러그인이 보는 메일 — message.processFunc = 메시지 스트림의 마지막 단계(SMTP 연결은 DATA 수락 뒤 그 출력을 DATA 스트림에 pipe 한다) */
  export interface PluginMail {
    data: SendMailOptions;
    message: { processFunc(f: (input: import('node:stream').Readable) => import('node:stream').Readable): void };
  }
  export interface Transporter {
    sendMail(m: SendMailOptions): Promise<SentMessageInfo>;
    use(step: 'compile' | 'stream', plugin: (mail: PluginMail, done: (err?: Error | null) => void) => void): void;
    close(): void;
  }
  export function createTransport(options: Record<string, unknown>): Transporter;
  const nodemailer: { createTransport: typeof createTransport };
  export default nodemailer;
}
