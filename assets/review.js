'use strict';
const privateMode=typeof privateArchive!=='undefined';
const archiveTypes=new Map([['guild','帮会约战'],['official','正式联赛']]);
if(privateMode)archiveTypes.set('practice','个人约战');
const requestedType=privateMode?'practice':new URLSearchParams(location.search||'').get('arena');
const arenaType=archiveTypes.has(requestedType)?requestedType:'guild';
const arenaTitle=archiveTypes.get(arenaType);
const arenaRoot=arenaType==='guild'?'data':'data/'+arenaType;
const toolsKey='nsh.v3.'+(arenaType==='guild'?'':arenaType+'.');
function readPref(key,fallback){
 if(privateMode)return fallback;
 try{return JSON.parse(localStorage.getItem(toolsKey+key))??fallback}catch{return fallback}
}
function savePref(key,value){
 if(privateMode)return true;
 try{localStorage.setItem(toolsKey+key,JSON.stringify(value));return true}catch{return false}
}
const stars=new Set(readPref('stars',[]));
let multi='pair',leagueKey='kill',historyJob='',historySide='',historyOwner='',showRanks='',snapshot='',peerSide='';
// Only infer a broad position. Never manufacture a squad assignment.
function inferredPosition(p){
 if(healer(p)||role(p)==='鸿音待确认')return '未判定';
 const siege=p.tower+p.break,combat=p.damage+p.armor;
 if(Math.max(siege,combat)<1000000)return '未判定';
 if(siege>=1.25*combat)return '进攻';
 if(combat>=1.25*siege)return '防守';
 if(p.tower>3000000)return '进攻';
 return '未判定'
}
const sideOf=p=>squadNames[p.squad]?groupOf(p.squad).slice(0,2):inferredPosition(p);
const positionLabel=p=>sideOf(p)==='未判定'?'未判定':sideOf(p)+'（推断）';
const placement=p=>(squadNames[p.squad]?.split(' / ')[0]||positionLabel(p))+(p.note?'（暂配）':'');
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
 return {archiveOpponent,archiveKey,path:db[mid].path,gid,tab,sortKey,dir,scope,rankFilters,search,jobFilter,versusRoleFilter,versusGuildFilter,duelMetric,duelMode,duelJob,compareSearch,archiveType,base:reportAt(compareId)?.path,multi,leagueKey,historyQuery,historyName,historyMetric,historyJob,historySide,hide:[...hiddenFields]}
}
const hiddenFields=new Set(readPref('fields',[]));
function restoreState(){
 let state=readPref('view',{}),shared=!privateMode&&location.hash.startsWith('#view=');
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

 compareSearch=str('compareSearch');compareId=db.findIndex(m=>m.path===state.base);pendingBase=compareId<0&&state.tab===4&&state.multi==='pair'?str('base'):'';archiveType=!privateMode&&archiveTypes.has(state.archiveType)?state.archiveType:'';
 multi=['league','archive'].includes(state.multi)?state.multi:'pair';
 leagueKey=labelOf(state.leagueKey)?state.leagueKey:'kill';
 historyName=str('historyName');historyQuery=str('historyQuery');historyOwner=historyName;
 historyJob=str('historyJob');historySide=str('historySide');
 if(tab===6&&labelOf(state.historyMetric))snapshot=state.historyMetric;
 if(Array.isArray(state.hide)){hiddenFields.clear();for(const k of state.hide)if(labelOf(k)&&hiddenFields.size<metrics.length-1)hiddenFields.add(k)}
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
 const match=reportAt(index),groups=match.guilds.filter(g=>(!guild||g.name===guild)&&g.players.some(p=>p.name===name));
 if(!groups.length){$('quick').close();openHistory(name);$('nav').scrollIntoView();return}
 const cards=groups.map(g=>{
  const p=g.players.find(x=>x.name===name),ctx=context(g.players),mean=ctx.means[role(p)];
  return panel(`${g.name} · ${role(p)} · ${placement(p)}`,`<div class="tools">${tags(p,ctx)||'本场暂无称号'}</div>`+scoreDetail(match,g,p)+grid(['指标','本场','同职排名','同职均值','与均值差'],metrics.map(([k,n])=>{
   const avg=mean.sum[k]/mean.count;
   return [n,`<b class="${color(p,k,ctx)}">${duelValue(k,p[k])}</b>`,rankingOf(p,ctx,k),duelValue(k,avg),diffValue(k,p[k]-avg)]
  })),'本场同帮同职业排名，并列同名次。承伤、重伤按从少到多排列。')
 }).join('');
 popup(name,`<div class="tools">${starButton(name)}${historyLink(name)}</div><div><b>${E(name)} · ${E(historyMatchLabel({match:index}))}</b>${cards}</div><div id="recent">读取近期战绩…</div>`);
 const target=$('recent');
 try{
  const entry=(await loadCatalog()).find(x=>x.name===name),records=(await loadPerson(entry)).filter(included).slice(-5);
  if(!records.length){target.textContent='暂无计入统计的记录';return}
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
const peerDuties=new Set();
function teamDuty(p){
 if(!squadNames[p.squad]){
  const side=inferredPosition(p);
  return side==='进攻'?'进攻拆塔':side==='防守'?'防守打人':'未判定'
 }
 if(p.note&&inferredPosition(p)!==sideOf(p))return '暂配';
 const team=squadNames[p.squad];
 if(team.includes('保镖队'))return '进攻保镖';
 if(/塔前队|塔后队/.test(team))return '进攻拆塔';
 return team.startsWith('防守')?'防守打人':'未分队'
}
let analysisScope='own',analysisKey='';
function resetPeers(){
 peerDuties.clear();peerSide=''
}
function jobView(){
 const key=JSON.stringify([mid,gid,jobFilter,analysisScope]);
 if(key!==analysisKey){resetPeers();analysisKey=key}
 const gs=db[mid].guilds,groups=gs.filter(g=>analysisScope==='both'||(g.name===gid)===(analysisScope==='own'));
 const all=groups.flatMap(g=>g.players.map(p=>({p,g,duty:teamDuty(p)})));
 const jobs=[...new Set(all.map(x=>role(x.p)))].sort((a,b)=>a.localeCompare(b,'zh'));
 if(!jobs.includes(jobFilter))jobFilter='';
 analysisKey=JSON.stringify([mid,gid,jobFilter,analysisScope]);
 const same=all.filter(x=>!jobFilter||role(x.p)===jobFilter);
 const entries=same.filter(x=>(!peerSide||sideOf(x.p)===peerSide)&&(!peerDuties.size||peerDuties.has(x.duty)));
 const controls=`<div class="filters job-picker">${['',...jobs].map(j=>`<button data-job-filter="${E(j)}" class="${j===jobFilter?'active':''}" aria-pressed="${j===jobFilter}">${E(j||'全部')} <span>${j?all.filter(x=>role(x.p)===j).length:all.length}</span></button>`).join('')}</div>
 <div class="panel analysis-tools"><div class="tools">${[['own','己方'],['other','对方'],['both','双方']].slice(0,gs.length>1?3:1).map(([id,n])=>`<button data-analysis-scope="${id}" aria-pressed="${analysisScope===id}">${n}</button>`).join('')}
 <label>位置 ${choose('peerSide',pickOptions(same.map(x=>sideOf(x.p)),'全部位置'),peerSide)}</label></div>
 <div class="tools duty-bar"><b>职责可多选</b>${['','进攻拆塔','进攻保镖','防守打人','暂配','未判定'].map(d=>{
 const count=d?same.filter(x=>x.duty===d).length:same.length;
 return count?`<button data-duty="${d}" aria-pressed="${d?peerDuties.has(d):!peerDuties.size}">${d||'全部'} ${count}</button>`:''
 }).join('')}</div></div>`;
 const hint=same.some(x=>!squadNames[x.p.squad])?'<div class="foot">无排班时按伤害推断攻防。建筑伤害加破塔卸甲与人伤加人伤卸甲相比，较高项至少 100 万且领先至少 25% 时按较高项归类。仍无法判定时，建筑伤害超过 300 万（不含破塔卸甲）计为进攻。治疗和证据不足者保留未判定，保镖仅按排班识别。</div>':'';
 const ctxs=new Map(groups.map(g=>[g,context(g.players)]));
 const ranks=jobs.map(j=>groups.map(g=>{
 const ls=entries.filter(x=>x.g===g&&role(x.p)===j).map(x=>x.p);
 if(!ls.length)return '';
 const ctx=ctxs.get(g),mean=ctx.means[j];
 return `<div class="panel"><h3 class="${g===gs[0]?'duel-blue':'duel-red'}">${E(j)} · ${E(g.name)} <span>${ls.length} 人</span></h3>${table(orderedMetric(ls),ctx,{total:true,ranking:true,group:true,owner:g})}<div class="foot">全帮同职均值　${metrics.filter(([k])=>!(healer(ls[0])&&output.has(k))&&!(!healer(ls[0])&&k==='heal')).map(([k,n])=>n+' '+fmt(k,mean.sum[k]/mean.count)).join('　·　')}</div></div>`
 }).join('')).join('');
 $('view').innerHTML=controls+hint+'<div class="note">星号表示小队待确认，攻防数据与暂排一致时计入对应职责。职责可多选。均值按各帮全体同职业玩家计算。</div>'+ranks
}
function selectDuty(d){
 const same=db[mid].guilds.filter(g=>analysisScope==='both'||(g.name===gid)===(analysisScope==='own')).flatMap(g=>g.players.filter(p=>!jobFilter||role(p)===jobFilter).map(p=>({p,duty:teamDuty(p)})));
 if(d===null){
  peerDuties.clear();
  if(peerSide)for(const x of same)if(sideOf(x.p)===peerSide)peerDuties.add(x.duty)
 }else if(!d){peerSide='';peerDuties.clear()}
 else{
  if(peerSide&&!same.some(x=>x.duty===d&&sideOf(x.p)===peerSide))peerSide='';
  if(peerDuties.has(d))peerDuties.delete(d);else peerDuties.add(d);
  if(!peerDuties.size)peerSide=''
 }
 render()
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
 const winner=sides.find(x=>x.guild===(m.settlement.winner||m.winner));
 const result=winner?`<strong class="match-winner">${E(winner.guild)}获胜</strong>`:'';
 const cells=sides.map(x=>[E(x.guild),outcome(m,x.guild),x.flag.toFixed(1)+'%',x.towers+' 座',x.eliminations,x.morale,x.resources.toLocaleString('zh-CN'),x.big,x.small,x.lastHit?`<button class="player-link" data-full="${E(x.lastHit)}">${E(x.lastHit)}</button>`:x.big?'未收录':'—']);
 return `<section id="settle" class="panel settlement"><h2><span>本场结算</span>${result}<small>灭敌按游戏结算，击杀按战报统计</small></h2>${grid(['帮会','胜负','大旗血量','剩余防御塔','灭敌数量','士气等级','资源获取','大龙','小龙','镇 · 大龙尾刀'],cells)}</section>`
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
 const list=archiveIndices().filter(i=>!archiveType||(i<db.length?arenaType:otherType)===archiveType).map(i=>{
  const m=reportAt(i),own=archiveGuild(m),others=m.guilds.filter(g=>g!==own);
  return {i,own,opp:others.map(g=>g.name).join('、'),players:own.players,others}
 });
 if(!list.some(r=>r.opp===archiveOpponent))archiveOpponent='';
 const rows=list.filter(r=>!archiveOpponent||r.opp===archiveOpponent);
 const counts=new Map(),jobs=new Set(),k=archiveKey;
 for(const {players} of rows)for(const p of players){jobs.add(role(p));counts.set(p.name,(counts.get(p.name)||0)+1)}
 const data=rows.map(r=>({...r,s:stats(r.players),other:stats(r.others.flatMap(g=>g.players))}));
 return panel(`${gid} · 历史交战`, `<div class="tools">${privateMode?'':choose('archiveType',[['','全部场次'],['official','正式联赛'],['guild','帮会约战']],archiveType)} 对手 ${choose('archiveOpponent',pickOptions(list.map(r=>r.opp),'全部帮会'),archiveOpponent)} 指标 ${choose('archiveKey',metrics,k)} · ${rows.length} 场</div>`+
 grid(['场次','对手','胜负','人数',E(gid)+' · '+labelOf(k),'对方','差值','本帮较上场','击杀','人伤','建筑伤害','重伤'],data.map(({i,opp,players,s,other},j)=>[E(archiveLabel(i)),E(opp),outcome(reportAt(i),archiveGuild(reportAt(i)).name),players.length,duelValue(k,s[k]),duelValue(k,other[k]),diffValue(k,s[k]-other[k]),j?diffValue(k,s[k]-data[j-1].s[k]):'—',...['kill','damage','tower','death'].map(x=>duelValue(x,s[x]))])),'胜负来自游戏结算，未收录的场次不推断。')+
 panel('职业配置变化',grid(['场次',...[...jobs].map(E)],rows.map(r=>[E(archiveLabel(r.i)),...[...jobs].map(j=>r.players.filter(p=>role(p)===j).length)])))+
 panel('成员出勤 · 按参战次数排列',grid(['玩家','参战次数','出勤率'],[...counts].sort((a,b)=>b[1]-a[1]).map(([n,c])=>[`<button class="player-link" data-full="${E(n)}">${E(n)}</button>`,c,shareOf(c,rows.length)])),'出勤率按筛选范围内该帮会全部场次计算，未区分入帮时间。')
}
function multiView(ps,ctx){
 const nav=`<div class="tools panel multi-tabs">${[['pair','两场对比'],...(arenaType==='official'?[]:[['league','整组复盘']]),['archive',arenaType==='practice'?'个人约战档案':'帮会档案']].map(([v,title])=>`<button data-multi="${v}" aria-pressed="${multi===v}">${title}</button>`).join('')}<span class="small">当前帮会 · ${E(gid)}${!privateMode&&guildAliases.has(gid)?'　已合并仗剑、降临、降临♡':''}</span></div>`;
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
 const all=playerCache.get(name).filter(included);
 if(historyOwner!==name){historyOwner=name;historyJob=historySide=showRanks=''}
 if(!all.some(r=>role(r.p)===historyJob))historyJob='';
 const jobs=all.filter(r=>!historyJob||role(r.p)===historyJob);
 if(!jobs.some(r=>sideOf(r.p)===historySide))historySide='';
 return jobs.filter(r=>!historySide||sideOf(r.p)===historySide)
}
function growth(name,rows,k){
 const all=playerCache.get(name).filter(included),badges=new Map();
 const filters=`<div class="tools panel">历史职业 ${choose('pastJob',pickOptions(all.map(r=>role(r.p)),'全部职业'),historyJob)} 位置 ${choose('pastSide',pickOptions(all.filter(r=>!historyJob||role(r.p)===historyJob).map(r=>sideOf(r.p)),'全部位置'),historySide)}${starButton(name)}</div>`;
 for(const r of rows)for(const [title] of r.awards)badges.set(title,(badges.get(title)||0)+1);
 const dates=[...new Set(rows.map(r=>r.match))];
 const windows=[5,10].map(n=>rows.filter(r=>dates.slice(-n).includes(r.match)));
 const sums=windows.map(w=>stats(w.map(r=>r.p)));
 const ranks=showRanks===name&&rows.every(r=>matchLoaded(r.match))?grid(['场次','帮会','职业',labelOf(k),'同职排名'],rows.map(r=>[E(historyMatchLabel(r)),E(r.guild),E(role(r.p)),duelValue(k,r.p[k]),rankingOf(r.p,context(getGuild(reportAt(r.match),r.guild).players),k)])):button('ranks','查看同职排名变化');
 return filters+panel('个人成长 · '+name,grid(['指标','历史最高','最高所在场次',...windows.map((w,i)=>`近${i?10:5}场均值（实有${Math.min(dates.length,i?10:5)}场）`)],metrics.map(([key,n])=>{
  const high=Math.max(...rows.map(r=>r.p[key])),peaks=rows.filter(r=>r.p[key]===high);
  return [n,duelValue(key,high),E(historyMatchLabel(peaks.at(-1)))+(peaks.length>1?` 等${peaks.length}条`:''),...windows.map((w,i)=>duelValue(key,sums[i][key]/w.length))]
 }))+`<div class="tools"><b>称号记录</b>${[...badges].map(([n,c])=>`${E(n)} × ${c}`).join('　')||'暂无'} </div><div class="tools">${labelOf(k)} · 按趋势指标排名 ${ranks.startsWith('<button')?ranks:''}</div>${ranks.startsWith('<div')?ranks:''}`,'最高值按数值记录，承伤、重伤排名从少到多。仅计实际参战，同名按勾选记录平均。暂配位置以战报标记为准。')
}

function applyFields(){
 const tables=[...document.querySelectorAll('#view .player-table')];
 if(tab===2||tab===3){
  const summary=document.querySelector?.('#view > .panel:first-child table');
  if(summary)tables.push(summary);
 }
 for(const table of tables){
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
 const fieldTarget={0:'#view > .filters',1:'#view .analysis-tools .tools',2:'#group-summary > h2',3:'#view > .panel:first-child > h2',5:'#versusRank > h2'}[tab];
 const heading=fieldTarget&&document.querySelector?.(fieldTarget);
 if(heading&&!heading.querySelector('[data-action="fields"]')){
  if(heading.tagName==='H2'){
   heading.style.display='flex';
   heading.style.alignItems='center';
   heading.style.flexWrap='wrap';
  }
  heading.insertAdjacentHTML('beforeend','<button type="button" data-action="fields" style="margin-left:auto;font-size:13px;font-weight:500">显示字段</button>');
 }
 $('starBtn').textContent='★ 关注'+(stars.size?' '+stars.size:'');
 applyFields();
 if(tab===3||tab===2)$('view').insertAdjacentHTML('beforeend',contribution(selected(),tab===3));

}
function showFields(){
 popup('玩家表格显示字段',`<p class="small">默认全部显示。仅调整页面展示，原始数据与 CSV 保持完整。</p><div class="tools">${metrics.map(([k,n])=>`<label><input type="checkbox" data-field="${k}" ${hiddenFields.has(k)?'':'checked'}>${n}</label>`).join('')}</div>${button('resetFields','恢复全部字段')}`)
}
function bindExtras(){

 window.addEventListener('hashchange',()=>{
  if(!privateMode&&location.hash.startsWith('#view=')){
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
   case 'peerSide':peerSide=v;return selectDuty(null);
   case 'leagueKey':leagueKey=v;break;
   case 'archiveKey':archiveKey=v;break;
   case 'archiveType':archiveType=v;archiveOpponent='';break;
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
  if(d.board){
   boardDuty=d.board;
   const board=$('scoreBoard');board.outerHTML=scoreBoard(...db[mid].guilds);return
  }
  if(d.scoreMatch!==undefined){
   el.disabled=true;
   try{
    const index=Number(d.scoreMatch);
    await loadMatch(index);
    if(el.isConnected)await person(d.scorePlayer,d.scoreGuild,index)
   }catch{el.textContent='重试评分'}finally{el.disabled=false}
   return
  }
  if(d.summaryOrder){
   summaryDir=summaryKey===d.summaryOrder?-summaryDir:(d.summaryOrder==='death'?1:-1);
   summaryKey=d.summaryOrder;return render()
  }
  if(d.scoreSort!==undefined){scoreOrder=scoreOrder===-1?1:-1;return render()}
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
  if(d.analysisScope){analysisScope=d.analysisScope;return render()}
  if(d.duty!==undefined)return selectDuty(d.duty)
  if(d.multi){multi=d.multi;return render()}
  switch(d.action){
   case 'close':box.close();break;
   case 'top':window.scrollTo(0,0);break;
   case 'stars':favorites();break;
   case 'fields':showFields();break;
   case 'resetFields':hiddenFields.clear();savePref('fields',[]);applyFields();savePref('view',currentState());showFields();break;
   case 'peers':tab=1;analysisScope='both';jobFilter=d.analysis||versusRoleFilter||'';resetPeers();render().then(()=>$('nav').scrollIntoView());break;
   case 'league':multi='league';tab=4;render();break;
   case 'ranks':{
    const name=historyName;el.disabled=true;el.textContent='正在计算排名…';
    try{await loadArchive(growthRecords(name).map(r=>r.match),renderToken);if(tab===6&&historyName===name){showRanks=name;render()}}
    catch{el.disabled=false;el.textContent='排名读取失败，点击重试'}
   }
  }
 })
}


const navCopy=[
 ['帮内排名','按击杀、伤害或评分排序'],['职业分析','选职业，对比拆塔、保镖和防守'],['战团战绩','看进攻和防守各团明细'],['小队战绩','查分队、队友和小队合计'],['多场复盘','对比两场表现和阵容变化'],['双方对比','看胜负、推塔和职业差距'],['查个人战绩','输入名字查历次表现和评分']
];
function reportNav(teams){
 return navOrder.map(i=>{
 const locked=!teams&&[2,3].includes(i);
 return `<button data-tab="${i}" class="${tab===i?'active':''}" ${tab===i?'aria-current="page"':''} ${locked?'disabled':''}><b>${navCopy[i][0]}</b><small>${locked?'该帮会暂无分队资料':navCopy[i][1]}</small></button>`
 }).join('')
}
const scoreRules={
 进攻:{tower:.74,break:.20,damage:.10},
 防守:{damage:.45,armor:.20},
 治疗:{heal:.49}
};
function scoreRole(p){
 if(healer(p))return '治疗';
 if(role(p)==='鸿音待确认')return '';
 if(p.job==='玄机'){
  if(p.tower>0&&p.tower>=1.25*p.damage)return '进攻';
  if(p.damage>0&&p.damage>=1.25*p.tower)return '防守';
  return p.kill>=10?'防守':'进攻'
 }
 const side=sideOf(p);
 return side==='进攻'||side==='防守'?side:''
}
const ratings=new WeakMap();
function rating(m,g,p){
 if(ratings.has(p))return ratings.get(p);
 const duty=scoreRole(p),heal=duty==='治疗',tank=p.job==='铁衣';
 const result={duty,parts:[],total:null};
 ratings.set(p,result);
 if(!duty)return result;
 const rates={...scoreRules[duty],kill:(heal||tank) ? .60:.80,assist:heal ? .004:.01,taken:.025,revive:.16,burn:.025,death:heal?-.80:tank?-.56:-.40};
 if(role(p)==='奶鸿')rates.heal=.61;
 // Keep raw integer stats and thousandths of a coefficient until the final division.
 let sum=0;
 for(const [k,rate] of Object.entries(rates)){
  const large=['damage','tower','armor','break','heal','taken'].includes(k);
  const scaled=p[k]*Math.round(rate*1000)*(large?1:1000000);
  sum+=scaled;
  result.parts.push({k,rate,large,points:scaled/1e9})
 }
 result.total=sum/1e9;
 return result
}
function scoreText(r){
 return r.total===null?'—':r.total.toFixed(2)
}
let scoreOrder=0,squadSorted=false,summaryKey='',summaryDir=-1;
function scoreCell(g,p){
 const r=rating(db[mid],g,p);
 return `<td><button class="player-link rating-link" data-guild="${E(g.name)}" data-history-name="${E(p.name)}" title="查看评分依据">${scoreText(r)}</button></td>`
}
function scoreDetail(m,g,p){
 const r=rating(m,g,p),d=r.duty;
 const auto=p.job==='玄机';
 const base=!d?'职责待确认':auto?'数据判定 · 保留原分队':healer(p)?role(p):p.job==='铁衣'?'铁衣 · '+placement(p):placement(p);
 const kda=(p.kill+p.assist)/Math.max(1,p.death);
 const summary=`<div class="score-head"><div><small>${d||'未判定'}评分 · V9.2</small><strong>${scoreText(r)}</strong><small>${E(base)}</small></div><div><small>击杀 / 助攻 / 重伤</small><b>${p.kill} / ${p.assist} / ${p.death}</b><small>KDA ${kda.toFixed(2)} · 分母最低为 1</small></div></div>`;
 const details=!d?'':`<details class="score-formula"><summary>评分明细与公式</summary>${auto?'<p>玄机按战绩评分。塔伤达到人伤的 1.25 倍算进攻，人伤达到塔伤的 1.25 倍算防守。两项接近或均为零时，击杀满 10 算防守，否则算进攻。</p>':''}<p>各项数值乘系数后相加，重伤扣分。伤害、卸甲、治疗和承伤每 100 万计 1 单位，其余按次。总分用原始数据计算，显示时四舍五入。</p>${grid(['指标','本场','系数','得分'],r.parts.map(({k,rate,large,points})=>[labelOf(k),large?(p[k]/1e6).toFixed(3)+' 百万':p[k],rate,(points>0?'+':'')+points.toFixed(2)]))}<p>下方均值仅供对比，不参与评分。KDA 不重复计分。</p></details>`;
 const axes=healer(p)?['heal','revive','assist','taken','death']:d==='防守'?['damage','kill','armor','assist','death']:['tower','break','damage','kill','death'];
 const ls=g.players.filter(x=>role(x)===role(p));
 function chart(){
  const sums=stats(ls),avg=k=>sums[k]/ls.length;
  const pt=(j,radius)=>[110+radius*Math.sin(j*2*Math.PI/5),95-radius*Math.cos(j*2*Math.PI/5)].map(n=>n.toFixed(1)).join(',');
  const polygon=f=>axes.map((k,j)=>pt(j,57*f(k))).join(' ');
  const labels=axes.map((k,j)=>{const [x,y]=pt(j,78).split(',');return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${labelOf(k)}</text>`}).join('');
  const scale=k=>Math.max(1,avg(k),p[k]);
  return `<div class="score-plot"><svg viewBox="0 0 220 175" role="img" aria-label="五维原值比较">${[.33,.66,1].map(n=>`<polygon points="${polygon(()=>n)}" fill="none" stroke="#d6dfed"/>`).join('')}<polygon points="${polygon(k=>avg(k)/scale(k))}" fill="#dc895922" stroke="#c36a37" stroke-dasharray="4 2"/><polygon points="${polygon(k=>p[k]/scale(k))}" fill="#486bcd26" stroke="#4263b5" stroke-width="2"/>${labels}</svg><div><small>蓝线为本人，橙线为本帮同职业均值（${ls.length} 人）。百分比为相对均值的变化。各轴按较大值缩放，重伤越少越好。</small>${axes.map(k=>`<div class="score-row"><span>${labelOf(k)}</span><b>${duelValue(k,p[k])}</b><span>${avg(k)?new Intl.NumberFormat('zh-CN',{style:'percent',signDisplay:'exceptZero'}).format(p[k]/avg(k)-1):'—'}</span></div>`).join('')}</div></div>`
 }
 return summary+details+`<div class="score-chart"><div class="tools">本场同职业对比</div>${ls.length>1?chart():'<div class="foot">本帮该职业仅本人参战</div>'}</div>`
}
