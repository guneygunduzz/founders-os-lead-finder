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

import {day2} from './review.mjs'
import {candidateEvidence,forSave,phoneKey} from './finder.mjs'
test('01 · original four-sentence company abbreviation, initialism, fifth sentence and missing question',()=>{
  assert(shortQuestion('Sample Co. has a new location. I saw it. Nice work. Can we talk?'))
  assert(shortQuestion('Your U.S. team grew. Is this a good time?'))
  assert(!shortQuestion('One. Two. Three. Four. Five?'))
  assert(!shortQuestion('Would you be interested.'))
})
test('02 · free text cannot export the original private examples in either CSV scope',async()=>{
  const unsafe=['Contact me at privacy-test@example.invalid','Visit 9 Example Road','Text +1 (416) 555-0100','Call email＠example.org',row.notes,'Project '+row.id+' at 22 Willow St.']
  for(const text of unsafe)for(const pageNo of ['all',1]){
    const r={...row,reason:text,observation:text,draft:text}
    const {csv}=await exportLeads(scope,{leads:page([r]),logs:page([]),include:()=>true,page:pageNo,timeZone:'America/Toronto',includeText:true})
    assert(!csv.includes(text))
    assert(csv.trim().endsWith('"","","","No","No"'))
  }
  const args={leads:page([{...row,draft:'Safe text'}]),logs:page([]),include:()=>true,page:'all',timeZone:'UTC'}
  assert(!(await exportLeads(scope,args)).csv.includes('Safe text'))
  assert((await exportLeads(scope,{...args,includeText:true})).csv.includes('Safe text'))
})
test('03 · official page with no street stays visible, requires a local check, never bulk',()=>{
  const x=assess(scope,m,{...v,address:'',official:{...a,address:''}},[])
  assert(x.locationReview && !x.bulk && x.reasons.length)
  assert.throws(()=>forSave(x))
  assert.equal(forSave(x,{locationConfirmed:true}).address,'')
  assert.equal(assess(scope,m,{...base,address:'',map},[]),null)
  assert.equal(assess(scope,m,{...v,city:'Markham'},[]),null)
  assert.equal(phoneKey('(416) 555-0100','CA'),a.phone)
})
const branch={...v,address:'23 Example Rd',official:{...a,address:'23 Example Rd',phone:'+14165550102'}}
test('04 · all same-name branches require comparison in either order',async()=>{
  for(const pair of [[v,branch],[branch,v]]){
    const result=await search(scope,m,{...hooks,discover:()=>pair})
    assert.equal(result.rows.length,2)
    for(const r of result.rows){
      assert.equal(r.status,'branch');assert(!r.bulk)
      assert.equal(r.locations.length,1)
      const deps={exclusive:fn=>fn(),load:page([]),resolveChecked:()=>r.checkedRow,createOnce:b=>({...scope,...b,id:'example'})}
      await assert.rejects(save(scope,m,[{handle:'branch'}],deps),/distinct branch/)
      assert.equal((await save(scope,m,[{handle:'branch',choice:{distinctBranch:true}}],deps)).added,1)
    }
  }
})
test('an older record with no street supports distinct cities, ambiguous same-city matches are held',async()=>{
  const deps={exclusive:fn=>fn(),load:page([{...row,address:'',phone:'',city:'Ottawa'}]),resolveChecked:()=>branch,
    createOnce:b=>({...scope,...b,id:'new'})}
  const inputs=[{handle:'h',choice:{distinctBranch:true}}]
  assert.equal((await save(scope,m,inputs,deps)).added,1)
  await assert.rejects(save(scope,m,inputs,{...deps,load:page([{...row,address:'',phone:''}])}),/missing address/)
})
test('model assertions never automatically verify a phone',()=>{
  const r=assess(scope,m,candidateEvidence({...base,branchURL:a.url,publicPhone:a.phone,verified:true},m),[])
  assert.equal(r.business.phoneStatus,'Needs review')
  assert(!r.bulk);assert.throws(()=>forSave(r,{phone:'confirm'}))
  assert.equal(forSave(r,{locationConfirmed:true,phone:'confirm'}).phoneStatus,'Confirmed')
})

