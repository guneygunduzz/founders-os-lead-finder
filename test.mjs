import test from 'node:test'
import assert from 'node:assert/strict'
import {readAll,search,assess,save,match,base44Discover} from './finder.mjs'
import {draft,reviewPatch,exportLeads,shortQuestion} from './review.mjs'
const scope={owner:'fictional',workspace:'Live',database:'Production'}
const m={city:'Toronto',region:'ON',country:'CA',niche:'Roofers'}
const base={...m,name:'Example Testing',address:'12 Example Street'}
const a={...base,confirmed:true,url:'https://brand.example/',phone:'+14165550100',checkedAt:'2026-03-02T08:00:00Z'}
const map={...a,url:'https://map.example/',rating:4.3,reviews:0}
const v={...base,official:a,map}
const row={...assess(scope,m,v,[]).business,...scope,id:'q',notes:'DO_NOT_SHARE',email:'hidden@example.test'}
const page=(items=[])=>async()=>({items,has_more:false})
const hooks={consume:async()=>true,load:page(),discover:async()=>[v],verifyBatch:async x=>x}
test('Practice, unknown database and Test block external operations',async()=>{
  for(const change of [{workspace:'Practice'},{database:'Test'},{database:''},{owner:null}]){
    await assert.rejects(search({...scope,...change},m,{}),/Production/)
    await assert.rejects(draft({...scope,...change},row,'obs',{}),/Production/)
  }
})
test('no paid request without one explicit confirmation',async()=>{
  let calls=0
  await assert.rejects(search(scope,m,{...hooks,discover:()=>{calls++},consume:()=>false}),/credit/)
  assert.equal(calls,0)
})
test('only the market reaches discovery',async()=>{
  let calls=0
  const discover=base44Discover({InvokeLLM:async q=>{
    assert(!q.prompt.includes('DO_NOT_SHARE'))
    assert(q.add_context_from_internet)
    calls++;return {businesses:[]}
  }})
  const res=await search(scope,{...m,notes:row.notes},{...hooks,discover})
  assert.equal(calls,1);assert.equal(res.rows.length,0)
})
test('reject bad scope or incomplete pagination',async()=>{
  await assert.rejects(readAll(scope,page([{...row,owner:'other'}])))
  await assert.rejects(readAll(scope,()=>({has_more:true,items:[]})))
  await assert.rejects(readAll(scope,()=>({has_more:true,next_cursor:'x',items:[]})))
})
test('official number and zero reviews survive, bare claims fail',()=>{
  const r=assess(scope,m,v,[])
  assert.equal(r.business.phone,a.phone);assert.equal(r.business.reviews,0)
  assert.equal(assess(scope,m,{...base,verified:true},[]),null)
  assert.equal(assess(scope,m,{...v,city:'Ottawa'},[]),null)
  assert.equal(assess(scope,m,{...v,closed:true},[]),null)
})
test('two independent sources allow individual review only',()=>{
  const second={...a,url:'https://directory.example/',independent:true}
  const r=assess(scope,m,{...base,map,second},[])
  assert(!r.bulk);assert.equal(r.business.phone,'');assert.equal(r.business.website,'')
  assert.equal(assess(scope,m,{...base,map},[]),null)
  assert.equal(assess(scope,m,{...base,map,second:{...second,independent:false}},[]),null)
})
test('branch and duplicate logic',()=>{
  assert.equal(match({...row,name:'Other'},[row]),'duplicate')
  assert.equal(match({...row,name:'Éxample Testing!',phone:'',city:'Ottawa'},[row]),'branch')
  assert.equal(match({...row,name:'New',phone:''},[{...row,phone:''}]),'new')
})
test('duplicate at row 501 counted once',async()=>{
  const many=Array.from({length:500},(_,i)=>({...scope,id:String(i),name:'Firm '+i}))
  const r=await search(scope,m,{...hooks,load:c=>c?page([row])():{items:many,has_more:true,next_cursor:'last'},discover:()=>[v,v]})
  assert.equal(r.savedMatches,1);assert.equal(r.rows.length,0)
})
test('a later failure retains partial results without disclosing errors',async()=>{
  const r=await search(scope,m,{...hooks,discover:({round})=>{if(round===2)throw Error('SECRET');return [v]}})
  assert.equal(r.rows.length,1);assert(r.failed);assert(!r.message.includes('SECRET'))
})
test('no repeated save, no overwrites, review rows excluded from bulk',async()=>{
  const records=[]
  const writes={exclusive:f=>f(),load:page(records),resolveChecked:id=>id==='review'?{...v,phoneConflict:true}:v,
    createOnce:b=>({...scope,id:'new',...b})}
  const options=[{handle:'review'},{handle:'ok'},{handle:'ok'}]
  // A snapshot for every read, independent of the returned saved record.
  writes.createOnce=b=>{const stored={...scope,id:'new',...b};records.push(stored);return stored}
  assert.deepEqual(await save(scope,m,options,writes),{added:1,skipped:2})
  assert.deepEqual(await save(scope,m,options,writes),{added:0,skipped:3})
  assert.equal(records.length,1)
})
test('draft uses only approved observation, never sends or marks contact',async()=>{
  let calls=0
  const opts={approvePublic:()=>true,consume:()=>true,core:{InvokeLLM:async({prompt})=>{
    calls++;assert(!prompt.includes(row.notes));assert(!prompt.includes(row.address));return 'I saw your repair page. Do you take weekend jobs?'
  }}}
  await assert.rejects(draft(scope,row,row.email,opts))
  await assert.rejects(draft(scope,row,'Repairs',{...opts,approvePublic:()=>false}))
  const result=await draft(scope,row,'Repair page',opts)
  assert.equal(calls,1);assert(shortQuestion(result));assert(!shortQuestion('One. Two. Three. Four. Five?'))
  assert.throws(()=>reviewPatch({review:'Fit'}))
  assert(!('stage' in reviewPatch({review:'Review',stage:'Lost'})))
})
test('CSV keeps yesterday and today separate, excludes reversals and private fields',async()=>{
  const when='2026-04-11T14:00:00Z'
  const logs=[{...scope,id:'l',lead_id:'q',logged_at:'2026-04-10T12:00:00Z'},
    {...scope,id:'r',lead_id:'q',logged_at:when,reversed:true}]
  const x={leads:page([{...row,name:'=formula'}]),logs:page(logs),include:()=>true,timeZone:'America/Toronto',now:when}
  const all=await exportLeads(scope,{...x,page:'all'})
  assert.equal(all.csv,(await exportLeads(scope,{...x,page:1})).csv)
  for(const secret of [row.notes,row.email,row.address]) assert(!all.csv.includes(secret))
  assert(all.csv.includes("'=formula"));assert(all.csv.includes("'"+row.phone))
  assert(all.csv.trim().endsWith('"No","Yes"'))
})
test('CSV includes contact 205 and stops on a broken last page',async()=>{
  const logs=Array.from({length:205},(_,i)=>({...scope,id:String(i),lead_id:i===204?'q':'x',logged_at:'2026-04-11T14:00:00Z'}))
  const x={leads:page([row]),logs:c=>c?page(logs.slice(200))():{items:logs.slice(0,200),has_more:true,next_cursor:'2'},include:()=>true,page:'all',timeZone:'America/Toronto',now:'2026-04-11T15:00:00Z'}
  assert((await exportLeads(scope,x)).csv.trim().endsWith('"Yes","Yes"'))
  await assert.rejects(exportLeads(scope,{...x,logs:()=>({items:[],has_more:true})}))
})
