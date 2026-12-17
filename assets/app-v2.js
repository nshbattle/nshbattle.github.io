
'use strict';
const $=id=>document.getElementById(id), E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fetchJSON=async path=>{const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('读取失败 '+path+' ('+r.status+')');return r.json()};
const metrics=[['kill','击杀'],['assist','助攻'],['damage','人伤'],['armor','人伤卸甲'],['tower','建筑伤害'],['break','破塔卸甲'],['heal','治疗量'],['taken','承伤'],['death','重伤'],['revive','复活/清泉'],['burn','焚骨']];
const large=new Set(['damage','armor','tower','break','heal','taken']), output=new Set(['kill','damage','armor','tower','break','burn']);
const squadNames=['进攻一团 · 一队 / 塔后队','进攻二团 · 一队 / 塔前队','进攻一团 · 二队 / 塔前队','进攻二团 · 二队 / 塔后队','进攻一团 · 三队 / 塔前队','进攻二团 · 三队 / 保镖队','防守一团 · 一队','防守二团 · 三队','防守一团 · 二队','防守二团 · 四队'];
const ordered=(ps,i)=>ps.filter(p=>p.squad===i).sort((a,b)=>(a.slot??99)-(b.slot??99)||a.name.localeCompare(b.name,'zh'));
const groupNames=['进攻一团','进攻二团','防守一团','防守二团'], groupOf=i=>i<0?'待归队':i>=6?(i%2?'防守二团':'防守一团'):i%2?'进攻二团':'进攻一团';
const awardRules=[['攻城掠地','tower',''],['破军杀阵','damage','gold'],['千人斩','kill','gold'],['起死回生','revive','heal'],['焚骨扬灰','burn',''],['铁甲丹心','taken',''],['妙手回春','heal','heal'],['与虎添翼','assist','']];
const tabs=["帮内个人排名","各职业排名","各战团战绩","各小队战绩","多场战绩对比","两帮战绩对比","玩家历史战绩"];
const navOrder=[5,0,1,2,3,4,6];
let db=[], mid=0, gid='仗剑', tab=5, scope='全帮', search='', filter='', sortKey='kill', dir=-1, compareId=-1, currentExport=null;
let rankFilters={'职业':'','分团':'','小队':''};
function resetRankFilters(){rankFilters={'职业':'','分团':'','小队':''};scope='全帮';filter=''}
function rankFilterValue(p,k){return k==='职业'?role(p):k==='分团'?groupOf(p.squad):squadNames[p.squad]||'待归队'}
function setRankFilter(k,v,toggle=false){if(!Object.prototype.hasOwnProperty.call(rankFilters,k))return;const next=toggle&&rankFilters[k]===v?'':v;rankFilters[k]=next;if(next&&k==='分团')rankFilters['小队']='';if(next&&k==='小队')rankFilters['分团']='';}
function rankSquadLinks(p){const group=groupOf(p.squad),squad=rankFilterValue(p,'小队');if(!squadNames[p.squad])return rankFilterButton('分团','待归队');const label=squad.split(' / ')[0].split(' · ')[1];return '<span class="rank-squad-links">'+rankFilterButton('分团',group)+'<span class="rank-squad-separator">·</span>'+rankFilterButton('小队',squad,label)+'</span>'}
function rankFilterButton(k,v,label=v){return `<button type="button" class="role-filter-link ${rankFilters[k]===v?'active':''}" data-rank-kind="${E(k)}" data-rank-value="${E(v)}" aria-pressed="${rankFilters[k]===v}" title="点击筛选，再点取消">${E(label)}</button>`}
let versusRoleFilter='',versusGuildFilter='';
let duelJob='',duelMetric='kill',duelMode='value',topMetric='kill';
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
function focus(g,k){return g.startsWith('防守')&&['kill','damage'].includes(k)?'defense':g.startsWith('进攻')&&['tower','break'].includes(k)?'attack':''}
function tags(p,ctx){return (ctx.awards.get(p.name)||[]).map(([n,c])=>`<span class="tag ${c}">${n}</span>`).join('')}
function selected(){return getGuild()?.players||[]}
function hasTeams(){return selected().some(p=>p.squad>=0)}
function orderedMetric(ps){return [...ps].sort((a,b)=>dir*(a[sortKey]-b[sortKey])||a.name.localeCompare(b.name,'zh'))}
function activeMetric(k){return k===sortKey?'metric-selected':''}
function metricBar(extra=''){return `<div class="filters metricbar">${[['kill','综合 / 击杀'],['damage','人伤'],['heal','治疗'],['tower','拆塔'],['armor','人卸'],['break','塔卸'],['assist','助攻'],['taken','承伤'],['revive','复活'],['burn','焚骨'],['death','重伤']].map(([k,n])=>`<button data-sort="${k}" class="${sortKey===k?'active':''}">${n}${sortKey===k?(dir<0?' ↓':' ↑'):''}</button>`).join('')}<div class="spacer"></div>${extra}<span class="small">再次点击切换升降序</span></div>`}
function saveFile(name,data,type){const a=document.createElement('a');const u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function csvExport(){const ps=currentExport||selected();const h=['玩家名字','职业','职责','分队','暂配说明','原击败','原清泉',...metrics.map(x=>x[1]),'称号'];const ctx=context(selected());const rows=ps.map(p=>[p.name,p.job,role(p),squadNames[p.squad]||'未知分队',p.note,p.rawKill,p.rawQing,...metrics.map(([k])=>p[k]),(ctx.awards.get(p.name)||[]).map(x=>x[0]).join('、')]);saveFile(`${gid}_${db[mid].file.replace(/\.csv$/,'')}_统计.csv`,'\uFEFF'+[h,...rows].map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8')}
function options(a,v){return a.map(([x,y])=>`<option value="${E(x)}" ${String(x)===String(v)?'selected':''}>${E(y)}</option>`).join('')}
function refreshSelectors(){$('match').innerHTML=fixtureOptions(fixtures.map((m,i)=>[i,m.label+(db[i].winner?' · '+db[i].winner+'胜':'')]),mid);if(!getGuild())gid=db[mid].guilds[0].name;$('guild').innerHTML=options(db[mid].guilds.map(g=>[g.name,g.name]),gid)}

async function loadMatch(i){let m=db[i];if(!m)throw Error('场次不存在');if(m.guilds.every(g=>Array.isArray(g.players)))return m;if(!matchPending.has(i)){const p=fetchJSON(m.path).then(r=>{if(r.file!==m.file||r.guilds.length!==m.guilds.length||r.guilds.some(g=>!m.guilds.some(x=>x.name===g.name&&x.count===g.count)||g.players.length!==g.count))throw Error('场次校验失败');db[i]={...m,...r};return db[i]}).finally(()=>matchPending.delete(i));matchPending.set(i,p)}return matchPending.get(i)}
function matchLoaded(i){return !!db[i]?.guilds.every(g=>Array.isArray(g.players))}
// Keep catalog indices stable for lazy loading and player history.
let fixtures=[],series=[];
function groupMatches(matches){
 const buckets=new Map();
 fixtures=[];series=[];
 matches.forEach((m,i)=>{
  const day=m.file.match(/^(\d{4})(\d{2})(\d{2})_/);
  const date=day?day.slice(1).join('-'):'日期待核';
  const names=m.guilds.map(g=>g.name);
  const key=JSON.stringify([day?date:m.path,[...names].sort()]);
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
    fixtures[i]={label:date+' · '+group+'第'+(k+1)+'场 · '+vs,peer:ids[1-k]};
   });
  }
 }
 series.sort((a,b)=>b.ids[0]-a.ids[0]);
}
function fixtureOptions(choices,value){
 const allowed=new Map(choices);
 return series.map(({title,ids})=>{
  const rows=ids.filter(i=>allowed.has(i)).map(i=>[i,allowed.get(i)]);
  return rows.length?'<optgroup label="'+E(title)+'">'+options(rows,value)+'</optgroup>':'';
 }).join('');
}
function compareChoices(){
 const rows=series.flatMap(s=>s.ids).filter(i=>i!==mid&&getGuild(db[i],gid)).map(i=>[i,fixtures[i].label]);
 const peer=fixtures[mid].peer;
 return rows.sort(([a],[b])=>Number(b===peer)-Number(a===peer));
}
async function render(){const token=++renderToken;try{if(!db.length)return;if(!matchLoaded(mid)){$('view').innerHTML='<div class="panel empty">正在读取本场战报…</div>';await loadMatch(mid)}if(token!==renderToken)return;if(!getGuild())gid=db[mid].guilds[0].name;if(tab===4&&multi==='archive'){await loadArchive(db.map((m,i)=>getGuild(m)?i:-1).filter(i=>i>=0),token)}else if(tab===4&&multi==='league'){const other=fixtures[mid].peer;if(other!==undefined)await loadMatch(other)}else if(tab===4){const choices=compareChoices();if(choices.length){if(!choices.some(([i])=>i===compareId))compareId=choices[0][0];if(!matchLoaded(compareId)){$('view').innerHTML='<div class="panel empty">正在读取对比场次…</div>';await loadMatch(compareId)}}}if(token!==renderToken)return;renderCore();afterView()}catch(err){if(token===renderToken)$('view').innerHTML='<div class="panel empty">战报加载失败：'+E(err.message)+' <button data-retry="view">重试</button></div>'}}
function loadCatalog(){if(catalog)return Promise.resolve(catalog);if(!catalogPending)catalogPending=fetchJSON(arenaRoot+'/players/index.json').then(d=>{if(d.schema!==2||!Array.isArray(d.players)||d.players.some(x=>!x.path.startsWith(arenaRoot+"/players/")||x.path.includes("..")))throw Error('个人索引版本不一致');catalog=groupPlayers(d.players);return catalog}).finally(()=>catalogPending=null);return catalogPending}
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
    const match=db.findIndex(m=>m.path===r.matchPath);
    if(match<0||db[match].file!==r.file||r.p.name!==key||!getGuild(db[match],x.guild))throw Error('战报与个人索引不一致，请刷新网页');
    return {...r,match,guild:x.guild};
   });
  })).then(parts=>{
   const records=parts.flat().sort((a,b)=>a.match-b.match);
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

function renderCore(){$('historyPicker').hidden=tab!==6;refreshSelectors();const ps=selected(),ctx=context(ps),pending=ps.filter(p=>p.squad<0),uncertain=ps.filter(p=>p.note),teams=hasTeams(),over=squadNames.map((n,i)=>ps.filter(p=>p.squad===i).length).filter(n=>n!==6).length;if(!teams&&[2,3].includes(tab))tab=0;if(!teams&&['分团','小队'].includes(scope)){scope='全帮';filter=''}$('headInfo').textContent=`${arenaTitle} · ${gid} · ${ps.length} 人 · ${db.length} 场战报`;$('status').innerHTML=`<b class="ok">${ps.length}/${getGuild().count} 名玩家 · 无重复</b>　|　${teams?`<span class="${pending.length||over?'warn':'ok'}">${pending.length} 人待归队 · ${over} 个小队非6人</span>　|　<span class="${uncertain.length?'warn':''}">${uncertain.length} 人暂配待确认</span>`:'<span class="small">未提供分队配置，仅展示个人与职业统计</span>'}　|　当前帮会：${E(gid)}`;$('nav').innerHTML=navOrder.map(i=>`<button data-tab="${i}" class="${i===tab?'active':''}" ${!teams&&[2,3].includes(i)?'disabled title="未提供分队配置"':''}>${tabs[i]}</button>`).join('');currentExport=null;[rankView,jobView,groupView,squadView,multiView,versusView,historyView][tab](ps,ctx);}
function table(ps,ctx,{ranking=false,g='',total=false,group=false,squadSize=0,cols=metrics}={}){let heads=(ranking?'<th class="identity">#</th>':'')+(squadSize?'<th>玩家ID</th><th>称号</th>':'<th class="identity">玩家ID / 称号</th>')+'<th class="identity">职业</th>'+(group?'<th class="identity">分队</th>':'')+cols.map(([k,n])=>`<th class="${focus(g,k)} ${ranking?activeMetric(k):''} ${ranking?'sortable':''}" ${ranking?`data-sort="${k}"`:''}>${n}${ranking&&sortKey===k?(dir<0?' ↓':' ↑'):''}</th>`).join('');let body=ps.map((p,i)=>`<tr>${ranking?`<td class="rank">${i+1}</td>`:''}<td class="name" title="${E(p.note)}"><button class="player-link" data-history-name="${E(p.name)}">${E(p.name)}</button>${p.note?'<span class="warn pending-mark">*</span>':''}${squadSize?`</td><td class="honors"><div>${tags(p,ctx)}<\/div>`:`<div class="tags">${tags(p,ctx)}</div>`}</td><td class="job">${ranking&&tab===0?rankFilterButton('职业',role(p)):E(role(p))}</td>${group?`<td class="group">${ranking&&tab===0?rankSquadLinks(p):E(squadNames[p.squad]?.split(' / ')[0]||'待归队')}</td>`:''}${cols.map(([k])=>`<td class="${color(p,k,ctx)} ${focus(g,k)} ${ranking?activeMetric(k):''}" title="原值 ${p[k]} · ${E(role(p))}均值 ${fmt(k,ctx.means[role(p)].sum[k]/ctx.means[role(p)].count)}">${fmt(k,p[k])}</td>`).join('')}</tr>`).join('');for(let i=ps.length;i<squadSize;i++)body+=`<tr class="unfilled" aria-hidden="true"><td colspan="${cols.length+3}"></td></tr>`;
if(total){let s=stats(ps);body+=`<tr class="total"><td colspan="${2+(ranking?1:0)+(group?1:0)+(squadSize?1:0)}">小计（${ps.length}人）</td>${cols.map(([k])=>`<td class="${focus(g,k)} ${ranking?activeMetric(k):''}">${fmt(k,s[k])}</td>`).join('')}</tr>`}return `<div class="scroll"><table class="player-table"><thead><tr>${heads}</tr></thead><tbody>${body}</tbody></table></div>`}
function rankView(ps,ctx){
 const teams=hasTeams(),available={'职业':Object.keys(ctx.by).sort(),'分团':teams?[...groupNames,'待归队']:[],'小队':teams?[...squadNames,'待归队']:[]};
 for(const k of Object.keys(rankFilters))if(!available[k].includes(rankFilters[k]))rankFilters[k]='';
 if(!teams&&['分团','小队'].includes(scope))scope='全帮';
 let choices=available[scope]||[];
 const list=orderedMetric(ps.filter(p=>(!search||p.name.toLowerCase().includes(search.toLowerCase()))&&Object.keys(rankFilters).every(k=>!rankFilters[k]||rankFilterValue(p,k)===rankFilters[k])));
 currentExport=list;
 const chips=Object.entries(rankFilters).filter(([k,v])=>v).map(([k,v])=>rankFilterButton(k,v,(k==='小队'?v.split(' / ')[0]:v)+' ×')).join('');
 $('view').innerHTML=metricBar('<button id="csv">导出当前CSV</button>')+`<div class="filters">${(teams?['全帮','职业','分团','小队']:['全帮','职业']).map(x=>`<button data-scope="${x}" class="${scope===x?'active':''}">${x}</button>`).join('')}${choices.length?`<select id="filter">${options([['','全部'],...choices.map(x=>[x,x])],rankFilters[scope])}</select>`:''}<input id="search" type="search" placeholder="搜索玩家ID" value="${E(search)}"><span class="small">${list.length} 人 · 点击职业、团名或队名筛选 · 点击表头排序</span></div>${chips||search?`<div class="filters rank-active-filters">${chips}<button data-rank-clear>清除筛选</button></div>`:''}<div class="panel">${list.length?table(list,ctx,{ranking:true,group:teams}):'<div class="empty">没有符合当前筛选条件的玩家。</div>'}</div>`
}
let jobFilter='';
function jobView(ps,ctx){
 const groups=Object.entries(ctx.by).sort((a,b)=>a[0].localeCompare(b[0],'zh'));
 if(!Object.hasOwn(ctx.by,jobFilter))jobFilter='';
 const chips=[['',ps],...groups].map(([job,players])=>{
  const active=job===jobFilter;
  return `<button type="button" data-job-filter="${E(job)}" class="${active?'active':''}" aria-pressed="${active}">${E(job||'全部')} <span>${players.length}</span></button>`;
 }).join('');
 const shown=groups.filter(([job])=>!jobFilter||job===jobFilter);
 $('view').innerHTML=`<div class="filters job-picker" role="group" aria-label="按职业筛选">${chips}</div>`+metricBar()+`<div class="note">均值按本场全帮同职责玩家计算，奶鸿与输出鸿音分开统计。</div>`+shown.map(([j,ls])=>`<div class="panel"><h3>${E(j)} <span>${ls.length} 人</span></h3>${table(orderedMetric(ls),ctx,{total:true,ranking:true})}<div class="foot">职业均值：${metrics.filter(([k])=>!(healer(ls[0])&&output.has(k))&&!(!healer(ls[0])&&k==='heal')).map(([k,n])=>`${n} ${fmt(k,ctx.means[j].sum[k]/ls.length)}`).join('　·　')}</div></div>`).join('')}
function groupRows(ps){return [...groupNames,'待归队'].map(g=>[g,ps.filter(p=>groupOf(p.squad)===g)]).filter(([g,ls])=>g!=='待归队'||ls.length)}
function summaryTable(ps,groups){const data=groups?groups.slice():groupRows(ps);data.push(['全帮合计',ps]);return `<div class="scroll"><table><thead><tr><th>统计范围</th><th>人数</th>${metrics.map(([k,n])=>`<th>${n}</th>`).join('')}</tr></thead><tbody>${data.map(([g,ls])=>{const s=stats(ls);const jump=groups&&ls.length&&g!=='全帮合计';return `<tr ${jump?`data-jump="detail-${g}"`:''} class="${g==='全帮合计'?'total':''}"><td>${jump?`<button class="group-link" aria-label="查看${g}明细">${g} ↓</button>`:`<b>${g}</b>`}</td><td>${ls.length}</td>${metrics.map(([k])=>`<td class="${focus(g,k)} ">${fmt(k,s[k])}</td>`).join('')}</tr>`}).join('')}</tbody></table></div>`}
function groupView(ps,ctx){if(!hasTeams()){$('view').innerHTML='<div class="note">未提供战团配置，暂不进行战团分析。</div>';return}const groups=groupRows(ps);$('view').innerHTML=metricBar('<span class="small">团内排序</span>')+`<div class="panel" id="group-summary" tabindex="-1"><h2>总团数据汇总 · 点击战团查看明细</h2>${summaryTable(ps,groups)}</div>`+groups.filter(([,ls])=>ls.length).map(([g,ls])=>`<div class="panel" tabindex="-1" id="detail-${g}"><h3>${g} <button class="group-link no-print" data-jump="group-summary">↑ 返回汇总</button> <span>${ls.length} 人</span></h3>${table(orderedMetric(ls),ctx,{g,total:true,ranking:true})}</div>`).join('')}
function squadView(ps,ctx){
 const teams=squadNames.map((_,i)=>ordered(ps,i));
let pending=ps.filter(p=>p.squad<0);$('view').innerHTML=`<div class="filters no-print"><b>固定双列战绩表</b><div class="spacer"></div><button id="png" class="primary">导出高清 PNG</button><button id="print">打印 / 保存PDF</button><button id="csv">导出完整CSV</button></div><div class="panel"><h2>总团数据汇总</h2>${summaryTable(ps)}</div><div class="squads">${squadNames.map((n,i)=>{const ls=teams[i],g=groupOf(i),squadSize=Math.max(ls.length,teams[i^1]?.length||0);return `<div class="panel"><h3 class="${i>=6?'d':i%2?'b':'a'}">${n}<span>${ls.length}/6 人${ls.some(p=>p.note)?' · '+ls.filter(p=>p.note).length+' 暂配':''}</span></h3>${ls.length?table(ls,ctx,{g,total:true,squadSize}):'<div class="empty">待分配人员</div>'}</div>`}).join('')}</div>${pending.length?`<div class="panel"><h3>待归队（${pending.length}人）</h3>${table(pending,ctx,{total:true})}</div>`:''}<div class="panel" style="margin-top:14px"><h3>称号及规则</h3><div class="foot">${awardRules.map(([n,k])=>n+'：'+metrics.find(x=>x[0]===k)[1]+'最高').join('　｜　')}　｜　高伤亡：重伤≥10，排除铁衣、素问、奶鸿。<br>击杀=击败+清泉；复活/清泉独立。全帮并列第一均标记；全员为0不授予该项称号。* 暂配人员待核对。</div></div>`}
function compareView(ps,ctx){let choices=compareChoices();if(!choices.length){$('view').innerHTML='<div class="panel empty">请再导入同帮会的一场战报。</div>';return}if(!choices.some(([i])=>i===compareId))compareId=choices[0][0];let other=getGuild(db[compareId],gid).players,a=stats(other),b=stats(ps),q=compareSearch.trim().toLowerCase(),list=ps.filter(p=>!q||p.name.toLowerCase().includes(q)),absent=other.filter(p=>!ps.some(v=>v.name===p.name)&&(!q||p.name.toLowerCase().includes(q)));$('view').innerHTML=`<div class="filters">基准场次 <select id="compare">${fixtureOptions(choices,compareId)}</select></div>${overviewGrid(fixtures[compareId].label,fixtures[mid].label,a,b,true)}<div class="panel"><h2>个人变化 · 同名玩家</h2><div class="filters" style="margin:10px 12px"><input id="compareSearch" type="search" placeholder="搜索玩家ID" value="${E(compareSearch)}"><span class="small">${list.length} 名当前玩家 · 点击姓名查看详情</span></div><div class="scroll"><table class="player-table"><thead><tr><th class="identity">玩家</th><th class="identity">职业</th>${['kill','damage','tower','heal','death'].map(k=>`<th>${metrics.find(x=>x[0]===k)[1]}（基准 → 当前）</th>`).join('')}</tr></thead><tbody>${list.map(p=>{let old=other.find(o=>o.name===p.name);return `<tr><td class="name"><button class="player-link" data-history-name="${E(p.name)}">${E(p.name)}</button></td><td class="job">${E(role(p))}</td>${['kill','damage','tower','heal','death'].map(k=>`<td>${old?fmt(k,old[k])+' → ': '新增 → '}${fmt(k,p[k])}</td>`).join('')}</tr>`}).join('')}</tbody></table></div><div class="foot">未参加当前场次：${absent.length?absent.map(p=>`<button class="player-link" data-index="${compareId}" data-history-name="${E(p.name)}">${E(p.name)}</button>`).join('、'):'无'}</div></div>`}
function historyCatalog(){return catalog||[]}
function historyMatchLabel(rec){return fixtures[rec.match].label}
function openHistory(name){snapshot='';historyQuery=name;historyName=name;tab=6;render()}
function historyApplicable(p,k){return !(role(p)==='鸿音待确认'||(healer(p)&&output.has(k))||(!healer(p)&&k==='heal'))}
function historyDelta(p,prev,k){if(!prev||p.job!==prev.job||role(p)!==role(prev)||!historyApplicable(p,k))return '';let d=p[k]-prev[k];if(!d)return '<span class="history-delta">— 持平</span>';let better=reverseColor(k)?d<0:d>0;return `<span class="history-delta ${better?'up':'down'}">${d>0?'+':'−'}${duelValue(k,Math.abs(d))}</span>`}
function historySupport(p){return healer(p)}
const historySupportKeys=['heal','taken','revive','assist','death'];
function historyMetricButtons(k,support){const list=support?[...historySupportKeys.map(key=>metrics.find(x=>x[0]===key)),...metrics.filter(([key])=>!historySupportKeys.includes(key))]:metrics;return list.map(([key,label])=>`<button data-history-metric="${key}" class="${key===k?'active':''} ${support&&historySupportKeys.includes(key)?'support-button':''}">${E(label)}</button>`).join('')}
function historyView(){if(document.activeElement!==$('historySearch'))$('historySearch').value=historyQuery;if(!catalog){$('view').innerHTML='<div class="panel empty">正在读取个人索引…</div>';if(!catalogPending)loadCatalog().then(()=>{if(tab===6)render()}).catch(err=>{if(tab===6)$('view').innerHTML='<div class="panel empty">个人索引读取失败：'+E(err.message)+' <button data-retry="view">重试</button></div>'});return}let people=historyCatalog(),q=historyQuery.trim().toLowerCase(),hits=people.filter(x=>!q||x.name.toLowerCase().includes(q));let selectedPlayer=hits.find(x=>x.name===historyName);if(!selectedPlayer&&q){let exact=hits.filter(x=>x.name.toLowerCase()===q);if(exact.length===1)selectedPlayer=exact[0];else if(hits.length===1)selectedPlayer=hits[0]}if(selectedPlayer){historyName=selectedPlayer.name;}$('historyCount').textContent=people.length+' 个玩家名 · '+arenaTitle+' · 双方帮会';let h='';if(q&&hits.length&&!selectedPlayer){h+=`<div class="panel"><div class="history-list">${hits.map(x=>`<button data-history-name="${E(x.name)}" class="${selectedPlayer===x?'active':''}">${E(x.name)} · ${x.count}条记录</button>`).join('')}</div></div>`}if(!selectedPlayer){$('view').innerHTML=h+`<div class="panel empty">${q?(hits.length?'请选择玩家名字。':'未找到匹配的玩家。'):'输入玩家姓名，或从排行榜点击姓名，即可查询当前类型的战绩。'}</div>`;return}let {name}=selectedPlayer;if(!playerCache.has(name)){$('view').innerHTML=h+'<div class="panel empty">正在读取 '+E(name)+' 的历史战绩…</div>';if(!playerPending.has(name))loadPerson(selectedPlayer).then(()=>{if(tab===6)render()}).catch(err=>{if(tab===6&&historyName===name){$('view').innerHTML=h+'<div class="panel empty">读取失败：'+E(err.message)+' <button data-retry="view">重试</button></div>'}});return}const records=growthRecords(name),guild=records.at(-1).guild,unique=new Set(records.map(r=>r.match)).size,collision=unique!==records.length,unit=collision?'条记录':'场',avg=collision?'每条平均':'场均';let ps=records.map(r=>r.p),sum=stats(ps),n=ps.length,last=ps.at(-1),support=historySupport(last),identity=JSON.stringify([name,role(last)]);if(historyMetricIdentity!==identity){historyMetricIdentity=identity;historyMetric=support?'heal':'kill'}if(snapshot){historyMetric=snapshot;snapshot=''}let k=historyMetric,max=Math.max(1,...ps.map(p=>p[k])),makeCard=key=>['累计'+metrics.find(x=>x[0]===key)[1],duelValue(key,sum[key]),avg+' '+duelValue(key,sum[key]/n),support&&historySupportKeys.includes(key)],cards=[['参战场次',unique,'仅统计有该玩家记录的场次',false],...(support?historySupportKeys:['kill','damage','tower','death']).map(makeCard)],mixed=ps.some(p=>historySupport(p)!==support);h+=`<div class="panel history-card"><h2>${E(name)} <span class="guild-pill ${guild===db[mid].guilds[0].name?'home':'away'}">最近帮会 · ${E(guild)}</span></h2><div class="small">最近职业：${E(role(last))}　｜　已收录 ${n} ${unit}　｜　${E(historyMatchLabel(records[0]))} 至 ${E(historyMatchLabel(records.at(-1)))}</div><div class="small">按完整名字汇总跨帮战绩，只统计实际参战记录。${collision?'同场双方有同名玩家，明细分列，平均值按记录条数计算。':''}</div>${support?'<div class="history-support-note">治疗系重点：治疗量、承伤、复活/清泉、助攻、重伤（承伤、重伤少绿多红）。</div>':''}${mixed?'<div class="small">历史职责发生变化：概览按最近职责展示，累计及平均值包含全部已收录参战记录。</div>':''}</div><div class="history-summary ${support?'support':''}">${cards.map(([label,v,note,core])=>`<div class="card ${core?'support-core':''}"><small>${label}</small><strong>${v}</strong><small>${note}</small></div>`).join('')}</div>${growth(name,records,k)}<div class="panel duel-panel"><h2>个人战绩趋势 <small>按场次排列</small></h2><div class="duel-controls">${historyMetricButtons(k,support)}</div><div class="history-chart">${records.map(r=>`<div class="chartrow"><span title="${E(r.file)}">${E(historyMatchLabel(r))} · ${E(r.guild)}</span><div class="bar"><i style="width:${r.p[k]/max*100}%"></i></div><b style="text-align:right">${duelValue(k,r.p[k])}</b></div>`).join('')}</div><div class="duel-info">条长表示该场原始数值；承伤、重伤按少绿多红显示，不将缺席记为0。</div></div><div class="panel"><h2>每场战绩明细 · ${n} ${unit}</h2><div class="scroll"><table class="history-table"><thead><tr><th>场次</th><th>帮会</th><th>职业</th><th>分队</th><th>战报称号</th>${metrics.map(([key,label])=>`<th class="${support&&historySupportKeys.includes(key)?'support-focus':''} ${key===k?'metric-selected':''}">${E(label)}</th>`).join('')}<th>详情</th></tr></thead><tbody>${records.map((r,i)=>{let p=r.p,prev=collision?undefined:records[i-1]?.p,ctx={means:{[role(p)]:r.mean},awards:new Map([[p.name,r.awards]])};return `<tr><td title="${E(r.file)}">${E(historyMatchLabel(r))}</td><td>${E(r.guild)}</td><td class="job">${E(role(p))}</td><td>${E(squadNames[p.squad]?.split(' / ')[0]||'未提供')}${p.note?' *':''}</td><td>${tags(p,ctx)||'—'}</td>${metrics.map(([key])=>`<td class="${color(p,key,ctx)} ${historySupport(p)&&historySupportKeys.includes(key)?'support-focus':''} ${key===k?'metric-selected':''}">${fmt(key,p[key])}${historyDelta(p,prev,key)}</td>`).join('')}<td><button data-history-match="${r.match}" data-history-guild="${E(r.guild)}">查看本场</button></td></tr>`}).join('')}<tr class="total"><td colspan="5">累计（${n}${unit}）</td>${metrics.map(([key])=>`<td class="${support&&historySupportKeys.includes(key)?'support-focus':''}">${fmt(key,sum[key])}</td>`).join('')}<td></td></tr><tr class="total"><td colspan="5">${avg}</td>${metrics.map(([key])=>`<td class="${support&&historySupportKeys.includes(key)?'support-focus':''}">${large.has(key)?fmt(key,sum[key]/n):(sum[key]/n).toLocaleString('zh-CN',{maximumFractionDigits:1})}</td>`).join('')}<td></td></tr></tbody></table></div><div class="foot">伤害、卸甲、治疗、承伤以万为单位。主数值颜色仍为本场同职业均值评价；下方增减值仅比较相邻参战场次，同职业同职责才显示，承伤、重伤反向。职业或战术变化可能影响数据，不代表个人水平变化。</div></div>`;$('view').innerHTML=h}
function duelJobs(ca,cb){const order=['输出鸿音','九灵','奶鸿','沧澜','潮光','玄机','碎梦','神相','素问','血河','铁衣','龙吟','鸿音待确认'];const all=[...new Set([...Object.keys(ca.by),...Object.keys(cb.by)])];return all.sort((a,b)=>(order.includes(a)?order.indexOf(a):99)-(order.includes(b)?order.indexOf(b):99)||a.localeCompare(b,'zh'))}
function duelName(k){return metrics.find(x=>x[0]===k)?.[1]||k}
function duelValue(k,v){return large.has(k)?fmt(k,v)+'万':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:1})}
function duelMetricButtons(kind,active){return metrics.map(([k,n])=>`<button data-${kind}="${k}" class="${k===active?'active':''}">${E(n)}</button>`).join('')}
function duelOrder(ps,k){return [...ps].sort((a,b)=>(k==='death'?1:-1)*(a[k]-b[k])||a.name.localeCompare(b.name,'zh'))}
function duelHead(a,b,label='职业'){return `<div class="mirror-head"><span>${E(label)}</span><span class="duel-blue">${E(a.name)}</span><span class="duel-red">${E(b.name)}</span></div>`}
function pushPanel(a,b){const push=p=>p.tower,at=a.players.reduce((x,p)=>x+push(p),0),bt=b.players.reduce((x,p)=>x+push(p),0),tot=at+bt;let percent=tot?at/tot*100:50;let top=(g,side)=>`<div><h3>${E(g.name)} · 推塔 TOP5</h3>${[...g.players].sort((x,y)=>push(y)-push(x)||x.name.localeCompare(y.name,'zh')).slice(0,5).map((p,i)=>`<div class="duel-toprow"><span class="rank">${i+1}</span><span>${E(p.name)} <small class="small">${E(role(p))}</small></span><strong class="${side}" title="建筑伤害 ${fmt('tower',p.tower)}万">${fmt('tower',push(p))}万</strong></div>`).join('')}</div>`;let unit=v=>v>=1e8?(v/1e8).toFixed(2)+'亿':fmt('tower',v)+'万';return `<div id="tower" class="panel duel-panel"><h2>推塔对比 <small>仅建筑伤害</small></h2><div class="duel-rank-title">建筑伤害总量</div><div class="pushbar"><span class="left" style="width:${percent}%">${unit(at)}</span><span class="right" style="width:${100-percent}%">${unit(bt)}</span></div><div class="pushlabels"><b class="duel-blue">${E(a.name)} · ${percent.toFixed(1)}%</b><b class="duel-red">${E(b.name)} · ${(100-percent).toFixed(1)}%</b></div><div class="duel-split">${top(a,'duel-blue')}${top(b,'duel-red')}</div><div class="duel-info">推塔对比仅统计建筑伤害，不计入破塔卸甲；不等于实际拆除建筑数量。</div></div>`}
function matchupPanel(a,b,ca,cb){let jobs=duelJobs(ca,cb);if(!jobs.includes(duelJob))duelJob=jobs.includes('神相')?'神相':jobs[0];let k=duelMetric,x=duelOrder(ca.by[duelJob]||[],k),y=duelOrder(cb.by[duelJob]||[],k),sx=stats(x)[k],sy=stats(y)[k];let val=(p,total)=>duelMode==='share'?(total?p[k]/total*100:0):p[k],max=Math.max(1,...x.map(p=>val(p,sx)),...y.map(p=>val(p,sy)));let half=(p,side,total)=>{if(!p)return `<div class="mirror-half ${side}"><b class="muted">—</b></div>`;let v=val(p,total);return `<div class="mirror-half ${side}" title="${E(p.name)} · 原值 ${duelValue(k,p[k])}"><i style="width:${v/max*100}%"></i><b>${E(p.name)}　${duelMode==='share'?v.toFixed(1)+'%':duelValue(k,p[k])}</b></div>`};return `<div id="duel" class="panel duel-panel"><h2>对位分析 <small>同职业双方并排排行</small></h2><div class="duel-controls">${jobs.map(j=>`<button data-duel-job="${E(j)}" class="${j===duelJob?'active':''}">${E(j)}</button>`).join('')}</div><div class="duel-controls">${duelMetricButtons('duel-metric',k)}<span class="spacer"></span><button data-duel-mode="value" class="mode ${duelMode==='value'?'active':''}">总数值</button><button data-duel-mode="share" class="mode ${duelMode==='share'?'active':''}">占比%</button></div><div class="duel-rank-title">${E(duelJob)} · ${E(duelName(k))} · ${x.length} vs ${y.length} 人</div><div class="mirror">${duelHead(a,b,'名次')}${Array.from({length:Math.max(x.length,y.length)},(_,i)=>`<div class="mirror-row"><span class="mirror-label">#${i+1}</span>${half(x[i],'left',sx)}${half(y[i],'right',sy)}</div>`).join('')}</div><div class="duel-info">按所选指标${k==='death'?'从少到多':'从高到低'}排列。两侧使用同一刻度；占比为个人数值 ÷ 所属帮会该职业该指标合计。人数不等时缺位显示 —。排名对位不代表实际战斗中一对一交手。</div></div>`}
function topRolePanel(a,b,ca,cb){let k=topMetric,jobs=duelJobs(ca,cb);const valid=p=>!(healer(p)&&output.has(k))&&!(!healer(p)&&k==='heal');let rows=jobs.map(j=>({j,x:duelOrder((ca.by[j]||[]).filter(valid),k)[0],y:duelOrder((cb.by[j]||[]).filter(valid),k)[0]}));let max=Math.max(1,...rows.flatMap(({x,y})=>[x?.[k]||0,y?.[k]||0]));let half=(p,side)=>p?`<div class="mirror-half ${side}" title="${E(p.name)} · ${E(duelName(k))} ${duelValue(k,p[k])}"><i style="width:${p[k]/max*100}%"></i><b>${E(p.name)}　${duelValue(k,p[k])}</b></div>`:`<div class="mirror-half ${side}"><b class="muted">—</b></div>`;return `<div id="best" class="panel duel-panel"><h2>职业维度对比 <small>各职业 TOP1</small></h2><div class="duel-controls">${duelMetricButtons('top-metric',k)}</div><div class="duel-rank-title">${E(duelName(k))} · 各职业 TOP1</div><div class="mirror">${duelHead(a,b)}${rows.map(({j,x,y})=>`<div class="mirror-row"><span class="mirror-label">${E(j)}</span>${half(x,'left')}${half(y,'right')}</div>`).join('')}</div><div class="duel-info">双方分别取同职业最佳数值（重伤取最少）。同值时按战报ID排序显示一名；条长表示原始数值，并非评分。治疗系输出指标、非治疗系治疗量及缺失职业显示 —。</div></div>`}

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
  return [!pair?`<button data-sort="${k}" class="stat-sort">${n}${sortKey===k?(dir<0?' ↓':' ↑'):''}</button>`:n,
   `<span class="${win>0?'stronger':''}">${fmt(k,x)}</span>`,
   `<span class="${win<0?'stronger':''}">${fmt(k,y)}</span>`,
   `<span title="${E(pair?'当前减基准':'左方减右方')} ${delta}">${change}</span>`]
 });
 const labelsRow=['指标',...col.map(E),pair?diff:`${E(left.split('（')[0])} − ${E(right.split('（')[0])}`];
 const rows=labelsRow.map((label,i)=>`<tr><th scope="row">${label}</th>${values.map((v,m)=>`<${i?'td':'th'} class="${!pair&&metrics[m][0]===sortKey?'chosen':''}">${v[i]}</${i?'td':'th'}>`).join('')}</tr>`);
 return `<section class="panel stat-block ${pair?'pair-stats':''}" ><h2>${title}<small>${labels}</small></h2>
 <table class="stat-wide"><thead>${rows[0]}</thead><tbody>${rows.slice(1).join('')}</tbody></table>
 <table class="stat-narrow"><thead><tr>${labelsRow.map((v,i)=>`<th>${i===3&&!pair?'左减右':v}</th>`).join('')}</tr></thead><tbody>${values.map(v=>`<tr>${v.map((x,i)=>`<${i?'td':'th'}>${x}</${i?'td':'th'}>`).join('')}</tr>`).join('')}</tbody></table></section>`
}


