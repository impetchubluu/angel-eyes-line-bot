export const formHtml = "<!doctype html>\n" +
"<html lang=\"th\">\n" +
"<head>\n" +
"<meta charset=\"UTF-8\">\n" +
"<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n" +
"<meta name=\"referrer\" content=\"no-referrer\">\n" +
"<title>ลงยอด | Angel Eyes</title>\n" +
"<link rel=\"stylesheet\" href=\"/form/style.css\">\n" +
"<script defer src=\"https://static.line-scdn.net/liff/edge/2/sdk.js\"></script>\n" +
"<script defer src=\"/form/client.js\"></script>\n" +
"</head>\n" +
"<body data-liff-id=\"__LIFF_ID__\">\n" +
"<main>\n" +
"<header><p>Angel Eyes</p><h1>ลงยอด</h1></header>\n" +
"<p id=\"status\" role=\"status\" aria-live=\"polite\">กำลังตรวจสิทธิ์และโหลดข้อมูลจากชีต</p>\n" +
"<form id=\"entry\" hidden autocomplete=\"off\">\n" +
"  <fieldset id=\"details\">\n" +
"    <legend class=\"sr\">รายละเอียดรายการ</legend>\n" +
"    <label>ประเภทรายการ <select name=\"type\" required><option value=\"\">เลือกประเภท</option><option value=\"rent\">ค่าเช่า</option><option value=\"in\">รายรับ</option><option value=\"out\">รายจ่าย</option></select></label>\n" +
"    <label id=\"category\" hidden>หมวด <select name=\"category\"></select></label>\n" +
"    <div id=\"rental\" hidden>\n" +
"      <label>กล้อง <select name=\"gear\"></select></label>\n" +
"      <div class=\"grid\">\n" +
"        <label>เรท <select name=\"tier\"></select></label>\n" +
"        <label>จำนวนวัน <input name=\"days\" type=\"number\" inputmode=\"numeric\" min=\"1\" max=\"365\" step=\"1\" placeholder=\"เช่น 3\"></label>\n" +
"      </div>\n" +
"      <label>ปีเกิด (ถ้าทราบ) <input name=\"birthYear\" inputmode=\"numeric\" maxlength=\"4\" placeholder=\"พ.ศ. หรือ ค.ศ.\"></label>\n" +
"    </div>\n" +
"    <label id=\"amount\" hidden><span id=\"amount-label\">ยอดเงิน (บาท)</span><input name=\"amount\" inputmode=\"decimal\" type=\"number\" min=\"0.01\" max=\"1000000\" step=\"0.01\" placeholder=\"0.00\"></label>\n" +
"    <p id=\"quote\" role=\"status\" aria-live=\"polite\" hidden></p>\n" +
"    <label>วันและเวลาของยอด (ถ้าทราบ) <input name=\"occurredAt\" type=\"datetime-local\"></label>\n" +
"    <p class=\"hint\">เว้นว่างเพื่อใช้เวลาที่กดบันทึก · เวลาไทย</p>\n" +
"    <div id=\"appointment\" hidden>\n" +
"      <h2>นัดรับและคืน <small>กรอกเท่าที่ทราบ</small></h2>\n" +
"      <div class=\"grid\"><label>วันรับ <input name=\"pickupDate\" type=\"date\"></label><label>เวลารับ <input name=\"pickupTime\" type=\"time\"></label></div>\n" +
"      <label>สถานที่รับ <input name=\"pickupLocation\" maxlength=\"120\"></label>\n" +
"      <div class=\"grid\"><label>วันคืน <input name=\"returnDate\" type=\"date\"></label><label>เวลาคืน <input name=\"returnTime\" type=\"time\"></label></div>\n" +
"      <label>สถานที่คืน <input name=\"returnLocation\" maxlength=\"120\"></label>\n" +
"    </div>\n" +
"    <label>หมายเหตุ (ถ้ามี) <textarea name=\"note\" rows=\"2\" maxlength=\"120\"></textarea></label>\n" +
"  </fieldset>\n" +
"  <button id=\"submit\" type=\"submit\" disabled>บันทึกยอด</button>\n" +
"</form>\n" +
"</main>\n" +
"</body>\n" +
"</html>\n" +
"";
export const formCss = ":root{color-scheme:light;background:#f6f1ec;color:#2e2227;font-family:system-ui,sans-serif}\n" +
"*{box-sizing:border-box}\n" +
"[hidden]{display:none!important}\n" +
"body{margin:0}\n" +
"main{max-width:36rem;margin:auto;padding:1.25rem 1rem 2rem}\n" +
"header p{margin:0;color:#833d55;font-weight:700}\n" +
"h1{font-size:2rem;margin:.2rem 0 1rem}\n" +
"h2{font-size:1.12rem;margin:1.25rem 0 .65rem}\n" +
"small,.hint{color:#6b565e;font-size:.82rem;font-weight:400}\n" +
".hint{margin:-.55rem 0 .8rem}\n" +
"form{background:#fff;border:1px solid #e9dce0;border-radius:1.1rem;padding:1rem}\n" +
"fieldset{margin:0;padding:0;border:0;min-width:0}\n" +
"label{display:block;font-size:.92rem;font-weight:650;margin:0 0 .85rem}\n" +
"input,select,textarea,button{width:100%;min-width:0;min-height:44px;font:inherit;font-size:16px}\n" +
"input,select,textarea{background:#fff;border:1px solid #bba9b0;border-radius:.55rem;margin-top:.35rem;padding:.55rem;color:inherit}\n" +
"button{background:#742d49;color:#fff;border:0;border-radius:.65rem;font-weight:700;padding:.7rem}\n" +
"button:disabled{opacity:.55}\n" +
":focus-visible{outline:3px solid #9b4a69;outline-offset:2px}\n" +
".grid{display:grid;grid-template-columns:1fr 1fr;gap:.65rem}\n" +
"#status{white-space:pre-line}\n" +
"#quote{margin:-.4rem 0 .8rem;color:#742d49;font-size:.88rem}\n" +
".sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}\n" +
"";
export const formClient = "const form=document.querySelector('#entry');\n" +
"const details=document.querySelector('#details');\n" +
"const statusLine=document.querySelector('#status');\n" +
"const submit=document.querySelector('#submit');\n" +
"const quoteLine=document.querySelector('#quote');\n" +
"const field=name=>form.elements.namedItem(name);\n" +
"const show=(id,visible)=>{document.getElementById(id).hidden=!visible;};\n" +
"let options;\n" +
"let pending;\n" +
"let quoteVersion=0;\n" +
"let quoteTimer;\n" +
"let suggested='';\n" +
"let submitting=false;\n" +
"const pendingKey='angel-eyes-pending-entry';\n" +
"function remember(id) { try { if(id) localStorage.setItem(pendingKey,id); else localStorage.removeItem(pendingKey); } catch {} }\n" +
"function remembered() { try { return localStorage.getItem(pendingKey)||''; } catch { return ''; } }\n" +
"const baht=cents=>new Intl.NumberFormat('th-TH',{maximumFractionDigits:2}).format(cents/100)+' บาท';\n" +
"\n" +
"async function api(path,data={}) {\n" +
"  const idToken=liff.getIDToken();\n" +
"  if (!idToken) throw Error('กรุณาเปิดฟอร์มจาก LINE แล้วเข้าสู่ระบบอีกครั้ง');\n" +
"  const response=await fetch('/form/'+path,{\n" +
"    method:'POST',credentials:'omit',headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken},\n" +
"    body:JSON.stringify(data)\n" +
"  });\n" +
"  return response.json();\n" +
"}\n" +
"function errorText(error,fallback) {\n" +
"  return error?.message&&/^[\\p{Script=Thai}]/u.test(error.message)?error.message:fallback;\n" +
"}\n" +
"function populate(select,items,placeholder) {\n" +
"  select.replaceChildren(new Option(placeholder,''));\n" +
"  for(const item of items) select.add(new Option(item.label,item.value));\n" +
"}\n" +
"function syncType() {\n" +
"  const type=field('type').value;\n" +
"  const rent=type==='rent';\n" +
"  show('rental',rent); show('appointment',rent); show('quote',rent);\n" +
"  show('category',Boolean(type)&&!rent); show('amount',Boolean(type));\n" +
"  field('category').required=Boolean(type)&&!rent;\n" +
"  for (const name of ['gear','tier','days']) field(name).required=rent;\n" +
"  field('amount').required=Boolean(type);\n" +
"  document.querySelector('#amount-label').textContent=rent?'ยอดค่าเช่าเต็ม (บาท)':'ยอดเงิน (บาท)';\n" +
"  populate(field('category'),options.categories[type]||[],'เลือกหมวด');\n" +
"  field('amount').value='';\n" +
"  suggested='';\n" +
"  scheduleQuote();\n" +
"}\n" +
"function scheduleQuote() {\n" +
"  clearTimeout(quoteTimer);\n" +
"  const version=++quoteVersion;\n" +
"  if (suggested&&field('amount').value===suggested) field('amount').value='';\n" +
"  suggested='';\n" +
"  quoteLine.textContent='';\n" +
"  const {value:gear}=field('gear');\n" +
"  const {value:tier}=field('tier');\n" +
"  const days=field('days').valueAsNumber;\n" +
"  if (field('type').value!=='rent'||!gear||tier===''||!Number.isInteger(days)||days<1||days>365) return;\n" +
"  quoteLine.textContent='กำลังเช็กเรทจากชีต';\n" +
"  quoteTimer=setTimeout(async()=>{\n" +
"    try {\n" +
"      const result=await api('quote',{gear,tier:Number(tier),days});\n" +
"      if (version!==quoteVersion||pending) return;\n" +
"      if (!result.ok) {\n" +
"        quoteLine.textContent=result.message||'ยังอ่านเรทไม่ได้ กรอกยอดที่ตกลงได้ถ้าทราบ';\n" +
"        return;\n" +
"      }\n" +
"      quoteLine.textContent='เรทในชีต '+baht(result.amount);\n" +
"      if (!field('amount').value) {\n" +
"        suggested=(result.amount/100).toFixed(2);\n" +
"        field('amount').value=suggested;\n" +
"      }\n" +
"    } catch {\n" +
"      if (version===quoteVersion) quoteLine.textContent='ยังอ่านเรทไม่ได้ กรอกยอดที่ตกลงได้ถ้าทราบ';\n" +
"    }\n" +
"  },200);\n" +
"}\n" +
"function entryPayload() {\n" +
"  const all=Object.fromEntries(new FormData(form));\n" +
"  const type=all.type;\n" +
"  const data={type,amount:all.amount,occurredAt:all.occurredAt,note:all.note};\n" +
"  if (type!=='rent') return {...data,category:all.category};\n" +
"  return {...data,gear:all.gear,tier:Number(all.tier),days:Number(all.days),birthYear:all.birthYear,\n" +
"    pickupDate:all.pickupDate,pickupTime:all.pickupTime,pickupLocation:all.pickupLocation,\n" +
"    returnDate:all.returnDate,returnTime:all.returnTime,returnLocation:all.returnLocation};\n" +
"}\n" +
"function showReceipt(result) {\n" +
"  const rental=[result.model,result.color,result.tier,result.days?result.days+' วัน':''].filter(Boolean).join(' · ');\n" +
"  statusLine.textContent=['บันทึกบัญชีแล้ว',result.category+' · '+baht(result.cashAmount),rental,result.savedAt,\n" +
"    result.rentalId?'บิล '+result.rentalId:'อ้างอิง '+result.id.slice(-8)].filter(Boolean).join('\\n" +
"');\n" +
"  remember('');\n" +
"  form.hidden=true;\n" +
"}\n" +
"form.addEventListener('submit',async event=>{\n" +
"  event.preventDefault();\n" +
"  if (submitting) return;\n" +
"  if (!pending) {\n" +
"    if (!form.reportValidity()) return;\n" +
"    pending={requestId:remembered()||crypto.randomUUID(),...entryPayload()};\n" +
"    remember(pending.requestId);\n" +
"  }\n" +
"  details.disabled=true;\n" +
"  submitting=true;\n" +
"  submit.disabled=true;\n" +
"  statusLine.textContent='กำลังตรวจผลจากชีต';\n" +
"  try {\n" +
"    const statusOnly=Object.keys(pending).length===1;\n" +
"    const result=await api(statusOnly?'status':'submit',pending);\n" +
"    if (result.saved&&result.outcome==='committed') {\n" +
"      showReceipt(result);\n" +
"      return;\n" +
"    }\n" +
"    if (statusOnly&&result.outcome==='missing') {\n" +
"      pending=null;\n" +
"      details.disabled=false;\n" +
"      submit.textContent='บันทึกยอด';\n" +
"      statusLine.textContent='ยังไม่พบยอดนี้ในชีต กรอกข้อมูลรายการเดิมเพื่อส่งด้วยรหัสเดิม';\n" +
"      return;\n" +
"    }\n" +
"    if (result.outcome==='rejected') {\n" +
"      if (!statusOnly) remember('');\n" +
"      pending=null;\n" +
"      details.disabled=false;\n" +
"      submit.textContent='บันทึกยอด';\n" +
"      statusLine.textContent=result.message||'กรุณาตรวจข้อมูลก่อนบันทึก';\n" +
"      return;\n" +
"    }\n" +
"    throw Error('ยังยืนยันผลไม่ได้');\n" +
"  } catch {\n" +
"    statusLine.textContent='ยังยืนยันผลไม่ได้ กดเช็กผลรายการเดิมเพื่อป้องกันยอดซ้ำ';\n" +
"    submit.textContent='เช็กผลรายการเดิม';\n" +
"  } finally {\n" +
"    submitting=false;\n" +
"    submit.disabled=false;\n" +
"  }\n" +
"});\n" +
"field('type').addEventListener('change',syncType);\n" +
"for (const name of ['gear','tier','days']) field(name).addEventListener('input',scheduleQuote);\n" +
"field('amount').addEventListener('input',()=>{suggested='';});\n" +
"async function start() {\n" +
"  await liff.init({liffId:document.body.dataset.liffId});\n" +
"  if (!liff.isLoggedIn()) { liff.login(); return; }\n" +
"  options=await api('options');\n" +
"  if (!options.ok) throw Error(options.message||'โหลดข้อมูลจากชีตไม่ได้');\n" +
"  populate(field('gear'),options.gear,'เลือกกล้อง');\n" +
"  populate(field('tier'),options.tiers,'เลือกเรท');\n" +
"  form.hidden=false;\n" +
"  submit.disabled=false;\n" +
"  statusLine.textContent='';\n" +
"  const requestId=remembered();\n" +
"  if (requestId) {\n" +
"    pending={requestId};\n" +
"    details.disabled=true;\n" +
"    submit.textContent='เช็กผลรายการเดิม';\n" +
"    statusLine.textContent='มีรายการที่ยังรอตรวจผล';\n" +
"    form.requestSubmit();\n" +
"  }\n" +
"}\n" +
"start().catch(error=>{ statusLine.textContent=errorText(error,'เปิดฟอร์มไม่ได้ กรุณากลับไปที่ LINE แล้วลองอีกครั้ง'); });\n" +
"";

