'use strict';
const battleFilms=(()=>{
const host='https://nshbattle-private.nsh-b0aaea5b.workers.dev';
const el=id=>document.getElementById(id),mb=n=>(n/1048576).toFixed(1)+' MB';
async function request(params,token,body,signal){
 const opt={credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal};
 if(token)Object.assign(opt,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'},body});
 const r=await fetch((token?'':host)+'/film?'+new URLSearchParams(params),opt);
 if(!r.ok)throw Error(({403:'无权操作或分享已失效',409:'场次已有录像或容量不足',413:'文件过大'})[r.status]||'请求失败，请检查网络后重试');
 if(params.op==='chunk'){
  const binary=atob(await r.text()),bytes=new Uint8Array(binary.length);
  for(let j=0;j<bytes.length;j++)bytes[j]=binary.charCodeAt(j);
  return new Blob([bytes])
 }
 return r.json()
}
function battleEvents(rows){
 const out=[],last=new Map();
 for(const row of rows){
  const e=row.slice(),name=e[3];
  if(e[2]==='抢龙'||/雷剑|墨先生|怒厄沙傀|完成了?(试炼|挑战)/.test(name)){
   const boss=name.match(/谪仙雷剑|雷剑|墨先生|怒厄沙傀/)?.[0];
   const dragon=/大龙|怒厄沙傀|挑战/.test(name)?'大龙':'小龙';
   e[2]='抢龙';e[3]=dragon+(boss?' · '+boss:'');
   const key=e[1]+dragon,prev=last.get(key);
   if(prev&&e[0]-prev[0]<=12&&e[0]>=prev[0]){
    if(boss&&!prev[3].includes(' · '))prev[3]=e[3];
    continue
   }
   last.set(key,e)
  }
  out.push(e)
 }
 return out
}
function validate(d){
 const num=x=>Number.isFinite(x)&&x>=0,side=t=>['blue','orange'].includes(t);
 if(!['blue','orange'].every(t=>Array.isArray(d?.initial?.[t])&&d.initial[t].length===3&&d.initial[t].every(x=>x===null||num(x)))||
 !['clock','changes','events'].every(k=>Array.isArray(d[k])&&d[k].every(r=>Array.isArray(r)&&num(r[0])))||
 !d.clock.every(r=>num(r[1]))||!d.changes.every(r=>side(r[1])&&[0,1,2].includes(r[2])&&num(r[3]))||
 !d.events.every(r=>side(r[1])&&['倒塔','技能','抢龙'].includes(r[2])&&typeof r[3]==='string')||
 (d.warnings&&!Array.isArray(d.warnings)))throw Error('请选择记录器生成的 battle.json')
}
async function pool(n,task){
 let next=0,err;
 await Promise.all(Array.from({length:3},async()=>{while(next<n&&!err){let i=next++;for(let j=0;j<3;j++){try{await task(i);break}catch(e){if(j===2||e.name==='AbortError'){err=e;break}await new Promise(r=>setTimeout(r,400*(j+1)))}}}}));
 if(err)throw err
}
function manage(token){
 const pane=el('filmAdmin'),list=el('filmList'),pick=el('filmPick'),status=el('filmNote'),submit=el('filmSubmit'),remove=el('filmRemove'),reload=el('filmReload');
 pane.hidden=false;
 let catalog,record;
 const lock=v=>{for(const b of [pick,list,submit,remove,reload])b.disabled=v};
 function select(){
  record=catalog.films.find(f=>f.fixture===list.value);
  el('filmVisibility').textContent=!list.value?'':list.value.startsWith('private:')?'私密 · 已有和新建的该场有效分享链接都能观看':'公开 · 任何人打开这场战报都能观看和保存录像';
  remove.hidden=!record;submit.hidden=pick.hidden=!!record;
  el('filmState').textContent=record?(record.ready?'已发布 ':'未完成，请删除后重新上传 ')+mb(record.bytes):'';
  pick.value=''
 }
 async function load(){
  const old=list.value;
  catalog=await request({op:'catalog'},token);
  const used=catalog.films.reduce((n,f)=>n+f.bytes,0);
  el('filmSpace').textContent='录像已占 '+mb(used)+' / '+mb(catalog.budget);
  const opts=new Map(catalog.fixtures);
  for(const f of catalog.films)if(!opts.has(f.fixture))opts.set(f.fixture,'已下架 · '+f.fixture);
  list.replaceChildren(new Option('选择要绑定的场次',''));
  for(const [id,name] of opts)list.add(new Option((catalog.films.some(f=>f.fixture===id)?'● ':'')+name,id));
  if(opts.has(old))list.value=old;
  select()
 }
 async function action(fn){
  lock(true);status.textContent='';
  try{await fn()}catch(e){status.textContent=e.message+'。可点刷新查看状态。'}finally{lock(false)}
 }
 list.onchange=()=>{status.textContent='';select()};
 reload.onclick=()=>action(load);
 remove.onclick=()=>action(async()=>{
  if(!record||!confirm('删除 '+list.selectedOptions[0].text+' 的录像和回放数据？原战报不会删除。'))return;
  await request({op:'remove',match:list.value,id:record.id},token);await load();status.textContent='已删除录像'
 });
 submit.onclick=()=>action(async()=>{
  const match=list.value,files=[...pick.files],movie=files.find(f=>/\.mp4$/i.test(f.name)),json=files.find(f=>/\.json$/i.test(f.name));
  if(!match)throw Error('请先选择场次');
  if(files.length!==2||!movie||!json)throw Error('请同时选择同一文件夹的 map.mp4 和 battle.json');
  if(movie.size>90*1048576||json.size>440000)throw Error('单场上限为视频 90 MB、数据 440 KB');
  const data=JSON.parse(await json.text());validate(data);
  if(await movie.slice(4,8).text()!=='ftyp')throw Error('视频格式错误');
  if(!confirm(list.selectedOptions[0].text+'\n'+el('filmVisibility').textContent+'\n请核对场次和录像内容，确认发布 '+mb(movie.size)+'？'))return;
  const {id}=await request({op:'start',match},token,JSON.stringify({bytes:movie.size,data}));
  const size=catalog.block,n=Math.ceil(movie.size/size);let done=0;
  status.textContent='正在上传，请勿离开…';
  await pool(n,async part=>{
   const payload=await new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('无法读取录像'));reader.readAsDataURL(movie.slice(part*size,(part+1)*size))
   });
   await request({op:'put',id,match,part},token,payload);
   status.textContent='上传中 '+Math.floor(++done/n*100)+'%'
  });
  await request({op:'finish',id,match},token);await load();status.textContent='已发布，重新打开对应场次即可观看'
 });
 action(load)
}
let current,ctrl,objectURL;
async function show(match,token){
 const wrap=el('filmPanel');if(!wrap||match===current)return;
 current=match;ctrl?.abort();ctrl=new AbortController();const signal=ctrl.signal;
 const root=wrap.shadowRoot||wrap.attachShadow({mode:'open'});
 root.querySelector('video')?.pause();root.replaceChildren();wrap.hidden=true;
 if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}
 if(!match)return;
 try{
  const info=await request({op:'meta',match},token,null,signal);
  if(!info||signal.aborted)return;
  validate(info.data);
  // Legacy recording: preparation ends at ~40 s, first resources at 41 s.
  if(match.endsWith('/20261219_205549_凌霄宝殿_天珩.json')&&!info.data.clipDuration&&!info.data.clock.length&&info.data.events.some(e=>e[0]===929.5)){
   const d=info.data;
   for(const [s,t,k,n] of d.changes)if(s<40)d.initial[t][k]=n;
   for(const key of ['events','changes'])d[key]=d[key].filter(e=>e[0]>=40&&e[0]<1420).map(([s,...rest])=>[s-40,...rest]);
   Object.assign(d,{homeSide:'right',gameStartRemaining:1380,playbackOffset:40,estimatedClock:true})
  }
  const button=document.createElement('button');
  button.style='font:600 14px system-ui;border:1px solid #dbe7f6;border-radius:14px;background:linear-gradient(110deg,#f8fbff,#edf4ff,#f6f3ff);padding:13px 18px;margin:0 0 12px;width:100%;text-align:left;color:#1558a6;cursor:pointer';
  function label(){button.textContent='▶　战场回放　·　'+mb(info.bytes)+'　 ·　'+battleEvents(info.data.events).length+' 个事件'}
  label();root.append(button);wrap.hidden=false;
  button.onclick=async()=>{
   if(root.querySelector('video')){
    root.querySelector('video').pause();root.replaceChildren(button);label();return
   }
   button.disabled=true;
   try{
    if(!objectURL){
     const parts=[],n=Math.ceil(info.bytes/info.block);let done=0;
     button.textContent='正在载入小地图…';
     await pool(n,async part=>{
      parts[part]=await request({op:'chunk',match,id:info.id,part},token,null,signal);
      if(parts[part].size!==Math.min(info.block,info.bytes-part*info.block))throw Error('录像不完整');
      button.textContent='载入中 '+Math.round(++done/n*100)+'%'
     });
     if(signal.aborted)return;
     objectURL=URL.createObjectURL(new Blob(parts,{type:'video/mp4'}))
    }
    button.textContent='收起战场回放　↑';mount(root,info.data,objectURL)
   }catch(e){button.textContent='录像加载失败 · 点击重试或刷新页面'}finally{button.disabled=false}
  }
 }catch(e){if(!signal.aborted){current=null;console.warn('回放暂不可用')}}
}

