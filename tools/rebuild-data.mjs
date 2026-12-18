// Node.js 18+; run from repository root: node tools/rebuild-data.mjs
import fs from 'node:fs';
import path from 'node:path';
const metrics=[['kill','击杀'],['assist','助攻'],['damage','人伤'],['armor','人伤卸甲'],['tower','建筑伤害'],['break','破塔卸甲'],['heal','治疗量'],['taken','承伤'],['death','重伤'],['revive','复活/清泉'],['burn','焚骨']];
const large=new Set(['damage','armor','tower','break','heal','taken']), output=new Set(['kill','damage','armor','tower','break','burn']);
const awardRules=[['攻城掠地','tower',''],['破军杀阵','damage','gold'],['千人斩','kill','gold'],['起死回生','revive','heal'],['焚骨扬灰','burn',''],['铁甲丹心','taken',''],['妙手回春','heal','heal'],['与虎添翼','assist','']];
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

const playerPath=(root,g,n)=>root+'/players/'+Array.from(JSON.stringify([g,n]),c=>c.codePointAt(0).toString(16)).join('-')+'.json';
function buildData(entries,root,category){
 const files={}, index=[], persons=new Map(), seen=new Set();
 entries=[...entries].sort((a,b)=>a.report.file.localeCompare(b.report.file,'en',{numeric:true}));
 for(const {path,report:m} of entries){
  if(seen.has(path)||!m.file||!m.guilds.length)throw Error('Invalid match '+path);seen.add(path);
  const gs=new Set();for(const g of m.guilds){if(gs.has(g.name)||g.players.length!==g.count||new Set(g.players.map(p=>p.name)).size!==g.count)throw Error('Invalid guild '+g.name);gs.add(g.name);for(const p of g.players){if(!p.name||!p.job||!Number.isInteger(p.squad)||p.squad< -1||p.squad>9||metrics.some(([k])=>!Number.isSafeInteger(p[k])||p[k]<0)||!Number.isSafeInteger(p.rawKill)||!Number.isSafeInteger(p.rawQing)||p.kill!==p.rawKill+p.rawQing)throw Error('Invalid player '+p.name)}}
  files[path]=JSON.stringify(m);
  if(m.settlement){
   const {winner,sides}=m.settlement;
   if(!gs.has(winner)||sides.length!==gs.size||new Set(sides.map(s=>s.guild)).size!==gs.size)throw Error('Invalid settlement '+path);
   for(const s of sides){
    if(!gs.has(s.guild)||!Number.isFinite(s.flag)||s.flag<0||s.flag>100||[s.towers,s.eliminations,s.morale,s.resources,s.big,s.small].some(v=>!Number.isSafeInteger(v)||v<0))throw Error('Invalid settlement side '+path);
    if(s.lastHit&&(!s.big||!m.guilds.find(g=>g.name===s.guild).players.some(p=>p.name===s.lastHit)))throw Error('Invalid last hit '+path);
   }
  }
  index.push({path,file:m.file,...(m.settlement?{winner:m.settlement.winner}:{}),guilds:m.guilds.map(g=>({name:g.name,count:g.count}))});
  for(const g of m.guilds){const c=context(g.players);for(const p of g.players){const key=playerPath(root,g.name,p.name);if(!persons.has(key))persons.set(key,{name:p.name,guild:g.name,records:[]});persons.get(key).records.push({matchPath:path,file:m.file,p,mean:c.means[role(p)],awards:c.awards.get(p.name)||[]});}}
 }
 const catalog=[];for(const [path,p] of persons){files[path]=JSON.stringify(p);catalog.push({path,name:p.name,guild:p.guild,count:p.records.length})}
 catalog.sort((a,b)=>a.name.localeCompare(b.name,'zh')||a.guild.localeCompare(b.guild,'zh'));
 files[root+'/index.json']=JSON.stringify({schema:2,category,matches:index});
 files[root+'/players/index.json']=JSON.stringify({schema:2,players:catalog});
 return files;
}

function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
if(fs.existsSync('data/practice/matches'))throw Error('个人约战禁止写入公开仓库');
const files={},seenFiles=new Set();
for(const [category,root] of [['guild','data'],['official','data/official']]){
 const dir=root+'/matches';
 const entries=(fs.existsSync(dir)?walk(dir):[]).filter(p=>p.endsWith('.json')).map(p=>({path:p.split(path.sep).join('/'),report:JSON.parse(fs.readFileSync(p,'utf8'))}));
 const index=root+'/index.json';
 if(!entries.length&&fs.existsSync(index)&&JSON.parse(fs.readFileSync(index,'utf8')).matches.length)throw Error('Missing reports: '+dir);
 for(const {report} of entries){
  if(seenFiles.has(report.file))throw Error('Duplicate report: '+report.file);
  seenFiles.add(report.file);
 }
 Object.assign(files,buildData(entries,root,category));
 console.log(category,entries.length,'matches');
}
for(const [p,c] of Object.entries(files)){fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,c+'\n');}
