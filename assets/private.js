'use strict';
function parseBattle(file,source){
 const fail=msg=>{throw Error(msg)};
 const clean=v=>{if(!v||v.length>60||/[<>&"'\x00-\x1f]/.test(v)||v in Object.prototype)fail('名称包含不支持的字符');return v};
 if(!/^\d{8}_\d{3,6}_.+\.csv$/i.test(clean(file)))fail('请保留原始日期和时间文件名');
 const lines=source.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim()).map(line=>{
  if(!/^"[^"]*"(,"[^"]*")*$/.test(line))fail('请使用游戏原始 CSV');
  return line.slice(1,-1).split('","').map(x=>x.trim())
 });
 function number(x){if(!/^\d+$/.test(x)||!Number.isSafeInteger(+x))fail('发现缺失或无效数值');return +x}
 const guilds=[];
 for(let i=0;i<2;i++){
  const team=lines.shift(),head=lines.shift();
  if(team?.length!==2||head?.join(',')!=='玩家名字,职业,击败/清泉,助攻,资源,对玩家伤害,人伤卸甲,对建筑伤害,破塔卸甲,治疗值,承受伤害,重伤,复活/清泉,焚骨')fail('双方名单或表头不完整');
  const name=clean(team[0]),count=number(team[1]),players=[],names=new Set();
  if(!count||count>200||guilds.some(g=>g.name===name))fail('请核对帮名和人数');
  for(let j=0;j<count;j++){
   const row=lines.shift();
   if(row?.length!==14||!/^\d+\/\d+$/.test(row[2]))fail('人数或击败/清泉格式有误');
   const [rawKill,rawQing]=row[2].split('/').map(number);
   const p={name:clean(row[0]),job:clean(row[1]),rawKill,rawQing,kill:rawKill+rawQing,squad:-1,note:'',roleOverride:''};
   if(names.has(p.name))fail('同帮出现重复玩家');names.add(p.name);
   'assist resource damage armor tower break heal taken death revive burn'.split(' ').forEach((k,n)=>p[k]=number(row[n+3]));
   players.push(p);
  }
  guilds.push({name,count,players});
 }
 if(lines.length)fail('存在多余行，请核对人数');
 return {file,guilds}
}
function battleSignature(m){
 return JSON.stringify(m.guilds.map(g=>[g.name,g.players.map(p=>JSON.stringify(p)).sort()]).sort())
}
const privateArchive=(()=>{
 const cache=new Map(),remote=document.documentElement.hasAttribute('data-remote');
 let key='',pending=[];
 const node=id=>document.getElementById(id);
 const note=s=>node('notice').textContent=s;
 const show=id=>node(id).hidden=false;
 function action(id,fn){
  node(id).onclick=async e=>{
   const b=e.currentTarget;b.disabled=true;note('');
   try{await fn()}catch(err){note(err.message)}finally{b.disabled=false}
  }
 }
 async function api(op,data={},token=key){
  if(!remote)throw Error('未连接后台');
  const r=await fetch('/api',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({op,...data})});
  if(!r.ok)throw Error(r.status===403?'未获授权，或链接已失效。':r.status===409?'战报重复，请核对。':'操作未完成，请核对文件或后台设置。');
  return r.json()
 }
 async function view(list){
  if(!list.length)throw Error('请选择场次');
  const people=new Map(),matches=list.map((m,i)=>({...m,path:'data/practice/matches/'+i}));
  for(const m of matches)for(const g of m.guilds){
   const c=context(g.players);
   for(const p of g.players){
    const id=JSON.stringify([g.name,p.name]);
    if(!people.has(id))people.set(id,{name:p.name,guild:g.name,records:[]});
    people.get(id).records.push({matchPath:m.path,file:m.file,p,mean:c.means[role(p)],awards:c.awards.get(p.name)||[]})
   }
  }
  const players=[...people.values()].map((d,i)=>{
   const path='data/practice/players/'+i;cache.set(path,d);
   return {path,name:d.name,guild:d.guild,count:d.records.length}
  });
  cache.set('data/practice/index.json',{schema:2,category:'practice',matches});
  cache.set('data/practice/players/index.json',{schema:2,players});
  key='';pending=[];node('desk').remove();show('lookup');show('report');
  node('exitPrivate').onclick=()=>location.replace(location.pathname);
  await start()
 }
 const ids=()=>Array.from(node('records').querySelectorAll(':checked'),b=>b.value);
 async function refresh(){
  const {reports,links}=await api('list');
  node('records').textContent=reports.length?'':'尚未存入战报';
  for(const r of reports){
   const l=document.createElement('label'),b=document.createElement('input');
   b.type='checkbox';b.value=r.id;l.append(b,r.file);node('records').append(l)
  }
  node('grants').textContent=links.length?'':'暂无有效链接';
  for(const l of links){
   const row=document.createElement('div'),b=document.createElement('button');
   row.textContent=l.files.join('、')+' · '+(l.until?new Date(l.until).toLocaleString()+' 到期':'长期有效');
   b.textContent='撤销';b.onclick=async()=>{try{await api('revoke',{id:l.id});node('result').hidden=true;await refresh()}catch(e){note(e.message)}};
   row.append(b);node('grants').append(row)
  }
 }
 async function init(){
  window.addEventListener('pagehide',()=>{document.body.replaceChildren()});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  const ticket=location.hash.slice(1);
  if(ticket){
   history.replaceState(null,'',location.pathname);
   node('deskTitle').textContent='专属战报';
   try{await view(await api('shared',{},ticket))}catch(e){note(e.message)}
   return
  }
  if(remote){
   show('login');
   action('trafficRefresh',async()=>{
    const status=node('trafficStatus'),body=node('trafficBody');
    status.textContent='正在读取…';body.replaceChildren();
    try{
     const {hours}=await api('traffic');
     const day=h=>new Date((h+8)*3600000).toISOString().slice(0,13).replace('T',' ');
     const today=day(Math.floor(Date.now()/3600000)).slice(0,10);
     let total=0,again=0;
     for(const {hour,fresh,back} of hours){
      const stamp=day(hour);
      if(stamp.startsWith(today)){total+=fresh+back;again+=back}
      const row=body.insertRow();
      for(const value of [stamp+' 时',fresh,back,fresh+back])row.insertCell().textContent=value;
     }
     status.textContent=hours.length?'今日访问 '+total+' 次 · 其中回访 '+again+' 次':'暂无访问记录';
    }catch{status.textContent='暂时无法读取统计，请稍后刷新。'}
   });
   action('unlock',async()=>{
    key=node('key').value.trim();node('key').value='';
    await refresh();node('login').hidden=true;show('library');show('importer');show('publish');show('traffic');node('trafficRefresh').click()
   });
   action('logout',()=>location.reload());
   action('openSelected',async()=>{if(!ids().length)throw Error('请先勾选场次');await view(await api('open',{ids:ids()}))});
   action('grant',async()=>{
    const selected=ids();if(!selected.length||selected.length>2)throw Error('请选择一至两场');
    const {token}=await api('grant',{ids:selected,days:+node('ttl').value});
    node('link').value=location.origin+'/#'+token;show('result');await refresh()
   });
   action('copyPrivate',async()=>{node('link').select();await navigator.clipboard.writeText(node('link').value);note('已复制')});
   action('publish',async()=>{
    await api('store',{inputs:pending.map(({file,source})=>({file,source}))});
    pending=[];node('csvFiles').value='';node('summary').textContent='已存入私密档案';node('preview').disabled=true;node('publish').hidden=true;await refresh()
   })
  }else{
   node('deskTitle').textContent='本机查看 · 不上传、不保存，关闭后请重新选择文件';show('importer')
  }
  action('preview',()=>view(pending.map(x=>x.report)));
  node('csvFiles').onchange=async e=>{
   const picker=e.target;picker.disabled=true;pending=[];note('');node('summary').textContent='';
   node('preview').disabled=node('publish').disabled=true;
   try{
    const files=[...picker.files].sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
    if(!files.length||files.length>2||files.some(f=>f.size>150000))throw Error('请选一至两份不超过 150 KB 的 CSV');
    const batch=await Promise.all(files.map(async f=>{const source=await f.text();return {file:f.name,source,report:parseBattle(f.name,source)}}));
    if(new Set(batch.map(x=>battleSignature(x.report))).size!==batch.length||new Set(batch.map(x=>x.file)).size!==batch.length)throw Error('两场重复');
    pending=batch;node('summary').textContent=batch.map(x=>x.file+' · '+x.report.guilds.map(g=>g.name+' '+g.count+'人').join(' vs ')).join(' ｜ ');
    node('preview').disabled=node('publish').disabled=false;node('publish').hidden=!remote
   }catch(err){note(err.message)}finally{picker.disabled=false}
  }
 }
 return {init,read:path=>{if(!cache.has(path))throw Error('超出本次查看范围');return cache.get(path)}}
})();
