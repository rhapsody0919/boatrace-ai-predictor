#!/usr/bin/env node
/**
 * 会場の進入コース別1着率の「24場中N位」が、偶然でどのくらい入れ替わるかを測る（2026-12-04、会場×特徴の画面の前の検証）。
 * DB は読まない。src/data/venueSummaryStats.js（直近1年、月1回作る）だけを読む。乱数の種は固定で、同じ入力なら同じ結果。
 *
 * 2通りで順位の90%区間を出す（各20,000回）:
 *   A: 観測した率のまま、1年分の1着数を二項分布で引き直す（パラメトリックブートストラップ。二項は正規近似）
 *   B: 会場差を経験ベイズのベータ分布で縮め、真の率の事後分布から順位を取る
 * あわせて、その会場を除く全国との2群の比率の z（Bonferroni 24会場で |z|>3.08）と、
 * 表示と同じ0.1%に丸めたときの同率の会場の数を出す。
 *
 *   node scripts/analysis/venue-summary-stats/rank-uncertainty.mjs
 *   → data/analysis/venue-summary-stats/rank-uncertainty.json
 */
import { writeFileSync } from "node:fs";
import { VENUE_SUMMARY_STATS as S } from "../../../src/data/venueSummaryStats.js";
let seed=12345; const rnd=()=>{seed^=seed<<13;seed>>>=0;seed^=seed>>>17;seed^=seed<<5;seed>>>=0;return seed/4294967296;};
const randn=()=>{let u=0,v=0;while(!u)u=rnd();v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
// gamma via Marsaglia-Tsang
const rgamma=(a)=>{if(a<1)return rgamma(a+1)*Math.pow(rnd(),1/a);const d=a-1/3,c=1/Math.sqrt(9*d);for(;;){let x,v;do{x=randn();v=1+c*x}while(v<=0);v=v*v*v;const u=rnd();if(u<1-0.0331*x**4||Math.log(u)<0.5*x*x+d*(1-v+Math.log(v)))return d*v;}};
const rbeta=(a,b)=>{const x=rgamma(a),y=rgamma(b);return x/(x+y);};
const rbinom=(n,p)=>{const m=n*p,s=Math.sqrt(n*p*(1-p));return Math.max(0,Math.min(n,Math.round(m+s*randn())));}; // normal approx with continuity rounding
const V=Object.entries(S.venues).map(([id,v])=>({id:+id,n:v.courseRaces,c:v.courses}));
const names={2:"戸田",12:"住之江",24:"大村"};
const B=20000;
const rankOf=(arr,i)=>1+arr.filter((x,j)=>j!==i&&x>arr[i]).length; // 1=highest
const q=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(p*(s.length-1))];};
const out={};
for(let k=0;k<6;k++){
  const w=V.map(v=>v.c[k].wins), n=V.map(v=>v.n), p=w.map((x,i)=>x/n[i]);
  // EB beta prior (method of moments on between-venue variance)
  const pbar=w.reduce((a,b)=>a+b)/n.reduce((a,b)=>a+b);
  const varObs=p.reduce((a,x)=>a+(x-pbar)**2,0)/(p.length-1);
  const varNoise=p.reduce((a,x,i)=>a+pbar*(1-pbar)/n[i],0)/p.length;
  const tau2=Math.max(varObs-varNoise,1e-8); const rel=tau2/varObs;
  const M=pbar*(1-pbar)/tau2-1; const a0=pbar*M,b0=(1-pbar)*M;
  const nat=S.national.courses[k];
  const obsRank=p.map((_,i)=>rankOf(p,i));
  const boot=V.map(()=>[]), post=V.map(()=>[]);
  for(let b=0;b<B;b++){
    const pb=n.map((ni,i)=>rbinom(ni,p[i])/ni);          // A: 同じ真の率（観測値）で1年を引き直す
    const pt=n.map((ni,i)=>rbeta(a0+w[i],b0+ni-w[i]));    // B: 縮めた事後から真の率
    for(let i=0;i<V.length;i++){boot[i].push(rankOf(pb,i));post[i].push(rankOf(pt,i));}
  }
  const rows=V.map((v,i)=>{
    const others=(nat.wins-w[i])/(S.national.courseRaces-n[i]);
    const se=Math.sqrt(p[i]*(1-p[i])/n[i]+others*(1-others)/(S.national.courseRaces-n[i]));
    return {id:v.id,wins:w[i],rate:+(100*p[i]).toFixed(1),diffPt:+(100*(p[i]-nat.wins/S.national.courseRaces)).toFixed(1),z:+((p[i]-others)/se).toFixed(2),rank:obsRank[i],
      bootRank90:[q(boot[i],0.05),q(boot[i],0.95)],postRank90:[q(post[i],0.05),q(post[i],0.95)]};
  });
  const wB=rows.map(r=>r.bootRank90[1]-r.bootRank90[0]), wP=rows.map(r=>r.postRank90[1]-r.postRank90[0]);
  const se1=Math.sqrt(pbar*(1-pbar)/(n.reduce((a,b)=>a+b)/24));
  const shown=p.map((x)=>Math.round(x*1000));
  const tiedVenues=shown.filter((x)=>shown.filter((y)=>y===x).length>1).length;
  out[k+1]={distinctShownRates:new Set(shown).size,tiedVenuesAtShownRate:tiedVenues,pbar:+(100*pbar).toFixed(2),sdObsPt:+(100*Math.sqrt(varObs)).toFixed(2),sePt:+(100*se1).toFixed(2),reliability:+rel.toFixed(2),
   winsRange:[Math.min(...w),Math.max(...w)],medianBootWidth:q(wB,0.5),medianPostWidth:q(wP,0.5),maxPostWidth:Math.max(...wP),
   nSigZ:rows.filter(r=>Math.abs(r.z)>3.08).length,
   picks:rows.filter(r=>names[r.id]).map(r=>({...r,name:names[r.id]}))};
}
const result={
  generatedBy:"scripts/analysis/venue-summary-stats/rank-uncertainty.mjs",
  source:{file:"src/data/venueSummaryStats.js",from:S.from,to:S.to,nationalCourseRaces:S.national.courseRaces,sourceSha256:S.sourceSha256},
  method:{draws:B,seed:12345,A:"parametric bootstrap (binomial, normal approx)",B:"empirical Bayes beta posterior",sigZ:3.08,rank:"1 = highest rate"},
  courses:out,
};
const path=new URL("../../../data/analysis/venue-summary-stats/rank-uncertainty.json",import.meta.url);
// コース1つを1行に詰める（PR の行数を小さく保つ。読むときは jq 等で整える）
writeFileSync(path,`{"generatedBy":${JSON.stringify(result.generatedBy)},\n"source":${JSON.stringify(result.source)},\n"method":${JSON.stringify(result.method)},\n"courses":{\n${Object.entries(out).map(([k,v])=>`${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
console.log(`書いた: data/analysis/venue-summary-stats/rank-uncertainty.json（コース別の順位の90%区間の幅の中央値: ${Object.entries(out).map(([k,v])=>`${k}コース ${v.medianPostWidth}`).join("・")}）`);