export function fixture(entity='Lead'){
  const store={Lead:[],Business:[],ContactLog:[],FinderSession:[]}
  let clock=0,calls=0,owner='owner-a'
  const matches=(x,q)=>Object.entries(q).every(([k,z])=>typeof z==='object'&&z?x[k]>z.$gt:x[k]===z)
  function table(name){
    const rows=store[name]
    const create=async x=>{
      const row={id:'id-'+(++clock),created_by_id:owner,updated_date:String(clock),...structuredClone(x)}
      rows.push(row);return structuredClone(row)
    }
    return {create,async get(id){return structuredClone(rows.find(x=>x.id===id))},
      async upsert([x]){return {records:[rows.find(r=>r.owner_id===x.owner_id)||await create({...x,locked:false})]}},
      async filter(q){return {items:structuredClone(rows.filter(x=>matches(x,q))),has_more:false}},
      async updateMany(q,patch){
        const row=rows.find(x=>matches(x,q))
        if(!row)return {updated:0}
        Object.assign(row,structuredClone(patch.$set),{updated_date:String(++clock)})
        return {updated:1}
      }}
  }
  const client={auth:{me:async()=>({id:owner})},entities:{[entity]:table(entity),ContactLog:table('ContactLog')},
    asServiceRole:{entities:{FinderSession:table('FinderSession')}},
    integrations:{Core:{InvokeLLM:async opts=>{
      calls++
      if(!opts.response_json_schema)return 'I saw your repair page. Do you have room for new projects?'
      return {businesses:[{...base,branchURL:a.url,publicPhone:a.phone}]}
    }}}}
  const config={entity,scopeKey:'live-a',database:'Production',workspace:'Live',country:'CA',timeZone:'America/Toronto'}
  const request=body=>day2(client,body,config)
  const paid=async(action,params)=>request({...params,op:action,approved:true,...await request({op:'prepare',action,...params})})
  return {config,store,request,paid,client,owner:x=>owner=x,calls:()=>calls}
}
for(const entity of ['Lead','Business'])test(entity+' · authenticated flow from search to CRM, draft, contact flags and CSV',async()=>{
  const f=fixture(entity), {config,store,request,paid}=f
  const records=store[entity]
  const input={market:{...m,limit:5}}
  assert.equal((await request({op:'list'})).total,0)
  assert.equal(f.calls(),0)
  const results=await paid('search',input)
  assert.equal(results.rows.length,1)
  const handle=results.rows[0].handle
  const choice={locationConfirmed:true,phone:'confirm'}
  const submit=()=>request({op:'save',items:[{handle,choice}]})
  await assert.rejects(request({op:'save',items:[{handle}]}))
  const attempts=await Promise.allSettled([submit(),submit()])
  assert.equal(attempts.filter(x=>x.value?.added===1).length,1)
  assert.equal((await submit()).skipped,1)
  assert.equal(records.length,1)
  assert.equal(records[0].stage,'new_lead')
  const item=(await request({op:'list'})).rows[0]
  assert.equal(item.name,base.name)
  const id=item.id,version=item.version
  const {draft}=await paid('draft',{id,observation:'Offers local repairs',publicConfirmed:true})
  const fields={draft,review:'Fit',reason:'Local service',observation:'Offers local repairs'}
  const saved=await request({op:'review',id,version,fields})
  assert.equal(saved.draft,draft)
  await assert.rejects(request({op:'review',id,version,fields}),/changed/)
  assert.equal(store.ContactLog.length,0)
  const date=new Date().toISOString()
  await f.client.entities.ContactLog.create({workspace:'Live',...(entity==='Lead'?{lead_id:id,logged_at:date}:{business_id:id,contacted_at:date})})
  const live=await request({op:'list',filter:{review:'Fit',contact:'ever'}})
  assert.equal(live.total,1);assert(live.rows[0].today)
  const exported=await request({op:'csv',page:'all',filter:{review:'Fit',contact:'today'}})
  assert.equal(exported.count,1);assert(exported.csv.trim().endsWith('"Yes","Yes"'))
  assert.equal(records[0].stage,'new_lead')
  const before=f.calls()
  f.owner('other')
  assert.equal((await request({op:'list'})).total,0)
  await assert.rejects(submit())
  await assert.rejects(request({op:'review',id,version:saved.version,fields}))
  f.owner('owner-a')
  config.database='Test'
  await assert.rejects(paid('search',input))
  config.database='Production';config.workspace='Practice'
  await assert.rejects(request({op:'csv',page:'all'}))
  assert.equal(f.calls(),before)
})
test('a search approval cannot be reused or switched to another city',async()=>{
  const {request}=fixture(),market={...m,limit:5}
  const {token}=await request({op:'prepare',action:'search',market})
  const run=market=>request({op:'search',market,approved:true,token})
  await assert.rejects(run({...market,city:'Miami'}))
  await run(market)
  await assert.rejects(run(market))
})

