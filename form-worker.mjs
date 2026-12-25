import { formHtml, formCss, formClient } from './form-assets.mjs';

const pageHeaders={
  'Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
};
const liffId=env=>/^\d{6,}-[A-Za-z0-9_-]{4,64}$/.test(env.LIFF_ID||'')&&/^\d{6,}$/.test(env.LINE_LOGIN_CHANNEL_ID||'')?env.LIFF_ID:'';
const formJson=(body,status=200)=>Response.json(body,{status,headers:pageHeaders});
const formRejected=(message,status=400)=>formJson({ok:false,outcome:'rejected',message},status);
const formUnknown=()=>formJson({ok:false,outcome:'unknown',message:'ยังยืนยันผลไม่ได้ กรุณาเช็กผลรายการเดิม'},503);

async function verifiedStaff(env,request,staff) {
  const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]{10,8192})$/)?.[1];
  if (!token) return '';
  const response=await fetch('https://api.line.me/oauth2/v2.1/verify',{
    method:'POST',body:new URLSearchParams({id_token:token,client_id:env.LINE_LOGIN_CHANNEL_ID}),
    redirect:'error',signal:AbortSignal.timeout(6000)
  });
  if (response.status===400||response.status===401) return '';
  if (!response.ok) throw Error('LINE verification unavailable');
  const verified=await response.json();
  if (verified.iss!=='https://access.line.me'||verified.aud!==env.LINE_LOGIN_CHANNEL_ID||
      !Number.isFinite(verified.exp)||verified.exp*1000<=Date.now()) return '';
  return staff.has(verified.sub)?verified.sub:'';
}

export async function handleForm(request,env,{staff,callSheet,transactionId}) {
  const url=new URL(request.url);
  const id=liffId(env);
  if (!id||!env.LINE_TEAM_GROUP_ID||!env.LINE_SHEETS_SECRET||!env.LINE_SHEETS_URL) {
    return formRejected('ฟอร์มลงยอดยังไม่เปิดใช้งาน พิมพ์ ลงบัญชี ในกลุ่มทีมได้',503);
  }
  if (request.method==='GET') {
    const staticAssets={'/form/style.css':[formCss,'text/css; charset=UTF-8'],'/form/client.js':[formClient,'text/javascript; charset=UTF-8']};
    const asset=staticAssets[url.pathname];
    if (asset) return new Response(asset[0],{headers:{...pageHeaders,'Content-Type':asset[1]}});
    if (url.pathname!=='/form') return new Response('Not found',{status:404});
    return new Response(formHtml.replace('__LIFF_ID__',id),{headers:{
      ...pageHeaders,'Content-Type':'text/html; charset=UTF-8',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' https://static.line-scdn.net; style-src 'self'; connect-src 'self' https://*.line.me https://*.line-apps.com https://*.line-scdn.net; img-src 'self' data: https://*.line-scdn.net; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
    }});
  }
  const phases={'/form/options':'formOptions','/form/quote':'formQuote','/form/submit':'formSubmit','/form/status':'formStatus'};
  const phase=phases[url.pathname];
  if (!phase||request.method!=='POST') return new Response('Not found',{status:404});
  if (request.headers.get('Origin')!==url.origin) return formRejected('กรุณาเปิดฟอร์มจาก LINE',403);
  let stage='verify';
  try {
    const userId=await verifiedStaff(env,request,staff);
    if (!userId) return formRejected('บัญชีนี้ยังไม่มีสิทธิ์ลงยอด กรุณาใช้บัญชีทีมร้าน',403);
    stage='parse';
    const bodyText=await request.text();
    if (bodyText.length>2400) return formRejected('ข้อมูลในฟอร์มยาวเกินไป',413);
    let body;
    try { body=JSON.parse(bodyText); } catch { return formRejected('ข้อมูลในฟอร์มอ่านไม่ได้'); }
    if (!body||typeof body!=='object'||Array.isArray(body)) return formRejected('ข้อมูลในฟอร์มอ่านไม่ได้');
    const command={groupId:env.LINE_TEAM_GROUP_ID,userId};
    if (phase==='formQuote') Object.assign(command,{gear:body.gear,tier:body.tier,days:body.days});
    stage='sheet';
    if (phase==='formOptions'||phase==='formQuote') return formJson(await callSheet(env,phase,command));
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.requestId||'')) return formRejected('รหัสฟอร์มไม่ถูกต้อง');
    command.id=await transactionId(env,userId,body.requestId);
    if (phase==='formStatus') return formJson(await callSheet(env,phase,command));
    const fields=['type','category','amount','gear','tier','days','birthYear','note','occurredAt','pickupDate','pickupTime','pickupLocation','returnDate','returnTime','returnLocation'];
    for (const field of fields) if (Object.hasOwn(body,field)) command[field]=body[field];
    try {
      const outcome=await callSheet(env,phase,command);
      if (outcome.saved&&outcome.outcome==='committed'||outcome.outcome==='rejected') return formJson(outcome);
    } catch {
      // Apps Script may finish after the response times out.
    }
    const result=await callSheet(env,'formStatus',{id:command.id,groupId:command.groupId,userId});
    return result.saved&&result.outcome==='committed'?formJson(result):formUnknown();
  } catch (error) {
    console.error('form_request_failure',phase,stage,error?.name||'Error');
    if (phase==='formSubmit') return formUnknown();
    return formJson({ok:false,message:'ยังเชื่อม LINE หรือชีตไม่ได้ กรุณาลองใหม่'},503);
  }
}

export function formAction(env) {
  const id=liffId(env);
  if (!id) return null;
  return {type:'uri',label:'เปิดฟอร์มลงยอด',uri:'https://liff.line.me/'+id};
}

