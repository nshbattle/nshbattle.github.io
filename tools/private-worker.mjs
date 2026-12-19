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

// 单文件 Worker。解析器与 assets/private.js 同步，绑定 DB 和 ADMIN_KEY。
const origin='https://nshbattle.github.io';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
function reply(data,status=200){return Response.json(data,{status,headers})}
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
async function traffic(env,kind,cf={},offset=0,visitor="",event="",at=Date.now()){
 const db=env.DB.withSession('first-primary'),hour=Math.floor(at/3600000);
 const cutoff=Math.floor(Date.now()/3600000)-719,minute=Math.floor(at/60000),nowMinute=Math.floor(Date.now()/60000);
 const queries=[
  db.prepare('CREATE TABLE IF NOT EXISTS traffic_hours (hour INTEGER PRIMARY KEY,fresh INTEGER NOT NULL,back INTEGER NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS traffic_places (minute INTEGER, country TEXT, region TEXT, city TEXT, fresh INTEGER NOT NULL, back INTEGER NOT NULL, PRIMARY KEY(minute,country,region,city))'),
  db.prepare('CREATE TABLE IF NOT EXISTS traffic_codes (minute INTEGER, visitor TEXT, country TEXT, region TEXT, city TEXT, fresh INTEGER, back INTEGER, PRIMARY KEY(minute,visitor))'),
  db.prepare('DELETE FROM traffic_codes WHERE minute<?').bind(nowMinute-43199),
  db.prepare('DELETE FROM traffic_places WHERE minute<?').bind(nowMinute-43199),
  db.prepare('DELETE FROM traffic_hours WHERE hour<?').bind(cutoff)
 ];
 if(event){
  queries.push(db.prepare('CREATE TABLE IF NOT EXISTS visit_receipts (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)'),
   db.prepare('CREATE INDEX IF NOT EXISTS receipt_expiry ON visit_receipts(expires)'),
   db.prepare('DELETE FROM visit_receipts WHERE expires<?').bind(nowMinute));
 }
 function write(sql,...args){
  if(event){
   sql=sql.replace(/VALUES\(([^)]+)\) ON CONFLICT/,'SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM visit_receipts WHERE id=?) ON CONFLICT');
   args.push(event);
  }
  return db.prepare(sql).bind(...args);
 }
 if(kind)queries.push(write('INSERT INTO traffic_hours(hour,fresh,back) VALUES(?,?,?) ON CONFLICT(hour) DO UPDATE SET fresh=fresh+excluded.fresh,back=back+excluded.back',hour,Number(kind==='new'),Number(kind==='back')));
 if(kind){
  const place=[cf.country,cf.region,cf.city].map(s=>typeof s==='string'?s.trim().slice(0,80):'');
  if(visitor)queries.push(write('INSERT INTO traffic_codes VALUES(?,?,?,?,?,?,?) ON CONFLICT(minute,visitor) DO UPDATE SET fresh=fresh+excluded.fresh,back=back+excluded.back',minute,visitor,...place,Number(kind==='new'),Number(kind==='back')));
  else queries.push(db.prepare('INSERT INTO traffic_places VALUES(?,?,?,?,?,?) ON CONFLICT(minute,country,region,city) DO UPDATE SET fresh=fresh+excluded.fresh,back=back+excluded.back').bind(minute,...place,Number(kind==='new'),Number(kind==='back')));
 }
 if(event)queries.push(db.prepare('INSERT OR IGNORE INTO visit_receipts VALUES(?,?)').bind(event,nowMinute+1441));
 await db.batch(queries);
 if(kind)return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Origin':origin}});
 const hours=(await db.prepare('SELECT hour,fresh,back FROM traffic_hours WHERE hour>=? ORDER BY hour DESC').bind(cutoff).all()).results;
 const source=visitor?'SELECT * FROM traffic_codes WHERE visitor=?':"SELECT * FROM traffic_codes UNION ALL SELECT minute,'' AS visitor,country,region,city,fresh,back FROM traffic_places";
 const places=(await db.prepare('SELECT * FROM ('+source+') WHERE minute>=? ORDER BY minute DESC,visitor,country,region,city LIMIT 101 OFFSET ?').bind(...(visitor?[visitor]:[]),minute-43199,offset).all()).results;
 return reply({hours,places:places.slice(0,100),more:places.length>100})
}
// Videos use immutable chunks. Only committed sessions are readable.
const block=524288;
function filmKey(id,i){return `replays/${id}/${i}`};
const GiB=1073741824, trafficCap=10*GiB;
function cosStorage(env){
 const {COS_BUCKET:name,COS_SECRET_ID:access,COS_SECRET_KEY:secret}=env;
 if(!name&&!access&&!secret)return null;
 if(!/^[a-z0-9-]+-\d+$/.test(name||'')||!access||!secret)throw Error('COS configuration');
 const host=name+'.cos.ap-guangzhou.myqcloud.com',enc=new TextEncoder();
 const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
 async function mac(key,msg){
  const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-1'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',k,enc.encode(msg)))
 }
 async function call(method,key,body){
  const now=Math.floor(Date.now()/1000),time=(now-60)+';'+(now+300);
  const put=method==='PUT',headers=put?{'x-cos-forbid-overwrite':'true'}:{};
  const names=put?'host;x-cos-forbid-overwrite':'host';
  const canonical=method.toLowerCase()+'\n/'+key+'\n\nhost='+host+(put?'&x-cos-forbid-overwrite=true':'')+'\n';
  const hash=hex(await crypto.subtle.digest('SHA-1',enc.encode(canonical)));
  const sig=await mac(await mac(secret,time),'sha1\n'+time+'\n'+hash+'\n');
  headers.Authorization='q-sign-algorithm=sha1&q-ak='+access+'&q-sign-time='+time+'&q-key-time='+time+'&q-header-list='+names+'&q-url-param-list=&q-signature='+sig;
  const res=await fetch('https://'+host+'/'+key,{method,body,headers,redirect:'error',cache:'no-store'});
  if(!res.ok && !(put&&res.status===409&&/<Code>FileAlreadyExists<\/Code>/.test(await res.text())))throw Error('COS '+res.status);
  return res
 }
 return {get:k=>call('GET',k),put:(k,b)=>call('PUT',k,b),delete:k=>call('DELETE',k)}
}
async function archive(request,env,u,admin=false,digest=''){
 const bucket=cosStorage(env),budget=bucket?45*GiB:256*1048576;
 const pub=request.method==='GET',param=k=>u.searchParams.get(k)||'',op=param('op'),match=param('match'),id=param('id'),i=Number(param('part'));
 const db=env.DB.withSession('first-primary'),q=(s,...a)=>a.length?db.prepare(s).bind(...a):db.prepare(s);
 const h={...headers,...(pub?{'Access-Control-Allow-Origin':origin}:{})};
 const send=(o,status=200)=>Response.json(o,{headers:h,status}),deny=()=>send({},403);
 const publicMatch=/^data\/(official\/)?matches\/[^?#]+\.json$/.test(match)&&match.length<350;
 if(!admin){
  if(!['meta','chunk'].includes(op))return deny();
  if(pub){if(!publicMatch)return deny()}
  else{
   if(!/^private:[0-9a-f]{64}$/.test(match))return deny();
   const grant=await q('SELECT ids FROM grants WHERE digest=? AND (until=0 OR until>?)',digest,Date.now()).first();
   if(!grant||!JSON.parse(grant.ids).includes(match.slice(8)))return deny()
  }
 }
 const month=new Date(Date.now()+28800000).toISOString().slice(0,7);
 if(bucket&&(op==='catalog'||op==='start'))await q('CREATE TABLE IF NOT EXISTS film_usage(month TEXT PRIMARY KEY,bytes INTEGER NOT NULL)').run();
 if(admin&&op==='catalog'){
  await db.batch([q('CREATE TABLE IF NOT EXISTS films(id TEXT PRIMARY KEY,fixture TEXT UNIQUE NOT NULL,bytes INTEGER NOT NULL,info TEXT NOT NULL,ready INTEGER DEFAULT 0)'),q('CREATE TABLE IF NOT EXISTS pieces(film TEXT,part INTEGER,body TEXT NOT NULL,PRIMARY KEY(film,part))')]);
  const fixtures=(await Promise.all(['data','data/official'].map(async root=>{
   const r=await fetch(origin+'/'+root+'/index.json?catalog='+Math.floor(Date.now()/60000),{redirect:'manual'});
   if(!r.ok)return [];
   return (await r.json()).matches.map(m=>[m.path,(root==='data'?'公开约战':'正式联赛')+' · '+m.file])
  }))).flat();
  const priv=(await q('SELECT id,file FROM reports ORDER BY file DESC').all()).results;
  return send({fixtures:fixtures.concat(priv.map(r=>['private:'+r.id,'私密 · '+r.file])),films:(await q('SELECT id,fixture,bytes,ready FROM films').all()).results,budget,block,cos:!!bucket,trafficCap,traffic:bucket?(await q('SELECT bytes FROM film_usage WHERE month=?',month).first())?.bytes||0:0})
 }
 if(op==='meta'){
  if(!await q("SELECT name FROM sqlite_master WHERE name='films'").first())return send(null);
  const row=await q('SELECT id,bytes,info FROM films WHERE fixture=? AND ready=1',match).first();
  return send(row?{id:row.id,bytes:row.bytes,data:JSON.parse(row.info),block}:null)
 }
 if(admin&&op==='start'){
  if(!publicMatch){
   if(!/^private:[0-9a-f]{64}$/.test(match)||!await q('SELECT id FROM reports WHERE id=?',match.slice(8)).first())return deny()
  }else{
   const root=match.startsWith('data/official/')?'data/official':'data';
   const index=await (await fetch(origin+'/'+root+'/index.json?catalog='+Math.floor(Date.now()/60000),{redirect:'manual'})).json();
   if(!index.matches.some(m=>m.path===match))return deny()
  }
  if(+request.headers.get('content-length')>450000)return send({},413);
  const {bytes,data}=await request.json();
  if(!Number.isSafeInteger(bytes)||bytes<32||bytes>90*1048576||!data?.initial||!['changes','events','clock'].every(k=>Array.isArray(data[k])))return send({},400);
  const uid=(bucket?"cos-":"")+crypto.randomUUID();
  const ok=await q('INSERT OR IGNORE INTO films(id,fixture,bytes,info) SELECT ?,?,?,? WHERE (SELECT COALESCE(SUM(bytes),0) FROM films)+?<=? RETURNING id',uid,match,bytes,JSON.stringify(data),bytes,budget).first();
  return ok?send(ok):send({},409)
 }
 if(!/^(?:cos-)?[a-f0-9-]{36}$/.test(id))return deny();
 const remote=id.startsWith('cos-');
 if(remote&&!bucket)return send({},503);
 if(op==='chunk'&&Number.isSafeInteger(i)&&i>=0){
  const row=await q('SELECT body,films.bytes AS total FROM pieces JOIN films ON films.id=pieces.film WHERE film=? AND part=? AND fixture=? AND ready=1',id,i,match).first();
  if(!row)return send({},404);
  if(remote){
   const size=Math.min(block,row.total-i*block);
   const allowed=await q('INSERT INTO film_usage(month,bytes) VALUES(?,?) ON CONFLICT(month) DO UPDATE SET bytes=bytes+excluded.bytes WHERE bytes+excluded.bytes<=? RETURNING bytes',month,size,trafficCap).first();
   if(!allowed)return send({},429);
   const obj=await bucket.get(filmKey(id,i));
   if(!obj)return send({},503);
   const bytes=new Uint8Array(await obj.arrayBuffer());
   if(bytes.length!==size)return send({},502);
   let raw='';
   for(let j=0;j<bytes.length;j+=16384)raw+=String.fromCharCode(...bytes.subarray(j,j+16384));
   return new Response(btoa(raw),{headers:{...h,'Content-Type':'application/octet-stream'}})
  }
  return new Response(row.body,{headers:{...h,'Content-Type':'application/octet-stream'}})
 }
 if(!admin)return deny();
 if(op==='remove'){
  if(remote){
   const item=await q('UPDATE films SET ready=-1 WHERE id=? AND fixture=? RETURNING bytes',id,match).first();
   if(!item)return send({},404);
   const parts=(await q('SELECT part FROM pieces WHERE film=? LIMIT 30',id).all()).results;
   for(let n=0;n<parts.length;n+=4)await Promise.all(parts.slice(n,n+4).map(({part})=>bucket.delete(filmKey(id,part))));
   if(parts.length)await db.batch(parts.map(({part})=>q('DELETE FROM pieces WHERE film=? AND part=?',id,part)));
   if(parts.length===30)return send({more:true})
  }
  await db.batch([q('DELETE FROM pieces WHERE film=? AND EXISTS(SELECT 1 FROM films WHERE id=? AND fixture=?)',id,id,match),q('DELETE FROM films WHERE id=? AND fixture=?',id,match)]);
  return send({ok:true})
 }
 const row=await q('SELECT bytes FROM films WHERE id=? AND fixture=? AND ready=0',id,match).first();
 if(!row)return send({},409);
 if(op==='put'){
  const size=Math.min(block,row.bytes-i*block);
  if(!Number.isSafeInteger(i)||i<0||size<=0||Number(request.headers.get('content-length'))!==4*Math.ceil(size/3))return send({},413);
  const body=await request.text();
  if(body.length!==4*Math.ceil(size/3)||(!i&&atob(body.slice(0,16)).slice(4,8)!=='ftyp'))return send({},400);
  if(remote){
   const raw=atob(body);
   if(raw.length!==size)return send({},400);
   const key=filmKey(id,i);
   await bucket.put(key,Uint8Array.from(raw,c=>c.charCodeAt(0)));
   const saved=await q("INSERT OR IGNORE INTO pieces(film,part,body) SELECT ?,?,'' WHERE EXISTS(SELECT 1 FROM films WHERE id=? AND ready=0)",id,i,id).run();
   if(!saved.meta.changes){
    const state=await q('SELECT ready FROM films WHERE id=?',id).first();
    if(!state||state.ready<0){await bucket.delete(key);return send({},409)}
   }
   return send({ok:true})
  }
  await q('INSERT OR IGNORE INTO pieces(film,part,body) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM films WHERE id=? AND ready=0)',id,i,body,id).run();
  return send({ok:true})
 }
 if(op==='finish'){
  const ok=await q('UPDATE films SET ready=1 WHERE id=? AND ready=0 AND (SELECT COUNT(*) FROM pieces WHERE film=?)=? RETURNING id',id,id,Math.ceil(row.bytes/block)).first();
  return ok?send(ok):send({},409)
 }
 return deny()
}

async function handle(request,env){
 const u=new URL(request.url);
 if(request.method==='GET'&&u.pathname==='/film')return archive(request,env,u);
 if(request.method==='GET'){
  if(!['/','/assets/replay.js','/assets/private.js','/assets/review.js','/assets/app-v2.js','/assets/style-v2.css'].includes(u.pathname))return reply({},404);
  const page=u.pathname==='/';
  const r=await fetch(origin+(page?'/private.html':u.pathname)+u.search,{redirect:'manual'});
  if(!r.ok)return reply({},502);
  const body=page?(await r.text()).replace('<html lang=', '<html data-remote lang='):r.body;
  return new Response(body,{headers:{...headers,'Content-Type':page?'text/html;charset=utf-8':u.pathname.endsWith('.css')?'text/css':'application/javascript'}})
 }
 const deny=()=>reply({},403);
 if(request.method==='POST'&&u.pathname==='/visit-v3'){
  if(request.headers.get('Origin')!==origin||Number(request.headers.get('Content-Length'))>128)return deny();
  const body=await request.text();
  if(body==='check'){
   await env.DB.prepare('SELECT 1').first();
   return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Origin':origin}});
  }
  const match=/^([a-f0-9]{12})[|]([a-f0-9]{24})[|](new|back)[|]([0-9]{13})$/.exec(body);
  if(!match)return deny();
  const [,code,event,kind,stamp]=match,now=Date.now();
  const at=Math.min(now,Math.max(now-86400000,Number(stamp)));
  return traffic(env,kind,request.cf||{},0,code,event,at)
 }
 if(request.method==='POST'&&u.pathname==='/visit'){
  if(request.headers.get('Origin')!==origin||!['new','back'].includes(u.searchParams.get('kind'))||Number(request.headers.get('Content-Length'))>12)return deny();
  const code=request.body?await request.text():'';
  if(code&&!/^[0-9a-f]{12}$/.test(code))return deny();
  return traffic(env,u.searchParams.get('kind'),request.cf||{},0,code)
 }
 if(request.method!=='POST'||!['/film','/api'].includes(u.pathname)||request.headers.get('Origin')!==u.origin||request.headers.get('Content-Type')!==(u.pathname==='/film'?'application/octet-stream':'application/json'))return deny();
 const auth=request.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer ')||auth.length>300||!env.DB||!env.ADMIN_KEY||env.ADMIN_KEY.length<32)return deny();
 const token=auth.slice(7),digest=await hash(token),secret=await hash(env.ADMIN_KEY);
 let diff=0;for(let i=0;i<64;i++)diff|=digest.charCodeAt(i)^secret.charCodeAt(i);
 const admin=diff===0;
 if(!admin&&!/^[a-f0-9]{64}$/.test(token))return deny();
 if(u.pathname==='/film')return archive(request,env,u,admin,digest);
 if(+request.headers.get('Content-Length')>500000)return reply({},413);
 const {op,inputs,ids,days,id,visitor}=await request.json();
 if(!admin&&op!=='shared')return deny();
 const db=env.DB.withSession('first-primary');
 const sql=(s,...args)=>args.length?db.prepare(s).bind(...args):db.prepare(s);
 const all=async stmt=>(await stmt.all()).results;
 if(admin&&op==='traffic')return traffic(env,null,{},Number.isSafeInteger(id)&&id>=0?id:0,typeof visitor==='string'&&/^[0-9a-f]{12}$/.test(visitor)?visitor:'');
 if(admin&&op==='list'){
  await db.batch([sql('CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY,file TEXT UNIQUE,body TEXT NOT NULL)'),sql('CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY,digest TEXT UNIQUE,ids TEXT NOT NULL,until INTEGER NOT NULL)')]);
  const reports=await all(sql('SELECT id,file FROM reports ORDER BY file DESC'));
  const links=await all(sql('SELECT id,ids,until FROM grants WHERE until=0 OR until>? ORDER BY rowid DESC',Date.now()));
  return reply({reports,links:links.map(l=>({id:l.id,until:l.until,files:JSON.parse(l.ids).map(i=>reports.find(r=>r.id===i)?.file)}))})
 }
 if(op==='store'){
  if(!Array.isArray(inputs)||inputs.length<1||inputs.length>2)return reply({},400);
  const statements=[];
  for(const x of inputs){
   const m=parseBattle(x.file,x.source);
   statements.push(sql('INSERT INTO reports(id,file,body) VALUES(?,?,?)',await hash(battleSignature(m)),m.file,JSON.stringify(m)))
  }
  try{await db.batch(statements)}catch(e){if(String(e).includes('UNIQUE'))return reply({},409);throw e}
  return reply({ok:true})
 }
 if(op==='revoke'){await sql('DELETE FROM grants WHERE id=?',id).run();return reply({ok:true})}
 let selected=ids;
 if(op==='shared'){
  const grant=await sql('SELECT ids FROM grants WHERE digest=? AND (until=0 OR until>?)',digest,Date.now()).first();
  if(!grant)return deny();
  selected=JSON.parse(grant.ids)
 }
 if(!['grant','open','shared'].includes(op)||!Array.isArray(selected)||!selected.length||selected.length>(op==='open'?50:2)||!selected.every(i=>typeof i==='string'&&/^[0-9a-f]{64}$/.test(i)))return deny();
 const rows=await all(sql('SELECT id,body FROM reports WHERE id IN ('+selected.map(()=>'?').join(',')+') ORDER BY file',...selected));
 if(rows.length!==selected.length)return deny();
 if(op==='grant'){
  if(![0,1,7,30].includes(days))return deny();
  const token=random();
  await sql('INSERT INTO grants VALUES(?,?,?,?)',random(),await hash(token),JSON.stringify(selected),days?Date.now()+days*86400000:0).run();
  return reply({token})
 }
 return reply(rows.map(r=>({...JSON.parse(r.body),filmKey:"private:"+r.id})))
}
export default {async fetch(request,env){try{return await handle(request,env)}catch{return reply({},400)}}};

