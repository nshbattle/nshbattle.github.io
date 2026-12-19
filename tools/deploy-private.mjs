import {readFileSync} from 'node:fs';
const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token,ADMIN_KEY:key}=process.env;
if(!/^[a-f0-9]{32}$/i.test(account||''))throw Error('Check CLOUDFLARE_ACCOUNT_ID');
if(!token||token.trim()!==token)throw Error('Check CLOUDFLARE_API_TOKEN');
if(!/^[A-Za-z0-9_-]{32,128}$/.test(key||'')||key===token||key===account)throw Error('Provide an independent random ADMIN_KEY');
const base='https://api.cloudflare.com/client/v4/accounts/'+account;
async function api(path,method='GET',body,optional=false){
 const headers={Authorization:'Bearer '+token};
 if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
 const r=await fetch(base+path,{method,headers,body,redirect:'error',signal:AbortSignal.timeout(45000)});
 if(optional&&r.status===404)return null;
 const d=await r.json().catch(()=>null);
 if(!r.ok||!d?.success)throw Error(method+' '+path+' HTTP '+r.status+' code '+Number(d?.errors?.[0]?.code));
 return d.result
}
const name='nshbattle-private',marker='nshbattle-vault-v1',script='/workers/scripts/'+name;
let sub=(await api('/workers/subdomain','GET',undefined,true))?.subdomain;
if(!sub){
 const requested='nsh-'+crypto.randomUUID().slice(0,8);
 await api('/workers/subdomain','PUT',{subdomain:requested});
 sub=(await api('/workers/subdomain')).subdomain;
 if(sub!==requested)throw Error('Check workers.dev registration');
}
if(!sub||!/^[a-z0-9-]+$/.test(sub))throw Error('Set up a free workers.dev subdomain in Workers & Pages');
const prior=await api(script+'/settings','GET',undefined,true);
if(prior&&!prior.tags?.includes(marker))throw Error('Unrelated Worker exists. Stopping.');
let db=(await api('/d1/database?name='+name)).find(x=>x.name===name);
if(prior&&(!db||!prior.bindings?.some(b=>b.name==='DB'&&b.type==='d1'&&b.id===db.uuid)))throw Error('Check original D1 binding before redeploying');
if(!db)db=await api('/d1/database','POST',{name});
if(!db.uuid)throw Error('Missing D1 ID');
const bucket=process.env.VIDEO_BUCKET||prior?.bindings?.find(b=>b.name==='VIDEOS'&&b.type==='r2_bucket')?.bucket_name;
if(prior?.bindings?.some(b=>b.name==='VIDEOS'&&b.bucket_name!==bucket))throw Error('Check existing VIDEOS binding');
const data=new FormData();
data.set('metadata',JSON.stringify({main_module:'worker.mjs',compatibility_date:'2025-09-01',tags:[marker],observability:{enabled:false},bindings:[
 ...(bucket?[{name:'VIDEOS',type:'r2_bucket',bucket_name:bucket}]:[]),
 {name:'DB',type:'d1',id:db.uuid},{name:'ADMIN_KEY',type:'secret_text',text:key}
]}));
data.set('worker.mjs',new Blob([readFileSync('tools/private-worker.mjs')],{type:'application/javascript+module'}),'worker.mjs');
await api(script,'PUT',data);
await api(script+'/subdomain','POST',{enabled:true,previews_enabled:false});
const origin='https://'+name+'.'+sub+'.workers.dev';
console.log('Worker: '+origin);
let status='pending';
for(let i=0;i<10;i++){
 await new Promise(r=>setTimeout(r,4000));
 try{
 const page=await fetch(origin,{redirect:'error',signal:AbortSignal.timeout(8000)});
 status='entry '+page.status;
 if(!page.ok||!(await page.text()).includes('<html data-remote'))continue;
 const probe=async password=>fetch(origin+'/api',{method:'POST',redirect:'error',headers:{Origin:origin,Authorization:'Bearer '+password,'Content-Type':'application/json'},body:'{"op":"list"}'});
 const denied=await probe('unauthorized');
 status='unauthorized '+denied.status;
 if(denied.status!==403)continue;
 const r=await probe(key);
 status='admin '+r.status;
 if(r.ok&&Array.isArray((await r.json()).reports)){console.log('Login and access checks passed');process.exit(0)}
 }catch(e){status='network '+String(e.cause?.code||e.name).replace(/[^A-Za-z0-9_]/g,'').slice(0,32)}
 finally{if(i===0||i===9)console.log('Verification:',status)}
}
throw Error('Worker published, verification incomplete. Check Cloudflare.');