// Day 2 regression checks. All data and integration responses are synthetic.
const input={market:{...m,limit:5}}
function verifiedFixture(entity,failAt=-1){
  const f=fixture(entity)
  const candidates=Array.from({length:5},(_,i)=>({...m,name:'Example '+i,address:(12+i)+' Example Street',
    publicPhone:'+1416555010'+i,branchURL:'https://branch'+i+'.example/'}))
  let calls=0
  f.client.integrations.Core.InvokeLLM=async()=>{calls++;return {businesses:candidates}}
  f.config.verifyF3=async x=>{
    if(x.name==='Example '+failAt)throw Error('PRIVATE_TIMEOUT')
    return {...x,official:{...x,confirmed:true,checkedAt:a.checkedAt,url:x.branchURL,phone:x.publicPhone}}
  }
  return {...f,calls:()=>calls}
}
test('manual location approval alone never exports an assumed official site or phone',async()=>{
  const f=fixture()
  const {rows:[hit]}=await f.paid('search',input)
  assert.equal(hit.websiteCandidate,a.url)
  assert(!hit.business.website)
  await f.request({op:'save',items:[{handle:hit.handle,choice:{locationConfirmed:true,phone:'blank'}}]})
  const {rows:[item],verifiedCount}=await f.request({op:'list'})
  assert(!item.website)
  assert.equal(verifiedCount,0)
  const {csv}=await f.request({op:'csv',page:'all'})
  assert(!csv.includes(a.phone))
  assert(!csv.includes('"Website found"'))
  const manual=assess(scope,m,candidateEvidence({...base,branchURL:a.url},m),[])
  assert.equal(forSave(manual,{locationConfirmed:true,websiteConfirmed:true}).website,a.url)
})
test('a directory is not an official site and www aliases are one publisher',()=>{
  const directory='https://www.bbb.org/example'
  assert.equal(assess(scope,m,{...v,official:{...a,url:directory}},[]),null)
  assert.equal(assess(scope,m,candidateEvidence({...base,branchURL:directory,publicPhone:a.phone},m),[]),null)
  const second={...a,url:'https://www.map.example/listing',independent:true}
  assert.equal(assess(scope,m,{...base,map,second},[]),null)
  assert.equal(assess(scope,m,candidateEvidence({...base,mapURL:map.url,otherURL:second.url},m),[]),null)
})
test('a distinct-branch checkbox cannot bypass a duplicate address without phones',async()=>{
  for(const [full,short] of [['Street','St.'],['Road','Rd'],['Avenue','Ave.']]){
    const saved={...row,address:'12 Example '+full,phone:''}
    const place={...base,address:'12 Example '+short}
    const hit={...place,official:{...a,...place,phone:''}}
    assert.equal(assess(scope,m,hit,[saved]).status,'duplicate')
    const result=await save(scope,m,[{handle:'same',choice:{distinctBranch:true}}],{
      exclusive:fn=>fn(),load:page([saved]),resolveChecked:()=>hit,createOnce:()=>assert.fail('duplicate write')})
    assert.deepEqual(result,{added:0,skipped:1})
  }
})
test('one verification timeout preserves four verified rows without another paid round',async()=>{
  const f=verifiedFixture('Lead',2)
  const result=await f.paid('search',input)
  assert.equal(result.rows.length,4)
  assert(result.rows.every(hit=>hit.bulk && hit.business.phoneStatus==='Verified' && hit.business.name!=='Example 2'))
  assert.equal(result.verificationIssues,1)
  assert(!JSON.stringify(result).includes('PRIVATE_TIMEOUT'))
  assert.equal((await f.request({op:'list'})).report.verificationIssues,1)
  assert.equal(f.calls(),1)
})
test('a skipped time zone uses the device zone and a missing fallback asks for one',async()=>{
  const f=fixture()
  f.config.timeZone=''
  await assert.rejects(f.request({op:'list'}),/time.?zone/i)
  f.config.deviceTimeZone='America/Toronto'
  assert.equal((await f.request({op:'list'})).total,0)
  assert.equal((await f.request({op:'csv',page:'all'})).count,0)
  assert.equal(f.calls(),0)
})
test('a new Live session cannot reuse a previous approval, search result or handle',async()=>{
  const f=fixture()
  const {rows:[hit]}=await f.paid('search',input)
  const {token}=await f.request({op:'prepare',action:'search',...input})
  const before=f.calls()
  // The host rotates the epoch even when no Day 2 request ran during Practice.
  f.config.scopeKey='live-b'
  await assert.rejects(f.request({op:'list',scopeKey:'live-a'}))
  assert(!(await f.request({op:'list'})).report)
  await assert.rejects(f.request({op:'search',approved:true,token,...input}))
  await assert.rejects(f.request({op:'save',items:[{handle:hit.handle,choice:{locationConfirmed:true,phone:'blank'}}]}))
  assert.equal(f.store.Lead.length,0)
  assert.equal(f.calls(),before)
})
for(const entity of ['Lead','Business']){
  test(entity+' · newly saved results leave eligibility immediately and export once',async()=>{
    const f=verifiedFixture(entity)
    const {rows}=await f.paid('search',input)
    const items=rows.map(({handle})=>({handle,choice:{bulk:true}}))
    assert.equal(items.length,5)
    assert.equal((await f.request({op:'save',items:[items[0]]})).added,1)
    const afterOne=await f.request({op:'list'})
    assert.equal(afterOne.report.rows.length,4)
    assert.equal(afterOne.report.savedMatches,1)
    assert(!afterOne.report.rows.some(r=>r.handle===items[0].handle))
    assert.equal((await f.request({op:'save',items})).added,4)
    const afterBulk=await f.request({op:'list'})
    assert.equal(afterBulk.report.rows.length,0)
    assert.equal(afterBulk.report.savedMatches,5)
    assert.equal(afterBulk.verifiedCount,5)
    assert.equal(afterBulk.pageVerifiedCount,5)
    assert.equal(afterBulk.report.phoneCounts.Verified,0)
    assert.equal((await f.request({op:'save',items})).added,0)
    assert.equal(f.store[entity].length,5)
    for(const page of [1,'all']){
      const exported=await f.request({op:'csv',page})
      assert.equal(exported.count,5)
      assert.equal(exported.verifiedCount,5)
      assert.equal(exported.csv.split(a.phone).length,2)
    }
    assert.equal(f.calls(),1)
  })
  test(entity+' · an earlier F3 record can be reviewed in place without upgrading an untrusted number',async()=>{
    const f=fixture(entity)
    const old=await f.client.entities[entity].create({workspace:'Live',...m,[entity==='Lead'?'business_name':'name']:a.name,
      website:a.url,source_url:a.url,phone_source_url:a.url+'contact',phone:a.phone,phone_status:'verified',stage:'new_lead'})
    const {rows:[item],verifiedCount}=await f.request({op:'list'})
    assert.equal(item.id,old.id)
    assert.equal(verifiedCount,0)
    assert(item.evidence.some(e=>e.reviewOnly && e.url===a.url))
    const details={id:item.id,observation:'Local repair service'}
    await assert.rejects(f.request({op:'prepare',action:'draft',...details}))
    assert.equal(f.calls(),0)
    assert(shortQuestion((await f.paid('draft',{...details,publicConfirmed:true})).draft))
    assert.equal(f.calls(),1)
    assert.deepEqual(f.store[entity],[old])
    assert.equal(f.store.ContactLog.length,0)
    assert(!(await f.request({op:'csv',page:'all'})).csv.includes(a.phone))
    f.store[entity][0].niche=''
    await assert.rejects(f.request({op:'prepare',action:'draft',...details,publicConfirmed:true}))
    assert.equal(f.calls(),1)
  })
}
test('a Practice request clears an active batch and approval before returning to Live',async()=>{
  const f=fixture()
  await f.paid('search',input)
  const {token}=await f.request({op:'prepare',action:'search',...input})
  const before=f.calls()
  f.config.workspace='Practice'
  await assert.rejects(f.request({op:'list'}))
  f.config.workspace='Live'
  assert(!(await f.request({op:'list'})).report)
  await assert.rejects(f.request({op:'search',approved:true,token,...input}))
  assert.equal(f.calls(),before)
})
test('a changed record invalidates a pending draft approval before any charge',async()=>{
  const f=fixture()
  const lead=await f.client.entities.Lead.create({workspace:'Live',...m,business_name:base.name,source_url:a.url})
  const details={id:lead.id,observation:'Repair service',publicConfirmed:true}
  const {token}=await f.request({op:'prepare',action:'draft',...details})
  await f.client.entities.Lead.updateMany({id:lead.id},{$set:{business_name:'Changed example'}})
  await assert.rejects(f.request({op:'draft',token,approved:true,...details}))
  assert.equal(f.calls(),0)
})
test('page and filtered phone totals agree with CSV and drop stale evidence after an edit',async()=>{
  const f=verifiedFixture('Lead')
  const {rows}=await f.paid('search',input)
  await f.request({op:'save',items:rows.map(({handle})=>({handle,choice:{bulk:true}}))})
  for(let i=0;i<23;i++)await f.client.entities.Lead.create({workspace:'Live',...m,business_name:'Other '+i})
  await f.client.entities.Lead.updateMany({id:f.store.Lead[0].id},{$set:{phone:'+14165550199'}})
  const views=await Promise.all([1,2].map(page=>f.request({op:'list',page})))
  assert.equal(views[0].total,28)
  assert.equal(views[0].verifiedCount,4)
  assert.equal(views[0].pageVerifiedCount+views[1].pageVerifiedCount,4)
  for(const page of [1,2,'all']){
    const result=await f.request({op:'csv',page})
    assert.equal(result.verifiedCount,page==='all'?4:views[page-1].pageVerifiedCount)
    assert(!result.csv.includes('+14165550199'))
    assert(!result.csv.includes(a.phone))
  }
})

