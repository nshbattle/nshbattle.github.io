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
async function traffic(env,kind,cf={},offset=0,visitor=""){
 const db=env.DB.withSession('first-primary'),hour=Math.floor(Date.now()/3600000);
 const cutoff=hour-719,minute=Math.floor(Date.now()/60000);
 const queries=[
  db.prepare('CREATE TABLE IF NOT EXISTS traffic_hours (hour INTEGER PRIMARY KEY,fresh INTEGER NOT NULL,back INTEGER NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS traffic_places (minute INTEGER, country TEXT, region TEXT, city TEXT, fresh INTEGER NOT NULL, back INTEGER NOT NULL, PRIMARY KEY(minute,country,region,city))'),
  db.prepare('CREATE TABLE IF NOT EXISTS traffic_codes (minute INTEGER, visitor TEXT, country TEXT, region TEXT, city TEXT, fresh INTEGER, back INTEGER, PRIMARY KEY(minute,visitor))'),
  db.prepare('DELETE FROM traffic_codes WHERE minute<?').bind(minute-43199),
  db.prepare('DELETE FROM traffic_places WHERE minute<?').bind(minute-43199),
  db.prepare('DELETE FROM traffic_hours WHERE hour<?').bind(cutoff)
 ];
 if(kind)queries.push(db.prepare('INSERT INTO traffic_hours(hour,fresh,back) VALUES(?,?,?) ON CONFLICT(hour) DO UPDATE SET fresh=fresh+excluded.fresh,back=back+excluded.back').bind(hour,Number(kind==='new'),Number(kind==='back')));
 if(kind){
  const place=[cf.country,cf.region,cf.city].map(s=>typeof s==='string'?s.trim().slice(0,80):'');
  if(visitor)queries.push(db.prepare('INSERT INTO traffic_codes VALUES(?,?,?,?,?,?,?) ON CONFLICT(minute,visitor) DO UPDATE SET fresh=fresh+excluded.fresh,back=back+excluded.back').bind(minute,visitor,...place,Number(kind==='new'),Number(kind==='back')));
  else queries.push(db.prepare('INSERT INTO traffic_places VALUES(?,?,?,?,?,?) ON CONFLICT(minute,country,region,city) DO UPDATE SET fresh=fresh+excluded.fresh,back=back+excluded.back').bind(minute,...place,Number(kind==='new'),Number(kind==='back')));
 }
 await db.batch(queries);
 if(kind)return new Response(null,{status:204,headers});
 const hours=(await db.prepare('SELECT hour,fresh,back FROM traffic_hours WHERE hour>=? ORDER BY hour DESC').bind(cutoff).all()).results;
 const source=visitor?'SELECT * FROM traffic_codes WHERE visitor=?':"SELECT * FROM traffic_codes UNION ALL SELECT minute,'' AS visitor,country,region,city,fresh,back FROM traffic_places";
 const places=(await db.prepare('SELECT * FROM ('+source+') WHERE minute>=? ORDER BY minute DESC,visitor,country,region,city LIMIT 101 OFFSET ?').bind(...(visitor?[visitor]:[]),minute-43199,offset).all()).results;
 return reply({hours,places:places.slice(0,100),more:places.length>100})
}
const retention=90*86400000;
async function videos(env){
 const db=env.DB.withSession('first-primary');
 await db.prepare("CREATE TABLE IF NOT EXISTS video_archive(id TEXT PRIMARY KEY,title TEXT,bytes INTEGER,created INTEGER,expires INTEGER,state TEXT)").run();
 return (sql,...vals)=>db.prepare(sql).bind(...vals)
}
async function dropVideo(env,q,id,now){
 const row=await q("UPDATE video_archive SET state='removing' WHERE id=? AND (state='removing' OR (state='ready' AND (?=0 OR expires<=?))) RETURNING id",id,now,now).first();
 if(!row)return false;
 await env.VIDEOS.delete('replays/'+id);
 await q("DELETE FROM video_archive WHERE id=? AND state='removing'",id).run();
 return true
}
async function cleanVideos(env){
 if(!env.VIDEOS)return;
 const q=await videos(env),now=Date.now();
 const {results}=await q("SELECT id FROM video_archive WHERE state='removing' OR (state='ready' AND expires<=?) ORDER BY expires LIMIT 64",now).all();
 for(const {id} of results)await dropVideo(env,q,id,now)
}
async function archive(env,request,u){
 if(!env.VIDEOS)return reply({error:'unbound'},503);
 const q=await videos(env),op=u.searchParams.get('op'),id=u.searchParams.get('id'),now=Date.now();
 if(op==='list')return reply((await q("SELECT * FROM video_archive WHERE state IN (?,?) ORDER BY created DESC",'ready','removing').all()).results);
 if(op==='upload'){
  const bytes=Number(request.headers.get('Content-Length')),title=(u.searchParams.get('title')||'').trim();
  if(!Number.isSafeInteger(bytes)||bytes<1||bytes>90*1024*1024||!title||title.length>180||!request.body)return reply({},413);
  const uid=crypto.randomUUID(),path='replays/'+uid;
  await env.VIDEOS.put(path,request.body,{httpMetadata:{contentType:'application/octet-stream'}});
  try{await q("INSERT INTO video_archive VALUES(?,?,?,?,?,'ready')",uid,title,bytes,now,now+retention).run()}
  catch(err){await env.VIDEOS.delete(path);throw err}
  return reply({id:uid})
 }
 if(!/^[a-f0-9-]{36}$/.test(id||''))return reply({},400);
 if(op==='delete')return reply({ok:await dropVideo(env,q,id,0)});
 if(op==='keep'||op==='resume'){
  await q("UPDATE video_archive SET expires=? WHERE id=? AND state='ready'",op==='keep'?null:now+retention,id).run();
  return reply({ok:true})
 }
 if(op==='download'){
  if(!await q("SELECT id FROM video_archive WHERE id=? AND state='ready'",id).first())return reply({},404);
  const obj=await env.VIDEOS.get('replays/'+id);
  if(!obj)return reply({},404);
  return new Response(obj.body,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Disposition':'attachment'}})
 }
 return reply({},400)
}
async function handle(request,env){
 const u=new URL(request.url);
 if(request.method==='GET'){
  if(!['/','/assets/private.js','/assets/review.js','/assets/app-v2.js','/assets/style-v2.css'].includes(u.pathname))return reply({},404);
  const page=u.pathname==='/';
  const r=await fetch(origin+(page?'/private.html':u.pathname)+u.search,{redirect:'manual'});
  if(!r.ok)return reply({},502);
  const body=page?(await r.text()).replace('<html lang=', '<html data-remote lang='):r.body;
  return new Response(body,{headers:{...headers,'Content-Type':page?'text/html;charset=utf-8':u.pathname.endsWith('.css')?'text/css':'application/javascript'}})
 }
 const deny=()=>reply({},403);
 if(request.method==='POST'&&u.pathname==='/visit'){
  if(request.headers.get('Origin')!==origin||!['new','back'].includes(u.searchParams.get('kind'))||Number(request.headers.get('Content-Length'))>12)return deny();
  const code=request.body?await request.text():'';
  if(code&&!/^[0-9a-f]{12}$/.test(code))return deny();
  return traffic(env,u.searchParams.get('kind'),request.cf||{},0,code)
 }
 if(request.method!=='POST'||!['/api','/videos'].includes(u.pathname)||request.headers.get('Origin')!==u.origin||request.headers.get('Content-Type')!==(u.pathname==='/videos'?'application/octet-stream':'application/json'))return deny();
 const auth=request.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer ')||auth.length>300||!env.DB||!env.ADMIN_KEY||env.ADMIN_KEY.length<32)return deny();
 const token=auth.slice(7),digest=await hash(token),secret=await hash(env.ADMIN_KEY);
 let diff=0;for(let i=0;i<64;i++)diff|=digest.charCodeAt(i)^secret.charCodeAt(i);
 const admin=diff===0;
 if(u.pathname==='/videos')return admin?archive(env,request,u):deny();
 if(!admin&&!/^[a-f0-9]{64}$/.test(token))return deny();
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
 const rows=await all(sql('SELECT body FROM reports WHERE id IN ('+selected.map(()=>'?').join(',')+') ORDER BY file',...selected));
 if(rows.length!==selected.length)return deny();
 if(op==='grant'){
  if(![0,1,7,30].includes(days))return deny();
  const token=random();
  await sql('INSERT INTO grants VALUES(?,?,?,?)',random(),await hash(token),JSON.stringify(selected),days?Date.now()+days*86400000:0).run();
  return reply({token})
 }
 return reply(rows.map(r=>JSON.parse(r.body)))
}
export default {async scheduled(event,env){await cleanVideos(env)},async fetch(request,env){try{return await handle(request,env)}catch{return reply({},400)}}};
