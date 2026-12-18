// Community-only scheduled delivery. No browser writes or public read rules.
const URL = 'https://www.telcomdigitalhub.com/community.html';
const MAX_ATTEMPT_AGE = 23 * 60 * 60 * 1000;
const COMMUNITY_CRON = '2,17,32,47 * * * *';
const field = (doc, key, type='stringValue') => doc?.fields?.[key]?.[type];
const sv = stringValue => ({stringValue});
const tv = timestampValue => ({timestampValue});
const clean = (x, max) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0,max) : '';

export { COMMUNITY_CRON };

export function buildQuery(kind, start, cursor, baseName) {
  const comment = kind === 'comment';
  const query = {
    from: [{collectionId:comment?'comments':'communityPosts',allDescendants:comment}],
    select:{fields:['uid','name','title','parent','deleted','createdAt'].map(fieldPath=>({fieldPath}))},
    where:{fieldFilter:{field:{fieldPath:'createdAt'},op:'GREATER_THAN_OR_EQUAL',value:tv(start)}},
    orderBy:[{field:{fieldPath:'createdAt'},direction:'ASCENDING'},{field:{fieldPath:'__name__'},direction:'ASCENDING'}],
    limit:4
  };
  if(cursor && Date.parse(cursor.time) >= Date.parse(start) && cursor.name.startsWith(baseName+'/')) {
    query.startAt={values:[tv(cursor.time),{referenceValue:cursor.name}],before:false};
  }
  return {structuredQuery:query};
}

export function eligible(kind, doc, baseName, adminUid) {
  const path = doc.name?.startsWith(baseName+'/') ? doc.name.slice(baseName.length+1) : '';
  const shape = kind==='post' ? /^communityPosts\/[^/]+$/ : /^communityPosts\/[^/]+\/comments\/[^/]+$/;
  return shape.test(path) && field(doc,'deleted','booleanValue')===false &&
    Boolean(field(doc,'uid')) && field(doc,'uid')!==adminUid;
}

export function message(kind, doc) {
  const label=kind==='post'?'post':field(doc,'parent')?'reply':'comment';
  const name=clean(field(doc,'name'),60)||'A community member';
  const title=kind==='post'?clean(field(doc,'title'),130):'';
  return {subject:'TelecomHub Community | New '+label,
    text:['A member published a new '+label+' in TelecomHub Community.','','Member: '+name,
      ...(title?['Discussion: '+title]:[]),
      'Published: '+field(doc,'createdAt','timestampValue'),'','Open the private Community to read and respond:',URL].join('\n')};
}

async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

function config(env) {
  if(!env.COMMUNITY_ALERT_ENABLED || env.COMMUNITY_ALERT_ENABLED!=='true') return null;
  const to=env.COMMUNITY_ALERT_TO, admin=env.COMMUNITY_ALERT_ADMIN_UID;
  const start=env.COMMUNITY_ALERT_START_AT;
  if(!/^[^\s,@<>]+@[^\s,@<>]+\.[^\s,@<>]+$/.test(to||'') ||
    !admin || !start || !Number.isFinite(Date.parse(start)) ||
    !env.RESEND_API_KEY || !env.RESEND_FROM || /[\r\n]/.test(env.RESEND_FROM)) {
    throw Error('Invalid Community email configuration');
  }
  return {to,admin,start:new Date(start).toISOString()};
}

export async function runCommunityAlerts({env,token,base,fetchImpl=fetch,now=Date.now}) {
  const cfg=config(env);
  if(!cfg) return {disabled:true};
  const baseName=base.slice(base.indexOf('/projects/')+1);
  const request=async(path,opts={},allowMissing=false)=>{
    const res=await fetchImpl(base+path,{...opts,
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},signal:AbortSignal.timeout(15000)});
    if(allowMissing&&res.status===404)return null;
    if(!res.ok)throw Error('Community Firestore request failed: HTTP '+res.status);
    return res.json();
  };
  const write=(path,fields)=>request(path,{method:'PATCH',body:JSON.stringify({fields})});
  let sent=0,ignored=0,review=0;
  // Each cron checks only eight candidate documents, leaving subrequest capacity
  // for durable checkpoints, receipts, and email delivery. Backlogs drain on subsequent runs.
  for(const kind of ['post','comment']) {
    const checkpoint='/communityEmailCheckpoints/'+kind;
    const state=await request(checkpoint,{},true);
    let cursor=state ? {time:field(state,'createdAt','timestampValue'),name:field(state,'name')} : null;
    if(cursor&&(!cursor.time||!cursor.name))throw Error('Invalid Community checkpoint');
    const rows=await request(':runQuery',{method:'POST',
      body:JSON.stringify(buildQuery(kind,cfg.start,cursor,baseName))});
    for(const row of rows) {
      const doc=row.document;if(!doc)continue;
      const created=field(doc,'createdAt','timestampValue');
      if(!created||!doc.name)throw Error('Invalid Community document timestamp');
      if(eligible(kind,doc,baseName,cfg.admin)) {
        const id=await digest(doc.name+'\n'+created);
        const receiptPath='/communityEmailDeliveries/'+id;
        let receipt=await request(receiptPath,{},true);
        if(!field(receipt,'providerMessageId')&&!field(receipt,'reviewRequired','booleanValue')) {
          if(!receipt) {
            const mail=message(kind,doc);
            // Store an immutable payload before sending, so retried calls with the
            // same idempotency key cannot differ after a member edits a post.
            receipt=await request('/communityEmailDeliveries?documentId='+id,{
              method:'POST',body:JSON.stringify({fields:{kind:sv(kind),
                attemptedAt:tv(new Date(now()).toISOString()),subject:sv(mail.subject),text:sv(mail.text)}})});
          }
          const attempt=Date.parse(field(receipt,'attemptedAt','timestampValue'));
          if(!Number.isFinite(attempt))throw Error('Invalid Community delivery receipt');
          if(now()-attempt>=MAX_ATTEMPT_AGE) {
            // Provider idempotency retention has nearly elapsed; require review
            // rather than duplicating an email with an unknown delivery outcome.
            await write(receiptPath,{...receipt.fields,reviewRequired:{booleanValue:true}});
            review++;
          } else {
            const res=await fetchImpl('https://api.resend.com/emails',{
              method:'POST',headers:{authorization:'Bearer '+env.RESEND_API_KEY,
                'content-type':'application/json','Idempotency-Key':'tdh-community-'+id},
              body:JSON.stringify({from:env.RESEND_FROM,to:[cfg.to],
                subject:field(receipt,'subject'),text:field(receipt,'text')}),
              signal:AbortSignal.timeout(15000)
            });
            if(!res.ok)throw Error('Community email provider failed: HTTP '+res.status);
            const result=await res.json();
            if(!result.id||typeof result.id!=='string')throw Error('Missing Community provider receipt');
            // Clear message data after delivery; retain only operational metadata.
            await write(receiptPath,{kind:sv(kind),providerMessageId:sv(result.id),sentAt:tv(new Date(now()).toISOString())});
            sent++;
          }
        }
      } else ignored++;
      // Persist only after the current candidate has a terminal, durable outcome.
      // Failed deliveries remain eligible for retry at the next scheduled check.
      cursor={time:created,name:doc.name};
      if(!cursor.name.startsWith(baseName+'/'))throw Error('Unexpected query result');
      await write(checkpoint,{createdAt:tv(cursor.time),name:sv(cursor.name)});
    }
  }
  console.log('Community sweep:',sent,'sent,',ignored,'ignored,',review,'require review');
  return {sent,ignored,review};
}
