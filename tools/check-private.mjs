import {connect} from 'node:tls';
const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token,ADMIN_KEY:key}=process.env;
if(!/^[a-f0-9]{32}$/i.test(account||'')||!token||!key)throw Error('Missing configuration');
const name='nshbattle-private',script='/workers/scripts/'+name;
async function read(path){
 const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{headers:{Authorization:'Bearer '+token},redirect:'error'});
 if(!r.ok)throw Error(path+' HTTP '+r.status);
 return (await r.json()).result
}
const sub=(await read('/workers/subdomain')).subdomain;
if(sub!=='nsh-b0aaea5b')throw Error('Unexpected account subdomain');
const active=await read(script+'/subdomain');
const settings=await read(script+'/settings');
if(!active.enabled||!settings.tags?.includes('nshbattle-vault-v1'))throw Error('Worker disabled or unknown');
console.log('Verified workers.dev binding and Worker tag');
const host=name+'.'+sub+'.workers.dev',origin='https://'+host;
for(const delay of [0,15,30,60,90]){
 await new Promise(r=>setTimeout(r,delay*1000));
 try{
 await new Promise((resolve,reject)=>{
 const socket=connect({host,servername:host,port:443,rejectUnauthorized:true},()=>{
 console.log('TLS verified',socket.getProtocol(),socket.getPeerCertificate().valid_to);
 socket.end();resolve()
 });
 socket.setTimeout(7000,()=>socket.destroy(Error('timeout')));
 socket.on('error',reject)
 });
 break
 }catch(e){console.log('TLS error',e.code);if(delay===90)throw Error('TLS unavailable')}
}
const page=await fetch(origin,{redirect:'error'});
if(!page.ok||!(await page.text()).includes('<html data-remote'))throw Error('Entry HTTP '+page.status);
for(const asset of ['private.js','review.js','app-v2.js','style-v2.css']){
 const r=await fetch(origin+'/assets/'+asset,{redirect:'error'});
 if(!r.ok||!(await r.text()).trim())throw Error(asset+' HTTP '+r.status);
}
console.log('Private assets verified');
const invalid=crypto.randomUUID().replaceAll('-','').repeat(2);
const probe=(password,op)=>fetch(origin+'/api',{method:'POST',redirect:'error',headers:{Origin:origin,Authorization:'Bearer '+password,'Content-Type':'application/json'},body:JSON.stringify({op})});
for(const op of ['list','open','shared','grant','store','revoke']){
 const denied=await probe(invalid,op);
 if(denied.status!==403)throw Error('Access check failed '+op+' '+denied.status)
}
console.log('Unauthorized access rejected');
const r=await probe(key,'list');
if(!r.ok||!Array.isArray((await r.json()).reports))throw Error('Admin list HTTP '+r.status);
console.log('Admin login and D1 verified');