const battleSections=[['overview','综合数据'],['tower','推塔对比'],['duel','同职对位'],['best','各职业第一'],['jobs','职业总量与人均'],['versusRank','个人排行']];
function battleMenu(){
 return `<div class="directory-rail no-print"><aside id="battleMenu" class="battle-menu no-print">
 <div class="directory-title"><span aria-hidden="true">☰</span> 对比目录</div>
 <button id="directoryToggle" aria-label="对比目录" aria-expanded="false" aria-controls="directoryBody"><span aria-hidden="true">☰</span> 目录</button>
 <div id="directoryBody"><nav aria-label="对比页快速跳转">${battleSections.map(([id,label],i)=>`<button data-section="${id}" ${i===0?'aria-current="location"':''}><span>0${i+1}</span>${label}</button>`).join('')}</nav>
 <div class="menu-sort"><label for="battleSort">排行排序</label><select id="battleSort">${options(metrics,sortKey)}</select><button data-sort="${sortKey}">${dir<0?'↓ 降序':'↑ 升序'}</button></div>
 <button data-action="top">↑ 回顶部</button></div></aside></div>`
}
function jumpBattle(id){
 const target=$(id),toggle=$('directoryToggle');
 if(!target||!toggle)return;
 toggle.setAttribute('aria-expanded','false');
 target.style.scrollMarginTop=(toggle.closest('.directory-rail').offsetHeight+12)+'px';
 target.scrollIntoView({block:'start'});
 updateDirectory()
}
function updateDirectory(){
 const menu=$('battleMenu');
 if(!menu||tab!==5)return;
 const edge=menu.closest('.directory-rail').offsetHeight+32;
 let current=battleSections[0];
 for(const item of battleSections)if($(item[0])?.getBoundingClientRect().top<=edge)current=item;
 if(window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-2)current=battleSections.at(-1);
 const active=menu.querySelector('[aria-current]');
 if(active?.dataset.section===current[0])return;
 active?.removeAttribute('aria-current');
 menu.querySelector(`[data-section="${current[0]}"]`).setAttribute('aria-current','location');
 $('directoryToggle').title='对比目录 · '+current[1]
}
let directoryFrame=0;
function scheduleDirectory(){
 if(tab!==5||directoryFrame||typeof requestAnimationFrame!=='function')return;
 directoryFrame=requestAnimationFrame(()=>{directoryFrame=0;updateDirectory()})
}
window.addEventListener('scroll',scheduleDirectory,{passive:true});
window.addEventListener('resize',scheduleDirectory);
document.addEventListener('click',e=>{
 const toggle=$('directoryToggle');
 if(!toggle)return;
 if(toggle.contains(e.target))toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
 else if(!e.target.closest('#battleMenu')||e.target.closest('[data-action="top"]'))toggle.setAttribute('aria-expanded','false')
});
document.addEventListener('keydown',e=>{
 const toggle=$('directoryToggle');
 if(e.key==='Escape'&&toggle?.getAttribute('aria-expanded')==='true'){toggle.setAttribute('aria-expanded','false');toggle.focus()}
});
function versusView(){let gs=db[mid].guilds;if(gs.length<2){$('view').innerHTML='<div class="panel empty">本场只有一个帮会的战报，暂无双方对比。</div>';return}let [a,b]=gs,sa=stats(a.players),sb=stats(b.players),ca=context(a.players),cb=context(b.players),jobs=[...new Set([...Object.keys(ca.by),...Object.keys(cb.by)])].sort((x,y)=>x.localeCompare(y,'zh'));let metric=metrics.find(([k])=>k===sortKey)[1];if(versusRoleFilter&&!jobs.includes(versusRoleFilter))versusRoleFilter='';if(versusGuildFilter&&!gs.some(g=>g.name===versusGuildFilter))versusGuildFilter='';let ranks=[...a.players.map(p=>({p,g:a.name,ctx:ca})),...b.players.map(p=>({p,g:b.name,ctx:cb}))].filter(x=>(!versusRoleFilter||role(x.p)===versusRoleFilter)&&(!versusGuildFilter||x.g===versusGuildFilter)).sort((x,y)=>dir*(x.p[sortKey]-y.p[sortKey])||x.p.name.localeCompare(y.p.name,'zh'));$('view').innerHTML='<div class="battle-layout">'+battleMenu()+'<div class="battle-content"><div id="overview">'+settlementPanel(db[mid])+overviewGrid(`${a.name}（${a.players.length}人）`,`${b.name}（${b.players.length}人）`,sa,sb)+recap(a,b)+`</div>${pushPanel(a,b)}${matchupPanel(a,b,ca,cb)}${topRolePanel(a,b,ca,cb)}<div id="jobs" class="panel"><h2>双方职业对比 · ${metric}</h2><div class="scroll"><table class="versus-role-table"><thead><tr><th>职业 / 职责</th><th>${E(a.name)} 人数</th><th>合计</th><th>人均</th><th>${E(b.name)} 人数</th><th>合计</th><th>人均</th></tr></thead><tbody>${jobs.map(j=>{let x=ca.by[j]||[],y=cb.by[j]||[],vx=stats(x)[sortKey],vy=stats(y)[sortKey];return `<tr><td>${E(j)}</td><td>${x.length}</td><td>${fmt(sortKey,vx)}</td><td class="metric-selected">${x.length?fmt(sortKey,vx/x.length):'—'}</td><td>${y.length}</td><td>${fmt(sortKey,vy)}</td><td class="metric-selected">${y.length?fmt(sortKey,vy/y.length):'—'}</td></tr>`}).join('')}</tbody></table></div></div><div class="panel" id="versusRank"><h2>双方个人排行榜 · ${metric}（${ranks.length}人）</h2><div class="versus-role-filter"><span class="small">点击帮会或职业筛选，可组合使用</span>${versusGuildFilter?`<button class="guild-pill guild-filter-link ${versusGuildFilter===a.name?'home':'away'} active" data-versus-guild="${E(versusGuildFilter)}" aria-pressed="true" title="取消帮会筛选">${E(versusGuildFilter)} ×</button>`:""}${versusRoleFilter?`<button class="role-filter-link active" data-versus-role="${E(versusRoleFilter)}" aria-pressed="true" title="取消职业筛选">${E(versusRoleFilter)} ×</button>`:""}${versusRoleFilter||versusGuildFilter?'<button data-versus-clear>清除筛选</button>':""}</div><div class="scroll"><table class="player-table"><thead><tr><th class="identity">#</th><th class="identity">玩家ID / 称号</th><th class="identity">帮会</th><th class="identity">职业</th>${metrics.map(([k,n])=>`<th data-sort="${k}" class="sortable ${activeMetric(k)}">${n}${sortKey===k?(dir<0?' ↓':' ↑'):''}</th>`).join('')}</tr></thead><tbody>${ranks.map(({p,g,ctx},i)=>`<tr><td class="rank">${i+1}</td><td class="name"><button class="player-link" data-guild="${E(g)}" data-history-name="${E(p.name)}">${E(p.name)}</button><div class="tags">${tags(p,ctx)}</div></td><td class="job"><button type="button" class="guild-pill guild-filter-link ${g===a.name?'home':'away'} ${versusGuildFilter===g?'active':''}" data-versus-guild="${E(g)}" aria-pressed="${versusGuildFilter===g}" title="点击筛选该帮会，再点取消">${E(g)}</button></td><td class="job"><button type="button" class="role-filter-link ${versusRoleFilter===role(p)?'active':''}" data-versus-role="${E(role(p))}" aria-pressed="${versusRoleFilter===role(p)}" title="点击筛选该职业，再点取消">${E(role(p))}</button></td>${metrics.map(([k])=>`<td class="${color(p,k,ctx)} ${activeMetric(k)}">${fmt(k,p[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="foot">称号按各自帮会评选；颜色按所属帮会的同职业均值计算。</div></div></div></div>`;scheduleDirectory()}
// Deterministic PNG export: fixed columns and 10 panels, no generative model.
function pngExport(){const ps=selected(),ctx=context(ps),pending=ps.filter(p=>p.squad<0),w=2100,pad=20,gap=12,cw=(w-2*pad-gap)/2,rows=Array.from({length:5},(_,i)=>Math.max(6,ps.filter(p=>p.squad===i*2).length,ps.filter(p=>p.squad===i*2+1).length)),rh=Math.max(34,...ps.map(p=>(ctx.awards.get(p.name)||[]).length*11+6)),ph=n=>34+26+(n+1)*rh+10,top=265+19*(groupNames.length-3)+(pending.length?19:0),footer=160,h=top+rows.reduce((a,n)=>a+ph(n)+gap,0)+(pending.length?ph(pending.length)+gap:0)+footer;const canvas=document.createElement('canvas');canvas.width=w*2;canvas.height=h*2;const c=canvas.getContext('2d');c.scale(2,2);const font='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif',fg='#20283a',palette={up:'#137c4a',down:'#c63042',attack:'#fff0d1',defense:'#e0effb'};function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}function tx(s,x,y,size=13,col=fg,b=false,align='left',max=0){c.font=`${b?'600':'400'} ${size}px ${font}`;c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';if(max>0)c.fillText(String(s),x,y,max);else c.fillText(String(s),x,y)}function cell(s,x,y,ww,hh,{bg='',col=fg,b=false,align='center',size=13}={}){if(bg)rect(x,y,ww,hh,bg);tx(s,align==='left'?x+4:x+ww/2,y+hh/2,size,col,b,align,ww-8)}function lineWidths(total,weights){const sum=weights.reduce((a,b)=>a+b,0);return weights.map(v=>v*total/sum)}rect(0,0,w,h,'#f4f3ef');rect(pad,15,w-2*pad,69,'#252b34');tx('逆水寒 / 帮战数据复盘',pad+15,30,13,'#cbd4e3');tx(`${gid} | ${fixtures[mid].label}`,pad+15,59,24,'white',true);tx(`${ps.length} 人 · 10 小队 · 4 战团`,w-pad-15,45,19,'white',true,'right');let sy=94;rect(pad,sy,w-2*pad,146+19*(groupNames.length-3)+(pending.length?19:0),'white');tx('总团数据汇总',pad+8,sy+13,17,fg,true);let groups=[...groupNames,'待归队'].map(g=>[g,ps.filter(p=>groupOf(p.squad)===g)]).filter(([g,ls])=>g!=='待归队'||ls.length);groups.push(['全帮合计',ps]);let sw=lineWidths(w-2*pad,[2,1,1,1,1.6,1.5,1.6,1.5,1.6,1.6,1,1.3,1]);let xx=pad;['统计范围','人数',...metrics.map(x=>x[1])].forEach((t,i)=>{cell(t,xx,sy+26,sw[i],22,{bg:'#e8ebf1',b:true});xx+=sw[i]});groups.forEach(([g,ls],j)=>{let x=pad,s=stats(ls),y=sy+48+j*19;[g,ls.length,...metrics.map(([k])=>fmt(k,s[k]))].forEach((t,i)=>{let bg=g==='全帮合计'?'#252b34':palette[focus(g,metrics[i-2]?.[0])]||(j%2?'#fff':'#f1f1ef');cell(t,x,y,sw[i],19,{bg,col:g==='全帮合计'?'white':fg,b:true,size:13});x+=sw[i]})});tx('绿 >120% · 黑 80%–120% · 红 <80%；承伤、重伤反向；奶系输出/非治疗系治疗不着色；伤害类：万',pad+5,top-9,14,fg,true);let y=top;function panel(ls,x,y,width,n,g){const height=ph(n),ws=lineWidths(width-8,[130,70,46,48,73,68,73,68,70,75,48,61,46,113]);rect(x,y,width,height,'white');rect(x,y,width,34,g.startsWith('防守')?'#316177':g==='进攻二团'?'#92602a':g==='进攻一团'?'#923d39':'#7b6b50');tx(g==='待归队'?g:namesForPanel,x+8,y+17,16,'white',true);tx(`${ls.length} 人`,x+width-8,y+17,12,'white',false,'right');let xx=x+4;['玩家ID','职业',...metrics.map(x=>x[1]),'战报称号'].forEach((t,i)=>{let k=metrics[i-2]?.[0];cell(t,xx,y+34,ws[i],26,{bg:palette[focus(g,k)]||'#e7e9ee',b:true,size:11});xx+=ws[i]});for(let i=0;i<n;i++){let p=ls[i],yy=y+60+i*rh,xx=x+4;if(!p){rect(xx,yy,width-8,rh,'#f7f8f9');continue}let bg=p.note?'#fff8e8':i%2?'#ffffff':'#f5f6f7';let vals=[p.name+(p.note?'*':''),role(p),...metrics.map(([k])=>fmt(k,p[k]))];vals.forEach((t,j)=>{let k=metrics[j-2]?.[0];cell(t,xx,yy,ws[j],rh,{bg:palette[focus(g,k)]||bg,col:k?palette[color(p,k,ctx)]||fg:fg,b:!!k&&!!focus(g,k)||j===0,align:j===0?'left':'center',size:j===0?12:13});xx+=ws[j]});rect(xx,yy,ws[ws.length-1],rh,bg);const aa=ctx.awards.get(p.name)||[];aa.forEach(([a,cl],j)=>tx(a,xx+ws[ws.length-1]/2,yy+rh/2+(j-(aa.length-1)/2)*11,10,cl==='bad'?'#c63042':cl==='heal'?'#137c66':cl==='gold'?'#a86a18':'#5369b5',true,'center',ws[ws.length-1]-5));}let yy=y+60+n*rh,s=stats(ls);cell(`小队合计（${ls.length}人）`,x+4,yy,ws[0]+ws[1],rh,{bg:'#e5e7ec',b:true,align:'left'});let lx=x+4+ws[0]+ws[1];metrics.forEach(([k],i)=>{cell(fmt(k,s[k]),lx,yy,ws[i+2],rh,{bg:palette[focus(g,k)]||'#e5e7ec',b:true});lx+=ws[i+2]});rect(lx,yy,ws.at(-1),rh,'#e5e7ec')}
let namesForPanel='';for(let i=0;i<5;i++){for(let j=0;j<2;j++){let ix=i*2+j;namesForPanel=squadNames[ix];panel(ordered(ps,ix),pad+j*(cw+gap),y,cw,rows[i],groupOf(ix))}y+=ph(rows[i])+gap}if(pending.length){namesForPanel='待归队';panel(pending,pad,y,w-2*pad,pending.length,'待归队');y+=ph(pending.length)+gap}rect(pad,y,w-2*pad,footer-15,'white');tx('战报称号 / 全帮评选（并列均标记）',pad+10,y+16,17,fg,true);[...awardRules,['高伤亡','death','bad']].forEach(([a,k],i)=>tx(a+'：'+(a==='高伤亡'?'重伤≥10，排除铁衣、素问、奶鸿':metrics.find(x=>x[0]===k)[1]+'最高'),pad+10+(i%3)*680,y+42+Math.floor(i/3)*21,14,fg));const notes=ps.filter(p=>p.note).map(p=>p.name+'：'+p.note);tx(`* 暂配 ${notes.length} 人：${notes.join('；')||'无'}`,pad+10,y+111,13,'#9b5a15',false,'left',w-2*pad-20);tx('数据来自原始 CSV；击杀=击败+清泉；复活/清泉独立。鸿音职责按当前战报分类。',pad+10,y+133,13,'#697386');canvas.toBlob(blob=>{if(!blob){message('PNG 导出失败，请用打印或CSV导出。');return}const a=document.createElement('a');let u=URL.createObjectURL(blob);a.href=u;a.download=`${gid}_${db[mid].file.replace(/\.csv$/,'')}_小队战绩.png`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)},'image/png');}
$('nav').onclick=e=>{let b=e.target.closest('[data-tab]');if(b&&!b.disabled){tab=+b.dataset.tab;render()}};
$('match').onchange=e=>{versusRoleFilter='';versusGuildFilter='';mid=+e.target.value;compareId=-1;resetRankFilters();render()};$('guild').onchange=e=>{gid=e.target.value;resetRankFilters();render()};
$('view').onclick=e=>{
const section=e.target.closest('[data-section]');
if(section)return jumpBattle(section.dataset.section);
const jump=e.target.closest('[data-jump]');
if(jump){
  const target=$(jump.dataset.jump);
  const bar=document.querySelector('#view .metricbar');
  target.style.scrollMarginTop=((bar?.offsetHeight||0)+10)+'px';
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
  return;
}
let b=e.target.closest('[data-job-filter],[data-sort],[data-scope],[data-duel-job],[data-duel-metric],[data-duel-mode],[data-top-metric],[data-history-name],[data-history-metric],[data-history-match],[data-retry],[data-versus-role],[data-versus-guild],[data-versus-clear],[data-rank-kind],[data-rank-clear],#csv,#png,#print');if(!b)return;if(b.hasAttribute('data-job-filter')){
 const picker=b.closest('.job-picker'),stuck=picker.getBoundingClientRect().top<=1;
 const job=b.dataset.jobFilter;
 jobFilter=jobFilter===job?'':job;
 render().then(()=>{
  const next=$('view').querySelector('.job-picker');
  if(!next)return;
  if(stuck)next.scrollIntoView({block:'start'});
  next.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
 });
 return;
}if(b.hasAttribute('data-rank-clear')||b.dataset.rankKind){if(b.hasAttribute('data-rank-clear')){resetRankFilters();search=''}else{const k=b.dataset.rankKind,v=b.dataset.rankValue;if(!Object.prototype.hasOwnProperty.call(rankFilters,k))return;setRankFilter(k,v,true);scope=k}render()}else if(b.hasAttribute('data-versus-clear')||b.dataset.versusRole||b.dataset.versusGuild){if(b.hasAttribute('data-versus-clear')){versusRoleFilter='';versusGuildFilter=''}else if(b.dataset.versusRole){versusRoleFilter=versusRoleFilter===b.dataset.versusRole?'':b.dataset.versusRole}else{versusGuildFilter=versusGuildFilter===b.dataset.versusGuild?'':b.dataset.versusGuild}render().then(()=>jumpBattle('versusRank'))}else if(b.dataset.retry){if(b.dataset.retry==='start')start();else render()}else if(b.dataset.historyName){if(tab===6)openHistory(b.dataset.historyName);else person(b.dataset.historyName,b.dataset.guild||gid,Number(b.dataset.index??mid))}else if(b.dataset.historyMetric){historyMetric=b.dataset.historyMetric;render()}else if(b.dataset.historyMatch!==undefined){mid=+b.dataset.historyMatch;compareId=-1;gid=b.dataset.historyGuild;resetRankFilters();search=historyName;tab=0;render()}else if(b.dataset.duelJob){duelJob=b.dataset.duelJob;render()}else if(b.dataset.duelMetric){duelMetric=b.dataset.duelMetric;render()}else if(b.dataset.duelMode){duelMode=b.dataset.duelMode;render()}else if(b.dataset.topMetric){topMetric=b.dataset.topMetric;render()}else if(b.dataset.sort){const k=b.dataset.sort;dir=sortKey===k?-dir:(k==='death'?1:-1);sortKey=k;render()}else if(b.dataset.scope){scope=b.dataset.scope;if(scope==='全帮')resetRankFilters();render()}else if(b.id==='csv')csvExport();else if(b.id==='png')pngExport();else if(b.id==='print')window.print()};
$('view').onchange=e=>{const b=e.target;if(b.id==='battleSort'){sortKey=b.value;dir=sortKey==='death'?1:-1;render()}else if(b.id==='filter'){setRankFilter(scope,b.value);render()}else if(b.id==='compare'){compareId=+b.value;render()}};$('view').oninput=e=>{const id=e.target.id;if(e.isComposing||!['search','compareSearch'].includes(id))return;const value=e.target.value,pos=e.target.selectionStart;if(id==='search')search=value;else compareSearch=value;render();const el=$(id);if(el){el.focus();if(pos!==null)el.setSelectionRange(pos,pos)}};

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

const boot=start();
