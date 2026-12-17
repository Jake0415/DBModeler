// 시험 전용 X.509 인증서 만들기(T-P4-306) — 의존성 없이 node:crypto + 최소 DER 인코더.
// 모의 IdP가 시작할 때 TLS용 CA · 서버 인증서와 SAML 서명 인증서를 만든다. 키는 저장소에 두지 않는다(infra/data/mock-idp — .gitignore).
// 이름(CN)에 'TEST ONLY'를 넣어 운영 인증서로 오인하지 않게 한다.
import { createHash, generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto';

const lenBytes = (n) => {
  if (n < 0x80) return Buffer.from([n]);
  const out = [];
  while (n > 0) { out.unshift(n & 0xff); n >>= 8; }
  return Buffer.from([0x80 | out.length, ...out]);
};
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), lenBytes(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const oid = (s) => {
  const n = s.split('.').map(Number);
  const out = [40 * n[0] + n[1]];
  for (const v of n.slice(2)) {
    const b = [v & 0x7f];
    let x = Math.floor(v / 128);
    while (x > 0) { b.unshift(0x80 | (x & 0x7f)); x = Math.floor(x / 128); }
    out.push(...b);
  }
  return tlv(0x06, Buffer.from(out));
};
/**
 * 음 아닌 정수(큰 끝 바이트) → DER INTEGER — 최소 길이(F-1687): 불필요한 앞 0x00을 떼고(다음 바이트 높은 비트가 0이면 채움 금지 —
 * Node 파서 ‘asn1 illegal padding’), 높은 비트가 1이면 양수 표시 0x00 하나만 붙인다. 빈 값 · 모두 0은 0.
 */
export const derInteger = (buf) => {
  let i = 0;
  while (i < buf.length - 1 && buf[i] === 0) i++;
  const v = buf.length ? buf.subarray(i) : Buffer.from([0]);
  return tlv(0x02, v[0] & 0x80 ? Buffer.concat([Buffer.from([0]), v]) : v);
};
const int = derInteger;
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
const bits = (buf, unused = 0) => tlv(0x03, Buffer.from([unused]), buf);
const octet = (buf) => tlv(0x04, buf);
const time = (d) => {
  const iso = d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
  return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(iso.slice(2))) : tlv(0x18, Buffer.from(iso));
};
const NULL = Buffer.from([0x05, 0x00]);
const SHA256_RSA = seq(oid('1.2.840.113549.1.1.11'), NULL);
const name = (cn) => seq(set(seq(oid('2.5.4.10'), utf8('NeoDB TEST ONLY'))), set(seq(oid('2.5.4.3'), utf8(cn))));
const ext = (id, critical, value) => seq(oid(id), ...(critical ? [tlv(0x01, Buffer.from([0xff]))] : []), octet(value));
const ipBytes = (ip) => Buffer.from(ip.split('.').map(Number));

/** SPKI DER 안 BIT STRING 내용(공개 키 자체)의 SHA-1 = 키 식별자(RFC 5280 §4.2.1.2 방법 1) */
function keyId(spkiDer) {
  // spki = SEQ { algId SEQ, BIT STRING } — 마지막 BIT STRING의 내용(앞 unused 바이트 제외)
  const pk = new X509Light(spkiDer).lastBitString();
  return createHash('sha1').update(pk).digest();
}
class X509Light {
  constructor(buf) { this.buf = buf; }
  /** 바깥 SEQUENCE 안 마지막 원소가 BIT STRING이라고 보고 그 내용을 돌려준다 */
  lastBitString() {
    const b = this.buf;
    let i = 1;
    const readLen = () => { let l = b[i++]; if (l & 0x80) { const n = l & 0x7f; l = 0; for (let k = 0; k < n; k++) l = l * 256 + b[i++]; } return l; };
    readLen();
    let last = null;
    while (i < b.length) { const tag = b[i++]; const l = readLen(); last = { tag, start: i, len: l }; i += l; }
    if (!last || last.tag !== 0x03) throw new Error('SPKI 모양이 아닙니다');
    return b.subarray(last.start + 1, last.start + last.len);
  }
}

/**
 * 인증서 하나 만들기. issuer가 없으면 자기 서명(CA).
 * @param {{ cn: string, ca?: boolean, dns?: string[], ips?: string[], days?: number, serial?: Buffer, issuer?: { cn: string, key: import('node:crypto').KeyObject, spki: Buffer } }} o
 */
export function makeCert(o) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const now = Date.now();
  const nb = new Date(now - 5 * 60 * 1000);
  const na = new Date(now + (o.days ?? 825) * 86400 * 1000);
  const exts = [
    ext('2.5.29.19', true, o.ca ? seq(tlv(0x01, Buffer.from([0xff]))) : seq()),
    // keyUsage — CA: keyCertSign · cRLSign, 그 밖: digitalSignature · keyEncipherment
    ext('2.5.29.15', true, o.ca ? bits(Buffer.from([0x06]), 1) : bits(Buffer.from([0xa0]), 5)),
    ext('2.5.29.14', false, octet(keyId(spki))),
    ext('2.5.29.35', false, seq(tlv(0x80, keyId(o.issuer ? o.issuer.spki : spki)))),
  ];
  if (o.dns?.length || o.ips?.length) {
    exts.push(ext('2.5.29.17', false, seq(...(o.dns ?? []).map((d) => tlv(0x82, Buffer.from(d))), ...(o.ips ?? []).map((ip) => tlv(0x87, ipBytes(ip))))));
    exts.push(ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))));
  }
  // 일련번호 — 양수 · 0 아님(RFC 5280 §4.1.2.2). 시험은 o.serial로 바이트를 줄 수 있다(F-1687 재현). 꼴은 derInteger가 최소 길이로 맞춘다
  const serial = Buffer.from(o.serial ?? randomBytes(16));
  serial[0] &= 0x7f;
  if (serial.every((b) => b === 0)) serial[serial.length - 1] = 1;
  const tbs = seq(tlv(0xa0, int(Buffer.from([2]))), int(serial), SHA256_RSA, name(o.issuer ? o.issuer.cn : o.cn), seq(time(nb), time(na)), name(o.cn), spki, tlv(0xa3, seq(...exts)));
  const sig = sign('sha256', tbs, o.issuer ? o.issuer.key : privateKey);
  const der = seq(tbs, SHA256_RSA, bits(sig));
  const certPem = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  // 만든 인증서를 Node 파서로 다시 읽어 확인한다(모양이 틀리면 여기서 멈춤)
  const x = new X509Certificate(certPem);
  return { certPem, keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }), key: privateKey, publicKey, spki, cn: o.cn, x509: x };
}