// Day 2: equivalent markets and previously verified F3 records.
const ontario={...m,region:'Ontario',country:'Canada'}
test('market aliases work in both directions for candidate, official proof and manual review',()=>{
  for(const [city,code,region,short,country] of [
    ['Toronto','ON','Ontario','CA','Canada'],
    ['Montréal','QC','Québec','CA','Canada'],
    ['Tampa','FL','Florida','US','USA'],
    ['Tampa','FL','Florida','USA','United States'],
    ['Tampa','FL','Florida','US','United States']
  ]){
    const codes={...m,city,region:code,country:short},names={...m,city,region,country}
    for(const [market,location] of [[names,codes],[codes,names]]){
      const place={...base,...location}
      const hit=assess(scope,market,{...place,official:{...a,...market}},[])
      assert(hit?.bulk,JSON.stringify(market))
      const candidate=candidateEvidence({...place,branchURL:a.url},market)
      assert(assess(scope,market,candidate,[])?.locationReview)
    }
  }
})
test('a different country, region or city never passes market or proof checks',()=>{
  for(const change of [{country:'US'},{region:'Quebec'},{city:'Ottawa'}]){
    const other={...base,...change}
    assert.equal(candidateEvidence({...other,branchURL:a.url},m),null)
    assert.equal(assess(scope,m,{...other,official:{...a,...change}},[]),null)
    assert.equal(assess(scope,m,{...base,official:{...a,...change}},[]),null)
    assert.equal(match({...other,phone:''},[row]),'branch')
  }
})
test('a country alias cannot prove a distinct branch when a street is missing',async()=>{
  const saved={...row,...ontario,phone:'',address:''}
  await assert.rejects(save(scope,m,[{handle:'same',choice:{distinctBranch:true}}],{
    exclusive:fn=>fn(),load:page([saved]),resolveChecked:()=>v,createOnce:()=>assert.fail('ambiguous branch')
  }),/missing address/)
})

