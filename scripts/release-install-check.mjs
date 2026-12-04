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

  // 준비 — 설치 스크립트 꺼내기 · 운영자 TLS 원본(비밀 폴더 밖 /root/tls — 기관 보관 위치 흉내) · 기관망 IP 흉내(lo에 10.77.0.1)
  const prep = inside(`set -e; mkdir -p /root/w /root/tls /opt/neodb; tar -xf /in/${tarName} -C /root/w ${top}/install/neodb.sh; ` +
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1,IP:10.77.0.1 ' +
    '-keyout /root/tls/key.pem -out /root/tls/cert.pem 2>/dev/null; chmod 0644 /root/tls/cert.pem; chmod 0600 /root/tls/key.pem; ' +
    'ip addr add 10.77.0.1/32 dev lo; ls /root/tls | wc -l');
  check('준비', '묶음에서 neodb.sh 꺼내기 · 운영자 TLS 원본(자체 서명 P-256 · 2일, /root/tls) · lo에 기관망 IP 10.77.0.1', prep.code === 0 && prep.stdout.trim() === '2', prep.stderr || prep.stdout.replace(/\n/g, ' '));
  const sh = `/root/w/${top}/install/neodb.sh`;
  const tlsArgs = '--tls-cert /root/tls/cert.pem --tls-key /root/tls/key.pem';
  // 바뀌지 않았는지 비교 — 엔진(이미지 · 컨테이너 · 볼륨 · 네트워크) + 설치 홈 · TLS 원본의 파일별 경로 · 소유 · 권한 · 크기 · 시각 · 내용 해시.
  // 비밀 값은 출력하지 않는다(해시를 다시 해시한 요약값 · 수만 기록). 폴더는 잠금을 잡았다 놓아 시각이 바뀌므로 시각을 빼고 본다
  const snap = () => {
    const r = inside("{ docker images -q --no-trunc | sort; echo --; docker ps -aq --no-trunc | sort; echo --; docker volume ls -q | sort; echo --; docker network ls -q | sort; echo --; " +
      "find /opt/neodb /root/tls -type d -exec stat -c 'D %n %u:%g %a' {} + | sort; find /opt/neodb /root/tls ! -type d -exec stat -c 'F %n %F %u:%g %a %s %Y' {} + | sort; " +
      "find /opt/neodb /root/tls -type f -exec sha256sum {} + | sort; } > /tmp/snap 2>&1; echo \"$(md5sum < /tmp/snap | cut -c1-32) $(grep -c '^F ' /tmp/snap) $(grep -c '^[0-9a-f]\\{64\\} ' /tmp/snap)\"");
    const [digest, files, hashed] = r.stdout.trim().split(' ');
    return { digest: digest ?? '', files: Number(files), hashed: Number(hashed), text: `요약 ${String(digest).slice(0, 12)} · 항목 ${files} · 내용 해시 ${hashed}` };
  };
  const same = (a, b) => a.digest !== '' && a.digest === b.digest && a.files === b.files && a.hashed === b.hashed;

  // ① 변조 묶음 거부 — 해시 한 줄 · 파일 한 바이트 · 심볼릭 링크 · 하드 링크(busybox tar가 만든 묶음)
  const mk = inside(`set -e; cd /root/w; rm -rf t; mkdir t; tar -xf /in/${tarName} -C t; cp -R t t2; cp -R t t3; cp -R t t4; ` +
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

  // ② 정상 설치 — 기관망 IP에만 게시 · HTTPS 포트를 환경 변수로(neodb.env는 443 그대로)
  const tlsStat = "stat -c '%u:%g %a %s %Y' /root/tls/cert.pem /root/tls/key.pem; sha256sum /root/tls/cert.pem /root/tls/key.pem | cut -c1-64";
  const tlsBefore = inside(tlsStat).stdout.trim();
  const t0 = Date.now();
  const inst = inside(`NEODB_HOME=/opt/neodb NEODB_PROJECT=neodb NEODB_WEB_BIND=10.77.0.1 NEODB_HTTPS_PORT=8443 sh ${sh} install ${tlsArgs} /in/${tarName}`, 900_000);
  installOut = `${inst.stdout}${inst.stderr ? `\n[stderr]\n${inst.stderr}` : ''}`.trim();
  check('설치', `neodb.sh install(게시 10.77.0.1:8443 — 환경 변수) 종료 코드 0(${Math.round((Date.now() - t0) / 1000)}초)`, inst.code === 0, inst.code === 0 ? '' : `종료 ${inst.code} · ${inst.stderr.trim().split('\n').slice(-3).join(' ⏎ ')}`);
  check('설치', '묶음 검증 통과 줄', /묶음 검증 통과: .*해시 \d+개/.test(inst.stdout), first(inst.stdout.split('\n').find((l) => l.startsWith('묶음 검증')) ?? ''));
  const dig = (inst.stdout.match(/^ {2}다이제스트 일치: neodb\/(api|postgres|web):\S+ sha256:[0-9a-f]{64} \(linux\/amd64\)$/gm) ?? []).length;
  check('설치', '불러온 이미지 다이제스트 · 플랫폼이 명세와 일치(3개, 모든 불러오기 뒤 확인)', dig === 3, `${dig}개`);
  check('설치', '기동한 컨테이너 이미지 = 검증한 다이제스트', /컨테이너 5개 이미지 확인/.test(inst.stdout), first(inst.stdout.split('\n').find((l) => l.includes('이미지 확인')) ?? ''));
  const st = inside("docker compose -p neodb ps -a --format '{{.Service}} {{.Name}} {{.State}} {{.Health}} {{.ExitCode}}'");
  const rows = st.stdout.trim().split('\n').map((l) => l.split(' '));
  for (const s of ['postgres', 'api', 'web']) {
    const rs = rows.filter((r) => r[0] === s);
    check('준비', `${s} 실행 중 · healthy(${rs.length}개)`, rs.length > 0 && rs.every((r) => r[2] === 'running' && r[3] === 'healthy'), rs.map((r) => `${r[1]} ${r[2]} ${r[3]}`).join(', '));
  }
  const mig = rows.find((r) => r[0] === 'db-migrate');
  check('준비', 'db-migrate 종료 코드 0', mig?.[2] === 'exited' && mig?.at(-1) === '0', mig?.join(' '));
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
  check('망 분리', '안쪽 이미지 = 묶음의 3개뿐(원격에서 받은 것 없음)', list.length === 3 && list.every((x) => /^neodb\/(api|postgres|web):/.test(x)), list.join(', '));
  // 비밀 파일 — 파일별 기대 UID(읽는 컨테이너): *-app · *-owner = 1000(api), *-super · *-scram = 999(postgres), TLS 사본 = 101(nginx),
  // ro · backup 평문 = 0(읽는 컨테이너가 아직 없음 — prod-run-lib writeSecrets: 소유를 바꾸지 않음, 백업 작업 T-P1-15b에서 정함)
  const want = (n) => (n.startsWith('neodb-tls-') ? 101 : /-(app|owner)$/.test(n) ? 1000 : /-db-(ro|backup)$/.test(n) ? 0 : 999);
  const perms = inside("stat -c '%a %u %n' /opt/neodb/secrets/* | sed 's|/opt/neodb/secrets/||'");
  const pl = perms.stdout.trim().split('\n').map((l) => l.split(' '));
  const okUid = pl.filter(([mode, uid, n]) => mode === '400' && Number(uid) === want(n));
  check('비밀', `비밀 파일 11개 — 파일별 0400 · 기대 UID 소유(1000 api · 999 postgres · 101 nginx · ro · backup 평문 0) ${okUid.length}/${pl.length} 일치`, pl.length === 11 && okUid.length === 11,
    pl.filter((x) => !okUid.includes(x)).map(([m, u, n]) => `${n} ${m} ${u}(기대 ${want(n)})`).join(', '));
  const tlsAfter = inside(tlsStat).stdout.trim();
  check('비밀', 'TLS 원본(/root/tls) 그대로 — 소유 · 권한 · 크기 · 시각 · 내용 해시(사본만 101 · 0400)', tlsBefore !== '' && tlsBefore === tlsAfter,
    `원본 ${tlsAfter.split('\n').slice(0, 2).map((l) => l.split(' ').slice(0, 2).join(' ')).join(' · ')}`);
  // ③ 다시 install — 같은 프로젝트 · 다른 프로젝트 이름(같은 홈) 모두 거부 · 전후 파일별 내용 해시 · 메타데이터 같음
  for (const [label, proj] of [['같은 프로젝트', 'neodb'], ['다른 프로젝트 이름(같은 홈)', 'other']]) {
    const before = snap();
    const again = inside(`NEODB_HOME=/opt/neodb NEODB_PROJECT=${proj} sh ${sh} install ${tlsArgs} /in/${tarName}`, 300_000);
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
