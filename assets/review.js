'use strict';
const archiveTypes=new Map([['guild','帮会约战'],['practice','个人约战'],['official','正式联赛']]);
const requestedType=new URLSearchParams(location.search||'').get('arena');
const arenaType=archiveTypes.has(requestedType)?requestedType:'guild';
const arenaTitle=archiveTypes.get(arenaType);
const arenaRoot=arenaType==='guild'?'data':'data/'+arenaType;
const arenaQuery=arenaType==='guild'?'':'?arena='+arenaType;
const toolsKey='nsh.v3.'+(arenaType==='guild'?'':arenaType+'.');
function readPref(key,fallback){
 try{return JSON.parse(localStorage.getItem(toolsKey+key))??fallback}catch{return fallback}
}
function savePref(key,value){
 try{localStorage.setItem(toolsKey+key,JSON.stringify(value));return true}catch{return false}
}
const stars=new Set(readPref('stars',[]));
let multi='pair',leagueKey='kill',historyJob='',historySide='',historyOwner='',showRanks='',snapshot='',peerJob='',peerSide='',peerSet=new Set(),peerMatch=-1;
const sideOf=p=>p.squad>=0?groupOf(p.squad).slice(0,2):'未分队';
const placement=p=>(squadNames[p.squad]?.split(' / ')[0]||'未提供分队')+(p.note?'（暂配）':'');
const labelOf=k=>metrics.find(m=>m[0]===k)?.[1];
const shareOf=(v,t)=>t?(v/t*100).toFixed(1)+'%':'—';
const diffValue=(k,v)=>v===0?'持平':(v>0?'+':'−')+duelValue(k,Math.abs(v));
const button=(id,title)=>`<button type="button" data-action="${id}">${E(title)}</button>`;
const choose=(id,list,value)=>`<select id="${id}">${options(list,value)}</select>`;
function grid(head,rows){
 return `<div class="scroll"><table class="extra-table"><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
function panel(title,body,tail=''){
 return `<section class="panel extra"><h3>${E(title)}</h3>${body}${tail?`<div class="foot">${E(tail)}</div>`:''}</section>`
}
function pickOptions(list,all){return [['',all],...[...new Set(list)].map(x=>[x,x])]}
function currentState(){
 return {archiveOpponent,archiveKey,path:db[mid].path,gid,tab,sortKey,dir,scope,rankFilters,search,jobFilter,versusRoleFilter,versusGuildFilter,duelMetric,duelMode,duelJob,topMetric,compareSearch,base:db[compareId]?.path,multi,leagueKey,historyQuery,historyName,historyMetric,historyJob,historySide,hide:[...hiddenFields]}
}
const hiddenFields=new Set(readPref('fields',[]));
function restoreState(){
 let state=readPref('view',{}),shared=location.hash.startsWith('#view=');
 if(shared){
  try{state=JSON.parse(decodeURIComponent(location.hash.slice(6)))}catch{state={}}
  window.history.replaceState(null,'',location.pathname+location.search);
 }
 if(!state||typeof state!=='object')return;
 const i=db.findIndex(m=>m.path===state.path);
 if(i<0)return;
 archiveOpponent=typeof state.archiveOpponent==='string'?state.archiveOpponent:'';if(labelOf(state.archiveKey))archiveKey=state.archiveKey;mid=i;gid=getGuild(db[i],state.gid)?.name||db[i].guilds[0].name;
 const str=k=>typeof state[k]==='string'?state[k].slice(0,120):'';
 tab=navOrder.includes(state.tab)?state.tab:5;
 sortKey=labelOf(state.sortKey)?state.sortKey:'kill';dir=state.dir===1?1:-1;
 scope=['职业','小队','分团'].includes(state.scope)?state.scope:'全帮';
 for(const k of Object.keys(rankFilters))if(typeof state.rankFilters?.[k]==='string')rankFilters[k]=state.rankFilters[k];
 search=str('search');jobFilter=str('jobFilter');versusRoleFilter=str('versusRoleFilter');versusGuildFilter=str('versusGuildFilter');
 duelJob=str('duelJob');duelMode=state.duelMode==='share'?'share':'value';
 if(labelOf(state.duelMetric))duelMetric=state.duelMetric;
 if(labelOf(state.topMetric))topMetric=state.topMetric;
 compareSearch=str('compareSearch');compareId=db.findIndex(m=>m.path===state.base);
 multi=['league','archive'].includes(state.multi)?state.multi:'pair';
 leagueKey=labelOf(state.leagueKey)?state.leagueKey:'kill';
 historyName=str('historyName');historyQuery=str('historyQuery');historyOwner=historyName;
 historyJob=str('historyJob');historySide=str('historySide');
 if(tab===6&&labelOf(state.historyMetric))snapshot=state.historyMetric;
 if(Array.isArray(state.hide)){hiddenFields.clear();for(const k of state.hide)if(labelOf(k)&&hiddenFields.size<metrics.length-1)hiddenFields.add(k)}
}
function shareURL(){
 let state=currentState();
 if(tab!==6)for(const k of ['historyQuery','historyName','historyJob','historySide'])delete state[k];
 if(tab!==0)delete state.search;
 if(tab!==4||multi!=='pair')delete state.compareSearch;
 const keep=['path','gid','tab','sortKey','dir',...([
   ['scope','rankFilters','search','hide'],['jobFilter','hide'],['hide'],['hide'],
   ['multi','base','compareSearch','leagueKey','archiveKey','archiveOpponent'],
   ['versusRoleFilter','versusGuildFilter','duelJob','duelMetric','duelMode','topMetric','hide'],
   ['historyQuery','historyName','historyMetric','historyJob','historySide']
  ][tab])];
 const payload=Object.fromEntries(keep.filter(k=>state[k]!==''&&state[k]!==undefined).map(k=>[k,state[k]]));
 return location.origin+location.pathname+arenaQuery+'#view='+encodeURIComponent(JSON.stringify(payload))
}
function popup(title,body){
 const box=$('quick');
 box.innerHTML=`<div class="modal-top"><strong>${E(title)}</strong><button data-action="close" aria-label="关闭">关闭 ×</button></div><div class="modal-body">${body}</div>`;
 if(!box.open)box.showModal();
 box.scrollTop=0
}
function starButton(name){
 return `<button data-star="${E(name)}">${stars.has(name)?'★ 已关注':'☆ 关注'}</button>`
}
function favorites(){
 popup('我的关注',`<p class="small">点击玩家名字查看战绩，在详情中关注。关注名单只保存在本浏览器。</p>`+[...stars].map(n=>`<div class="star-row"><button data-person="${E(n)}">${E(n)}</button><span class="small">${db[mid].guilds.filter(g=>g.players.some(p=>p.name===n)).map(g=>E(g.name)).join('、')||'本场未参战'}</span>${starButton(n)}</div>`).join(''))
}
function rankingOf(p,ctx,k){
 const team=ctx.by[role(p)];
 return (1+team.filter(x=>reverseColor(k)?x[k]<p[k]:x[k]>p[k]).length)+' / '+team.length
}
function historyLink(n){return `<button class="primary" data-full="${E(n)}">完整历史战绩</button>`}
async function person(name,guild='',index=mid){
 const match=db[index],groups=match.guilds.filter(g=>(!guild||g.name===guild)&&g.players.some(p=>p.name===name));
 if(!groups.length){$('quick').close();openHistory(name);$('nav').scrollIntoView();return}
 const cards=groups.map(g=>{
  const p=g.players.find(x=>x.name===name),ctx=context(g.players),mean=ctx.means[role(p)];
  return panel(`${g.name} · ${role(p)} · ${placement(p)}`,`<div class="tools">${tags(p,ctx)||'本场暂无称号'}</div>`+grid(['指标','本场','同职排名','同职均值','与均值差'],metrics.map(([k,n])=>{
   const avg=mean.sum[k]/mean.count;
   return [n,`<b class="${color(p,k,ctx)}">${duelValue(k,p[k])}</b>`,rankingOf(p,ctx,k),duelValue(k,avg),diffValue(k,p[k]-avg)]
  })),'本场同帮同职责排名，并列同名次。承伤、重伤按从少到多排列。')
 }).join('');
 popup(name,`<div class="tools">${starButton(name)}${historyLink(name)}${button('portrait','保存战绩图')}</div><div id="portrait"><b>${E(name)} · ${E(fixtures[index].label)}</b>${cards}</div><div id="recent">读取近期战绩…</div>`);
 const target=$('recent');
 try{
  const entry=(await loadCatalog()).find(x=>x.name===name),records=(await loadPerson(entry)).slice(-5);
  const trendKey=healer(records.at(-1).p)?'heal':'kill',max=Math.max(1,...records.map(r=>r.p[trendKey]));
  target.innerHTML=panel('近期趋势 · '+labelOf(trendKey), '<div class="tools">'+records.map(r=>'<span class="meter" style="--pct:'+shareOf(r.p[trendKey],max)+'">'+duelValue(trendKey,r.p[trendKey])+'</span>').join(' → ')+'</div>'+grid(['场次','职业','击杀','人伤','建筑伤害','治疗量','重伤'],records.map(r=>[E(historyMatchLabel(r)+' · '+r.guild),E(role(r.p)),...['kill','damage','tower','heal','death'].map(k=>duelValue(k,r.p[k]))])))
 }catch{target.textContent='近期战绩读取失败，请重新打开。'}
}
function recap(a,b){
 const x=stats(a.players),y=stats(b.players);
 const lines=['tower','damage','kill','death'].map(k=>{
  const value=x[k]-y[k];
  return `${labelOf(k)}${value===0?'持平':(value>0?'多':'少')+duelValue(k,Math.abs(value))}`
 });
 return `<div class="recap"><strong>本场摘要</strong><b>${E(a.name)}</b> 相比 <b>${E(b.name)}</b>，${lines.join('，')}。${button('peers','同职业多人对比')}</div>`
}
function peers(){
 const all=db[mid].guilds.flatMap(g=>g.players.map(p=>({p,g,id:JSON.stringify([g.name,p.name])})));
 const jobs=[...new Set(all.map(x=>role(x.p)))].sort((a,b)=>a.localeCompare(b,'zh'));
 if(peerMatch!==mid||!jobs.includes(peerJob)){peerMatch=mid;peerJob=jobs.find(j=>j===(jobFilter||versusRoleFilter||rankFilters['职业']))||jobs[0];peerSet.clear();peerSide=''}
 const entries=all.filter(x=>role(x.p)===peerJob&&(!peerSide||sideOf(x.p)===peerSide));
 const picked=entries.filter(x=>peerSet.has(x.id)),guilds=[...new Set(picked.map(x=>x.g))];
 const tools=`<div class="tools"><label>职业 ${choose('peerJob',jobs.map(j=>[j,j]),peerJob)}</label><label>位置 ${choose('peerSide',pickOptions(all.filter(x=>role(x.p)===peerJob).map(x=>sideOf(x.p)),'全部位置'),peerSide)}</label></div>`;
 const names=db[mid].guilds.map(g=>`<div class="tools"><b>${E(g.name)}</b>${entries.filter(x=>x.g===g).map(({p,id})=>`<button data-peer="${E(id)}" aria-pressed="${peerSet.has(id)}">${E(p.name)} · ${sideOf(p)}${p.note?'*':''}</button>`).join('')||'无匹配玩家'}</div>`).join('');
 const contexts=guilds.map(g=>context(g.players));
 popup('同职业多人对比',tools+names+(picked.length?grid(['指标',...picked.map(x=>E(x.p.name+' · '+x.g.name)),...guilds.map(g=>E(g.name)+'同职均值')],metrics.map(([k,n])=>[n,...picked.map(({p,g})=>`<b class="${color(p,k,contexts[guilds.indexOf(g)])}">${duelValue(k,p[k])}</b>`),...contexts.map(c=>duelValue(k,c.means[peerJob].sum[k]/c.means[peerJob].count))])):'<p>点选上方玩家，可跨帮会对比。</p>')+'<p class="small">位置仅用于筛选，均值仍按本场各帮全体同职责玩家计算。* 为暂配。</p>')
}

function contribution(ps,small){
 const total=stats(ps),rows=small?squadNames.map((n,i)=>[n.split(' / ')[0],ordered(ps,i)]).concat([['待归队',ps.filter(p=>p.squad<0)]]):groupRows(ps);
 const bar=(k,v)=>`<div class="meter" style="--pct:${total[k]?shareOf(v,total[k]):'0%'}">${shareOf(v,total[k])}</div>`;
 return panel((small?'小队':'战团')+'贡献 · 占全帮比例',grid(['分队','人数','建筑伤害','破塔卸甲','人均建筑伤害','击杀','人伤','重伤','复活/清泉'],rows.filter(([,ls])=>ls.length).map(([name,ls])=>{
  const s=stats(ls);
  return [E(name),ls.length,bar('tower',s.tower),bar('break',s.break),duelValue('tower',s.tower/ls.length),...['kill','damage','death','revive'].map(k=>bar(k,s[k]))]
 })),`分母为全帮对应指标总量，分母为零显示 —。${ps.some(p=>p.note)?'包含暂配成员。':''}`+(!small?['进攻','防守'].map((name,i)=>{
  const first=rows[2*i][1],second=rows[2*i+1][1];
  if(!first.length||!second.length)return '';
  const a=stats(first),b=stats(second);
  return ` ${name}一团相对二团 · `+(i?['kill','damage','death','revive']:['tower','break']).map(k=>labelOf(k)+' '+diffValue(k,a[k]-b[k])).join('，')
 }).join(''):''))
}

function outcome(m,guild){
 const winner=m.settlement?.winner||m.winner;
 if(!winner)return '未收录';
 return winner===guild?'<b class="result-win">胜利</b>':'<b class="result-loss">失败</b>'
}
function settlementPanel(m){
 if(!m.settlement)return '';
 const sides=m.guilds.map(g=>m.settlement.sides.find(s=>s.guild===g.name));
 if(sides.some(x=>!x))return '';
 const cells=sides.map(x=>[E(x.guild),outcome(m,x.guild),x.flag.toFixed(1)+'%',x.towers+' 座',x.eliminations,x.morale,x.resources.toLocaleString('zh-CN'),x.big,x.small,x.lastHit?`<button class="player-link" data-full="${E(x.lastHit)}">${E(x.lastHit)}</button>`:x.big?'未收录':'—']);
 return `<section class="panel settlement"><h2>本场结算 <small>灭敌数量按游戏结算记录，击杀按战报统计</small></h2>${grid(['帮会','胜负','大旗血量','剩余防御塔','灭敌数量','士气等级','资源获取','大龙','小龙','镇 · 大龙尾刀'],cells)}</section>`
}
function seriesResult(ids){
 const matches=ids.map(i=>db[i]),known=matches.filter(m=>m.settlement);
 if(!known.length)return '';
 const wins=known.filter(m=>m.settlement.winner===gid).length;
 const rows=matches.map((m,i)=>{
  const side=m.settlement?.sides.find(x=>x.guild===gid);
  return [`第${i+1}场`,outcome(m,gid),side?side.flag.toFixed(1)+'%':'—',side?side.towers+' 座':'—',side?.big??'—',side?.small??'—',E(side?.lastHit||(side?.big?'未收录':'—'))]
 });
 return panel(`${gid} · ${wins} 胜 ${known.length-wins} 负${known.length<ids.length?' · 部分结算未收录':''}`,grid(['场次','胜负','大旗血量','剩余防御塔','大龙','小龙','镇 · 大龙尾刀'],rows))
}

function leagueView(){
 const pair=series.find(s=>s.ids.includes(mid));
 if(pair.ids.length!==2)return panel('整组复盘','<p class="tools">该组只收录了一场，暂不合并。</p>');
 const [a,b]=pair.ids.map(i=>getGuild(db[i]).players),s=stats(a),t=stats(b),k=leagueKey;
 const names=[...new Set([...a,...b].map(p=>p.name))];
 const rows=names.map(name=>{
  const first=a.find(p=>p.name===name),second=b.find(p=>p.name===name),ps=[first,second].filter(Boolean);
  return {name,first,second,n:ps.length,total:stats(ps)[k]}
 }).sort((x,y)=>y.total-x.total);
 return seriesResult(pair.ids)+panel(`${pair.title} · ${gid}两局汇总`,grid(['指标','第一场','第二场','合计','场均','第二场变化'],metrics.map(([key,n])=>[n,duelValue(key,s[key]),duelValue(key,t[key]),duelValue(key,s[key]+t[key]),duelValue(key,(s[key]+t[key])/2),diffValue(key,t[key]-s[key])])))+
 panel(`个人两局表现 · ${rows.length} 人`,`<div class="tools">对比指标 ${choose('leagueKey',metrics,k)} <span class="small">按合计从高到低 · — 表示缺席或无法比较</span></div>`+
 grid(['玩家','职业','参战','第一场','第二场','合计','参战场均','第二场变化'],rows.map(({name,first,second,total,n})=>[
 `<button class="player-link" data-history-name="${E(name)}" data-index="${second?pair.ids[1]:pair.ids[0]}">${E(name)}</button>`,
 E([...new Set([first,second].filter(Boolean).map(role))].join(' → ')),n+' 场',...[first,second].map(p=>p?duelValue(k,p[k]):'—'),duelValue(k,total),duelValue(k,total/n),n===2?diffValue(k,second[k]-first[k]):'—'
 ])),'按当前帮会同名成员统计。缺席不计零，职业变化时保留真实差值。')
}
let archiveOpponent='',archiveKey='tower';
function archiveView(){
 const list=db.flatMap((m,i)=>getGuild(m)?[{i,opp:m.guilds.filter(g=>g.name!==gid).map(g=>g.name).join('、'),players:getGuild(m).players}]:[]);
 if(!list.some(r=>r.opp===archiveOpponent))archiveOpponent='';
 const rows=list.filter(r=>!archiveOpponent||r.opp===archiveOpponent);
 const counts=new Map(),jobs=new Set(),k=archiveKey;
 for(const {players} of rows)for(const p of players){jobs.add(role(p));counts.set(p.name,(counts.get(p.name)||0)+1)}
 const data=rows.map(r=>({...r,s:stats(r.players),other:stats(db[r.i].guilds.filter(g=>g.name!==gid).flatMap(g=>g.players))}));
 return panel(`${gid} · 历史交战`, `<div class="tools">对手 ${choose('archiveOpponent',pickOptions(list.map(r=>r.opp),'全部帮会'),archiveOpponent)} 指标 ${choose('archiveKey',metrics,k)} · ${rows.length} 场</div>`+
 grid(['场次','对手','胜负','人数',E(gid)+' · '+labelOf(k),'对方','差值','本帮较上场','击杀','人伤','建筑伤害','重伤'],data.map(({i,opp,players,s,other},j)=>[E(fixtures[i].label),E(opp),outcome(db[i],gid),players.length,duelValue(k,s[k]),duelValue(k,other[k]),diffValue(k,s[k]-other[k]),j?diffValue(k,s[k]-data[j-1].s[k]):'—',...['kill','damage','tower','death'].map(x=>duelValue(x,s[x]))])),'胜负来自游戏结算，未收录的场次不推断。')+
 panel('职业配置变化',grid(['场次',...[...jobs].map(E)],rows.map(r=>[E(fixtures[r.i].label),...[...jobs].map(j=>r.players.filter(p=>role(p)===j).length)])))+
 panel('成员出勤 · 按参战次数排列',grid(['玩家','参战次数','出勤率'],[...counts].sort((a,b)=>b[1]-a[1]).map(([n,c])=>[`<button class="player-link" data-full="${E(n)}">${E(n)}</button>`,c,shareOf(c,rows.length)])),'出勤率按筛选范围内该帮会全部场次计算，未区分入帮时间。')
}
function multiView(ps,ctx){
 const nav=`<div class="tools panel multi-tabs">${[['pair','两场对比'],['league','整组复盘'],['archive',arenaType==='practice'?'个人约战档案':'帮会档案']].map(([v,title])=>`<button data-multi="${v}" aria-pressed="${multi===v}">${title}</button>`).join('')}<span class="small">当前帮会 · ${E(gid)}</span></div>`;
 if(multi==='pair'){compareView(ps,ctx);$('view').insertAdjacentHTML('afterbegin',nav)}
 else $('view').innerHTML=nav+(multi==='league'?leagueView():archiveView())
}
async function loadArchive(indices,token){
 const queue=indices.filter(i=>!matchLoaded(i));
 if(queue.length)$('view').innerHTML='<div class="panel empty">正在核对参战记录…</div>';
 await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{
  while(queue.length&&token===renderToken)await loadMatch(queue.shift())
 }))
}
function growthRecords(name){
 const all=playerCache.get(name);
 if(historyOwner!==name){historyOwner=name;historyJob=historySide=showRanks=''}
 if(!all.some(r=>role(r.p)===historyJob))historyJob='';
 const jobs=all.filter(r=>!historyJob||role(r.p)===historyJob);
 if(!jobs.some(r=>sideOf(r.p)===historySide))historySide='';
 return jobs.filter(r=>!historySide||sideOf(r.p)===historySide)
}
function growth(name,rows,k){
 const all=playerCache.get(name),badges=new Map();
 const filters=`<div class="tools panel">历史职业 ${choose('pastJob',pickOptions(all.map(r=>role(r.p)),'全部职业'),historyJob)} 位置 ${choose('pastSide',pickOptions(all.filter(r=>!historyJob||role(r.p)===historyJob).map(r=>sideOf(r.p)),'全部位置'),historySide)}${starButton(name)}${button('growthPng','保存战绩图')}</div>`;
 for(const r of rows)for(const [title] of r.awards)badges.set(title,(badges.get(title)||0)+1);
 const dates=[...new Set(rows.map(r=>r.match))];
 const windows=[5,10].map(n=>rows.filter(r=>dates.slice(-n).includes(r.match)));
 const sums=windows.map(w=>stats(w.map(r=>r.p)));
 const ranks=showRanks===name&&rows.every(r=>matchLoaded(r.match))?grid(['场次','帮会','职业',labelOf(k),'同职排名'],rows.map(r=>[E(historyMatchLabel(r)),E(r.guild),E(role(r.p)),duelValue(k,r.p[k]),rankingOf(r.p,context(getGuild(db[r.match],r.guild).players),k)])):button('ranks','查看同职排名变化');
 return filters+panel('个人成长 · '+name,grid(['指标','历史最高','最高所在场次',...windows.map((w,i)=>`近${i?10:5}场均值（实有${Math.min(dates.length,i?10:5)}场）`)],metrics.map(([key,n])=>{
  const high=Math.max(...rows.map(r=>r.p[key])),peaks=rows.filter(r=>r.p[key]===high);
  return [n,duelValue(key,high),E(historyMatchLabel(peaks.at(-1)))+(peaks.length>1?` 等${peaks.length}条`:''),...windows.map((w,i)=>duelValue(key,sums[i][key]/w.length))]
 }))+`<div class="tools"><b>称号记录</b>${[...badges].map(([n,c])=>`${E(n)} × ${c}`).join('　')||'暂无'} </div><div class="tools">${labelOf(k)} · 按趋势指标排名 ${ranks.startsWith('<button')?ranks:''}</div>${ranks.startsWith('<div')?ranks:''}`,'最高值按数值记录，承伤、重伤排名从少到多。仅计实际参战，跨帮同名按记录平均。暂配位置以战报标记为准。')
}

function saveTable(root,title,subtitle){
 const table=root.querySelector('table');
 const rows=[...table.rows].map(row=>[...row.cells].filter(c=>!c.hidden).map(c=>({text:c.innerText.replace(/\n/g,' · '),span:c.colSpan,color:getComputedStyle(c).color})));
 const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
 c.font='15px sans-serif';
 const widths=rows[0].map((_,i)=>Math.max(85,...rows.filter(r=>r.length===rows[0].length).map(r=>Math.ceil(c.measureText(r[i].text).width)+35)));
 const w=Math.max(840,widths.reduce((a,b)=>a+b,0)+40),h=125+rows.length*40,scale=Math.min(2,8000/w,8000/h);
 canvas.width=w*scale;canvas.height=h*scale;c.scale(scale,scale);
 c.fillStyle='#fff';c.fillRect(0,0,w,h);c.fillStyle='#242b3c';c.fillRect(0,0,w,80);
 c.fillStyle='#fff';c.font='bold 21px sans-serif';c.fillText(title,20,32,w-40);c.font='15px sans-serif';c.fillText(subtitle,20,61,w-40);
 c.textAlign='center';c.textBaseline='middle';
 rows.forEach((row,i)=>{
  let x=20,col=0;
  c.fillStyle=!i?'#e5ebfa':i%2?'#fff':'#f5f7fb';c.fillRect(0,80+i*40,w,40);
  for(const cell of row){
   const width=widths.slice(col,col+cell.span).reduce((a,b)=>a+b,0);
   c.fillStyle=cell.color;c.fillText(cell.text,x+width/2,100+i*40,width-8);col+=cell.span;x+=width
  }
 });
 c.fillStyle='#556177';c.fillText('逆水寒手游帮战复盘中心 · 伤害、卸甲、治疗、承伤以万为单位 · * 暂配',w/2,h-22);
 canvas.toBlob(blob=>blob?saveFile(title+'.png',blob,'image/png'):alert('图片生成失败，请缩小范围重试。'))
}
function applyFields(){
 for(const table of document.querySelectorAll('#view .player-table')){
  const heads=[...table.rows[0].cells],n=heads.findIndex(c=>['玩家ID','玩家ID / 称号','玩家'].includes(c.innerText));
  if(n>=0)heads[n].classList.add('pin');
  if(table.rows.length>7)table.parentElement.classList.add('long-list');
  if(heads.length<metrics.length+2)continue;
  for(const row of table.rows){
   if(row.cells.length<=metrics.length)continue;
   for(const [i,[k]] of metrics.entries())row.cells[row.cells.length-metrics.length+i].hidden=hiddenFields.has(k)
  }
 }
 for(const el of document.querySelectorAll('#view [data-history-name].player-link'))el.classList.toggle('starred',stars.has(el.dataset.historyName));
}
function afterView(){
 savePref('view',currentState());
 $('fieldBtn').hidden=!([0,1,2,3,5].includes(tab));
 $('starBtn').textContent='★ 关注'+(stars.size?' '+stars.size:'');
 applyFields();
 if(tab===1||tab===2)for(const head of document.querySelectorAll('#view .panel:has(.player-table) h3')){
  head.insertAdjacentHTML('beforeend','<button class="group-link no-print" data-action="picture">保存战绩图</button>')
 }
 if(tab===3||tab===2)$('view').insertAdjacentHTML('beforeend',contribution(selected(),tab===3));

}
function showFields(){
 popup('玩家表格显示字段',`<p class="small">默认全部显示。仅调整页面展示，原始数据与 CSV 保持完整。</p><div class="tools">${metrics.map(([k,n])=>`<label><input type="checkbox" data-field="${k}" ${hiddenFields.has(k)?'':'checked'}>${n}</label>`).join('')}</div>${button('resetFields','恢复全部字段')}`)
}
function bindExtras(){
 window.addEventListener('hashchange',()=>{
  if(location.hash.startsWith('#view=')){
   $('quick').close(); restoreState();render();window.scrollTo(0,0)
  }
 });
 window.addEventListener('scroll',()=>{$('goTop').hidden=window.scrollY<480},{passive:true});
 document.addEventListener('change',e=>{
  const el=e.target,v=el.value;
  if(el.dataset.field){
   if(!el.checked&&hiddenFields.size===metrics.length-1){el.checked=true;return}
   if(el.checked)hiddenFields.delete(el.dataset.field);else hiddenFields.add(el.dataset.field);
   savePref('fields',[...hiddenFields]);applyFields();savePref('view',currentState());return
  }
  switch(el.id){
   case 'peerJob':peerJob=v;peerSide='';peerSet.clear();return peers();
   case 'peerSide':peerSide=v;peerSet.clear();return peers();
   case 'leagueKey':leagueKey=v;break;
   case 'archiveKey':archiveKey=v;break;
   case 'archiveOpponent':archiveOpponent=v;break;
   case 'pastJob':historyJob=v;historySide='';break;
   case 'pastSide':historySide=v;break;
   default:return
  }
  render()
 });
 document.addEventListener('click',async e=>{
  const el=e.target.closest('button');
  if(!el)return;
  const d=el.dataset,box=$('quick');
  if(d.full){box.close();openHistory(d.full);$('nav').scrollIntoView();return}
  if(d.person)return person(d.person);
  if(d.star){
   if(stars.has(d.star))stars.delete(d.star);else stars.add(d.star);
   const ok=savePref('stars',[...stars]);el.textContent=stars.has(d.star)?'★ 已关注':'☆ 关注';
   $('starBtn').textContent='★ 关注'+(stars.size?' '+stars.size:'');applyFields();
   if(el.closest('.star-row'))favorites();
   if(!ok)alert('当前浏览器无法保存，关注仅本次有效。');
   return
  }
  if(d.peer){if(peerSet.has(d.peer))peerSet.delete(d.peer);else peerSet.add(d.peer);return peers()}
  if(d.multi){multi=d.multi;return render()}
  switch(d.action){
   case 'close':box.close();break;
   case 'top':window.scrollTo(0,0);break;
   case 'stars':favorites();break;
   case 'fields':showFields();break;
   case 'resetFields':hiddenFields.clear();savePref('fields',[]);applyFields();savePref('view',currentState());showFields();break;
   case 'peers':peerMatch=-1;peers();break;
   case 'league':multi='league';tab=4;render();break;
   case 'share':{
    const url=shareURL();
    popup('分享当前页',`<p>链接包含当前场次、页面和筛选条件，不含关注名单。</p><input id="copyLink" aria-label="分享链接" style="width:100%;padding:10px" readonly value="${E(url)}"><div class="tools">${button('copy','复制链接')}<a target="_blank" rel="noopener" href="${E(url)}">打开分享页 ↗</a><span id="copyStatus" role="status"></span></div>`);
    $('copyLink').select();
    try{await navigator.clipboard.writeText(url);if($('copyStatus'))$('copyStatus').textContent='已复制，可直接粘贴'}catch{if($('copyStatus'))$('copyStatus').textContent='请长按链接复制'}
    break
   }
   case 'copy':{
    $('copyLink').select();
    try{await navigator.clipboard.writeText($('copyLink').value);$('copyStatus').textContent='已复制，可直接粘贴'}catch{$('copyStatus').textContent='请长按链接复制'}
    break
   }
   case 'picture':{
    const root=el.closest('.panel');
    saveTable(root,gid+' · '+root.querySelector('h3').firstChild.textContent.trim(),fixtures[mid].label);break
   }
   case 'portrait':saveTableForPeople();break;
   case 'growthPng':saveTable($('view').querySelector('.extra'),historyName+' · 个人成长',[historyJob||'全部职业',historySide||'全部位置','近场均值与历史最高'].join(' · '));break;
   case 'ranks':{
    const name=historyName;el.disabled=true;el.textContent='正在计算排名…';
    try{await loadArchive(growthRecords(name).map(r=>r.match),renderToken);if(tab===6&&historyName===name){showRanks=name;render()}}
    catch{el.disabled=false;el.textContent='排名读取失败，点击重试'}
   }
  }
 })
}
function saveTableForPeople(){
 const root=$('portrait');
 for(const card of root.querySelectorAll('.panel'))saveTable(card,root.firstElementChild.textContent+' · '+card.querySelector('h3').innerText,card.querySelector('.tools').innerText)
}

