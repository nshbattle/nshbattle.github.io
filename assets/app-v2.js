
'use strict';
const $=id=>document.getElementById(id), E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fetchJSON=async path=>{if(privateMode)return privateArchive.read(path);const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('读取失败 '+path+' ('+r.status+')');return r.json()};
const metrics=[['kill','击杀'],['assist','助攻'],['damage','人伤'],['armor','人伤卸甲'],['tower','建筑伤害'],['break','破塔卸甲'],['heal','治疗量'],['taken','承伤'],['death','重伤'],['revive','复活/清泉'],['burn','焚骨']];
const large=new Set(['damage','armor','tower','break','heal','taken']), output=new Set(['kill','damage','armor','tower','break','burn']);
const squadNames=['进攻一团 · 一队 / 塔后队','进攻二团 · 一队 / 塔前队','进攻一团 · 二队 / 塔前队','进攻二团 · 二队 / 塔后队','进攻一团 · 三队 / 保镖队','进攻二团 · 三队 / 保镖队','防守一团 · 一队','防守二团 · 三队','防守一团 · 二队','防守二团 · 四队'];
const ordered=(ps,i)=>ps.filter(p=>p.squad===i).sort((a,b)=>(a.slot??99)-(b.slot??99)||a.name.localeCompare(b.name,'zh'));
const groupNames=['进攻一团','进攻二团','防守一团','防守二团'], groupOf=i=>i<0?'待归队':i>=6?(i%2?'防守二团':'防守一团'):i%2?'进攻二团':'进攻一团';
const awardRules=[['攻城掠地','tower',''],['破军杀阵','damage','gold'],['千人斩','kill','gold'],['起死回生','revive','heal'],['焚骨扬灰','burn',''],['铁甲丹心','taken',''],['妙手回春','heal','heal'],['与虎添翼','assist','']];
const tabs=["帮内个人排名","职业分析","各战团战绩","各小队战绩","多场战绩对比","两帮战绩对比","玩家历史战绩"];
const navOrder=[5,0,1,2,3,4,6];
let db=[], mid=0, gid='仗剑', tab=5, scope='全帮', search='', filter='', sortKey='kill', dir=-1, compareId=-1;
let rankFilters={'职业':'','分团':'','小队':''};
function resetRankFilters(){rankFilters={'职业':'','分团':'','小队':''};scope='全帮';filter=''}
function rankFilterValue(p,k){return k==='职业'?role(p):k==='分团'?groupOf(p.squad):squadNames[p.squad]||'待归队'}
function setRankFilter(k,v,toggle=false){if(!Object.prototype.hasOwnProperty.call(rankFilters,k))return;const next=toggle&&rankFilters[k]===v?'':v;rankFilters[k]=next;if(next&&k==='分团')rankFilters['小队']='';if(next&&k==='小队')rankFilters['分团']='';}
function dutyIcon(p){
 const key=healer(p)?'heal':!squadNames[p.squad]?'':p.squad<6?'attack':'defend';
 if(!key)return '';
 const [label,color,path]={
  attack:['进攻','#c15b21','M2 2l5 1 11 12-3 3L3 7z M14 19l5-5 1.5 1.5-5 5z M17 19l2-2 4 4-2 2z M22 2l-1 5-5 5-3-3 4-6z M9 13l2 2-3 3-2-2z M4 14l6 6-1.5 1.5-6-6z M5 17l2 2-4 4-2-2z'],
  defend:['防守','#3475c5','M12 1 22 5v6q0 7-10 12Q2 18 2 11V5z M12 5v14q7-4 7-9V7z'],
  heal:['治疗（奶妈）','#099573','M9 2h6v7h7v6h-7v7H9v-7H2V9h7z']
 }[key];
 return `<svg class="duty-icon" data-duty="${key}" role="img" aria-label="${label}" width="15" height="15" viewBox="0 0 24 24" fill="${color}" fill-rule="evenodd" style="vertical-align:middle;margin-right:4px"><title>${label}</title><path d="${path}"/></svg>`;
}
function rankSquadLinks(p){const group=groupOf(p.squad),squad=rankFilterValue(p,'小队');if(!squadNames[p.squad])return rankFilterButton('分团','待归队');const label=squad.split(' / ')[0].split(' · ')[1];return '<span class="rank-squad-links">'+rankFilterButton('分团',group)+'<span class="rank-squad-separator">·</span>'+rankFilterButton('小队',squad,label)+'</span>'}
function rankFilterButton(k,v,label=v){return `<button type="button" class="role-filter-link ${rankFilters[k]===v?'active':''}" data-rank-kind="${E(k)}" data-rank-value="${E(v)}" aria-pressed="${rankFilters[k]===v}" title="点击筛选，再点取消">${E(label)}</button>`}
let versusRoleFilter='',versusGuildFilter='';
let duelJob='',duelMetric='kill',duelMode='value';
let compareSearch='',historyQuery='',historyName='',historyMetric='kill',historyMetricIdentity='';
let catalog=null,catalogPending=null,playerCache=new Map(),playerPending=new Map(),matchPending=new Map(),renderToken=0;
function message(s){$('msg').textContent=s;}
function getGuild(m=db[mid],name=gid){return m.guilds.find(g=>g.name===name)}
function role(p){
 if(p.job!=='鸿音')return p.job;
 if(['奶鸿','输出鸿音'].includes(p.roleOverride))return p.roleOverride;
 const attack=Math.max(p.tower,p.damage);
 if(p.heal>attack)return '奶鸿';
 if(attack>p.heal)return '输出鸿音';
 return '鸿音待确认';
}
function healer(p){return p.job==='素问'||role(p)==='奶鸿'}
function stats(ps){let result={};for(const [k] of metrics)result[k]=ps.reduce((a,p)=>a+p[k],0);return result}
function context(ps){let by={};for(const p of ps)(by[role(p)]??=[]).push(p);const means=Object.fromEntries(Object.entries(by).map(([k,v])=>[k,{count:v.length,sum:stats(v)}]));const awards=new Map(ps.map(p=>[p.name,[]]));for(const [n,k,c] of awardRules){let max=Math.max(0,...ps.map(p=>p[k]));if(max>0)for(const p of ps)if(p[k]===max)awards.get(p.name).push([n,c])}for(const p of ps)if(p.death>=10&&!healer(p)&&p.job!=='铁衣'&&role(p)!=='鸿音待确认')awards.get(p.name).push(['高伤亡','bad']);return {ps,by,means,awards}}
const reverseColor=k=>k==='death'||k==='taken';
function color(p,k,ctx){if(role(p)==='鸿音待确认'||(healer(p)&&output.has(k))||(!healer(p)&&k==='heal'))return '';let {count,sum}=ctx.means[role(p)],v=p[k]*count*5,a=sum[k];if(v>6*a)return reverseColor(k)?'down':'up';if(v<4*a)return reverseColor(k)?'up':'down';return ''}
function fmt(k,v){return large.has(k)?(v/1e4).toLocaleString('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1}):v.toLocaleString('zh-CN')}
function focus(g,k,p){
 if(p&&!g&&(tab===1||tab===0))g=squadNames[p.squad]?groupOf(p.squad):scoreRole(p);
 if(p&&healer(p))return k==='heal'||k==='taken'?'support-key':'';
 return g.startsWith('防守')&&['kill','damage'].includes(k)?'defense':g.startsWith('进攻')&&['tower','break'].includes(k)?'attack':''}
function tags(p,ctx){return (ctx.awards.get(p.name)||[]).map(([n,c])=>`<span class="tag ${c}">${n}</span>`).join('')}
function selected(){return getGuild()?.players||[]}
function hasTeams(){return selected().some(p=>p.squad>=0)}
function orderedMetric(ps){return [...ps].sort((a,b)=>dir*(a[sortKey]-b[sortKey])||a.name.localeCompare(b.name,'zh'))}
function activeMetric(k){return k===sortKey?'metric-selected':''}
function options(a,v){return a.map(([x,y])=>`<option value="${E(x)}" ${String(x)===String(v)?'selected':''}>${E(y)}</option>`).join('')}
function refreshSelectors(){$('match').innerHTML=fixtureOptions(fixtures.map((m,i)=>[i,m.label]),mid);if(!getGuild())gid=db[mid].guilds[0].name;$('guild').innerHTML=options(db[mid].guilds.map(g=>[g.name,g.name]),gid)}

async function loadMatch(i){const source=i<db.length?db:extraMatches;let m=reportAt(i);if(!m)throw Error('场次不存在');if(m.guilds.every(g=>Array.isArray(g.players)))return m;if(!matchPending.has(i)){const p=fetchJSON(m.path).then(r=>{if(r.file!==m.file||r.guilds.length!==m.guilds.length||r.guilds.some(g=>!m.guilds.some(x=>x.name===g.name&&x.count===g.count)||g.players.length!==g.count))throw Error('场次校验失败');return source[source===db?i:i-db.length]={...m,...r}}).finally(()=>matchPending.delete(i));matchPending.set(i,p)}return matchPending.get(i)}
function matchLoaded(i){return !!reportAt(i)?.guilds.every(g=>Array.isArray(g.players))}
// Keep catalog indices stable for lazy loading and player history.
let fixtures=[],series=[];
function groupMatches(matches){
 const buckets=new Map();
 const official=arenaType==='official';
 const button=document.querySelector?.('[data-action="league"]');
 if(button)button.hidden=official;
 fixtures=[];series=[];
 matches.forEach((m,i)=>{
  const day=m.file.match(/^(\d{4})(\d{2})(\d{2})_/);
  const date=day?day.slice(1).join('-'):'日期待核';
  const names=m.guilds.map(g=>g.name);
  const key=official?i:JSON.stringify([day?date:m.path,[...names].sort()]);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push({i,date,vs:names.join(' vs ')});
 });
 for(const list of buckets.values()){
  for(let n=0;n<list.length;n+=2){
   const pair=list.slice(n,n+2),ids=pair.map(x=>x.i);
   const group=list.length>2?'第'+(n/2+1)+'组 · ':'';
   const title=pair[0].date+' · '+group+pair[0].vs;
   series.push({title,ids});
   pair.forEach(({i,date,vs},k)=>{
    const clock=matches[i].file.match(/^\d{8}_([01]\d|2[0-3])([0-5]\d)(?:[0-5]\d)?_/);
    const time=clock?' '+clock[1]+':'+clock[2]:'';
    const round=!official&&list.length>1?' · 第'+(n+k+1)+'场':'';
    fixtures[i]={label:date+time+round+' · '+vs,peer:ids[1-k]};
   });
  }
 }
 series.sort((a,b)=>b.ids[0]-a.ids[0]);
}
function fixtureOptions(choices,value){
 return options([...choices].sort(([a],[b])=>b-a),value)
}
const guildAliases=new Set(['仗剑','降临','降临♡']);
let archiveType='',pendingBase='';
function archiveGuild(m){
 return getGuild(m,gid)||(!privateMode&&guildAliases.has(gid)?m.guilds.find(g=>guildAliases.has(g.name)):undefined)
}
function archiveIndices(){
 return db.concat(privateMode?[]:extraMatches).map((m,i)=>i).filter(i=>archiveGuild(reportAt(i)))
 .sort((a,b)=>reportAt(a).file.localeCompare(reportAt(b).file,'en',{numeric:true}))
}
function archiveLabel(i){
 if(privateMode)return fixtures[i].label;
 const type=i<db.length?arenaType:otherType;
 if(i<db.length)return archiveTypes.get(type)+' · '+fixtures[i].label;
 const m=reportAt(i),day=m.file.slice(0,8);
 const peers=extraMatches.filter(x=>x.file.startsWith(day)&&x.guilds.every(g=>getGuild(m,g.name)));
 return historyMatchLabel({match:i})+(type==='guild'&&peers.length>1?' · 第'+(peers.indexOf(m)+1)+'场':'')
}
function compareChoices(){
 const peer=fixtures[mid].peer;
 return archiveIndices().reverse().filter(i=>i!==mid).map(i=>[i,archiveLabel(i)]).sort(([a],[b])=>Number(b===peer)-Number(a===peer))
}
let displayedTab;
async function render(){if(arenaType==="official"&&multi==="league")multi="pair";const token=++renderToken;try{if(!db.length)return;if(!matchLoaded(mid)){$('view').innerHTML='<div class="panel empty">正在读取本场战报…</div>';await loadMatch(mid)}if(token!==renderToken)return;if(!getGuild())gid=db[mid].guilds[0].name;if(tab===4&&multi!=='league'&&!privateMode){await loadCatalog();if(token!==renderToken)return;if(pendingBase){compareId=db.concat(extraMatches).findIndex(m=>m.path===pendingBase);pendingBase=''}}if(tab===4&&multi==='archive'){await loadArchive(archiveIndices(),token)}else if(tab===4&&multi==='league'){const other=fixtures[mid].peer;if(other!==undefined)await loadMatch(other)}else if(tab===4){const choices=compareChoices();if(choices.length){if(!choices.some(([i])=>i===compareId))compareId=choices[0][0];if(!matchLoaded(compareId)){$('view').innerHTML='<div class="panel empty">正在读取对比场次…</div>';await loadMatch(compareId)}}}if(token!==renderToken)return;const before=dashboardMotion.capture();renderCore();afterView();
const changed=displayedTab!==undefined&&displayedTab!==tab;
displayedTab=tab;dashboardMotion.apply(before,changed);
if(typeof battleFilms!=='undefined'){
 if(tab===6||tab===4)battleFilms.show(null);
 else if(privateMode)privateArchive.showFilm?.(db[mid]);
 else battleFilms.show(db[mid].path);
}
if(changed && window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches){
 $('view').animate?.([{opacity:.45,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'})
}}catch(err){if(token===renderToken)$('view').innerHTML='<div class="panel empty">战报加载失败：'+E(err.message)+' <button data-retry="view">重试</button></div>'}}
const otherType=arenaType==='official'?'guild':'official';
let extraMatches=[];
const reportAt=i=>i<db.length?db[i]:extraMatches[i-db.length];
const historyScope=privateMode?arenaTitle:'帮会约战 + 正式联赛';
const omitKey='nsh.history.excluded.v1';
let excluded=new Set();
if(!privateMode)try{excluded=new Set(JSON.parse(localStorage.getItem(omitKey)||'[]'))}catch{}
const recordId=r=>JSON.stringify([r.matchPath,r.guild,r.p.name]);
const included=r=>!excluded.has(recordId(r));
function recordPicker(name){
 const rows=playerCache.get(name),count=rows.filter(included).length;
 return `<details class="panel record-picker" ${count<rows.length?'open':''}><summary>选择计入统计的场次（${count}/${rows.length}） · 同名可取消勾选</summary>
 <div class="small">取消勾选后，该条记录不计入累计、均值和趋势。重新勾选即可恢复。</div>
 ${rows.map((r,i)=>`<label><input type="checkbox" data-include="${i}" ${included(r)?'checked':''}><span>${E(historyMatchLabel(r))}</span><b>${E(r.guild)} · ${E(role(r.p))}</b></label>`).reverse().join('')}</details>`
}
function loadCatalog(){
 if(catalog)return Promise.resolve(catalog);
 if(!catalogPending)catalogPending=(async()=>{
  const root=otherType==='official'?'data/official':'data';
  async function index(base){
   const d=await fetchJSON(base+'/players/index.json');
   if(d.schema!==2||!Array.isArray(d.players)||d.players.some(x=>!x.path.startsWith(base+'/players/')||x.path.includes('..')))throw Error('个人索引版本不一致');
   return d.players
  }
  const [here,there,archive]=await Promise.all([index(arenaRoot),privateMode?[]:index(root),privateMode?null:fetchJSON(root+'/index.json')]);
  if(!privateMode){
   if(archive.category!==otherType||archive.matches.some(m=>!m.path.startsWith(root+'/matches/')||m.path.includes('..')))throw Error('战报目录无效');
   extraMatches=archive.matches
  }
  return catalog=groupPlayers([...here,...there])
 })().finally(()=>catalogPending=null);
 return catalogPending
}
function groupPlayers(entries){
 const names=new Map();
 for(const x of entries){
  if(!names.has(x.name))names.set(x.name,{name:x.name,sources:[],count:0});
  const player=names.get(x.name);
  player.sources.push(x);
  player.count+=x.count;
 }
 return [...names.values()];
}
function loadPerson(player){
 const key=player.name;
 if(playerCache.has(key))return Promise.resolve(playerCache.get(key));
 if(!playerPending.has(key)){
  const task=Promise.all(player.sources.map(async x=>{
   const d=await fetchJSON(x.path);
   if(d.name!==key||d.guild!==x.guild||d.records.length!==x.count)throw Error('个人索引已更新，请刷新网页');
   return d.records.map(r=>{
    const match=db.concat(extraMatches).findIndex(m=>m.path===r.matchPath);
    if(match<0||reportAt(match).file!==r.file||r.p.name!==key||!getGuild(reportAt(match),x.guild))throw Error('战报与个人索引不一致，请刷新网页');
    return {...r,match,guild:x.guild};
   });
  })).then(parts=>{
   const records=parts.flat().sort((a,b)=>a.file.localeCompare(b.file,'zh',{numeric:false}));
   playerCache.set(key,records);
   return records;
  }).finally(()=>playerPending.delete(key));
  playerPending.set(key,task);
 }
 return playerPending.get(key);
}
async function start(){try{
 $('arena').value=arenaType;
 $('arena').onchange=e=>location.assign('?arena='+e.target.value);
 const d=await fetchJSON(arenaRoot+'/index.json');
 if(d.schema!==2||d.category!==arenaType||!Array.isArray(d.matches)||d.matches.some(x=>!x.path.startsWith(arenaRoot+'/matches/')||x.path.includes('..')))throw Error('场次目录无效');
 if(!d.matches.length){
   document.body.classList.add('empty-archive');
   $('view').innerHTML='<div class="panel empty">暂无'+arenaTitle+'战报，请切换战报类型查看其他场次。</div>';
   return;
 }
 db=d.matches;groupMatches(db);mid=db.length-1;gid=db[mid].guilds[0].name;restoreState();bindExtras();refreshSelectors();await render()}catch(err){$('view').innerHTML='<div class="panel empty">网站初始化失败：'+E(err.message)+' <button data-retry="start">重试</button></div>'}}

function renderCore(){$('historyPicker').hidden=tab!==6;refreshSelectors();const ps=selected(),ctx=context(ps),pending=ps.filter(p=>p.squad<0),uncertain=ps.filter(p=>p.note),teams=hasTeams(),over=squadNames.map((n,i)=>ps.filter(p=>p.squad===i).length).filter(n=>n!==6).length;if(!teams&&[2,3].includes(tab))tab=0;if(!teams&&['分团','小队'].includes(scope)){scope='全帮';filter=''}$('headInfo').textContent=`${arenaTitle} · ${gid} · ${ps.length} 人 · ${db.length} 场战报`;$('status').hidden=![2,3].includes(tab);$('status').innerHTML=`<b class="ok">${ps.length}/${getGuild().count} 名玩家 · 无重复</b>　|　${teams?`<span class="${pending.length||over?'warn':'ok'}">${pending.length} 人待归队 · ${over} 个小队非6人</span>　|　<span class="${uncertain.length?'warn':''}">${uncertain.length} 人暂配待确认</span>`:'<span class="small">未提供分队配置，仅展示个人与职业统计</span>'}　|　当前帮会：${E(gid)}`;$('nav').innerHTML=reportNav(teams);[rankView,jobView,groupView,squadView,multiView,versusView,historyView][tab](ps,ctx);}
function table(ps,ctx,{ranking=false,g='',total=false,group=false,squadSize=0,cols=metrics,owner=null}={}){
 const scored=ranking||tab===3,team=owner||getGuild();
 if(tab===3&&squadSorted&&!scoreOrder)ps=orderedMetric(ps);
 if(scored&&scoreOrder)ps=[...ps].sort((a,b)=>{
  const x=rating(db[mid],team,a).total,y=rating(db[mid],team,b).total;
  return x===null||y===null?Number(x===null)-Number(y===null):scoreOrder*(x-y)
 });
 const showMetric=scored&&!scoreOrder&&(tab!==3||squadSorted);
 let heads=(ranking?'<th class="identity">#</th>':'')+(squadSize?'<th>玩家ID</th><th>称号</th>':'<th class="identity">玩家ID / 称号</th>')+(scored?`<th><button data-score-sort class="player-link" title="按职责评分排序，点击分数查看明细">职责评分${scoreOrder<0?' ↓':scoreOrder?' ↑':''}</button></th>`:'')+'<th class="identity">职业</th>'+(group?(owner?'<th class="identity">分队 / 位置</th>':'<th class="identity">分队</th>'):'')+cols.map(([k,n])=>`<th class="${focus(g,k)} ${showMetric?activeMetric(k):''} ${scored?'sortable':''}" ${scored?`data-sort="${k}"`:''}>${n}${showMetric&&sortKey===k?(dir<0?' ↓':' ↑'):''}</th>`).join('');let body=ps.map((p,i)=>`<tr>${ranking?`<td class="rank">${i+1}</td>`:''}<td class="name" title="${E(p.note)}"><button class="player-link" data-guild="${E(owner?.name||gid)}" data-history-name="${E(p.name)}">${E(p.name)}</button>${p.note?'<span class="warn pending-mark">*</span>':''}${squadSize?`</td><td class="honors"><div>${tags(p,ctx)}<\/div>`:`<div class="tags">${tags(p,ctx)}</div>`}</td>${scored?scoreCell(team,p):''}<td class="job" data-ink="${emblemIndex(role(p))}">${ranking&&tab===0?rankFilterButton('职业',role(p)):E(role(p))}</td>${group?`<td class="group">${dutyIcon(p)}${ranking&&tab===0?rankSquadLinks(p):E(squadNames[p.squad]?.split(' / ')[0]||(owner?positionLabel(p):'待归队'))}</td>`:''}${cols.map(([k])=>`<td class="${color(p,k,ctx)} ${focus(g,k,p)} ${showMetric&&tab!==1&&tab!==0?activeMetric(k):''}" title="原值 ${p[k]} · ${E(role(p))}均值 ${fmt(k,ctx.means[role(p)].sum[k]/ctx.means[role(p)].count)}">${fmt(k,p[k])}</td>`).join('')}</tr>`).join('');for(let i=ps.length;i<squadSize;i++)body+=`<tr class="unfilled" aria-hidden="true"><td colspan="${cols.length+3+(scored?1:0)}"></td></tr>`;
if(total){let s=stats(ps);body+=`<tr class="total"><td colspan="${2+(scored?1:0)+(ranking?1:0)+(group?1:0)+(squadSize?1:0)}">小计（${ps.length}人）</td>${cols.map(([k])=>`<td class="${focus(g,k)} ${showMetric?activeMetric(k):''}">${fmt(k,s[k])}</td>`).join('')}</tr>`}return (tab===2||tab===3?teamScoreLine(ps):'')+`<div class="scroll"><table class="player-table${g?' duty-table':''}"><thead><tr>${heads}</tr></thead><tbody>${body}</tbody></table></div>`}
function rankView(ps,ctx){
 const teams=hasTeams(),available={'职业':Object.keys(ctx.by).sort(),'分团':teams?[...groupNames,'待归队']:[],'小队':teams?[...squadNames,'待归队']:[]};
 for(const k of Object.keys(rankFilters))if(!available[k].includes(rankFilters[k]))rankFilters[k]='';
 if(!teams&&['分团','小队'].includes(scope))scope='全帮';
 let choices=available[scope]||[];
 const list=orderedMetric(ps.filter(p=>(!search||p.name.toLowerCase().includes(search.toLowerCase()))&&Object.keys(rankFilters).every(k=>!rankFilters[k]||rankFilterValue(p,k)===rankFilters[k])));
 
 const chips=Object.entries(rankFilters).filter(([k,v])=>v).map(([k,v])=>rankFilterButton(k,v,(k==='小队'?v.split(' / ')[0]:v)+' ×')).join('');
 $('view').innerHTML=`<div class="filters">${(teams?['全帮','职业','分团','小队']:['全帮','职业']).map(x=>`<button data-scope="${x}" class="${scope===x?'active':''}">${x}</button>`).join('')}${choices.length?`<select id="filter">${options([['','全部'],...choices.map(x=>[x,x])],rankFilters[scope])}</select>`:''}<input id="search" type="search" placeholder="搜索玩家ID" value="${E(search)}"><span class="small">${list.length} 人 · 点击职业、团名或队名筛选 · 点击表头排序</span></div>${chips||search?`<div class="filters rank-active-filters">${chips}<button data-rank-clear>清除筛选</button></div>`:''}<div class="panel">${list.length?table(list,ctx,{ranking:true,group:teams}):'<div class="empty">没有符合当前筛选条件的玩家。</div>'}</div>`
}
let jobFilter='';
function groupRows(ps){return [...groupNames,'待归队'].map(g=>[g,ps.filter(p=>groupOf(p.squad)===g)]).filter(([g,ls])=>g!=='待归队'||ls.length)}
function teamScores(ls){
 const guild=getGuild(),values=ls.map(p=>rating(db[mid],guild,p).total).filter(Number.isFinite);
 const count=values.length,sum=values.reduce((a,b)=>a+b,0);
 return {total:count?sum:null,sum:count?sum.toFixed(2):'—',note:count<ls.length?' · '+count+' 人计分':''}
}
function teamScoreLine(ls){
 const {sum,note}=teamScores(ls);
 return '<div class="team-score">总分 <b>'+sum+'</b>'+note+'</div>'
}
function summaryTable(ps,groups){const data=groups?groups.slice():groupRows(ps);const header=(key,label)=>`<th><button class="player-link" data-summary-order="${key}">${label}${summaryKey===key?(summaryDir<0?' ↓':' ↑'):''}</button></th>`;
 if(summaryKey){
  const value=ls=>summaryKey==='total'?teamScores(ls)[summaryKey]:stats(ls)[summaryKey];
  data.sort((a,b)=>{const x=value(a[1]),y=value(b[1]);return x===null||y===null?Number(x===null)-Number(y===null):summaryDir*(x-y)})
 }
 data.push(['全帮合计',ps]);return `<div class="scroll"><table><thead><tr><th>统计范围</th><th>人数</th>${header("total","总分")}${metrics.map(([k,n])=>header(k,n)).join('')}</tr></thead><tbody>${data.map(([g,ls])=>{const s=stats(ls),points=teamScores(ls);const jump=groups&&ls.length&&g!=='全帮合计';return `<tr ${jump?`data-jump="detail-${g}"`:''} class="${g==='全帮合计'?'total':''}"><td>${jump?`<button class="group-link" aria-label="查看${g}明细">${g} ↓</button>`:`<b>${g}</b>`}</td><td>${ls.length}${points.note}</td><td><b>${points.sum}</b></td>${metrics.map(([k])=>`<td class="${focus(g,k)} ">${fmt(k,s[k])}</td>`).join('')}</tr>`}).join('')}</tbody></table></div>`}
function groupView(ps,ctx){if(!hasTeams()){$('view').innerHTML='<div class="note">未提供战团配置，暂不进行战团分析。</div>';return}const groups=groupRows(ps);$('view').innerHTML=`<div class="panel" id="group-summary" tabindex="-1"><h2>总团数据汇总 · 点击战团查看明细</h2><div class="duty-key"><span>进攻 · 建筑伤害、破塔卸甲</span><span>防守 · 击杀、人伤</span><span>奶妈 · 治疗量、承伤</span></div>${summaryTable(ps,groups)}</div>`+groups.filter(([,ls])=>ls.length).map(([g,ls])=>`<div class="panel" tabindex="-1" id="detail-${g}"><h3>${g} <button class="group-link" data-jump="group-summary">↑ 返回汇总</button> <span>${ls.length} 人</span></h3>${table(orderedMetric(ls),ctx,{g,total:true,ranking:true})}</div>`).join('')}
function squadView(ps,ctx){
 const teams=squadNames.map((_,i)=>ordered(ps,i));
let pending=ps.filter(p=>p.squad<0);$('view').innerHTML=`<div class="panel"><h2>总团数据汇总</h2>${summaryTable(ps)}</div><div class="squads">${squadNames.map((n,i)=>{const ls=teams[i],g=groupOf(i),squadSize=Math.max(ls.length,teams[i^1]?.length||0);return `<div class="panel"><h3 class="${i>=6?'d':i%2?'b':'a'}">${n}<span>${ls.length}/6 人${ls.some(p=>p.note)?' · '+ls.filter(p=>p.note).length+' 暂配':''}</span></h3>${ls.length?table(ls,ctx,{g,total:true,squadSize}):'<div class="empty">待分配人员</div>'}</div>`}).join('')}</div>${pending.length?`<div class="panel"><h3>待归队（${pending.length}人）</h3>${table(pending,ctx,{total:true})}</div>`:''}<div class="panel" style="margin-top:14px"><h3>称号及规则</h3><div class="foot">${awardRules.map(([n,k])=>n+'：'+metrics.find(x=>x[0]===k)[1]+'最高').join('　｜　')}　｜　高伤亡：重伤≥10，排除铁衣、素问、奶鸿。<br>击杀=击败+清泉；复活/清泉独立。全帮并列第一均标记；全员为0不授予该项称号。${[2,3].includes(tab)?'* 暂配人员待核对。':''}</div></div>`}
function compareView(ps,ctx){let choices=compareChoices();if(!choices.length){$('view').innerHTML='<div class="panel empty">请再导入同帮会的一场战报。</div>';return}if(!choices.some(([i])=>i===compareId))compareId=choices[0][0];let other=archiveGuild(reportAt(compareId)).players,a=stats(other),b=stats(ps),q=compareSearch.trim().toLowerCase(),list=ps.filter(p=>!q||p.name.toLowerCase().includes(q)),absent=other.filter(p=>!ps.some(v=>v.name===p.name)&&(!q||p.name.toLowerCase().includes(q)));$('view').innerHTML=`<div class="filters">基准场次 <select id="compare">${options(choices,compareId)}</select></div>${overviewGrid(archiveLabel(compareId),archiveLabel(mid),a,b,true)}<div class="panel"><h2>个人变化 · 同名玩家</h2><div class="filters" style="margin:10px 12px"><input id="compareSearch" type="search" placeholder="搜索玩家ID" value="${E(compareSearch)}"><span class="small">${list.length} 名当前玩家 · 点击姓名查看详情</span></div><div class="scroll"><table class="player-table"><thead><tr><th class="identity">玩家</th><th class="identity">职业</th>${['kill','damage','tower','heal','death'].map(k=>`<th>${metrics.find(x=>x[0]===k)[1]}（基准 → 当前）</th>`).join('')}</tr></thead><tbody>${list.map(p=>{let old=other.find(o=>o.name===p.name);return `<tr><td class="name"><button class="player-link" data-history-name="${E(p.name)}">${E(p.name)}</button></td><td class="job" data-ink="${emblemIndex(role(p))}">${E(role(p))}</td>${['kill','damage','tower','heal','death'].map(k=>`<td>${old?fmt(k,old[k])+' → ': '新增 → '}${fmt(k,p[k])}</td>`).join('')}</tr>`}).join('')}</tbody></table></div><div class="foot">未参加当前场次：${absent.length?absent.map(p=>`<button class="player-link" data-index="${compareId}" data-guild="${E(archiveGuild(reportAt(compareId)).name)}" data-history-name="${E(p.name)}">${E(p.name)}</button>`).join('、'):'无'}</div></div>`}
function historyCatalog(){return catalog||[]}
function historyMatchLabel(rec){
 if(privateMode)return fixtures[rec.match].label;
 const m=reportAt(rec.match),type=rec.match<db.length?arenaType:otherType;
 const t=m.file.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(?:\d{2})?_/);
 const date=t?t[1]+'-'+t[2]+'-'+t[3]+' '+t[4]+':'+t[5]:m.file.slice(0,8).replace(/^(....)(..)(..)$/, '$1-$2-$3');
 return archiveTypes.get(type)+' · '+date+' · '+m.guilds.map(g=>g.name).join(' vs ')
}
function openHistory(name){snapshot='';historyQuery=name;historyName=name;tab=6;render()}
function historyApplicable(p,k){return !(role(p)==='鸿音待确认'||(healer(p)&&output.has(k))||(!healer(p)&&k==='heal'))}
function historyDelta(p,prev,k){if(!prev||p.job!==prev.job||role(p)!==role(prev)||!historyApplicable(p,k))return '';let d=p[k]-prev[k];if(!d)return '<span class="history-delta">— 持平</span>';let better=reverseColor(k)?d<0:d>0;return `<span class="history-delta ${better?'up':'down'}">${d>0?'+':'−'}${duelValue(k,Math.abs(d))}</span>`}
function historySupport(p){return healer(p)}
const historySupportKeys=['heal','taken','revive','assist','death'];
function historyMetricButtons(k,support){const list=support?[...historySupportKeys.map(key=>metrics.find(x=>x[0]===key)),...metrics.filter(([key])=>!historySupportKeys.includes(key))]:metrics;return list.map(([key,label])=>`<button data-history-metric="${key}" class="${key===k?'active':''} ${support&&historySupportKeys.includes(key)?'support-button':''}">${E(label)}</button>`).join('')}
async function dragonHistory(records){
 const box=$('dragonHistory');
 if(!box)return;
 const hits=[],pending=[];
 for(const r of records){
  if(!matchLoaded(r.match))pending.push(r.match);
 }
 // Reuse the match cache and keep unrelated history visible on load failure.
 while(pending.length){
  await Promise.allSettled(pending.splice(0,4).map(i=>loadMatch(i)));
  if(box!==$('dragonHistory'))return;
 }
 let unknown=0;
 for(const r of records){
  const side=reportAt(r.match)?.settlement?.sides?.find(x=>x.guild===r.guild);
  if(side?.lastHit===r.p.name)hits.push(r);
  else if(!side?.lastHit&&side?.big!==0)unknown++;
 }
 const total=unknown===records.length?'暂无记录':hits.length+' 次';
 const card=$('dragonCount');
 if(!card)return;
 card.disabled=!hits.length;
 card.innerHTML=`<small>大龙尾刀</small><strong>${total}</strong><small>${hits.length?'查看场次 ▾':''}${unknown?' '+unknown+' 条未收录':hits.length?'':'暂无尾刀'}</small>`;
 card.onclick=()=>{
  box.hidden=!box.hidden;
  card.setAttribute('aria-expanded',String(!box.hidden));
  card.lastElementChild.textContent=(box.hidden?'查看场次 ▾':'收起场次 ▴')+(unknown?' '+unknown+' 条未收录':'');
 };
 box.hidden=true;
 box.innerHTML=''+
 hits.reverse().map(r=>`<div class="tools"><b style="color:#a76408">镇</b><span>${E(historyMatchLabel(r))}</span><b>${E(r.guild)} · ${E(role(r.p))}</b><button data-history-match="${r.match}" data-history-guild="${E(r.guild)}">查看本场</button></div>`).join('');
}
function historyView(){if(document.activeElement!==$('historySearch'))$('historySearch').value=historyQuery;if(!catalog){$('view').innerHTML='<div class="panel empty">正在读取个人索引…</div>';loadCatalog().then(()=>{if(tab===6)render()}).catch(err=>{if(tab===6)$('view').innerHTML='<div class="panel empty">个人索引读取失败：'+E(err.message)+' <button data-retry="view">重试</button></div>'});return}let people=historyCatalog(),q=historyQuery.trim().toLowerCase(),hits=people.filter(x=>!q||x.name.toLowerCase().includes(q));let selectedPlayer=hits.find(x=>x.name===historyName);if(!selectedPlayer&&q){let exact=hits.filter(x=>x.name.toLowerCase()===q);if(exact.length===1)selectedPlayer=exact[0];else if(hits.length===1)selectedPlayer=hits[0]}if(selectedPlayer){historyName=selectedPlayer.name;}$('historyCount').textContent=people.length+' 个玩家名 · '+historyScope+' · 双方帮会';let h='';if(q&&hits.length&&!selectedPlayer){h+=`<div class="panel"><div class="history-list">${hits.map(x=>`<button data-history-name="${E(x.name)}" class="${selectedPlayer===x?'active':''}">${E(x.name)} · ${x.count}条记录</button>`).join('')}</div></div>`}if(!selectedPlayer){$('view').innerHTML=h+`<div class="panel empty">${q?(hits.length?'请选择玩家名字。':'未找到匹配的玩家。'):'输入玩家姓名，或从排行榜点击姓名，即可查询个人战绩。'}</div>`;return}let {name}=selectedPlayer;if(!playerCache.has(name)){$('view').innerHTML=h+'<div class="panel empty">正在读取 '+E(name)+' 的历史战绩…</div>';loadPerson(selectedPlayer).then(()=>{if(tab===6)render()}).catch(err=>{if(tab===6&&historyName===name){$('view').innerHTML=h+'<div class="panel empty">读取失败：'+E(err.message)+' <button data-retry="view">重试</button></div>'}});return}h+=recordPicker(name);const records=growthRecords(name);if(!records.length){$('view').innerHTML=h+'<div class="panel empty">勾选参战记录后显示统计</div>';return}const guild=records.at(-1).guild,unique=new Set(records.map(r=>r.match)).size,collision=unique!==records.length,unit=collision?'条记录':'场',avg=collision?'每条平均':'场均';let ps=records.map(r=>r.p),sum=stats(ps),n=ps.length,last=ps.at(-1),support=historySupport(last),identity=JSON.stringify([name,role(last)]);if(historyMetricIdentity!==identity){historyMetricIdentity=identity;historyMetric=support?'heal':'kill'}if(snapshot){historyMetric=snapshot;snapshot=''}let k=historyMetric,max=Math.max(1,...ps.map(p=>p[k])),makeCard=key=>['累计'+metrics.find(x=>x[0]===key)[1],duelValue(key,sum[key]),avg+' '+duelValue(key,sum[key]/n),support&&historySupportKeys.includes(key)],cards=[['参战场次',unique,'仅统计有该玩家记录的场次',false],...(support?historySupportKeys:['kill','damage','tower','death']).map(makeCard)],mixed=ps.some(p=>historySupport(p)!==support);h+=`<div class="panel history-card"><h2>${E(name)} <span class="guild-pill ${guild===db[mid].guilds[0].name?'home':'away'}">最近帮会 · ${E(guild)}</span></h2><div class="small">最近职业：${E(role(last))}　｜　已计入 ${n} ${unit}　｜　${E(historyMatchLabel(records[0]))} 至 ${E(historyMatchLabel(records.at(-1)))}</div><div class="small">按完整名字汇总，仅统计勾选的参战记录。${collision?'同场双方有同名玩家，明细分列，平均值按记录条数计算。':''}</div>${support?'<div class="history-support-note">治疗系重点：治疗量、承伤、复活/清泉、助攻、重伤（承伤、重伤少绿多红）。</div>':''}${mixed?'<div class="small">历史职责发生变化：概览按最近职责展示，累计及平均值包含所选参战记录。</div>':''}</div><div class="history-summary ${support?'support':''}">${cards.map(([label,v,note,core])=>`<div class="card ${core?'support-core':''}"><small>${label}</small><strong>${v}</strong><small>${note}</small></div>`).join('')}<button type="button" class="card" id="dragonCount" aria-controls="dragonHistory" aria-expanded="false" disabled><small>大龙尾刀</small><strong>…</strong><small>读取中</small></button></div><section class="panel" id="dragonHistory" hidden></section>${growth(name,records,k)}<div class="panel duel-panel"><h2>个人战绩趋势 <small>按场次排列</small></h2><div class="duel-controls">${historyMetricButtons(k,support)}</div><div class="history-chart">${records.map(r=>`<div class="chartrow"><span title="${E(r.file)}">${E(historyMatchLabel(r))} · ${E(r.guild)}</span><div class="bar"><i style="width:${r.p[k]/max*100}%"></i></div><b style="text-align:right">${duelValue(k,r.p[k])}</b></div>`).join('')}</div><div class="duel-info">条长表示该场原始数值；承伤、重伤按少绿多红显示，不将缺席记为0。</div></div><div class="panel"><h2>每场战绩明细 · ${n} ${unit}</h2><div class="scroll"><table class="history-table"><thead><tr><th>场次</th><th>帮会</th><th>职业</th><th>分队</th><th>战报称号</th>${metrics.map(([key,label])=>`<th class="${support&&historySupportKeys.includes(key)?'support-focus':''} ${key===k?'metric-selected':''}">${E(label)}</th>`).join('')}<th>详情</th></tr></thead><tbody>${records.map((r,i)=>{let p=r.p,prev=collision?undefined:records[i-1]?.p,ctx={means:{[role(p)]:r.mean},awards:new Map([[p.name,r.awards]])};return `<tr><td title="${E(r.file)}">${E(historyMatchLabel(r))}</td><td>${E(r.guild)}</td><td class="job" data-ink="${emblemIndex(role(p))}">${E(role(p))}</td><td>${dutyIcon(p)}${E(squadNames[p.squad]?.split(' / ')[0]||'未提供')}${p.note?' *':''}</td><td>${tags(p,ctx)||'—'}</td>${metrics.map(([key])=>`<td class="${color(p,key,ctx)} ${historySupport(p)&&historySupportKeys.includes(key)?'support-focus':''} ${key===k?'metric-selected':''}">${fmt(key,p[key])}${historyDelta(p,prev,key)}</td>`).join('')}<td><button data-score-match="${r.match}" data-score-player="${E(p.name)}" data-score-guild="${E(r.guild)}">查看评分</button> <button data-history-match="${r.match}" data-history-guild="${E(r.guild)}">查看本场</button></td></tr>`}).join('')}<tr class="total"><td colspan="5">累计（${n}${unit}）</td>${metrics.map(([key])=>`<td class="${support&&historySupportKeys.includes(key)?'support-focus':''}">${fmt(key,sum[key])}</td>`).join('')}<td></td></tr><tr class="total"><td colspan="5">${avg}</td>${metrics.map(([key])=>`<td class="${support&&historySupportKeys.includes(key)?'support-focus':''}">${large.has(key)?fmt(key,sum[key]/n):(sum[key]/n).toLocaleString('zh-CN',{maximumFractionDigits:1})}</td>`).join('')}<td></td></tr></tbody></table></div><div class="foot">伤害、卸甲、治疗、承伤以万为单位。主数值颜色仍为本场同职业均值评价；下方增减值仅比较相邻参战场次，同职业同职责才显示，承伤、重伤反向。职业或战术变化可能影响数据，不代表个人水平变化。</div></div>`;$('view').innerHTML=h;dragonHistory(records)}
function duelJobs(ca,cb){const order=['输出鸿音','九灵','奶鸿','沧澜','潮光','玄机','碎梦','神相','素问','血河','铁衣','龙吟','鸿音待确认'];const all=[...new Set([...Object.keys(ca.by),...Object.keys(cb.by)])];return all.sort((a,b)=>(order.includes(a)?order.indexOf(a):99)-(order.includes(b)?order.indexOf(b):99)||a.localeCompare(b,'zh'))}
function duelName(k){return metrics.find(x=>x[0]===k)?.[1]||k}
function duelValue(k,v){return large.has(k)?fmt(k,v)+'万':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:1})}
function duelMetricButtons(kind,active){return metrics.map(([k,n])=>`<button data-${kind}="${k}" class="${k===active?'active':''}">${E(n)}</button>`).join('')}
function duelOrder(ps,k){return [...ps].sort((a,b)=>(k==='death'?1:-1)*(a[k]-b[k])||a.name.localeCompare(b.name,'zh'))}
function duelHead(a,b,label='职业'){return `<div class="mirror-head"><span>${E(label)}</span><span class="duel-blue">${E(a.name)}</span><span class="duel-red">${E(b.name)}</span></div>`}
let boardDuty='全帮';
function scoreBoard(a,b){
 const list=(g,side)=>{
  const rows=g.players.map(p=>({p,r:rating(db[mid],g,p)})).filter(({r})=>r.total!==null&&(boardDuty==='全帮'||boardDuty===r.duty)).sort((x,y)=>y.r.total-x.r.total||x.p.name.localeCompare(y.p.name,'zh')).slice(0,5);
  return `<div><h3 class="${side}">${E(g.name)}</h3>${rows.map(({p,r},i)=>`<div class="duel-toprow"><span class="rank">${i+1}</span><span><button class="player-link" data-guild="${E(g.name)}" data-history-name="${E(p.name)}">${E(p.name)}</button> <small class="small" data-ink="${emblemIndex(role(p))}">${E(role(p))}</small></span><strong class="${side}">${scoreText(r)}</strong></div>`).join('')||'<div class="small">暂无评分</div>'}</div>`
 };
 return `<section id="scoreBoard" class="panel duel-panel"><h2>双方评分 TOP5</h2><div class="duel-controls">${['全帮','进攻','防守','治疗'].map(x=>`<button data-board="${x}" class="${boardDuty===x?'active':''}" aria-pressed="${boardDuty===x}">${x==='治疗'?'奶妈':x}</button>`).join('')}</div><div class="duel-split">${list(a,'duel-blue')}${list(b,'duel-red')}</div><div class="duel-info">按评分职责分榜，未判定职责的玩家不参与。点击名字查看评分明细。</div></section>`
}
function metricLeaders(a,b,k){
 const label=E(duelName(k)),at=stats(a.players)[k],bt=stats(b.players)[k],sum=at+bt;
 const unit=v=>large.has(k)&&v>=1e8?(v/1e8).toFixed(2)+'亿':duelValue(k,v)+(large.has(k)?'':'次');
 const total=(g,v,c)=>`<b class="${c}">${E(g.name)} · ${unit(v)}${sum?' · '+(100*v/sum).toFixed(1)+'%':''}</b>`;
 const top=(g,c)=>`<div><h3 class="${c}">${E(g.name)} · ${label}${k==='death'?'最少':''} TOP5</h3>${duelOrder(g.players,k).slice(0,5).map((p,i)=>`<div class="duel-toprow"><span class="rank">${i+1}</span><span>${E(p.name)} <small class="small" data-ink="${emblemIndex(role(p))}">${E(role(p))}</small></span><strong class="${c}">${unit(p[k])}</strong></div>`).join('')}</div>`;
 return `<div id="metricLeaders"><div class="duel-rank-title">全帮${label}合计${k==='tower'?'（不含破塔卸甲）':''}</div>
 <div class="pushbar" style="height:7px" aria-hidden="true">${sum?`<span class="left" style="padding:0;width:${100*at/sum}%"></span><span class="right" style="padding:0;width:${100*bt/sum}%"></span>`:''}</div>
 <div class="pushlabels">${total(a,at,'duel-blue')}${total(b,bt,'duel-red')}</div>
 <div class="duel-split">${top(a,'duel-blue')}${top(b,'duel-red')}</div></div>`
}
function matchupPanel(a,b,ca,cb){let k=duelMetric,x=duelOrder(ca.by[duelJob]||[],k),y=duelOrder(cb.by[duelJob]||[],k),sx=stats(x)[k],sy=stats(y)[k];let val=(p,total)=>duelMode==='share'?(total?p[k]/total*100:0):p[k],max=Math.max(1,...x.map(p=>val(p,sx)),...y.map(p=>val(p,sy)));let half=(p,side,total)=>{if(!p)return `<div class="mirror-half ${side}"><b class="muted">—</b></div>`;let v=val(p,total);return `<div class="mirror-half ${side}" title="${E(p.name)} · 原值 ${duelValue(k,p[k])}"><i style="width:${v/max*100}%"></i><b>${E(p.name)}　${duelMode==='share'?v.toFixed(1)+'%':duelValue(k,p[k])}</b></div>`};return `<div class="duel-detail"><div class="duel-rank-title">${E(duelJob)} · ${E(duelName(k))} · ${x.length} vs ${y.length} 人</div><div class="mirror">${duelHead(a,b,'名次')}${Array.from({length:Math.max(x.length,y.length)},(_,i)=>`<div class="mirror-row"><span class="mirror-label">#${i+1}</span>${half(x[i],'left',sx)}${half(y[i],'right',sy)}</div>`).join('')}</div><div class="duel-info">按所选指标${k==='death'?'从少到多':'从高到低'}排列。两侧使用同一刻度；占比为个人数值 ÷ 所属帮会该职业该指标合计。人数不等时缺位显示 —。排名对位不代表实际战斗中一对一交手。</div></div>`}
function emblemIndex(job){
 return ['龙吟','铁衣','素问','血河','鸿音','碎梦','神相','玄机','沧澜','潮光','九灵'].indexOf(['奶鸿','输出鸿音','鸿音待确认'].includes(job)?'鸿音':job);
}
function classEmblem(job){
 const key=emblemIndex(job);
 return key<0?'':`<i class="class-emblem emblem-${key}" aria-hidden="true"></i>`
}
function jobSummary(a,b,ca,cb){
 const k=duelMetric,metric=E(duelName(k)),low=k==='death';
 const unit=large.has(k)?'万':'次';
 const show=v=>large.has(k)?fmt(k,v):v.toLocaleString('zh-CN',{maximumFractionDigits:2});
 function side(g,rows,color){
  const first=duelOrder(rows,k)[0];
  return {name:E(g.name),rows,color,first,value:first?.[k]??null,total:stats(rows)[k]}
 }
 const jobs=duelJobs(ca,cb).map(j=>[j,side(a,ca.by[j]||[],'azure'),side(b,cb.by[j]||[],'rose')]);
 function cell(t){
  const ties=t.rows.filter(p=>p[k]===t.value).length;
  return `<span class="duelEntry ${t.color}"><span style="max-width:48%;flex-shrink:0">${t.name}${t.first?`<span style="white-space:nowrap">·${metric}${low?'最少':'最高'}</span>`:''}</span><span>${t.first?E(t.first.name):'未参战'}${ties>1?`<small>等${ties}人</small>`:''}</span><b>${t.first?show(t.value)+unit:'—'}</b></span>`
 }
 function gap(x,y){
  if(!x.rows.length||!y.rows.length)return '—';
  const d=Math.abs(x.total-y.total),who=(low?x.total<y.total:x.total>y.total)?x:y;
  if(!d)return '合计持平';
  return `<span class="${who.color}">${who.name} 合计${low?'少':'多'} ${Number(show(d))===0?(large.has(k)?'&lt;0.1':'&lt;0.01'):show(d)}${unit}</span>`
 }
 function recap(t){
  const {first}=t;
  return `<div><b class="${t.color}">${t.name} · ${t.rows.length}人</b>　${first?metric+'合计 '+fmt(k,t.total)+unit:'未参战'}${first?'　'+(k==='death'?'重伤最少':'最高')+' '+E(first.name)+' '+fmt(k,first[k])+unit:''}</div>`
 }
 return `<section class="panel duel-panel" id="duel"><h2>双方 TOP5 与职业对比 · ${metric} <small>切换指标，同时查看全帮前五和同职业表现</small></h2>
 <div class="duel-controls">${duelMetricButtons('duel-metric',k)}</div>
 ${metricLeaders(a,b,k)}
 <h2>同职业 · ${metric}${low?'最少':'最高'} <small>右上角比较同职业全员合计，点卡片看明细</small></h2>
 <div class="duelCards">
 ${jobs.map(([j,x,y])=>`<button class="duelCard${!low&&!x.total&&!y.total?' quietJob':''}" data-duel-job="${E(j)}" aria-expanded="${duelJob===j}"><span class="duelCap">${classEmblem(j)}<b>${E(j)}</b><span>${gap(x,y)}</span></span>${cell(x)}${cell(y)}</button>
 ${duelJob===j?`<div class="duelOpen"><div class="pairRecap">${recap(x)}${recap(y)}</div><div class="duel-controls"><b>${E(j)}对位</b>${['value','share'].map(m=>`<button data-duel-mode="${m}" class="${duelMode===m?'active':''}">${m==='share'?'占比 %':'总数值'}</button>`).join('')}<button data-action="peers" data-analysis="${E(j)}">查看职业分析 →</button></div><div class="duel-controls" role="group" aria-label="对位指标" id="localDuelMetrics">${duelMetricButtons('duel-metric',k)}</div>${matchupPanel(a,b,ca,cb)}</div>`:''}`).join('')}</div>
 <div class="foot">各帮同职业取个人${low?'最低值':'最高值'}。并列可展开查看全部玩家。</div></section>`

}


function overviewGrid(left,right,a,b,pair=false){
 const title=pair?'全帮指标对比':'本场双方综合数据';
 const diff='当前较基准';
 const col=pair?['基准场','当前场']: [left,right];
 const labels=pair?`基准 · ${E(left)}　→　当前 · ${E(right)}`:'承伤、重伤取低值加粗，其余取高值加粗';
 const values=metrics.map(([k,n])=>{
  const x=a[k],y=b[k],delta=pair?y-x:x-y;
  const win=(x-y)*(reverseColor(k)?-1:1);
  let change=diffValue(k,delta);
  if(pair){
   const pct=x?100*delta/x:0;
   change=!delta?'持平':!x?'新增':(delta>0?'+':'−')+(Math.abs(pct)<.05?'＜0.1':Math.abs(pct).toFixed(1))+'%';
  }else if(large.has(k)&&delta&&Math.abs(delta)<500)change=(delta>0?'+':'−')+'＜0.1万';
  return [!pair?`<button data-sort="${k}" class="stat-sort">${n}${!scoreOrder&&sortKey===k?(dir<0?' ↓':' ↑'):''}</button>`:n,
   `<span class="${win>0?'stronger':''}">${fmt(k,x)}</span>`,
   `<span class="${win<0?'stronger':''}">${fmt(k,y)}</span>`,
   `<span title="${E(pair?'当前减基准':'左方减右方')} ${delta}">${change}</span>`]
 });
 if(!pair){
  const [x,y]=db[mid].guilds.map(g=>teamScores(g.players));
  const diff=x.total===null||y.total===null?null:x.total-y.total;
  values.push(['<button class="stat-sort" data-score-sort>总分</button>',x.sum+x.note,y.sum+y.note,diff===null?'—':(diff>0?'+':'')+diff.toFixed(2)])
 }
 const labelsRow=['指标',...col.map(E),pair?diff:`${E(left.split('（')[0])} − ${E(right.split('（')[0])}`];
 const rows=labelsRow.map((label,i)=>`<tr><th scope="row">${label}</th>${values.map((v,m)=>`<${i?'td':'th'} class="${!pair&&(scoreOrder?m===metrics.length:metrics[m]?.[0]===sortKey)?'chosen':''}">${v[i]}</${i?'td':'th'}>`).join('')}</tr>`);
 return `<section class="panel stat-block ${pair?'pair-stats':''}" ><h2>${title}<small>${labels}</small></h2>
 <table class="stat-wide"><thead>${rows[0]}</thead><tbody>${rows.slice(1).join('')}</tbody></table>
 <table class="stat-narrow"><thead><tr>${labelsRow.map((v,i)=>`<th>${i===3&&!pair?'左减右':v}</th>`).join('')}</tr></thead><tbody>${values.map(v=>`<tr>${v.map((x,i)=>`<${i?'td':'th'}>${x}</${i?'td':'th'}>`).join('')}</tr>`).join('')}</tbody></table></section>`
}


function versusView(){let gs=db[mid].guilds;if(gs.length<2){$('view').innerHTML='<div class="panel empty">本场只有一个帮会的战报，暂无双方对比。</div>';return}let [a,b]=gs,sa=stats(a.players),sb=stats(b.players),ca=context(a.players),cb=context(b.players),jobs=[...new Set([...Object.keys(ca.by),...Object.keys(cb.by)])].sort((x,y)=>x.localeCompare(y,'zh'));let metric=scoreOrder?'职责评分':labelOf(sortKey);if(versusRoleFilter&&!jobs.includes(versusRoleFilter))versusRoleFilter='';if(versusGuildFilter&&!gs.some(g=>g.name===versusGuildFilter))versusGuildFilter='';let ranks=[...a.players.map(p=>({p,g:a.name,ctx:ca})),...b.players.map(p=>({p,g:b.name,ctx:cb}))].filter(x=>(!versusRoleFilter||role(x.p)===versusRoleFilter)&&(!versusGuildFilter||x.g===versusGuildFilter)).sort((x,y)=>{
 if(scoreOrder){
  const u=rating(db[mid],getGuild(db[mid],x.g),x.p).total,v=rating(db[mid],getGuild(db[mid],y.g),y.p).total;
  return u===null||v===null?Number(u===null)-Number(v===null):scoreOrder*(u-v)
 }
 return dir*(x.p[sortKey]-y.p[sortKey])||x.p.name.localeCompare(y.p.name,'zh')});$('view').innerHTML='<div><div class="battle-content">'+settlementPanel(db[mid])+'<div id="overview">'+overviewGrid(`${a.name}（${a.players.length}人）`,`${b.name}（${b.players.length}人）`,sa,sb)+recap(a,b)+`</div>${scoreBoard(a,b)}${jobSummary(a,b,ca,cb)}<div class="panel" id="versusRank"><h2>双方个人排行榜 · ${metric}（${ranks.length}人）</h2><div class="versus-role-filter"><span class="small">点击帮会或职业筛选，可组合使用</span>${versusGuildFilter?`<button class="guild-pill guild-filter-link ${versusGuildFilter===a.name?'home':'away'} active" data-versus-guild="${E(versusGuildFilter)}" aria-pressed="true" title="取消帮会筛选">${E(versusGuildFilter)} ×</button>`:""}${versusRoleFilter?`<button class="role-filter-link active" data-versus-role="${E(versusRoleFilter)}" aria-pressed="true" title="取消职业筛选">${E(versusRoleFilter)} ×</button>`:""}${versusRoleFilter||versusGuildFilter?'<button data-versus-clear>清除筛选</button>':""}</div><div class="scroll"><table class="player-table"><thead><tr><th class="identity">#</th><th class="identity">玩家ID / 称号</th><th class="${scoreOrder?'metric-selected':''}"><button class="player-link" data-score-sort>职责评分${scoreOrder<0?' ↓':scoreOrder?' ↑':''}</button></th><th class="identity">帮会</th><th class="identity">职业</th>${metrics.map(([k,n])=>`<th data-sort="${k}" class="sortable ${scoreOrder?'':activeMetric(k)}">${n}${!scoreOrder&&sortKey===k?(dir<0?' ↓':' ↑'):''}</th>`).join('')}</tr></thead><tbody>${ranks.map(({p,g,ctx},i)=>`<tr><td class="rank">${i+1}</td><td class="name"><button class="player-link" data-guild="${E(g)}" data-history-name="${E(p.name)}">${E(p.name)}</button><div class="tags">${tags(p,ctx)}</div></td>${scoreCell(getGuild(db[mid],g),p)}<td class="job"><button type="button" class="guild-pill guild-filter-link ${g===a.name?'home':'away'} ${versusGuildFilter===g?'active':''}" data-versus-guild="${E(g)}" aria-pressed="${versusGuildFilter===g}" title="点击筛选该帮会，再点取消">${E(g)}</button></td><td class="job" data-ink="${emblemIndex(role(p))}"><button type="button" class="role-filter-link ${versusRoleFilter===role(p)?'active':''}" data-versus-role="${E(role(p))}" aria-pressed="${versusRoleFilter===role(p)}" title="点击筛选该职业，再点取消">${E(role(p))}</button></td>${metrics.map(([k])=>`<td class="${color(p,k,ctx)} ${scoreOrder?'':activeMetric(k)}">${fmt(k,p[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="foot">称号按各自帮会评选；颜色按所属帮会的同职业均值计算。</div></div></div></div>`}
$('nav').onclick=e=>{let b=e.target.closest('[data-tab]');if(b&&!b.disabled){tab=+b.dataset.tab;scoreOrder=0;squadSorted=false;summaryKey='';render();if(tab===6){$('historySearch').focus();$('historySearch').select()}}};
$('match').onchange=e=>{versusRoleFilter='';versusGuildFilter='';if(typeof battleFilms!=='undefined'&&mid!==+e.target.value)battleFilms.show(null);mid=+e.target.value;compareId=-1;resetRankFilters();render()};$('guild').onchange=e=>{gid=e.target.value;resetRankFilters();render()};
$('view').onclick=e=>{
const jump=e.target.closest('[data-jump]');
if(jump){
  const target=$(jump.dataset.jump);
  const bar=document.querySelector('#view .metricbar');
  target.style.scrollMarginTop=((bar?.offsetHeight||0)+10)+'px';
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  return;
}
let b=e.target.closest('[data-job-filter],[data-sort],[data-scope],[data-duel-job],[data-duel-metric],[data-duel-mode],[data-history-name],[data-history-metric],[data-history-match],[data-retry],[data-versus-role],[data-versus-guild],[data-versus-clear],[data-rank-kind],[data-rank-clear]');if(!b)return;if(b.hasAttribute('data-job-filter')){
 const picker=b.closest('.job-picker'),stuck=picker.getBoundingClientRect().top<=1;
 const job=b.dataset.jobFilter;
 jobFilter=jobFilter===job?'':job;resetPeers();
 render().then(()=>{
  const next=$('view').querySelector('.job-picker');
  if(!next)return;
  if(stuck)next.scrollIntoView({block:'start'});
  next.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
 });
 return;
}if(b.hasAttribute('data-rank-clear')||b.dataset.rankKind){if(b.hasAttribute('data-rank-clear')){resetRankFilters();search=''}else{const k=b.dataset.rankKind,v=b.dataset.rankValue;if(!Object.prototype.hasOwnProperty.call(rankFilters,k))return;setRankFilter(k,v,true);scope=k}render()}else if(b.hasAttribute('data-versus-clear')||b.dataset.versusRole||b.dataset.versusGuild){if(b.hasAttribute('data-versus-clear')){versusRoleFilter='';versusGuildFilter=''}else if(b.dataset.versusRole){versusRoleFilter=versusRoleFilter===b.dataset.versusRole?'':b.dataset.versusRole}else{versusGuildFilter=versusGuildFilter===b.dataset.versusGuild?'':b.dataset.versusGuild}render().then(()=>$('versusRank')?.scrollIntoView?.({block:'start'}))}else if(b.dataset.retry){if(b.dataset.retry==='start')start();else render()}else if(b.dataset.historyName){if(tab===6)openHistory(b.dataset.historyName);else person(b.dataset.historyName,b.dataset.guild||gid,Number(b.dataset.index??mid))}else if(b.dataset.historyMetric){historyMetric=b.dataset.historyMetric;render()}else if(b.dataset.historyMatch!==undefined){const target=+b.dataset.historyMatch;if(target>=db.length){location.href='?arena='+otherType+'#view='+encodeURIComponent(JSON.stringify({path:reportAt(target).path,gid:b.dataset.historyGuild,search:historyName,tab:0}));return}mid=target;compareId=-1;gid=b.dataset.historyGuild;resetRankFilters();search=historyName;tab=0;render()}else if(b.dataset.duelJob){duelJob=duelJob===b.dataset.duelJob?"":b.dataset.duelJob;render()}else if(b.dataset.duelMetric){const local=b.closest('#localDuelMetrics'),top=local?.getBoundingClientRect().top;
 duelMetric=b.dataset.duelMetric;
 sortKey=duelMetric;dir=sortKey==='death'?1:-1;scoreOrder=0;
 render().then(()=>{
  if(!local)return;
  const next=$('localDuelMetrics');
  if(next){
   const dy=next.getBoundingClientRect().top-top;
   if(Math.abs(dy)>1)window.scrollBy({top:dy,behavior:'instant'});
   next.querySelector('.active')?.focus({preventScroll:true});
  }
 })}else if(b.dataset.duelMode){duelMode=b.dataset.duelMode;render()}else if(b.dataset.sort){const switching=scoreOrder||(tab===3&&!squadSorted);scoreOrder=0;if(tab===3)squadSorted=true;const k=b.dataset.sort;dir=!switching&&sortKey===k?-dir:(k==='death'?1:-1);sortKey=k;if(tab===5&&metrics.some(([key])=>key===k))duelMetric=k;render()}else if(b.dataset.scope){scope=b.dataset.scope;if(scope==='全帮')resetRankFilters();render()}};
$('view').onchange=e=>{const b=e.target;if(b.dataset.include!==undefined){
 const r=playerCache.get(historyName)[+b.dataset.include];
 if(b.checked)excluded.delete(recordId(r));else excluded.add(recordId(r));
 if(!privateMode)try{localStorage.setItem(omitKey,JSON.stringify([...excluded]))}catch{}
 historyJob=historySide='';render();const picker=document.querySelector('.record-picker');if(picker)picker.open=true;return
 }if(b.id==='filter'){setRankFilter(scope,b.value);render()}else if(b.id==='compare'){compareId=+b.value;render()}};$('view').oninput=e=>{const id=e.target.id;if(e.isComposing||!['search','compareSearch'].includes(id))return;const value=e.target.value,pos=e.target.selectionStart;if(id==='search')search=value;else compareSearch=value;render();const el=$(id);if(el){el.focus();if(pos!==null)el.setSelectionRange(pos,pos)}};

function bindPlayerSearch(id){
 const input=$(id),list=$(id+'List');
 let composing=false,active=-1,request=0;
 function close(){
  request++;active=-1;list.hidden=true;
  input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')
 }
 function select(name){
  close();input.value=name;input.blur();openHistory(name);
  if(id==='globalPlayer')$('nav').scrollIntoView({block:'start'})
 }
 async function suggest(){
  close();
  const token=request,q=input.value.trim().toLowerCase();
  if(!q||composing||document.activeElement!==input)return;
  let hits;
  try{
   hits=(await loadCatalog()).filter(x=>x.name.toLowerCase().includes(q));
   hits.sort((a,b)=>a.name.toLowerCase().indexOf(q)-b.name.toLowerCase().indexOf(q)||a.name.length-b.name.length);
  }catch{hits=null}
  if(token!==request||document.activeElement!==input||composing)return;
  list.innerHTML=hits?.length?hits.map((x,i)=>`<div role="option" aria-selected="false" id="${id}Option${i}" data-player="${E(x.name)}"><b>${E(x.name)}</b><small>${x.count} 条战绩</small></div>`).join(''):`<div>${hits?'未找到匹配的玩家':'名单读取失败，请重新输入'}</div>`;
  list.scrollTop=0;list.hidden=false;input.setAttribute('aria-expanded','true')
 }
 input.oncompositionstart=()=>{composing=true;close()};
 input.oncompositionend=()=>{composing=false;suggest()};
 input.oninput=e=>{
  if(composing||e.isComposing)return;
  if(!input.value&&id==='historySearch')openHistory('');
  suggest()
 };
 input.onfocus=suggest;
 input.onclick=()=>{if(list.hidden)suggest()};
 input.onblur=()=>setTimeout(()=>{if(document.activeElement!==input)close()},180);
 list.onmousedown=e=>e.preventDefault();
 list.onclick=e=>{const option=e.target.closest('[data-player]');if(option)select(option.dataset.player)};
 input.onkeydown=e=>{
  if(composing||e.isComposing||e.keyCode===229)return;
  if(e.key==='Escape'){e.preventDefault();close();return}
  const items=list.hidden?[]:list.querySelectorAll('[data-player]');
  if(e.key==='Enter'){
   e.preventDefault();
   const choice=items[active]||(items.length===1?items[0]:null);
   if(choice)select(choice.dataset.player);
   else if(!items.length||[...items].some(x=>x.dataset.player===input.value.trim()))select(input.value.trim());
   else items[0].scrollIntoView({block:'nearest'});
  }else if(items.length&&['ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();
   if(active>=0)items[active].setAttribute('aria-selected','false');
   active=active<0?(e.key==='ArrowDown'?0:items.length-1):(active+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
   items[active].setAttribute('aria-selected','true');input.setAttribute('aria-activedescendant',items[active].id);items[active].scrollIntoView({block:'nearest'})
  }
 };
 if(id==='globalPlayer')$('historyForm').onsubmit=e=>{e.preventDefault();if(!composing)select(input.value.trim())}
}
bindPlayerSearch('historySearch');
bindPlayerSearch('globalPlayer');

// Capture only changing regions before the view is replaced.
const dashboardMotion=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const one=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s));
 const tracks=['#nav','#scoreBoard > .duel-controls','#duel > .duel-controls','#localDuelMetrics','.multi-tabs'];
 const ease='cubic-bezier(.22,.8,.22,1)';
 const active=s=>one(s+' > button.active');
 function move(button,old){
  if(!button||!old||reduced.matches)return;
  const r=button.getBoundingClientRect(),x=old.left-r.left,y=old.top-r.top;
  if(!r.width||Math.abs(x)+Math.abs(y)<2||Math.abs(y)>r.height*1.6)return;
  const style=button.style;
  style.setProperty('--from-x',x+'px');style.setProperty('--from-y',y+'px');
  style.setProperty('--from-w',old.width/r.width);
  button.classList.add('glide');
 }
 function enter(el,dy=6){
  if(el&&!reduced.matches)el.animate?.([{opacity:.36,transform:'translateY('+dy+'px)'},{opacity:1,transform:'none'}],{duration:260,easing:ease})
 }
 function rows(){
  const result=new Map();
  for(const row of all('.duel-split .duel-toprow,.player-table tbody tr')){
   const who=row.querySelector('[data-history-name]');
   const name=who?.dataset.historyName||row.children[1]?.firstChild?.textContent?.trim();
   if(!name)continue;
   const section=row.closest('.duel-split')?row.closest('section')?.id+row.parentElement.querySelector('h3')?.className:'table';
   const rect=row.getBoundingClientRect();
   if(rect.bottom>0&&rect.top<innerHeight)result.set([section,who?.dataset.guild,name].join('|'),{row,y:rect.top});
  }
  return result
 }
 function capture(){
  const visible=!reduced.matches&&displayedTab!==undefined;
  const order=[sortKey,dir,scoreOrder,duelMetric,boardDuty].join('/');
  const animateRows=visible&&tab===displayedTab&&one('#view')?.dataset.order!==order;
  const focus=document.activeElement;
  const scroller=one('#versusRank .scroll');
  return {scroll:scroller&&{left:scroller.scrollLeft,top:scroller.scrollTop},order,rects:visible?tracks.map(s=>active(s)?.getBoundingClientRect()):[],
    bars:one('#metricLeaders .left')?.style.width,
    labels:all('#metricLeaders .pushlabels b').map(b=>b.textContent),
    rows:animateRows?rows():null,job:one('.duelCard[aria-expanded=true]')?.dataset.duelJob,
    focus:tracks.find(s=>focus?.matches(s+' > button')),match:one('#view')?.dataset.match}
 }
 let frame;
 function updateRail(){
  frame=0;
  const rail=one('.section-dock');if(!rail)return;
  const buttons=Array.from(rail.children);
  let selected=buttons[0];
  for(const b of buttons)if($(b.dataset.section).getBoundingClientRect().top<=rail.offsetHeight+28)selected=b;
  const prev=rail.querySelector('.active');
  if(selected===prev)return;
  const rect=prev?.getBoundingClientRect();
  prev?.classList.remove('active','glide');prev?.removeAttribute('aria-current');
  selected.classList.add('active');selected.setAttribute('aria-current','location');move(selected,rect)
 }
 addEventListener('scroll',()=>{if(!frame&&one('.section-dock'))frame=requestAnimationFrame(updateRail)},{passive:true});
 function dock(){
  const body=one('.battle-content');if(!body||!$('versusRank'))return;
  const rail=document.createElement('div');rail.className='section-dock';
  rail.setAttribute('role','navigation');rail.setAttribute('aria-label','双方对比目录');

  for(const [id,label] of [['settle','结算'],['overview','总览'],['scoreBoard','评分'],['duel','对比'],['versusRank','排行']]){
   const target=$(id);if(!target)continue;
   const btn=document.createElement('button');btn.type='button';btn.dataset.section=id;btn.textContent=label;
   btn.onclick=()=>target.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});
   rail.append(btn)
  }
  body.prepend(rail);updateRail()
 }
 function apply(old,changed){
  const view=$('view');view.dataset.order=old.order;view.dataset.match=mid;
  dock();
  const multiButton=one('.multi-tabs [aria-pressed=true]');
  multiButton?.classList.add('active');
  if(old.scroll&&old.match===String(mid)&&!changed){
   const scroller=one('#versusRank .scroll');
   if(scroller){scroller.scrollLeft=old.scroll.left;scroller.scrollTop=old.scroll.top}
  }
  tracks.forEach((s,i)=>{
   const b=active(s);if(s===old.focus)b?.focus({preventScroll:true});
   if(!changed||!i)move(b,old.rects[i])
  });
  if(reduced.matches||changed||old.match===undefined)return;
  if(old.match!==String(mid)){enter(view);return}
  if(duelJob&&old.job!==duelJob)enter(one('.duelOpen'));
  if(!old.rows)return;
  const left=one('#metricLeaders .left');
  if(left&&old.bars&&old.bars!==left.style.width){
   const start=parseFloat(old.bars);
   for(const [bar,width] of [[left,start],[left.nextElementSibling,100-start]])
    bar.animate?.([{width:width+'%'},{width:bar.style.width}],{duration:360,easing:ease});
   all('#metricLeaders .pushlabels b').forEach((b,i)=>{
    const label=b.textContent,pattern=/([\d.]+)%$/,from=old.labels[i]?.match(pattern),to=label.match(pattern);
    if(!from||!to)return;
    const begin=performance.now();
    function tick(now){
     if(!b.isConnected)return;
     const t=Math.min(1,Math.max(0,(now-begin)/360));
     b.textContent=t===1?label:label.replace(pattern,(+to[1]+(from[1]-to[1])*(1-t)**3).toFixed(1)+'%');
     if(t<1)requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
   });
   enter(one('.duelCards'),4)
  }
  for(const [id,{row,y}] of rows()){
   const prev=old.rows.get(id);
   if(!prev)enter(row);
   else if(Math.abs(prev.y-y)>1)enter(row,Math.max(-180,Math.min(180,prev.y-y)))
  }
 }
 return {capture,apply}
})();

const boot=privateMode?privateArchive.init():start();



