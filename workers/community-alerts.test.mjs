import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildQuery,eligible,message,runCommunityAlerts} from './community-alerts.mjs';
const base='https://firestore.googleapis.com/v1/projects/test/databases/(default)/documents';
const name='projects/test/databases/(default)/documents';
const date='2026-12-18T13:00:00.000Z';
const post={name:name+'/communityPosts/p',fields:{
  uid:{stringValue:'member'},name:{stringValue:'Member'},title:{stringValue:'Topic'},
  createdAt:{timestampValue:date},deleted:{booleanValue:false},body:{stringValue:'PRIVATE BODY'}}};
const comment={...post,name:post.name+'/comments/c',fields:{...post.fields,parent:{stringValue:'root'}}};
const env={COMMUNITY_ALERT_ENABLED:'true',COMMUNITY_ALERT_TO:'admin@example.com',
 COMMUNITY_ALERT_ADMIN_UID:'owner',COMMUNITY_ALERT_START_AT:date,
 RESEND_API_KEY:'test',RESEND_FROM:'sender@example.com'};

test('query has bounded ascending cursor and selects no bodies',()=>{
 const q=buildQuery('comment',date,{time:date,name:comment.name},name).structuredQuery;
 assert.equal(q.from[0].allDescendants,true);
 assert.equal(q.startAt.before,false);
 assert.equal(q.startAt.values[1].referenceValue,comment.name);
 assert.equal(q.limit,4);
 assert.ok(!q.select.fields.some(f=>f.fieldPath==='body'));
});
test('only exact Community paths and members qualify',()=>{
 assert.ok(eligible('post',post,name,'owner'));
 assert.ok(eligible('comment',comment,name,'owner'));
 assert.ok(!eligible('post',post,name,'member'));
 assert.ok(!eligible('comment',{...comment,name:name+'/other/x/comments/y'},name,'owner'));
 assert.ok(!eligible('post',{...post,fields:{...post.fields,deleted:{booleanValue:true}}},name,'owner'));
});
test('post and comment messages exclude private bodies and attachment fields',()=>{
 assert.match(message('post',post).subject,/New post/);
 assert.match(message('comment',comment).subject,/New reply/);
 assert.doesNotMatch(message('post',post).text,/PRIVATE BODY/);
 assert.doesNotMatch(message('comment',comment).text,/Topic|PRIVATE BODY/);
});
function fixture() {
 const records=new Map(), mail=[], now=()=>Date.parse(date)+1000;let fail=false;
 const fetchImpl=async(url,opts={})=>{
   const body=opts.body?JSON.parse(opts.body):null;
   const reply=(value,status=200)=>({ok:status<300,status,json:async()=>value});
   if(url.includes('resend.com')){
      mail.push({body,key:opts.headers['Idempotency-Key']});
      return fail?reply({},503):reply({id:'delivery'});
   }
   const path=url.slice(base.length);
   if(path===':runQuery'){
     const q=body.structuredQuery;
     return reply(q.startAt?[]:[{document:q.from[0].collectionId==='comments'?comment:post}]);
   }
   if(path.startsWith('/communityEmailDeliveries?documentId=')){
     const id=path.split('=')[1], key='/communityEmailDeliveries/'+id;
     if(records.has(key))return reply({},409);
     const record={fields:body.fields};records.set(key,record);return reply(record);
   }
   if(opts.method==='PATCH'){const record={fields:body.fields};records.set(path,record);return reply(record);}
   return records.has(path)?reply(records.get(path)):reply({},404);
 };
 return {records,mail,args:{env,token:'fake',base,fetchImpl,now},fail:()=>{fail=true},recover:()=>{fail=false}};
}
test('first sweep sends post and reply; next sweep does not resend',async()=>{
 const f=fixture();
 assert.equal((await runCommunityAlerts(f.args)).sent,2);
 assert.equal((await runCommunityAlerts(f.args)).sent,0);
 assert.equal(f.mail.length,2);
 assert.ok(f.mail.every(m=>m.body.to[0]==='admin@example.com'));
 const receipts=[...f.records].filter(([key])=>key.startsWith('/communityEmailDeliveries/'));
 assert.equal(receipts.length,2);
 assert.ok(receipts.every(([,value])=>!value.fields.text&&value.fields.providerMessageId));
});
test('failed send retains stable payload and idempotency key and does not advance cursor',async()=>{
 const f=fixture();f.fail();
 await assert.rejects(runCommunityAlerts(f.args),/HTTP 503/);
 assert.ok(!f.records.has('/communityEmailCheckpoints/post'));
 f.recover();
 assert.equal((await runCommunityAlerts(f.args)).sent,2);
 assert.deepEqual(f.mail[0],f.mail[1]);
});
test('disabled worker does not make any requests',async()=>{
 const f=fixture();
 assert.deepEqual(await runCommunityAlerts({...f.args,env:{}}),{disabled:true});
 assert.equal(f.mail.length,0);
 assert.equal(f.records.size,0);
});
