import worker from './private-worker.mjs'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:'),objects=new Map(),key='b'.repeat(64)
const env={ADMIN_KEY:key,DB:{withSession:()=>({prepare(sql){
 const p=db.prepare(sql)
 return {run:()=>p.run(),bind:(...args)=>({first:()=>p.get(...args),run:()=>p.run(...args),all:()=>({results:p.all(...args)})})}
}})},VIDEOS:{put:async(k,b)=>objects.set(k,await new Response(b).text()),get:k=>({body:objects.get(k)}),delete:k=>objects.delete(k)}}
const api=(op,id='',token=key)=>worker.fetch(new Request('https://test.invalid/videos?title=test.mp4&op='+op+'&id='+id,{method:'POST',headers:{Origin:'https://test.invalid',Authorization:'Bearer '+token,'Content-Type':'application/octet-stream','Content-Length':'3'},body:'abc'}),env)
assert.equal((await api('list','','a'.repeat(64))).status,403)
let {id}=await (await api('upload')).json()
assert.ok(id);assert.equal(await (await api('download',id)).text(),'abc')
await api('keep',id);await api('upload')
db.exec("UPDATE video_archive SET expires=1 WHERE expires IS NOT NULL")
await worker.scheduled({},env)
assert.equal(objects.size,1);assert.equal((await (await api('list')).json())[0].id,id)
await api('resume',id);await worker.scheduled({},env);assert.equal(objects.size,1)
await api('delete',id);assert.equal(objects.size,0);console.log('OK')
