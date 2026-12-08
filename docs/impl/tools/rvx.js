// usage: node rvx.js <outdir> [--since <epochms>] <tag...>
// 오늘 codex 세션 기록에서 'T-P2-<tag>' 리뷰어 최종 보고(첫 줄 '치명 n · 높음 n …')를 뽑아 <outdir>/rvr_<tag>.md 로 쓴다. 못 찾으면 종료 코드 1.
const fs=require('fs'),path=require('path'),os=require('os');
const a=process.argv.slice(2); const out=a.shift(); let since=0;
if(a[0]==='--since'){a.shift(); since=Number(a.shift())-120000;}
const d=new Date(), dir=path.join(os.homedir(),'.codex','sessions',String(d.getFullYear()),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0'));
let files=[]; try{files=fs.readdirSync(dir).filter(f=>f.endsWith('.jsonl')).map(f=>path.join(dir,f));}catch{}
files=files.filter(f=>{const s=fs.statSync(f);return Math.min(s.birthtimeMs||s.ctimeMs,s.ctimeMs)>=since||s.birthtimeMs>=since;}).sort((x,y)=>fs.statSync(y).mtimeMs-fs.statSync(x).mtimeMs);
let miss=0;
for(const tag of a){ let found=null; const re=new RegExp('T-P2-'+tag+'[^0-9a-z]');
  for(const f of files){ let best=null, mine=false;
    for(const ln of fs.readFileSync(f,'utf8').split('\n')){ if(!ln) continue; let j; try{j=JSON.parse(ln)}catch{continue}
      const p=j.payload||{};
      if(!mine&&p.type==='message'&&p.role==='user'){const t=JSON.stringify(p); if(re.test(t)&&t.includes('reviewer')) mine=true;}
      if(p.type==='message'&&p.role==='assistant'){ const t=(p.content||[]).map(c=>c.text||'').join('\n'); if(/치명 \d+ · 높음 \d+|^\s*\**통과/m.test(t)) best=t; } }
    if(mine&&best){found=best;break;} }
  if(found) fs.writeFileSync(path.join(out,'rvr_'+tag+'.md'),found); else miss++;
  console.log(tag, found? found.split('\n')[0].trim()+' ('+found.length+'자) → '+path.join(out,'rvr_'+tag+'.md') : '보고 없음'); }
process.exit(miss?1:0);