function mount(parent,data,url){
 const panel=document.createElement("div");panel.innerHTML="<style>\n*{box-sizing:border-box}:host{margin:0;background:linear-gradient(130deg,#e3efff,transparent 44%),radial-gradient(ellipse at 95% 0,#fbe8e0,transparent 48%),#f5f7fb;color:#172638;font:15px system-ui;font-variant-numeric:tabular-nums;display:block}main{width:min(960px,96%);margin:auto;padding:28px 0}header,footer,.line,.tools{display:flex;align-items:center;justify-content:space-between;gap:8px}h1{font-size:24px;letter-spacing:-.6px;margin:0}small,footer,p{color:#576980;font-size:13px}article,details{margin-top:18px;border-radius:24px;background:#ffffffed;box-shadow:0 10px 38px #1834560d;padding:22px}.grid{display:grid;grid-template-columns:1fr minmax(300px,54%) 1fr;gap:22px;align-items:center}.blue{--ink:#2164bd;--fade:#ebf4ff}.orange{--ink:#b4401b;--fade:#fff2e9}h2{font-size:16px;margin:0;color:var(--ink)}.orange{text-align:right}h2:before,.event:before{content:'';display:inline-block;width:8px;height:8px;margin-right:7px;border-radius:50%;background:var(--ink)}.stat{margin-top:20px}strong{font-size:26px;display:block;letter-spacing:-.6px;margin:3px 0}i{display:block;height:5px;border-radius:6px;background:#ecf0f5;overflow:hidden}i:after{content:'';display:block;width:var(--w);height:100%;background:var(--ink);opacity:.76}.orange i{transform:rotate(180deg)}.stage{text-align:center}#clock{font-size:30px;font-weight:700;letter-spacing:1px;display:block;margin:2px auto 12px}video{width:100%;display:block;cursor:zoom-in;outline:1px solid #1a38551c;border-radius:9px}button,select{border:0;font:inherit;color:#213957;cursor:pointer;padding:9px 14px;background:#f0f4fa;border-radius:20px}button:active{transform:scale(.96)}#play{background:#145fc8;color:white;min-width:76px}.timeline{position:relative;margin:28px 8px 12px}input{margin:0 -8px;width:calc(100% + 16px);accent-color:#1665ca}.pin{position:absolute;top:-7px;height:6px;width:3px;background:var(--ink);border-radius:3px;pointer-events:none}.pin.orange{top:20px}footer{margin-top:16px;padding:0 8px;flex-wrap:wrap}summary{font-weight:650;cursor:pointer}#list{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}.event{font-size:13px;background:var(--fade);color:var(--ink);border-radius:10px}.event.current{outline:1.5px solid var(--ink)}.big .grid{grid-template-columns:1fr 1fr}.big .stage{grid-row:1;grid-column:1/-1;max-width:720px;margin:auto;width:100%}.big .stat{display:inline-block;margin:8px 5px}.big video{cursor:zoom-out}\n@media(max-width:740px){main{padding:16px 0}article,details{padding:14px}.grid{grid-template-columns:1fr 1fr;gap:12px}.stage{grid-row:1;grid-column:1/-1}video{max-width:460px;margin:auto}.side{display:grid;gap:8px;grid-template-columns:1fr 1fr}.stat{margin:0}.stat:nth-child(2),h2{grid-column:1/-1}strong{font-size:18px}.stat:nth-child(2) strong{font-size:23px}.tools{gap:4px}button,select{font-size:13px;padding:9px}h1{font-size:20px}.tools small{font-size:11px}#play{min-width:52px}#zoom{display:none}.big video{max-width:none}.big .stat{margin:0}}\nmain{padding:4px 0 14px}article{margin-top:0} [hidden]{display:none!important}</style><main><article><div class=grid><div class=\"side blue\" id=blue></div><div class=stage><small>对局剩余时间</small><output id=clock></output><video id=map muted playsinline preload=auto ></video></div><div class=\"side orange\" id=orange></div></div>\n<div class=timeline><input aria-label=\"回放进度\" type=range min=0 max=68 step=.001 value=0 id=seek></div>\n<div class=tools><button id=play>播放</button><small id=elapsed></small><button id=prev>上一处</button><button id=next>下一处</button><select id=speed aria-label=\"速度\"><option>0.5×</option><option selected>1×</option><option>2×</option><option>4×</option></select><button id=zoom>放大地图</button></div></article>\n<details open><summary>战场事件 · 对局倒计时 · 点击直达</summary><label style='display:inline-flex;align-items:center;gap:6px;margin:6px 0 10px;font-size:13px;cursor:pointer'><input id=preroll type=checkbox style='width:auto;margin:0'>提前 5 秒回看</label><div id=list></div></details>\n<footer><span>地图上方为资源和人数，下方为士气。点击地图放大。</span><button id=save>保存战况数据</button></footer><p id=notice></p></main>\n";parent.append(panel);const root=panel;
const $=id=>root.querySelector('#'+id),v=$('map'),seek=$('seek'),teams=['blue','orange'],labels=['小塔总血量','剩余小塔','大旗血量'],fmt=n=>[Math.floor(n/60),Math.floor(n%60)].map(x=>String(x).padStart(2,'0')).join(':');
for(const t of teams)$(t).innerHTML='<h2>'+(t==='blue'?'我方':'敌方')+'</h2>'+labels.map(l=>'<div class=stat><small>'+l+'</small><strong></strong><i></i></div>').join('');
let right=data.homeSide==='right';
const grid=$('blue').parentNode,stage=v.parentNode;
const flip=document.createElement('button');
function layout(){
 grid.insertBefore(right?$('orange'):$('blue'),stage);
 grid.append(right?$('blue'):$('orange'));
 flip.textContent=right?'我方在右 · 换边':'我方在左 · 换边'
}
flip.onclick=()=>{right=!right;layout()};
$('zoom').after(flip);layout();
const offset=data.playbackOffset===40&&data.estimatedClock?40:0;
const lengthSec=()=>offset?1380:v.duration;
const position=()=>Math.min(lengthSec()||Infinity,Math.max(0,v.currentTime-offset));
function gameClock(s,recorded){
 if(Number.isFinite(recorded))return fmt(recorded);
 const c=data.clock;
 let lo=0,hi=c.length;
 while(lo<hi){const i=(lo+hi)>>1;if(c[i][0]<=s)lo=i+1;else hi=i}
 const a=c[lo-1],b=c[lo];
 if(a&&s-a[0]<2)return fmt(a[1]);
 if(a&&s-a[0]<=15&&a[1]>=s-a[0]&&(!b||b[1]<=a[1]))return '约'+fmt(Math.ceil(a[1]-s+a[0]));
 if(b&&b[0]-s<5&&(!a||b[1]<=a[1]))return '约'+fmt(Math.round(b[1]+b[0]-s));
 if(Number.isFinite(data.gameStartRemaining))return '约'+fmt(Math.max(0,Math.ceil(data.gameStartRemaining-s)));
 if(!c.length&&Number.isFinite(lengthSec()))return '约'+fmt(Math.max(0,Math.ceil(lengthSec()-s)));
 return '--:--'
}
const events=battleEvents(data.events),points=[...new Set(events.map(e=>e[0]))];
const summary=document.createElement('p'),counts=new Map();
root.querySelector('details').append(summary);
const toast=document.createElement('div');toast.style='min-height:26px;font-size:14px';v.before(toast);
const desc=e=>(e[1]==='blue'?'我方':'敌方')+(e[2]==='抢龙'?'抢到'+e[3]:' · '+e[2]+' '+e[3]);
$('notice').textContent='事件优先采用游戏对局倒计时。约表示估算，优先按开战时间校准，未录到计时的旧片按视频结尾倒推。— 表示尚未确认，读数可能滞后。'+(data.warnings||[]).join(' ')+(data.skipped?' 跳过识别 '+data.skipped+' 次':'');
if(!events.length){
 root.querySelector('details').hidden=true;
 $('prev').hidden=$('next').hidden=true;
}
let selectedEvent=null;
function jump(s,target=null){
 selectedEvent=target;
 v.currentTime=offset+Math.min(lengthSec()||Infinity,Math.max(0,s));draw()
}
for(const e of events){
 const [s,t,k,n]=e;
 if(k==='技能'){let c=counts.get(n)||[0,0];c[t==='blue'?0:1]++;counts.set(n,c)}

 const b=document.createElement('button');b.className='event '+t;b.textContent=gameClock(s,e[4])+'　'+desc(e);b.onclick=()=>jump(s-($('preroll').checked?5:0),e);$('list').append(b);
 const dot=document.createElement('span');dot.className='pin '+t;seek.parentElement.append(dot)
}
if(counts.size)summary.textContent='技能次数（我方 / 敌方）　'+Array.from(counts,([n,c])=>n+' '+c.join(' / ')).join('　');
let last=-1,raf;
function draw(){
 if(offset&&v.currentTime>=offset+1380&&!v.paused)v.pause();
 const s=position(),d=lengthSec()||68;seek.value=s;$('elapsed').textContent=fmt(s)+' / '+fmt(d);
 $('clock').textContent=gameClock(s);
 const live=events.filter(e=>e[0]<=s&&e[0]>s-4);
 const key=live.map(e=>e.join()).join('|');
 if(key!==toast.dataset.key){toast.dataset.key=key;toast.replaceChildren();for(const e of live){const span=document.createElement('span');span.className=e[1];span.style.color='var(--ink)';span.textContent=desc(e)+'　';toast.append(span)}}
 const hit=data.changes.filter(e=>e[0]<=s);
 for(const t of teams){
 const a=data.initial[t].slice();for(const [,side,k,n] of hit)if(side===t)a[k]=n;
 $(t).querySelectorAll('.stat').forEach((el,k)=>{el.querySelector('strong').textContent=a[k]==null?'—':k===1?a[k]+' / 9':a[k].toFixed(k===2?1:0)+'%';el.style.setProperty('--w',(k===1?a[k]*100/9:a[k])+'%')})}
 if(selectedEvent&&s>selectedEvent[0]&&events.some(e=>e[0]>selectedEvent[0]&&e[0]<=s))selectedEvent=null;
 const recent=selectedEvent||events.filter(e=>e[0]<=s).at(-1);
 Array.from($('list').children).forEach((el,i)=>el.classList.toggle('current',events[i]===recent))
}
function setup(){
 if(offset&&v.currentTime<offset)v.currentTime=offset;
 Array.from($('list').children).forEach((el,i)=>{const e=events[i];el.textContent=gameClock(e[0],e[4])+'　'+desc(e)});
 seek.max=lengthSec();root.querySelectorAll('.pin').forEach((e,i)=>e.style.left=100*events[i][0]/lengthSec()+'%');draw()}
function tick(){if(!v.isConnected)return;draw();if(!v.paused)raf=requestAnimationFrame(tick)}
v.onerror=()=>$('notice').textContent='视频无法解码，请尝试用新版浏览器打开。';v.onloadedmetadata=setup;if(v.readyState)setup();draw();v.onseeked=v.ontimeupdate=draw;
v.onplay=()=>{if(offset&&(position()>=1380||v.currentTime<offset))v.currentTime=offset;$('play').textContent='暂停';cancelAnimationFrame(raf);tick()};v.onpause=()=>{$('play').textContent='播放';cancelAnimationFrame(raf);draw()};
$('play').onclick=()=>v.paused?v.play().catch(()=>$('notice').textContent='请用电脑 Chrome 或 Edge 打开本地 HTML 文件。'):v.pause();
seek.oninput=()=>jump(+seek.value);$('speed').onchange=e=>v.playbackRate=parseFloat(e.target.value);
$('prev').onclick=()=>jump(points.filter(n=>n<position()-.1).at(-1)??0);$('next').onclick=()=>jump(points.find(n=>n>position()+.01)??lengthSec());
v.onclick=$('zoom').onclick=()=>{$('zoom').textContent=root.querySelector("main").classList.toggle('big')?'还原地图':'放大地图'};
$('save').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='battle.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)};

 v.src=url;
}
return {manage,show};
})();