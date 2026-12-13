// nodemailer(301이 잠금 파일에 넣음 — 타입 묶음 없음) — 이 worker가 쓰는 모양만 적는다(notify/mail.ts).
declare module 'nodemailer' {
  /** signal = 전송 취소(nodemailer 10.x SMTP 전송은 취소하면 연결을 닫는다) */
  export interface SendMailOptions { from: string; to: string; subject: string; text: string; headers?: Record<string, string>; signal?: AbortSignal }
  export interface SentMessageInfo { messageId?: string; message?: unknown; [k: string]: unknown }
  export interface Transporter { sendMail(m: SendMailOptions): Promise<SentMessageInfo>; close(): void }
  export function createTransport(options: Record<string, unknown>): Transporter;
  const nodemailer: { createTransport: typeof createTransport };
  export default nodemailer;
}