for(const entity of ['Lead','Business']){
  const old={workspace:'Live',...ontario,[entity==='Lead'?'business_name':'name']:base.name,
    address:base.address,stage:'new_lead'}
  test(entity+' · a full-name market retains all five verified code-based results through save',async()=>{
    const f=verifiedFixture(entity)
    const {rows}=await f.paid('search',{market:{...ontario,limit:5}})
    assert.equal(rows.length,5)
    assert(rows.every(r=>r.bulk))
    const items=rows.map(({handle})=>({handle,choice:{bulk:true}}))
    assert.deepEqual(await f.request({op:'save',items}),{added:5,skipped:0})
    assert.equal((await f.request({op:'list'})).verifiedCount,5)
    assert.equal(f.calls(),1)
  })
  test(entity+' · phone-free duplicates are caught at search and rechecked before either save path',async()=>{
    const f=fixture(entity)
    f.client.integrations.Core.InvokeLLM=async()=>({businesses:[{...base,branchURL:a.url}]})
    f.config.verifyF3=async x=>({...x,official:{...a,phone:''}})
    const {rows:[hit]}=await f.paid('search',input)
    assert(hit.bulk)
    const existing=await f.client.entities[entity].create(old)
    for(const choice of [{bulk:true},{distinctBranch:true}]){
      const result=await f.request({op:'save',items:[{handle:hit.handle,choice}]})
      assert.deepEqual(result,{added:0,skipped:1})
    }
    const report=(await f.request({op:'list'})).report
    const again=await f.paid('search',input)
    for(const result of [report,again]){
      assert.equal(result.savedMatches,1)
      assert.equal(result.rows.length,0)
    }
    assert.deepEqual(f.store[entity],[existing])
  })
  const legacy={...old,website:a.url,source_url:a.url,phone_source_url:a.url,phone:a.phone,
    phone_status:'verified',date_checked:'2026-03-02'}
  async function checkLegacy(fields,trust,verified){
    const f=fixture(entity)
    f.config.trustF3Evidence=trust
    const original=await f.client.entities[entity].create({...legacy,...fields})
    const {rows:[item],verifiedCount}=await f.request({op:'list'})
    const phoneStatus=verified?'Verified':'Needs review',website=verified?a.url:''
    const websiteStatus=verified?'Website found':'Unknown'
    assert.equal(verifiedCount,Number(verified))
    assert.equal(item.phoneStatus,phoneStatus)
    assert.equal(item.website,website)
    assert.equal(item.websiteStatus,websiteStatus)
    for(const page of [1,'all']){
      const result=await f.request({op:'csv',page})
      assert.equal(result.count,1)
      assert.equal(result.verifiedCount,verifiedCount)
      // Sources can still contain a link for manual review. Check the actual export columns.
      const cells=result.csv.split('\r\n')[1].split(',').slice(1,5).map(cell=>cell.slice(1,-1))
      assert.deepEqual(cells,[verified?"'"+a.phone:'',phoneStatus,website,websiteStatus])
    }
    assert.deepEqual(f.store[entity],[original])
    assert.equal(f.calls(),0)
  }
  test(entity+' · trusted F3 official pages retain the original website in Leads and both CSV scopes',async()=>{
    for(const phone_source_url of [a.url,a.url+'contact'])await checkLegacy({phone_source_url},true,true)
  })
  test(entity+' · trust, date, verified phone and matching first-party website are all required',async()=>{
    await checkLegacy({},false,false)
    const directory='https://directory.example/entry'
    for(const change of [{date_checked:''},{date_checked:'invalid'},{phone_status:'confirmed'},
      {phone_source_url:''},{phone_source_url:'https://other.example/contact'},
      {phone_source_url:directory},{website:directory,source_url:directory,phone_source_url:directory}]){
      await checkLegacy(change,true,false)
    }
  })
}

