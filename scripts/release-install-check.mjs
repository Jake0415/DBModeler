#!/usr/bin/env node
// 망 분리 설치 확인(T-P1-15a — 인프라 03 §14 I-08 인수 기준 흉내, 실제 검증 서버 설치는 사람 몫).
//   node scripts/release-install-check.mjs [--bundle dist/release/neodb-<판>.tar] [--record <기록 파일.md>] [--keep]
// 방법: Docker 안의 Docker(docker:dind)를 --network none으로 띄운다 — 그 안의 Docker 엔진은 이미지 캐시가 비어 있고
//   바깥망(DNS · 레지스트리)이 전혀 없다. 그 안에서 busybox sh로 neodb.sh install을 돌려 ① 변조 묶음 거부(아무것도 안 바뀜) ·
//   ② 정상 묶음 설치 · 모든 서비스 /readyz를 확인한다. 끝나면 확인용 컨테이너와 그 볼륨(안쪽 이미지 · 컨테이너 · 볼륨 전부)을 지운다.
//   바깥 Docker의 이미지 · 다른 compose 프로젝트 · 개발 DB(neodb-dev-postgres)는 건드리지 않는다.
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { realExec, realSleep } from './prod-run-lib.mjs';
import { BUNDLE_IMAGES } from './release-bundle-lib.mjs';
import { SECRET_UIDS, composeSecrets, installExpect, parseSnap, sameSnap, secretOwners, snapScript } from './release-install-check-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const DIND_IMAGE = 'docker:29-dind';
const args = parseArgs(process.argv.slice(2), { bundle: { type: 'string', default: null }, record: { type: 'string', default: null }, keep: { type: 'boolean', default: false } });
const checks = [];
const notes = [];
const check = (section, name, ok, detail = '') => { checks.push({ section, name, ok: Boolean(ok), detail: String(detail).trim() }); console.log(`${ok ? '통과' : '실패'} — [${section}] ${name}${detail ? ` · ${String(detail).trim().split('\n')[0].slice(0, 160)}` : ''}`); };
const host = (a, o = {}) => realExec('docker', a, { cwd: root, ...o });
const name = `neodb-t15a-airgap-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
/** dind 컨테이너 안에서 sh -c */
const inside = (script, timeout = 120_000) => host(['exec', name, 'sh', '-c', script], { timeout });
const first = (s) => String(s ?? '').trim().split(/\r?\n/)[0] ?? '';

let bundle = args.bundle ? resolve(args.bundle) : null;
if (!bundle) {
  const dir = join(root, 'dist', 'release');
  const tars = existsSync(dir) ? readdirSync(dir).filter((f) => /^neodb-.*\.tar$/.test(f)).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs) : [];
  bundle = tars[0] ?? null;
}
if (!bundle || !existsSync(bundle)) { console.error('release-install-check: 묶음이 없습니다 — npm run release:bundle 먼저'); process.exit(1); }
const tarName = basename(bundle);
const top = tarName.replace(/\.tar$/, '');
const devBefore = first(host(['inspect', '-f', '{{.State.Status}} {{.Id}}', 'neodb-dev-postgres']).stdout) || '없음';
const started = new Date();
let installOut = '';
try {
  // ⓪ 격리 환경
  const run = host(['run', '-d', '--privileged', '--network', 'none', '--name', name, '-e', 'DOCKER_TLS_CERTDIR=', '-v', `${dirname(bundle)}:/in:ro`, DIND_IMAGE]);
  check('격리', `${DIND_IMAGE}를 --network none으로 띄움(${name})`, run.code === 0, run.code === 0 ? '' : run.stderr);
  if (run.code !== 0) throw new Error('dind를 띄우지 못했습니다');
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { up = inside('docker info >/dev/null 2>&1').code === 0; if (!up) realSleep(1000); }
  check('격리', '안쪽 Docker 엔진 기동', up);
  const ver = inside("docker version --format '{{.Server.Version}}'; docker compose version --short");
  notes.push(`안쪽 Docker ${ver.stdout.trim().split('\n').join(' · Compose ')}`);
  const net = host(['inspect', '-f', '{{.HostConfig.NetworkMode}}', name]);
  check('격리', '확인용 컨테이너 네트워크 = none', first(net.stdout) === 'none', first(net.stdout));
  const route = inside('ip route; ip -o link | awk -F": " \'{print $2}\'');
  check('격리', '기본 경로(default route) 없음 — 바깥으로 나가는 길이 없다', !/^default/m.test(route.stdout), route.stdout.replace(/\n/g, ' ; '));
  const imgs0 = inside('docker images -q | wc -l');
  check('격리', '안쪽 이미지 캐시가 비어 있음', imgs0.stdout.trim() === '0', `이미지 ${imgs0.stdout.trim()}개`);
  const pull = inside('docker pull hello-world 2>&1', 60_000);
  check('격리', '레지스트리에서 받기 실패(docker pull hello-world)', pull.code !== 0, pull.stdout.trim().split(/\r?\n/).at(-1));
  const dns = inside('nslookup registry-1.docker.io 2>&1 || true', 30_000);
  check('격리', 'DNS 풀이 실패', !/Address(?: \d+)?:\s*\d+\.\d+\.\d+\.\d+\s*$/m.test(dns.stdout.split('Name:')[1] ?? ''), first(dns.stdout.split('\n').filter((l) => /can't|timed|fail|refused|unreach/i.test(l))[0] ?? dns.stdout));
  const shell = inside('readlink -f /bin/sh; sh -c "echo \\$0" 2>&1 | head -1');
  notes.push(`neodb.sh 실행 셸: dind 안 /bin/sh → ${first(shell.stdout)} (busybox ash, bash 없음)`);

  // 묶음은 root 소유 위치(/root/in)로 복사해 쓴다 — 바인드 마운트(/in)의 소유 · 권한은 호스트를 따라가 신뢰 경계(묶음 원본)에 맞지 않을 수 있다
  const bin = `/root/in/${tarName}`;
  // 준비 — 설치 스크립트 꺼내기 · 운영자 TLS 원본(비밀 폴더 밖 /etc/pki/neodb — 기관 보관 위치 흉내) · 기관망 IP 흉내(lo에 10.77.0.1)
  const prep = inside(`set -e; mkdir -p /root/w /root/in /etc/pki/neodb /opt/neodb; cp /in/${tarName} ${bin}; chmod 0644 ${bin}; tar -xf ${bin} -C /root/w ${top}/install/neodb.sh; ` +
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1,IP:10.77.0.1 ' +
    '-keyout /etc/pki/neodb/key.pem -out /etc/pki/neodb/cert.pem 2>/dev/null; chmod 0644 /etc/pki/neodb/cert.pem; chmod 0600 /etc/pki/neodb/key.pem; ' +
    'ip addr add 10.77.0.1/32 dev lo; ls /etc/pki/neodb | wc -l');
  check('준비', '묶음에서 neodb.sh 꺼내기 · 운영자 TLS 원본(자체 서명 P-256 · 2일, /etc/pki/neodb) · lo에 기관망 IP 10.77.0.1', prep.code === 0 && prep.stdout.trim() === '2', prep.stderr || prep.stdout.replace(/\n/g, ' '));
  const sh = `/root/w/${top}/install/neodb.sh`;
  const tlsArgs = '--tls-cert /etc/pki/neodb/cert.pem --tls-key /etc/pki/neodb/key.pem';
  // 기대값(TP6703-04) — 이 묶음의 compose.prod.yml(서비스 · 이미지 · deploy.replicas · 일회성) + 묶음 이미지 목록(BUNDLE_IMAGES). 숫자를 고정하지 않는다
  const composeText = inside(`tar -xOf ${bin} ${top}/install/compose.prod.yml`).stdout;
  let expect = null;
  try { expect = installExpect(composeText, BUNDLE_IMAGES); } catch (e) { expect = null; notes.push(`기대값 만들기 실패: ${e.message}`); }
  check('준비', `기대값 — 묶음 compose · 이미지 목록에서 읽음(이미지 ${expect?.images.length ?? '?'}개 · 컨테이너 ${expect?.containers ?? '?'}개 · 비밀 파일 ${Object.keys(SECRET_UIDS).length}개)`,
    expect !== null && composeSecrets(composeText).length > 0 && composeSecrets(composeText).every((n) => n in SECRET_UIDS),
    expect ? `서비스 ${expect.services.map((s) => `${s.name} ${s.count}${s.oneshot ? '(일회성)' : ''}`).join(' · ')} · compose 비밀 ${composeSecrets(composeText).length}개` : '묶음 compose를 읽지 못함');
  const want = expect ?? { images: [], containers: -1, services: [] };
  // 바뀌지 않았는지 비교 — 엔진(이미지 · 컨테이너 · 볼륨 · 네트워크) + 설치 홈 · TLS 원본의 파일별 경로 · 소유 · 권한 · 크기 · 시각 · 내용 해시.
  // 비밀 값은 출력하지 않는다(해시를 다시 해시한 요약값 · 수만 기록). 폴더는 잠금을 잡았다 놓아 시각이 바뀌므로 시각을 빼고 본다
  // 수집 명령 종료 코드 · 결과 완전성(일반 파일 수 = 내용 해시 수 · TLS 원본 이름)까지 본다 — 실패 · 불완전 결과는 ‘같음’이 아니다(TP115A-08)
  const snap = () => parseSnap(inside(snapScript('/opt/neodb', '/etc/pki/neodb')));
  const same = sameSnap;

  // ① 변조 묶음 거부 — 해시 한 줄 · 파일 한 바이트 · 심볼릭 링크 · 하드 링크(busybox tar가 만든 묶음)
  const mk = inside(`set -e; cd /root/w; rm -rf t; mkdir t; tar -xf ${bin} -C t; cp -R t t2; cp -R t t3; cp -R t t4; ` +
    // A: SHA256SUMS의 compose.prod.yml 해시 첫 글자를 바꾼다
    `awk '/install\\/compose\\.prod\\.yml$/ { c=substr($1,1,1); r=(c=="0")?"1":"0"; $0=r substr($0,2) } { print }' t/${top}/SHA256SUMS > s && mv s t/${top}/SHA256SUMS; ` +
    `tar -cf hash-tampered.tar -C t ${top}; ` +
    // B: 파일 내용을 한 바이트 바꾼다(해시 목록은 그대로)
    `printf '#' >> t2/${top}/install/compose.prod.yml; tar -cf file-tampered.tar -C t2 ${top}; ` +
    // C: 목록 안 파일을 가리키는 심볼릭 링크 하나를 더한다 · D: 하드 링크 하나를 더한다
    `ln -s INSTALL.md t3/${top}/docs/link.md; tar -cf symlink.tar -C t3 ${top}; ln t4/${top}/docs/INSTALL.md t4/${top}/docs/hard.md; tar -cf hardlink.tar -C t4 ${top}; ` +
    'rm -rf t t2 t3 t4; ls -l *.tar | wc -l');
  check('변조', '변조 묶음 네 개 만듦(A: 해시 한 줄 · B: 파일 한 바이트 · C: 심볼릭 링크 · D: 하드 링크)', mk.code === 0 && mk.stdout.trim() === '4', mk.stderr || mk.stdout);
  for (const [label, f] of [['A 해시 한 줄을 바꾼 묶음', 'hash-tampered.tar'], ['B 파일 한 바이트를 바꾼 묶음', 'file-tampered.tar'],
    ['C 심볼릭 링크가 든 묶음', 'symlink.tar'], ['D 하드 링크가 든 묶음', 'hardlink.tar']]) {
    const before = snap();
    const r = inside(`NEODB_HOME=/opt/neodb sh ${sh} install ${tlsArgs} /root/w/${f}`, 300_000);
    const after = snap();
    check('변조', `${label} → 설치 거부 종료 코드 3`, r.code === 3, `종료 ${r.code} · ${first(r.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n'))}`);
    check('변조', `${label} → 엔진 · 설치 홈 · TLS 원본 그대로(파일별 소유 · 권한 · 크기 · 시각 · 내용 해시)`, same(before, after), `전 ${before.text} · 뒤 ${after.text}`);
  }
  const leftovers = inside('ls -d /tmp/neodb-install.* 2>/dev/null | wc -l');
  check('변조', '거부 뒤 임시 풀이 폴더가 남지 않음', leftovers.stdout.trim() === '0', `${leftovers.stdout.trim()}개`);

  // ①-2 수정 2 — TLS 원본이 설치가 쓰는 곳(예전 고정 임시 경로 · 비밀 폴더 · 설치 홈) 안 → 시작 전 거부 · 원본 그대로(TP115A-07),
  //      임시 공간이 묶음 크기 × 2 + 64MiB보다 작은 TMPDIR(실제 tmpfs) → 시작 전 거부(TP115A-09). 별도 설치 홈(/opt/neodb-x)에서 — 끝나면 지운다
  for (const [label, dir, cert, key] of [
    ['예전 고정 임시 경로(비밀 폴더/neodb-tls-*.new)', '/opt/neodb-x/secrets', 'neodb-tls-cert.new', 'neodb-tls-key.new'],
    ['비밀 폴더 안', '/opt/neodb-x/secrets', 'cert.pem', 'key.pem'], ['설치 홈 안', '/opt/neodb-x/tls', 'cert.pem', 'key.pem']]) {
    const st = `stat -c '%u:%g %a %s %Y' ${dir}/${cert} ${dir}/${key}; sha256sum ${dir}/${cert} ${dir}/${key} | cut -c1-64`;
    const prepX = inside(`set -e; rm -rf /opt/neodb-x; mkdir -p ${dir}; cp /etc/pki/neodb/cert.pem ${dir}/${cert}; cp /etc/pki/neodb/key.pem ${dir}/${key}; chmod 0644 ${dir}/${cert}; chmod 0600 ${dir}/${key}; ${st}`);
    const r = inside(`NEODB_HOME=/opt/neodb-x sh ${sh} install --tls-cert ${dir}/${cert} --tls-key ${dir}/${key} ${bin}`, 300_000);
    const after = inside(st);
    const imgs = inside('docker images -q | wc -l');
    check('수정 2', `TLS 원본이 ${label} → 시작 전 종료 1 · 불러온 이미지 없음`, r.code === 1 && /설치 홈 · 비밀 폴더 밖/.test(r.stderr) && imgs.stdout.trim() === '0', `종료 ${r.code} · 이미지 ${imgs.stdout.trim()}개 · ${first(r.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n')).slice(0, 80)}`);
    check('수정 2', `TLS 원본이 ${label} → 원본 내용 · 소유 · 권한 · 크기 · 시각 그대로`, prepX.code === 0 && after.code === 0 && prepX.stdout.trim() !== '' && prepX.stdout.trim() === after.stdout.trim(), after.stdout.trim().split('\n').slice(0, 2).join(' · '));
  }
  inside('rm -rf /opt/neodb-x');
  const small = inside(`set -e; mkdir -p /root/small; mount -t tmpfs -o size=200m tmpfs /root/small; NEODB_HOME=/opt/neodb-x TMPDIR=/root/small sh ${sh} install ${tlsArgs} ${bin}; `, 300_000);
  const smallLeft = inside('ls -A /root/small | wc -l; test -e /opt/neodb-x && echo home || echo nohome; umount /root/small; rm -rf /root/small /opt/neodb-x');
  check('수정 2', 'TMPDIR 여유가 묶음 크기 × 2 + 64MiB보다 작음(tmpfs 200MB) → 시작 전 종료 1 · 임시 파일 · 설치 홈 없음', small.code === 1 && /임시 공간이 모자랍니다/.test(small.stderr) && smallLeft.stdout.trim().split('\n').join(' ') === '0 nohome',
    `종료 ${small.code} · ${first(small.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n')).slice(0, 120)} · 남은 것 ${smallLeft.stdout.trim().split('\n').join(' ')}`);

  // ①-3 수정 3 — 경로 규칙(TP115A-07 — 허용하는 꼴을 좁힘). TLS 원본을 사본과 같은 이름(neodb-tls-*)으로 /root/tlsx/tls에 두어 바꿔치기가 일어나면 바로 드러나게 한다
  const tx = '/root/tlsx/tls';
  const txStat = `stat -c '%u:%g %a %s %Y' ${tx}/neodb-tls-cert ${tx}/neodb-tls-key; sha256sum ${tx}/neodb-tls-cert ${tx}/neodb-tls-key | cut -c1-64; ls -A ${tx} | tr '\n' ' '`;
  const prepT = inside(`set -e; rm -rf /root/tlsx /root/rel /opt/neodb-x; mkdir -p ${tx} /root/rel; cp /etc/pki/neodb/cert.pem ${tx}/neodb-tls-cert; cp /etc/pki/neodb/key.pem ${tx}/neodb-tls-key; chmod 0644 ${tx}/neodb-tls-cert; chmod 0600 ${tx}/neodb-tls-key; ln -s ${tx} /root/tlsx/link-secrets; ${txStat}`);
  const txBefore = prepT.stdout.trim();
  check('수정 3', '준비 — TLS 원본(사본과 같은 이름 neodb-tls-*, /root/tlsx/tls) · 그 폴더로 가는 링크(/root/tlsx/link-secrets)', prepT.code === 0 && txBefore !== '', prepT.stderr);
  const txArgs = `--tls-cert ${tx}/neodb-tls-cert --tls-key ${tx}/neodb-tls-key`;
  for (const [label, cmd, re] of [
    ['설치 홈에 ..(/opt/neodb-x/a/../b)', `NEODB_HOME=/opt/neodb-x/a/../b sh ${sh} install ${txArgs} ${bin}`, /경로 규칙/],
    ['비밀 폴더가 없는 중간 폴더 + ..로 TLS 원본 폴더를 가리킴(/root/tlsx/new/../tls — 재리뷰 2 재현)', `NEODB_HOME=/opt/neodb-x NEODB_SECRETS_DIR=/root/tlsx/new/../tls sh ${sh} install ${txArgs} ${bin}`, /경로 규칙/],
    ['설치 홈 · TLS 원본이 상대 경로', `cd /root/rel && NEODB_HOME=opt-neodb sh ${sh} install --tls-cert ../tlsx/tls/neodb-tls-cert --tls-key ../tlsx/tls/neodb-tls-key ${bin}`, /경로 규칙/],
    ['비밀 폴더가 TLS 원본 폴더로 가는 링크(/root/tlsx/link-secrets)', `NEODB_HOME=/opt/neodb-x NEODB_SECRETS_DIR=/root/tlsx/link-secrets sh ${sh} install ${txArgs} ${bin}`, /설치 홈 · 비밀 폴더 밖/],
  ]) {
    const r = inside(cmd, 300_000);
    const after = inside(txStat).stdout.trim();
    const left = inside('ls -d /opt/neodb-x /root/tlsx/new /root/rel/opt-neodb 2>/dev/null | wc -l; docker images -q | wc -l').stdout.trim().split('\n').map((x) => x.trim());
    check('수정 3', `${label} → 종료 1 · TLS 원본 내용 · 소유 · 권한 · 시각 그대로 · 만든 폴더 · 불러온 이미지 없음`, r.code === 1 && re.test(r.stderr) && after === txBefore && left[0] === '0' && left[1] === '0',
      `종료 ${r.code} · 남은 폴더 ${left[0]} · 이미지 ${left[1]}개 · ${first(r.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n')).slice(0, 140)}`);
    inside('rm -rf /opt/neodb-x');
  }

  // ①-3b 수정 4 — 신뢰 경계(TP115A-07 — 위협 모델: root가 아닌 사용자가 바꿀 수 있는 경로는 거부). 실제 chown · chmod · sticky /tmp · 링크로 만든다.
  //      각각 종료 1 · 신뢰 경계 문구 · 그 폴더들 · TLS 원본 · 엔진 이미지 그대로(파일별 경로 · 소유 · 권한 · 크기 · 시각). 비root 실행은 nobody(su)로
  const tb = '/srv/t15a';
  const tbSnap = `find ${tb} /tmp/t15a-u /tmp/t15a-r /etc/pki/neodb -exec stat -c '%n %u:%g %a %s %Y' {} + | sort | md5sum | cut -c1-32; docker images -q | wc -l`;
  const prepTb = inside(`set -e; rm -rf ${tb} /tmp/t15a-u /tmp/t15a-r; mkdir -p ${tb}/user ${tb}/gw ${tb}/tlsn ${tb}/ok /tmp/t15a-u /tmp/t15a-r; ` +
    `chown 1000:1000 ${tb}/user /tmp/t15a-u; chmod 0775 ${tb}/gw; cp /etc/pki/neodb/cert.pem /etc/pki/neodb/key.pem ${tb}/tlsn/; chown 1000:1000 ${tb}/tlsn/cert.pem; chmod 0664 ${tb}/tlsn/key.pem; ` +
    `ln -s ${tb}/user ${tb}/link-user; cp ${sh} ${tb}/neodb.sh; chmod 0755 ${tb}/neodb.sh; command -v su >/dev/null; stat -c '%a %u' /tmp`);
  check('수정 4', `준비 — 비root 소유 폴더(${tb}/user · /tmp/t15a-u — UID 1000) · 그룹 쓰기 폴더(${tb}/gw) · 비root · 그룹 쓰기 TLS 원본(${tb}/tlsn) · 비root 폴더로 가는 링크 · sticky /tmp`,
    prepTb.code === 0 && prepTb.stdout.trim() === '1777 0', prepTb.stderr || prepTb.stdout);
  for (const [label, cmd, re] of [
    ['설치 홈의 조상이 비root 소유(/srv/t15a/user/neodb)', `NEODB_HOME=${tb}/user/neodb sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*root 소유가 아닙니다/],
    ['설치 홈의 조상이 그룹 쓰기 가능(/srv/t15a/gw/neodb)', `NEODB_HOME=${tb}/gw/neodb sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*그룹 · 기타가 쓸 수 있습니다/],
    ['TLS 인증서 원본이 비root 소유', `NEODB_HOME=${tb}/ok/neodb sh ${sh} install --tls-cert ${tb}/tlsn/cert.pem --tls-key /etc/pki/neodb/key.pem ${bin}`, /신뢰 경계.*--tls-cert/],
    ['TLS 키 원본이 그룹 쓰기 가능', `NEODB_HOME=${tb}/ok/neodb sh ${sh} install --tls-cert /etc/pki/neodb/cert.pem --tls-key ${tb}/tlsn/key.pem ${bin}`, /신뢰 경계.*--tls-key/],
    ['sticky /tmp 아래 비root 소유 항목이 설치 홈(/tmp/t15a-u)', `NEODB_HOME=/tmp/t15a-u sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*root 소유가 아닙니다/],
    ['sticky /tmp 자신이 설치 홈', `NEODB_HOME=/tmp sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*sticky/],
    ['설치 홈이 비root 소유 폴더를 가리키는 링크', `NEODB_HOME=${tb}/link-user sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*root 소유가 아닙니다/],
    ['비밀 폴더가 비root 소유 폴더를 가리키는 링크', `NEODB_HOME=${tb}/ok/neodb NEODB_SECRETS_DIR=${tb}/link-user sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*NEODB_SECRETS_DIR/],
    ['root가 아닌 사용자(nobody)가 실행', `su -s /bin/sh -c 'NEODB_HOME=${tb}/ok/neodb sh ${tb}/neodb.sh install ${tlsArgs} ${bin}' nobody`, /root로 실행/],
  ]) {
    const before = inside(tbSnap).stdout.trim();
    const r = inside(cmd, 300_000);
    const after = inside(tbSnap).stdout.trim();
    const errLine = first(r.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n'));
    check('수정 4', `${label} → 시작 전 종료 1 · 그 폴더들 · TLS 원본 · 엔진 그대로(이미지 0)`, r.code === 1 && re.test(errLine) && before !== '' && before === after && /\n0$/.test(after),
      `종료 ${r.code} · ${errLine.slice(0, 150)}`);
  }
  // 정상 root 소유 경로는 통과 — sticky /tmp 아래 root 소유 항목(/tmp/t15a-r/neodb)에 변조 묶음: 신뢰 경계를 지나 묶음 검증에서 종료 3(설치 홈을 만들기 전)
  const okTrust = inside(`NEODB_HOME=/tmp/t15a-r/neodb sh ${sh} install ${tlsArgs} /root/w/hash-tampered.tar`, 300_000);
  check('수정 4', 'sticky /tmp 아래 root 소유 항목(/tmp/t15a-r/neodb) → 신뢰 경계 통과(다음 단계 묶음 검증에서 변조로 종료 3)', okTrust.code === 3 && !/신뢰 경계/.test(okTrust.stderr),
    `종료 ${okTrust.code} · ${first(okTrust.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n')).slice(0, 120)}`);
  inside(`rm -rf ${tb} /tmp/t15a-u /tmp/t15a-r`);

  // ①-3c 수정 5 — 경로 인벤토리 전부에 같은 신뢰 경계(TP115A-07 잔여 · 11 · 12) · 같은 파일 시스템 게시(04) · fd 고정(09). 실제 chown · chmod · tmpfs 마운트 · FIFO · 줄바꿈 이름.
  //      각각 종료 1 · 그 폴더들 · TLS 원본 · 엔진 그대로(이미지 0). 쓰는 쪽 없는 FIFO는 막히지 않고 끝나야 한다(timeout 60 안)
  const t5 = '/srv/t15c';
  const t5Snap = `find ${t5} /etc/pki/neodb -exec stat -c '%n %u:%g %a %s %Y' {} + | sort | md5sum | cut -c1-32; docker images -q | wc -l`;
  const prep5 = inside(`set -e; rm -rf ${t5}; mkdir -p ${t5}/tmpu ${t5}/tmpw ${t5}/keys ${t5}/he/releases ${t5}/hv ${t5}/hd/releases ${t5}/hn/real; ` +
    `chown 1000:1000 ${t5}/tmpu ${t5}/he/releases; chmod 0777 ${t5}/tmpw; ` +
    `openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out ${t5}/keys/priv.pem 2>/dev/null; openssl pkey -in ${t5}/keys/priv.pem -pubout -out ${t5}/keys/pub.pem 2>/dev/null; chown 1000:1000 ${t5}/keys/pub.pem; ` +
    `echo NEODB_X=1 > ${t5}/hv/neodb.env; chown 1000:1000 ${t5}/hv/neodb.env; mount -t tmpfs -o size=8m,mode=0755 tmpfs ${t5}/hd/releases; ` +
    `mkfifo ${t5}/fifo.tar; cp ${bin} ${t5}/b.tar; chown 1000:1000 ${t5}/b.tar; ` +
    `d=$(printf '${t5}/hn/real\\nx'); d=\${d%x}; mkdir "$d"; chown 1000:1000 "$d"; ln -s "$d" ${t5}/hn/lnk; ` +
    `stat -c '%d' ${t5}/hd ${t5}/hd/releases | sort -u | wc -l`);
  check('수정 5', `준비 — 비root · 기타 쓰기 TMPDIR · 비root 공개 키 · 비root 빈 releases · 비root neodb.env · 다른 장치 releases(tmpfs) · 쓰는 쪽 없는 FIFO 묶음 · 비root 묶음 · 줄바꿈 링크 대상(${t5})`,
    prep5.code === 0 && prep5.stdout.trim() === '2', prep5.stderr || prep5.stdout);
  for (const [label, cmd, re] of [
    ['TMPDIR이 비root 소유', `TMPDIR=${t5}/tmpu NEODB_HOME=${t5}/h1 sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*TMPDIR/],
    ['TMPDIR이 sticky 아닌 기타 쓰기 가능(0777)', `TMPDIR=${t5}/tmpw NEODB_HOME=${t5}/h1 sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*TMPDIR/],
    ['--pubkey가 비root 소유', `NEODB_HOME=${t5}/h1 sh ${sh} install --pubkey ${t5}/keys/pub.pem ${tlsArgs} ${bin}`, /신뢰 경계.*--pubkey/],
    ['이미 있는 빈 releases가 비root 소유', `NEODB_HOME=${t5}/he sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*releases/],
    ['이미 있는 neodb.env가 비root 소유', `NEODB_HOME=${t5}/hv sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*neodb\.env/],
    ['releases가 설치 홈과 다른 장치(tmpfs 마운트)', `NEODB_HOME=${t5}/hd sh ${sh} install ${tlsArgs} ${bin}`, /다른 파일 시스템/],
    ['묶음 원본이 비root 소유', `NEODB_HOME=${t5}/h1 sh ${sh} install ${tlsArgs} ${t5}/b.tar`, /신뢰 경계.*묶음/],
    ['설치 홈 링크 대상 끝에 줄바꿈(비root 폴더)', `NEODB_HOME=${t5}/hn/lnk sh ${sh} install ${tlsArgs} ${bin}`, /신뢰 경계.*줄바꿈/],
    ['묶음 원본이 쓰는 쪽 없는 FIFO', `timeout 60 sh ${sh} install ${tlsArgs} ${t5}/fifo.tar`, /일반 파일이 아닙니다/],
  ]) {
    const before = inside(t5Snap).stdout.trim();
    const t1 = Date.now();
    const r = inside(`NEODB_HOME=${t5}/h0 ${cmd}`, 300_000);
    const secs = Math.round((Date.now() - t1) / 1000);
    const after = inside(t5Snap).stdout.trim();
    const errLine = first(r.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join('\n'));
    check('수정 5', `${label} → 종료 1 · 그 폴더들 · TLS 원본 · 엔진 그대로(이미지 0)`, r.code === 1 && re.test(errLine) && before !== '' && before === after && /\n0$/.test(after),
      `종료 ${r.code} · ${secs}초 · ${errLine.slice(0, 150)}`);
  }
  inside(`umount ${t5}/hd/releases; rm -rf ${t5}`);

  // ①-4 수정 3 — 서비스별 기대 개수(TP115A-10): 실제 엔진에서 기동 직후 컨테이너를 지우거나(빠짐) 멈춤 → 종료 1.
  //      docker 감싸개(/root/psbin/docker)가 첫 compose ps 때 한 번만 진짜 docker로 그 컨테이너를 지우거나 멈춘다(neodb.sh는 그대로). 별도 홈 · 프로젝트(neodb-r) — 끝나면 지운다
  const realDocker = first(inside('command -v docker').stdout);
  const wrap = `#!/bin/sh
case " $* " in *" compose "*" ps "*) if [ ! -e /root/psbin/done ]; then : > /root/psbin/done; for c in $PS_ACT_TARGETS; do ${realDocker} $PS_ACT "$c" >/dev/null 2>&1; done; fi ;; esac
exec ${realDocker} "$@"
`;
  const mkWrap = inside(`set -e; mkdir -p /root/psbin; printf '%s' '${wrap}' > /root/psbin/docker; chmod +x /root/psbin/docker; test -x /root/psbin/docker`);
  check('수정 3', `준비 — docker 감싸개(첫 compose ps 때 한 번 진짜 docker ${realDocker}로 컨테이너를 지우거나 멈춤)`, mkWrap.code === 0 && realDocker !== '', mkWrap.stderr);
  const cleanR = () => inside('ids=$(docker ps -aq --filter label=com.docker.compose.project=neodb-r); [ -z "$ids" ] || docker rm -fv $ids >/dev/null; ' +
    'vs=$(docker volume ls -q --filter label=com.docker.compose.project=neodb-r); [ -z "$vs" ] || docker volume rm $vs >/dev/null; ' +
    'ns=$(docker network ls -q --filter label=com.docker.compose.project=neodb-r); [ -z "$ns" ] || docker network rm $ns >/dev/null; rm -rf /opt/neodb-r /root/psbin/done; ' +
    'echo $(docker ps -aq --filter label=com.docker.compose.project=neodb-r | wc -l) $(docker volume ls -q --filter label=com.docker.compose.project=neodb-r | wc -l) $(docker network ls -q --filter label=com.docker.compose.project=neodb-r | wc -l)', 120_000);
  for (const [label, act, targets, timeout, re] of [
    ['기동 직후 api 복제본 하나(neodb-r-api-2) · web(neodb-r-web)이 없어짐(빠짐)', 'rm -f', 'neodb-r-api-2 neodb-r-web', 600, /컨테이너 수가 compose 설정.*api 1\/2.*web 0\/1/],
    ['기동 직후 api 복제본 하나(neodb-r-api-2)가 멈춤', 'stop', 'neodb-r-api-2', 150, /준비되지 않았습니다.*api 1\/2/],
  ]) {
    const r = inside(`PATH=/root/psbin:$PATH PS_ACT='${act}' PS_ACT_TARGETS='${targets}' NEODB_HOME=/opt/neodb-r NEODB_PROJECT=neodb-r NEODB_READY_TIMEOUT=${timeout} NEODB_WEB_BIND=127.0.0.1 NEODB_HTTPS_PORT=9443 sh ${sh} install ${tlsArgs} ${bin}`, 900_000);
    const errLine = r.stderr.split('\n').filter((l) => l.startsWith('neodb.sh')).join(' ');
    check('수정 3', `${label} → 종료 1(서비스별 기대 개수 — compose 설정 deploy.replicas)`, r.code === 1 && re.test(errLine) && !/설치 완료/.test(r.stdout), `종료 ${r.code} · ${errLine.slice(0, 160)}`);
    const c = cleanR();
    check('수정 3', `${label} — 확인용 프로젝트 neodb-r 컨테이너 · 볼륨 · 네트워크 · 설치 홈 지움`, c.code === 0 && c.stdout.trim() === '0 0 0', c.stdout.trim() || c.stderr);
  }
  inside('rm -rf /root/psbin');

  // ①-5 수정 3 — 게시 직후 신호(TP115A-04): mv 감싸개(/root/sigbin/mv)가 릴리스를 옮긴 직후 neodb.sh에 SIGTERM. 원래 있던 빈 releases 폴더를 둔 /opt/neodb에서 →
  //      흔적 없음 · 빈 releases 그대로 → 이어서 ② 정상 설치를 같은 홈에 한다(다시 install 가능)
  const sigWrap = `#!/bin/sh
/bin/mv "$@"; s=$?
case " $* " in *" /opt/neodb/releases/"*) : > /root/sigbin/fired; [ $s -ne 0 ] || kill -TERM $PPID ;; esac
exit $s
`;
  const mkSig = inside(`set -e; mkdir -p /root/sigbin /opt/neodb/releases; printf '%s' '${sigWrap}' > /root/sigbin/mv; chmod +x /root/sigbin/mv; ls -A /opt/neodb | tr '\n' ' '`);
  check('수정 3', '준비 — mv 감싸개(/root/sigbin/mv) · 원래 있던 빈 /opt/neodb/releases', mkSig.code === 0 && mkSig.stdout.trim() === 'releases', mkSig.stderr || mkSig.stdout);
  const sig = inside(`PATH=/root/sigbin:$PATH NEODB_HOME=/opt/neodb NEODB_PROJECT=neodb sh ${sh} install ${tlsArgs} ${bin}`, 900_000);
  const sigLeft = inside('test -e /root/sigbin/fired && echo fired || echo not-fired; ls -A /opt/neodb | tr "\n" " "; echo; ls -A /opt/neodb/releases | wc -l; ls -d /tmp/neodb-install.* 2>/dev/null | wc -l; docker ps -aq --filter label=com.docker.compose.project=neodb | wc -l; rm -rf /root/sigbin');
  const [fired = '', homeLs = '', relN = '', tmpN = '', ctrN = ''] = sigLeft.stdout.split('\n').map((x) => x.trim());
  check('수정 3', '릴리스를 옮긴 직후 SIGTERM → 종료 143 · 설치 완료 아님', sig.code === 143 && fired === 'fired' && !/설치 완료/.test(sig.stdout), `종료 ${sig.code} · 감싸개 ${fired}`);
  check('수정 3', '신호 뒤 흔적 없음(current · neodb.env · releases/<판> · .incoming · 잠금 · 임시 풀이 폴더 · 컨테이너) · 원래 있던 빈 releases 그대로', homeLs === 'releases' && relN === '0' && tmpN === '0' && ctrN === '0',
    `홈 [${homeLs}] · releases 안 ${relN} · 임시 ${tmpN} · 컨테이너 ${ctrN}`);

  // ①-6 수정 4 — 게시 완료는 값 하나 · 지우는 것은 이 실행이 만든 것만(TP115A-04). 별도 홈(/opt/neodb-p · /opt/neodb-s) — 끝나면 지운다
  //   P: 게시 완료 표시 직후(비밀 폴더 만들기 직후 — mkdir 감싸개가 SIGTERM) → 설치 상태 온전(releases/<판> · current 링크 · neodb.env) · 임시 폴더 · 잠금 없음
  //   S: releases/<판> 게시 직후 그 자리를 다른 폴더로 바꿔치기(mv 감싸개) + SIGTERM → 바꿔치기한 폴더를 지우지 않음(장치:inode 대조) · 경고
  const w4 = `#!/bin/sh
/bin/mkdir "$@"; s=$?
case " $* " in *" /opt/neodb-p/secrets "*) [ $s -ne 0 ] || kill -TERM $PPID ;; esac
exit $s
`;
  const s4 = `#!/bin/sh
/bin/mv "$@"; s=$?
for a; do d=$a; done
case "$d" in /opt/neodb-s/releases/*) if [ $s -eq 0 ]; then /bin/mv "$d" /opt/neodb-s/moved; /bin/mkdir "$d"; echo keep > "$d/precious"; kill -TERM $PPID; fi ;; esac
exit $s
`;
  const mk4 = inside(`set -e; rm -rf /opt/neodb-p /opt/neodb-s /root/w4bin /root/s4bin; mkdir -p /root/w4bin /root/s4bin; printf '%s' '${w4}' > /root/w4bin/mkdir; printf '%s' '${s4}' > /root/s4bin/mv; chmod +x /root/w4bin/mkdir /root/s4bin/mv`);
  check('수정 4', '준비 — mkdir 감싸개(비밀 폴더 만든 직후 SIGTERM) · mv 감싸개(releases/<판> 게시 직후 바꿔치기 + SIGTERM)', mk4.code === 0, mk4.stderr);
  const p4 = inside(`PATH=/root/w4bin:$PATH NEODB_HOME=/opt/neodb-p NEODB_PROJECT=neodb-p sh ${sh} install ${tlsArgs} ${bin}`, 900_000);
  const p4s = inside('ls -A /opt/neodb-p | tr "\\n" " "; echo; readlink /opt/neodb-p/current; test -f /opt/neodb-p/releases/*/install/compose.prod.yml && echo rel; test -f /opt/neodb-p/neodb.env && echo env; ' +
    'docker ps -aq --filter label=com.docker.compose.project=neodb-p | wc -l; rm -rf /opt/neodb-p /root/w4bin');
  const [p4ls = '', p4cur = '', p4rel = '', p4env = '', p4ctr = ''] = p4s.stdout.split('\n').map((x) => x.trim());
  check('수정 4', '게시 완료 표시 직후 SIGTERM → 종료 143 · 설치 상태 온전(releases/<판> · current → releases/<판> · neodb.env — 되돌리지 않음) · 임시 폴더 · 잠금 없음',
    p4.code === 143 && p4ls === 'current neodb.env releases secrets' && /^releases\/[^/]+$/.test(p4cur) && p4rel === 'rel' && p4env === 'env' && p4ctr === '0',
    `종료 ${p4.code} · 홈 [${p4ls}] · current → ${p4cur} · 컨테이너 ${p4ctr}`);
  const q4 = inside(`PATH=/root/s4bin:$PATH NEODB_HOME=/opt/neodb-s NEODB_PROJECT=neodb-s sh ${sh} install ${tlsArgs} ${bin}`, 900_000);
  const q4s = inside('ls -A /opt/neodb-s | tr "\\n" " "; echo; cat /opt/neodb-s/releases/*/precious; rm -rf /opt/neodb-s /root/s4bin');
  const [q4ls = '', q4keep = ''] = q4s.stdout.split('\n').map((x) => x.trim());
  check('수정 4', '기록한 자리(releases/<판>)가 다른 폴더로 바뀐 뒤 SIGTERM → 종료 143 · 그 폴더를 지우지 않음(장치:inode 다름 — 경고) · 이 실행이 만든 neodb.env는 되돌림',
    q4.code === 143 && /지우지 않았습니다/.test(q4.stderr) && q4keep === 'keep' && q4ls === 'moved releases',
    `종료 ${q4.code} · 홈 [${q4ls}] · 바꿔치기한 폴더 ${q4keep || '없음'} · ${first(q4.stderr.split('\n').filter((l) => l.includes('지우지 않았습니다')).join('\n')).slice(0, 120)}`);

  // ② 정상 설치 — 기관망 IP에만 게시 · HTTPS 포트를 환경 변수로(neodb.env는 443 그대로). 신호로 멈춘 같은 홈(/opt/neodb — 빈 releases 그대로)에 다시 install
  const tlsStat = "stat -c '%u:%g %a %s %Y' /etc/pki/neodb/cert.pem /etc/pki/neodb/key.pem; sha256sum /etc/pki/neodb/cert.pem /etc/pki/neodb/key.pem | cut -c1-64";
  const tlsBefore = inside(tlsStat).stdout.trim();
  const t0 = Date.now();
  const inst = inside(`NEODB_HOME=/opt/neodb NEODB_PROJECT=neodb NEODB_WEB_BIND=10.77.0.1 NEODB_HTTPS_PORT=8443 sh ${sh} install ${tlsArgs} ${bin}`, 900_000);
  installOut = `${inst.stdout}${inst.stderr ? `\n[stderr]\n${inst.stderr}` : ''}`.trim();
  check('설치', `neodb.sh install(기본 꼴 경로 — 설치 홈 /opt/neodb · TLS 원본 /etc/pki/neodb · TMPDIR=/tmp, 게시 10.77.0.1:8443 — 환경 변수) 종료 코드 0(${Math.round((Date.now() - t0) / 1000)}초)`, inst.code === 0, inst.code === 0 ? '' : `종료 ${inst.code} · ${inst.stderr.trim().split('\n').slice(-3).join(' ⏎ ')}`);
  check('설치', '신호로 멈춘 뒤 같은 홈(/opt/neodb)에 다시 install 성공(TP115A-04)', sig.code === 143 && inst.code === 0, `신호 실행 종료 ${sig.code} · 다시 install 종료 ${inst.code}`);
  const expLine = inst.stdout.split('\n').find((l) => l.includes('서비스별 컨테이너 수')) ?? '';
  const wantLine = want.services.map((s) => `${s.name} ${s.count}`);
  check('설치', `서비스별 컨테이너 수 = compose 설정의 기대 개수(${wantLine.join(' · ')} — deploy.replicas, TP115A-10)`,
    wantLine.length > 0 && wantLine.every((x) => new RegExp(`(: | · )${x}( · |\\(|$)`).test(expLine)), first(expLine));
  check('설치', '묶음 검증 통과 줄', /묶음 검증 통과: .*해시 \d+개/.test(inst.stdout), first(inst.stdout.split('\n').find((l) => l.startsWith('묶음 검증')) ?? ''));
  const digNames = [...inst.stdout.matchAll(/^ {2}다이제스트 일치: (neodb\/[a-z-]+):\S+ sha256:[0-9a-f]{64} \(linux\/amd64\)$/gm)].map((m) => m[1]).sort();
  check('설치', `불러온 이미지 다이제스트 · 플랫폼이 명세와 일치(${want.images.length}개 = 묶음 이미지 목록, 모든 불러오기 뒤 확인)`,
    want.images.length > 0 && JSON.stringify(digNames) === JSON.stringify(want.images), `${digNames.length}개 ${digNames.join(', ')}`);
  check('설치', `기동한 컨테이너마다 그 서비스의 기대 이미지 ID와 1:1 일치(${want.containers}개)`, new RegExp(`컨테이너 ${want.containers}개 이미지 확인`).test(inst.stdout),
    first(inst.stdout.split('\n').find((l) => l.includes('이미지 확인')) ?? ''));
  const st = inside("docker compose -p neodb ps -a --format '{{.Service}} {{.Name}} {{.State}} {{.Health}} {{.ExitCode}}'");
  const rows = st.stdout.trim().split('\n').map((l) => l.split(' '));
  // compose의 서비스마다 — 상주 서비스는 기대 개수만큼 실행 중 · healthy, 일회성(restart "no")은 종료 코드 0
  for (const s of want.services) {
    const rs = rows.filter((r) => r[0] === s.name);
    if (s.oneshot) {
      check('준비', `${s.name}(일회성) 종료 코드 0(${rs.length}/${s.count}개)`, rs.length === s.count && rs.every((r) => r[2] === 'exited' && r.at(-1) === '0'), rs.map((r) => r.join(' ')).join(', '));
    } else {
      check('준비', `${s.name} 실행 중 · healthy(${rs.length}/${s.count}개)`, rs.length === s.count && rs.every((r) => r[2] === 'running' && r[3] === 'healthy'), rs.map((r) => `${r[1]} ${r[2]} ${r[3]}`).join(', '));
    }
  }
  const ready = "fetch('http://127.0.0.1:4310/readyz').then(async r=>{console.log(r.status, await r.text());process.exit(r.ok?0:1)},e=>{console.log(String(e));process.exit(1)})";
  for (const c of rows.filter((r) => r[0] === 'api').map((r) => r[1])) {
    const r = inside(`docker exec ${c} node -e "${ready}"`);
    check('준비', `${c} /readyz 200`, r.code === 0 && r.stdout.startsWith('200'), first(r.stdout));
  }
  const web = inside('docker exec neodb-web wget -q -O - http://127.0.0.1:8081/healthz');
  check('준비', 'neodb-web /healthz(→ api) 200', web.code === 0, first(web.stdout));
  check('준비', 'install이 HTTPS 입구를 compose 게시 주소로 확인(https://10.77.0.1:8443)', /HTTPS 입구 https:\/\/10\.77\.0\.1:8443\/api\/healthz 200/.test(inst.stdout), first(inst.stdout.split('\n').find((l) => l.includes('HTTPS 입구')) ?? ''));
  const https = inside('wget -q --no-check-certificate -O - https://10.77.0.1:8443/api/healthz 2>&1; echo " 종료 $?"');
  check('준비', 'HTTPS 입구 https://10.77.0.1:8443/api/healthz', /종료 0$/.test(https.stdout.trim()), https.stdout.trim().replace(/\n/g, ' '));
  const loop = inside('wget -q -T 3 --no-check-certificate -O /dev/null https://127.0.0.1:443/api/healthz 2>&1; echo " 종료 $?"');
  check('준비', '루프백 127.0.0.1:443에는 게시하지 않음(예전 고정 주소 확인이면 실패했을 설치)', !/종료 0$/.test(loop.stdout.trim()), loop.stdout.trim().replace(/\n/g, ' ').slice(-60));
  const imgs = inside("docker images --format '{{.Repository}}:{{.Tag}}' | sort");
  const list = imgs.stdout.trim().split('\n').filter(Boolean);
  const listNames = list.map((x) => x.split(':')[0]).sort();
  check('망 분리', `안쪽 이미지 = 묶음의 ${want.images.length}개뿐(원격에서 받은 것 없음)`, want.images.length > 0 && JSON.stringify(listNames) === JSON.stringify(want.images), list.join(', '));
  // 비밀 파일 — 정확한 이름 17개(compose secrets 15 + ro · backup 평문) · 이름별 기대 UID(SECRET_UIDS: 1000 api · 앱 비밀 · 999 postgres · 저장소 복호화 키 · 101 nginx · ro · backup 평문 0) · 0400 · 수집 명령 종료 코드(TP115A-08)
  const perms = inside("set -e; cd /opt/neodb/secrets; for f in $(ls -A); do stat -c '%a %u %n' \"$f\"; done");
  const own = secretOwners(perms);
  check('비밀', `비밀 파일 ${Object.keys(SECRET_UIDS).length}개 — 정확한 이름 · 이름별 기대 UID · 0400 ${own.matched}/${own.total} 일치`, own.ok, own.detail);
  const tlsAfter = inside(tlsStat).stdout.trim();
  check('비밀', 'TLS 원본(/etc/pki/neodb) 그대로 — 소유 · 권한 · 크기 · 시각 · 내용 해시(사본만 101 · 0400)', tlsBefore !== '' && tlsBefore === tlsAfter,
    `원본 ${tlsAfter.split('\n').slice(0, 2).map((l) => l.split(' ').slice(0, 2).join(' ')).join(' · ')}`);
  // ③ 다시 install — 같은 프로젝트 · 다른 프로젝트 이름(같은 홈) 모두 거부 · 전후 파일별 내용 해시 · 메타데이터 같음
  for (const [label, proj] of [['같은 프로젝트', 'neodb'], ['다른 프로젝트 이름(같은 홈)', 'other']]) {
    const before = snap();
    const again = inside(`NEODB_HOME=/opt/neodb NEODB_PROJECT=${proj} sh ${sh} install ${tlsArgs} ${bin}`, 300_000);
    const after = snap();
    check('설치', `${label}로 다시 install → 종료 1(upgrade 몫)`, again.code === 1 && /이미 설치/.test(again.stderr), first(again.stderr));
    check('설치', `${label} 거부 전후 엔진 · 설치 홈(비밀 포함) · TLS 원본 그대로(파일별 소유 · 권한 · 크기 · 시각 · 내용 해시)`, same(before, after), `전 ${before.text} · 뒤 ${after.text}`);
  }
  const todo = inside(`sh ${sh} upgrade; echo " 종료 $?"`);
  check('설치', 'upgrade 등 아직 없는 명령 → 종료 2', /종료 2$/.test(todo.stdout.trim()), todo.stdout.trim());
} catch (e) {
  check('실행', '확인 도중 오류', false, e.message);
} finally {
  if (args.keep) notes.push(`--keep: 확인용 컨테이너 ${name}를 남겼습니다`);
  else {
    const rm = host(['rm', '-fv', name]);
    const gone = host(['ps', '-a', '-q', '--filter', `name=${name}`]);
    check('정리', `확인용 컨테이너 · 그 볼륨 삭제(docker rm -fv ${name}) — 안쪽 이미지 · 컨테이너 · 볼륨이 함께 지워진다`, rm.code === 0 && gone.stdout.trim() === '', rm.stderr);
  }
  const devAfter = first(host(['inspect', '-f', '{{.State.Status}} {{.Id}}', 'neodb-dev-postgres']).stdout) || '없음';
  check('정리', '개발 DB(neodb-dev-postgres) 그대로', devAfter === devBefore, devAfter.slice(0, 20));
}

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n망 분리 설치 확인 ${failed ? '실패' : '통과'} — 확인 ${checks.length}건 · 통과 ${checks.length - failed} · 실패 ${failed}`);
if (args.record) {
  const rev = realExec('git', ['rev-parse', 'HEAD'], { cwd: root }).stdout.trim();
  const hostDocker = host(['version', '--format', '{{.Server.Version}}']).stdout.trim();
  const L = ['# 망 분리 설치 확인(T-P1-15a — 03 §14 I-08 흉내)', '',
    `- 판정: **${failed ? '실패' : '통과'}** — 확인 ${checks.length}건 · 통과 ${checks.length - failed} · 실패 ${failed}`,
    `- 실행: \`node scripts/release-install-check.mjs ${process.argv.slice(2).join(' ')}\` · ${started.toISOString().slice(0, 19)}Z · 커밋 ${rev} · 바깥 Docker ${hostDocker}`,
    `- 묶음: \`${tarName}\` (${(statSync(bundle).size / 1e6).toFixed(0)}MB)`,
    `- 방법: \`${DIND_IMAGE}\`를 \`--network none\`으로 띄운 안쪽 Docker 엔진(이미지 캐시 빔 · 바깥망 없음)에서 neodb.sh install`, ...notes.map((n) => `- ${n}`),
    '- 한계: 안쪽 엔진은 바깥 Docker Desktop VM 커널 위에서 돈다(승인 OS · 기관 Docker 패키지가 아님). 확인용 컨테이너는 --privileged. 실제 검증 서버 설치는 사람 몫.', '',
    '| 구분 | 확인 | 결과 | 내용 |', '|---|---|---|---|',
    ...checks.map((c) => `| ${c.section} | ${c.name} | ${c.ok ? '통과' : '**실패**'} | ${c.detail.split('\n')[0].replace(/\|/g, '/').slice(0, 200)} |`),
    '', '## neodb.sh install 출력', '', '```', installOut.replace(/```/g, "'''"), '```', ''];
  const file = resolve(root, args.record);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, L.join('\n'));
  console.log(`기록: ${args.record}`);
}
process.exit(failed ? 1 : 0);
