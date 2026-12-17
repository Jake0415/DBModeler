import { describe, expect, it } from 'vitest';
// @ts-expect-error — 시험 전용 .mjs(형식 선언 없음)
import { derInteger, makeCert } from '../../infra/dev/mock-idp/x509.mjs';

/**
 * T-P6-103 F-1687 — 모의 IdP 인증서의 DER INTEGER 꼴(최소 길이 · 부호). 무작위 일련번호 첫 바이트가 0x00이고 다음 바이트 높은 비트가 0이면
 * 앞 0x00이 불필요한 채움(asn1 illegal padding)이 되어 가끔 실패하던 문제(G4 불안정 1/256). 무작위 대신 그 바이트를 넣어 매번 재현한다.
 */
const hex = (b: Buffer) => b.toString('hex');

describe('[F-1687] mock-idp x509 DER INTEGER', () => {
  it('[F-1687] 최소 길이 — 불필요한 앞 0x00을 떼고, 높은 비트가 1이면 0x00 하나만 붙인다', () => {
    expect(hex(derInteger(Buffer.from([0x00, 0x12])))).toBe('020112');
    expect(hex(derInteger(Buffer.from([0x00, 0x00, 0x7f])))).toBe('02017f');
    expect(hex(derInteger(Buffer.from([0x00, 0x80])))).toBe('02020080');
    expect(hex(derInteger(Buffer.from([0x80])))).toBe('02020080');
    expect(hex(derInteger(Buffer.from([0x00, 0x00])))).toBe('020100');
    expect(hex(derInteger(Buffer.from([0x02])))).toBe('020102');
  });

  it('[F-1687] 일련번호 첫 바이트 0x00 · 둘째 높은 비트 0 — 인증서를 Node 파서가 읽는다(전에는 illegal padding)', () => {
    const serial = Buffer.alloc(16, 0x11);
    serial[0] = 0x00;
    serial[1] = 0x05;
    const c = makeCert({ cn: 'F-1687 TEST', ca: true, days: 1, serial });
    expect(c.x509.serialNumber.toLowerCase()).toBe(hex(serial.subarray(1)));
  });

  it('[F-1687] 일련번호가 모두 0이어도 양수 · 0 아님(RFC 5280 §4.1.2.2)', () => {
    const c = makeCert({ cn: 'F-1687 ZERO', ca: true, days: 1, serial: Buffer.alloc(16, 0) });
    expect(/^0*$/.test(c.x509.serialNumber)).toBe(false);
  });
});