test('country-specific region codes, ISO prefixes and search scope remain distinct',async()=>{
  const f=fixture()
  let provider
  const place={...base,city:'Los Angeles',region:'CA',country:'US'}
  const request={...m,city:'Los Angeles',region:'California',country:'U.S.A.'}
  assert(assess(scope,request,{...place,official:{...place,url:a.url,confirmed:true,checkedAt:a.checkedAt}},[]))
  assert(!assess(scope,{...request,country:'Canada'}, {...place,official:{...a,...place}},[]))
  assert(assess(scope,{...ontario,region:'CA-ON',country:'CAN'},v,[]))
  assert(!assess(scope,{...ontario,region:'US-ON'},v,[]))
  assert(!assess(scope,{...ontario,region:''},v,[]))
  const input={...ontario,limit:5}
  await search(scope,input,{...hooks,discover:async fields=>{provider=fields.market;return []}})
  assert.equal(provider.country,'CA')
  assert.equal(provider.region,'ON')
  assert.equal(input.region,'Ontario')
  assert.equal(input.country,'Canada')
})
for(const entity of ['Lead','Business']){
  test(entity+' · an independently checked F3 site needs no phone, while untrusted sites remain review-only',async()=>{
    const f=fixture(entity)
    const old=await f.client.entities[entity].create({workspace:'Live',...ontario,[entity==='Lead'?'business_name':'name']:base.name,
      website:a.url,source_url:a.url,address:base.address,date_checked:'2026-03-02',stage:'new_lead'})
    const list=async()=> (await f.request({op:'list'})).rows[0]
    const first=await list()
    assert.equal(first.previousWebsite,a.url)
    assert.equal(first.website,'')
    assert.equal(first.websiteStatus,'Unknown')
    f.config.verifiedF3Site=x=>x.id===old.id?a.url:''
    const found=await list()
    assert.equal(found.website,a.url)
    assert.equal(found.previousWebsite,'')
    assert.equal(found.phone,'')
    assert.equal((await f.request({op:'list',filter:{site:'Website found'}})).total,1)
    const csv=await f.request({op:'csv',page:'all',filter:{site:'Website found'}})
    assert.equal(csv.count,1)
    assert.equal(csv.verifiedCount,0)
    assert.equal(csv.csv.split('\r\n')[1].split(',')[3],'"'+a.url+'"')
    assert.deepEqual(f.store[entity],[old])
    f.config.verifiedF3Site=()=>a.url+'some-other-branch'
    assert.equal((await list()).website,'')
    f.config.verifiedF3Site=()=>a.url
    f.store[entity][0].date_checked=''
    assert.equal((await list()).website,'')
    assert.equal(f.calls(),0)
  })
  test(entity+' · pre-upgrade location fingerprint survives only spelling changes',async()=>{
    const f=verifiedFixture(entity)
    const {rows:[hit]}=await f.paid('search',input)
    await f.request({op:'save',items:[{handle:hit.handle,choice:{bulk:true}}]})
    const r=f.store[entity][0],legacy=JSON.parse(r.fh_finder.identity)
    legacy[2]='ontario';legacy[3]='canada'
    r.fh_finder.identity=JSON.stringify(legacy)
    const read=async()=>(await f.request({op:'list'})).rows[0]
    assert.equal((await read()).website,r.website)
    r.country='Canada';r.region='ON'
    assert.equal((await read()).phoneStatus,'Verified')
    f.config.trustF3Evidence=true
    f.config.verifiedF3Site=()=>r.website
    r.region='Alberta'
    const edited=await read()
    assert.equal(edited.website,'')
    assert.equal(edited.previousWebsite,'')
    assert.equal(edited.phoneStatus,'Needs review')
    assert.deepEqual(edited.evidence,[])
  })
}
