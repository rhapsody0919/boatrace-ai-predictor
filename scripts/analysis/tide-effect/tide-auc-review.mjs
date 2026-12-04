// 潮位の ΔAUC と外の期間の当てはまりの審査で足した確かめ（data-scientist、2026-12-04）。DB に繋がない
// 年ごとの差・会場×日でまとめたブートストラップ・当てたデータで測った ΔAUC（上限の目安）・検証の期間の3分位の割合を標準出力に出す
// 使い方: node scripts/analysis/tide-effect/tide-auc-review.mjs <K・B の写し parsed/> <気象庁の txt のフォルダ> > data/analysis/tide-effect/result-auc-review.txt
const R = new URL("./", import.meta.url).href;
const { VENUE_STATION, tideAt } = await import(R+"tide-check.mjs");
const { loadTides, loadRaces, logit, stratDiff } = await import(R+"tide-check-review.mjs");
const { auc } = await import(R+"tide-auc.mjs");
const [arch, jma] = process.argv.slice(2);
const tides = loadTides(jma); const { out: races } = loadRaces(arch);
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
const dummies = (v, from, to) => Array.from({ length: to - from + 1 }, (_, i) => (v === from + i ? 1 : 0));
const quantile = (xs, q) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(q * a.length)]; };
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/2**32;};}
const T=[{v:3,n:"江戸川",ax:"phase",y:"makuri"},{v:16,n:"児島",ax:"tertile",y:"c1win"},{v:15,n:"丸亀",ax:"tertile",y:"c1win"},{v:17,n:"宮島",ax:"tertile",y:"c1win"}];
const pooledTe=[]; const pooledTr=[];
for (const t of T) {
  const st = VENUE_STATION[t.v].st;
  const rows = races.filter(x=>x.v===t.v).map(x=>{const tt=tideAt(tides.get(`${st}|${x.date}`),tides.get(`${st}|${addDays(x.date,1)}`),x.dmin);return{...x,cm:tt.cm,phase:tt.phase,y:x[t.y]};});
  const tr=rows.filter(x=>x.date<"2024-01-01"), te=rows.filter(x=>x.date>="2024-01-01");
  const cut=[quantile(tr.map(x=>x.cm),1/3),quantile(tr.map(x=>x.cm),2/3)];
  const tert=x=>x.cm<cut[0]?"low":x.cm<cut[1]?"mid":"high";
  const share=(xs,f)=>{const c={};for(const x of xs){const k=f(x);c[k]=(c[k]||0)+1;}for(const k in c)c[k]=+(c[k]/xs.length).toFixed(3);return c;};
  console.log(t.n,"cut",cut,"tr",JSON.stringify(share(tr,t.ax==="tertile"?tert:x=>x.phase)),"te",JSON.stringify(share(te,t.ax==="tertile"?tert:x=>x.phase)));
  const fe=logit(tr.map(x=>x.x),tr.map(x=>x.y)); const resid=x=>x.y-fe(x.x);
  const grp=t.ax==="tertile"?(x=>tert(x)==="high"?"a":tert(x)==="low"?"b":null):(x=>x.phase==="rising"?"a":x.phase==="falling"?"b":null);
  const key=x=>`${x.rn}|${x.month}`;
  // per year
  const yr=[];for(const y of ["2020","2021","2022","2023","2024","2025"]){const e=stratDiff(rows.filter(x=>x.date.startsWith(y)),key,grp,resid);yr.push(`${y}:${(e.d*100).toFixed(1)}±${(e.se*196).toFixed(1)}`);}
  console.log("  年別",yr.join(" "));
  const e23=stratDiff(rows.filter(x=>x.date>="2023-01-01"),key,grp,resid); console.log("  2023〜（同じfe）",(e23.d*100).toFixed(1));
  // ΔAUC with day-cluster bootstrap
  const base=x=>[...x.x,...dummies(x.rn,2,12),...dummies(x.month,2,12)];
  const tf=x=>t.ax==="tertile"?[tert(x)==="high"?1:0,tert(x)==="low"?1:0]:[x.phase==="rising"?1:0,x.phase==="high"?1:0,x.phase==="low"?1:0];
  const f0=logit(tr.map(base),tr.map(x=>x.y)), f1=logit(tr.map(x=>[...base(x),...tf(x)]),tr.map(x=>x.y));
  const y=te.map(x=>x.y),p0=te.map(x=>f0(base(x))),p1=te.map(x=>f1([...base(x),...tf(x)]));
  const days=[...new Set(te.map(x=>x.date))]; const byDay=new Map(days.map(d=>[d,[]])); te.forEach((x,i)=>byDay.get(x.date).push(i));
  const r=rng(7); const bs=[];
  for(let b=0;b<200;b++){const idx=[];for(let k=0;k<days.length;k++)idx.push(...byDay.get(days[Math.floor(r()*days.length)]));const yy=idx.map(i=>y[i]);bs.push(auc(yy,idx.map(i=>p1[i]))-auc(yy,idx.map(i=>p0[i])));}
  const m=bs.reduce((a,b)=>a+b,0)/200, sd=Math.sqrt(bs.reduce((a,b)=>a+(b-m)**2,0)/199);
  // oracle: tide coefficient on train → implied logit shift
  console.log("  ΔAUC",(auc(y,p1)-auc(y,p0)).toFixed(4),"day-cluster sd",sd.toFixed(4));
  // ΔAUC if feature used with test-period's own coefficient (upper bound-ish): fit on test
  const g0=logit(te.map(base),y), g1=logit(te.map(x=>[...base(x),...tf(x)]),y);
  console.log("  in-sample(test fit) ΔAUC",(auc(y,te.map(x=>g1([...base(x),...tf(x)])))-auc(y,te.map(x=>g0(base(x))))).toFixed(4));
  const g0a=logit(rows.map(base),rows.map(x=>x.y)), g1a=logit(rows.map(x=>[...base(x),...tf(x)]),rows.map(x=>x.y));
  console.log("  in-sample(full) ΔAUC",(auc(rows.map(x=>x.y),rows.map(x=>g1a([...base(x),...tf(x)])))-auc(rows.map(x=>x.y),rows.map(x=>g0a(base(x))))).toFixed(4));
  if(t.ax==="tertile"){for(const x of tr)pooledTr.push({...x,g:grp(x),r:resid(x),k:`${t.v}|${key(x)}`});for(const x of te)pooledTe.push({...x,g:grp(x),r:resid(x),k:`${t.v}|${key(x)}`});}
}
for(const [nm,xs] of [["瀬戸内3 学習",pooledTr],["瀬戸内3 検証",pooledTe]]){const e=stratDiff(xs,x=>x.k,x=>x.g,x=>x.r);console.log(nm,(e.d*100).toFixed(2),"±",(e.se*196).toFixed(2));}
