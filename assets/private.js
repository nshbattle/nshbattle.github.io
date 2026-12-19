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
   const names={Beijing:'北京',Shanghai:'上海',Tianjin:'天津',Chongqing:'重庆',Guangdong:'广东',Guangxi:'广西',Zhejiang:'浙江',Jiangsu:'江苏',Fujian:'福建',Shandong:'山东',Sichuan:'四川',Shaanxi:'陕西',Shanxi:'山西',Anhui:'安徽',Hubei:'湖北',Hunan:'湖南',Hebei:'河北',Henan:'河南',Jiangxi:'江西',Hainan:'海南',Guizhou:'贵州',Yunnan:'云南',Liaoning:'辽宁',Jilin:'吉林',Heilongjiang:'黑龙江',Gansu:'甘肃',Qinghai:'青海',Ningxia:'宁夏',Xinjiang:'新疆',Tibet:'西藏','Inner Mongolia':'内蒙古',Guangzhou:'广州',Foshan:'佛山',Shenzhen:'深圳',Dongguan:'东莞',Zhongshan:'中山',Zhuhai:'珠海',Huizhou:'惠州',Hangzhou:'杭州',Chengdu:'成都',Nanjing:'南京',Suzhou:'苏州',Wuhan:'武汉',Changsha:'长沙',Xiamen:'厦门',Tokyo:'东京',Osaka:'大阪','Hong Kong':'香港',Macau:'澳门'};
   function place({country,region,city}){
    let label=country;
    try{label=new Intl.DisplayNames(['zh-CN'],{type:'region'}).of(country)}catch{}
    return [...new Set([country==='CN'&&(region||city)?'':label,region,city].filter(Boolean).map(x=>Object.hasOwn(names,x)?names[x]:x))].join(' · ')||'未知地区'
   }
   async function media(op,id='',file){
    const args=new URLSearchParams({op,id});
    if(file)args.set('title',file.name);
    const res=await fetch('/videos?'+args,{method:'POST',credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/octet-stream'},body:file||null});
    if(!res.ok)throw Error(res.status===503?'未绑定 R2 录像桶，请先配置 VIDEOS。':'录像操作未完成，请刷新核对。');
    return op==='download'?res.blob():res.json()
   }
   async function recordings(){
    const list=node('movieList'),status=node('movieStatus');
    status.textContent='正在读取录像…';
    try{
     const rows=await media('list'),used=rows.reduce((a,r)=>a+r.bytes,0);
     status.textContent=rows.length+' 场 · 录像占用 '+(used/1e6).toFixed(1)+' MB · 距本页 10 GB 参考预算还剩 '+Math.max(0,10-used/1e9).toFixed(2)+' GB';
     list.replaceChildren();
     for(const r of rows){
      const line=document.createElement('p'),name=document.createElement('strong');
      name.textContent=r.title;
      line.append(name,' · '+(r.bytes/1e6).toFixed(1)+' MB · '+(r.state==='removing'?'删除中':r.expires?new Date(r.expires).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})+' 到期':'长期保留')+' ');
      function add(text,op){
       const b=document.createElement('button');b.textContent=text;
       b.onclick=async()=>{
        if(op==='delete'&&!confirm('永久删除录像「'+r.title+'」？删除后无法恢复，战报与评分保留。'))return;
        b.disabled=true;
        try{
         const out=await media(op,r.id);
         if(op==='download'){
          const a=document.createElement('a');a.href=URL.createObjectURL(out);a.download=r.title;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
         }else await recordings()
        }catch(e){status.textContent=e.message}finally{b.disabled=false}
       };line.append(b)
      }
      if(r.state==='ready'){add('下载','download');add(r.expires?'长期保留':'从今天起保留90天',r.expires?'keep':'resume')}
      add('删除','delete');list.append(line)
     }
    }catch(e){status.textContent=e.message}
   }
   action('movieRefresh',recordings);
   action('movieUpload',async()=>{
    const input=node('movieFile'),file=input.files[0];
    if(!file||!/[.](mp4|webm)$/i.test(file.name)||file.size>90*1024*1024)return note('请选择不超过 90 MiB 的 MP4 或 WebM。');
    await media('upload','',file);input.value='';await recordings()
   });
   let visitor='',trafficVersion=0;
   async function visits(append){
    const version=++trafficVersion;
    node('trafficClear').hidden=!visitor;
    const status=node('trafficStatus'),body=node('trafficBody'),next=node('trafficMore');
    if(!append){body.replaceChildren();next.hidden=true}
    status.textContent='正在读取…';
    try{
     const {hours,places=[],more}=await api('traffic',{id:body.rows.length,visitor});if(version!==trafficVersion)return;
     const stamp=m=>new Date((m+480)*60000).toISOString().slice(0,16).replace('T',' ');
     const today=stamp(Math.floor(Date.now()/60000)).slice(0,10);
     let total=0,again=0;
     for(const h of hours)if(stamp(h.hour*60).startsWith(today)){total+=h.fresh+h.back;again+=h.back}
     for(const v of places){
      const row=body.insertRow();
      row.insertCell().textContent=stamp(v.minute);
      const cell=row.insertCell();
      if(v.visitor){
       const link=document.createElement('button');
       link.textContent=v.visitor.toUpperCase();
       link.onclick=()=>{visitor=v.visitor;visits(false)};
       cell.append(link);
      }else cell.textContent='—';
      for(const value of [place(v),v.fresh,v.back,v.fresh+v.back])row.insertCell().textContent=value;
     }
     next.hidden=!more;
     status.textContent='全站今日访问 '+total+' 次 · 其中回访 '+again+' 次'+(body.rows.length?'':' · 暂无地区记录');
    }catch{status.textContent='暂时无法读取统计，请稍后刷新。'}
   }
   action('trafficRefresh',()=>visits(false));
   action('trafficClear',()=>{visitor='';return visits(false)});
   action('trafficMore',()=>visits(true));
   action('unlock',async()=>{
    key=node('key').value.trim();node('key').value='';
    await refresh();node('login').hidden=true;show('library');show('importer');show('publish');show('traffic');show('movies');recordings();node('trafficRefresh').click()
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
