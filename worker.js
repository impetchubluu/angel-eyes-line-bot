import { handleForm, formAction } from './form-worker.mjs';

const encoder = new TextEncoder();
const help = 'รายจ่าย: ส่งสลิป → เลือกหมวด → ตรวจยอด → บันทึกหรือยกเลิก\nสรุปบัญชี: พิมพ์ สรุปบัญชี เพื่อดูวันนี้ เดือนนี้ และยอดสะสม\nรับเงิน/รายการไม่มีสลิป: พิมพ์ ลงบัญชี\nบันทึกเช่า: 930 สีเงิน ใน ฬ 3 วัน ปีเกิด 2543\nหรือ mini12 ใน ฬ 1 วัน ปีเกิด 2551\nข้อมูลครบแล้วกดปุ่ม บันทึกยอดเต็มครั้งเดียว\nแก้วัน: พิมพ์ แก้วัน แล้วเลือกบิล\nตัวอย่างวัน/เวลา/สถานที่: 20/12/2569 10:00 22/12/2569 18:00 | สยาม\nยกเลิกยอด: ยกเลิก LN-…';
const text = value => ({type:'text',text:value});
function parseCommand(value) {
  const input=value.trim().normalize('NFKC').replace(/\u0e4d\u0e32/g,'\u0e33').replace(/^(?:บันทึกเช่า:|ลงบัญชี|เช็กเรท|เช็คเรท|เช็กราคา|เช็คราคา)\s*/u,'');
  const cancel=/^ยกเลิก\s+(LN-[0-9A-HJKMNP-TV-Z]{26})$/i.exec(input);
  if(cancel) return {mode:'V',gear:cancel[1].toUpperCase(),input};
  const quote=/^(.{1,70}?)\s+(ใน|นอก)(?:\s*ฬ|\s*จุฬา)?\s*(\d{1,3}|หนึ่ง)\s*(?:วัน)?(?:\s+(?:ปีเกิด|เกิด)\s*(\d{4}))?(?:\s+(?:(เต็ม|รับเต็ม|มัดจำ(?:\s*40%)?|ค้าง|ยังไม่รับ)|(?:รับบางส่วน|รับ)\s*(\d+(?:\.\d{1,2})?)(?:\s*บาท)?))?$/u.exec(input);
  if(!quote||Number(quote[3])<1||Number(quote[3])>36) return null;
  const payment=quote[5]||(quote[6]?'รับบางส่วน':null);
  const accountingInput=input.replace(/\s+(?:เต็ม|รับเต็ม|มัดจำ(?:\s*40%)?|ค้าง|ยังไม่รับ|(?:รับบางส่วน|รับ)\s*\d+(?:\.\d{1,2})?\s*(?:บาท)?)$/u,'').trim().replace(/^mini\s*12(?=\s+(?:ใน|นอก))/i,'Fujifilm Instax Mini 12');
  return {mode:'Q',gear:quote[1].trim(),tier:quote[2]==='ใน'?0:1,days:quote[3]==='หนึ่ง'?1:Number(quote[3]),birthYear:quote[4]?Number(quote[4]):null,payment,paymentAmount:quote[6]?Number(quote[6]):null,input:accountingInput};
}
const bytesToBase64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const base64ToBytes = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const toUrl = value => value.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const fromUrl = value => value.replace(/-/g,'+').replace(/_/g,'/');
const key = secret => crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign','verify']);
async function sign(secret, value) {
  return toUrl(bytesToBase64(await crypto.subtle.sign('HMAC',await key(secret),encoder.encode(value))));
}
async function isSigned(secret, signature, bytes) {
  try { return Boolean(signature) && await crypto.subtle.verify('HMAC',await key(secret),base64ToBytes(signature),bytes); }
  catch { return false; }
}
const money = cents => (cents/100).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' บาท';
const slipExpenseCategories=['ค่าซ่อม','ค่าขนส่ง','ซื้อฟิล์ม','ค่าโฆษณา','ค่าใช้จ่ายอื่น','ซื้อกล้อง/อุปกรณ์'];
function arrayBufferToBase64(buffer) {
  const bytes=new Uint8Array(buffer); let binary='';
  for (let offset=0;offset<bytes.length;offset+=0x8000) binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
  return btoa(binary);
}
function normalizeThaiDigits(value) {
  const thai='๐๑๒๓๔๕๖๗๘๙';
  return String(value||'').normalize('NFKC').replace(/\u0e4d\u0e32/g,'\u0e33').replace(/[๐-๙]/g,d=>String(thai.indexOf(d)));
}
function amountValuesFromLine(value) {
  const line=normalizeThaiDigits(value); const values=[];
  const pattern=/(?:฿\s*|THB\s*)?(\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.(\d{1,2}))?\s*(?:บาท|THB)?/gi;
  for (const match of line.matchAll(pattern)) {
    const amount=Number(match[1].replace(/,/g,'')+(match[2]!==undefined?'.'+match[2]:''));
    if (!Number.isFinite(amount)||amount<=0||amount>1000000) continue;
    const cents=Math.round(amount*100);
    if (Number.isSafeInteger(cents)&&cents>0&&cents<=100000000) values.push(cents);
  }
  return values;
}
function diagnoseSlipAmount(ocrText) {
  const sourceText=String(ocrText||'');
  let lines=normalizeThaiDigits(sourceText).replace(/\r/g,'').split('\n').map(line=>line.replace(/\s+/g,' ').replace(/(\d)\s*([.,])\s*(?=\d)/g,'$1$2').trim()).filter(Boolean);
  const labels=/(จำนวนเงิน(?:ที่โอน|ที่ชำระ)?|จำนวน|ยอด(?:เงิน|โอน|ชำระ|รวม)?|ยอดที่โอน|transfer\s+amount|\bamount\b|\btotal\b)\s*[:：]?\s*/i;
  const nonAmount=/(?:ค่าธรรมเนียม|ค่าบริการ|ยอด(?:เงิน)?(?:คงเหลือ|ในบัญชี)|คงเหลือ|ยอดเงินก่อนโอน|ยอดเงินหลังโอน|available\s+balance|(?:account|remaining|current)\s+balance|\bbalance\b|\bfees?\b)/i;
  const metadata=/(?:วันที่|เวลา|เลขที่|หมายเลข|อ้างอิง|รหัส|biller|reference|account|fee)/i;
  const dateTime=/\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}\.\d{1,2}\.\d{2,4}|\d{1,2}:\d{2}/;
  const amountToken=/(?:฿\s*|THB\s*)(?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,2})?|(?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,2})?\s*(?:บาท|THB|฿)/gi;
  lines=lines.flatMap(line=>{
    const label=labels.exec(line), other=nonAmount.exec(line);
    if(label&&other&&other.index>label.index+label[0].length&&/\d/.test(line.slice(label.index+label[0].length,other.index))) return [line.slice(0,other.index).trim(),line.slice(other.index).trim()];
    return [line];
  });
  function labeledValues(line) {
    const all=amountValuesFromLine(line);
    const distinct=[...new Set(all)];
    if(distinct.length<=1) return distinct;
    const marked=new Set();
    for(const match of line.matchAll(amountToken)) for(const cents of amountValuesFromLine(match[0])) marked.add(cents);
    // Prefer an actual currency-marked amount to unrelated bare digits. Never choose between two marked amounts.
    if(marked.size) return [...marked];
    const moneyDecimals=new Set();
    for(const match of line.matchAll(/(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d{1,9})\.\d{2}(?![\d.])/g)) {
      for(const cents of amountValuesFromLine(match[0])) moneyDecimals.add(cents);
    }
    // Without a currency marker only prefer a single explicit two-decimal amount if it is the first number after the label.
    if(moneyDecimals.size===1&&moneyDecimals.has(all[0])&&/^\s*(?:[:：]\s*)?(?:\d{1,3}(?:,\d{3})+|\d{1,9})\.\d{2}(?![\d.])/.test(line)) return [...moneyDecimals];
    return distinct;
  }
  const excluded=new Set();
  for(let i=0;i<lines.length;i++) {
    if(!nonAmount.test(lines[i])) continue;
    excluded.add(i);
    // A fee/balance label on its own must not turn its following value into the transfer amount.
    if(!/\d/.test(lines[i])&&i+1<lines.length&&!labels.test(lines[i+1])&&!metadata.test(lines[i+1])&&/^(?:฿\s*|THB\s*)?\d[\d,.]*(?:\s*(?:บาท|THB|฿))?$/i.test(lines[i+1])) excluded.add(i+1);
  }
  const values=new Set(); let labelsFound=0; let source='none';
  for(let i=0;i<lines.length;i++) {
    if(excluded.has(i)) continue;
    const match=labels.exec(lines[i]); if(!match) continue; labelsFound++;
    let tail=lines[i].slice(match.index+match[0].length).trim();
    // Do not treat reference numbers or timestamps as additional amount candidates.
    const meta=tail.search(metadata); if(meta>=0) tail=tail.slice(0,meta);
    let found=dateTime.test(tail)?[]:labeledValues(tail);
    for(let j=i+1;!found.length&&j<Math.min(lines.length,i+3);j++) {
      if(labels.test(lines[j])||nonAmount.test(lines[j])) break;
      if(excluded.has(j)||metadata.test(lines[j])||dateTime.test(lines[j])) continue;
      found=labeledValues(lines[j]);
    }
    if(found.length) { source='label'; for(const cents of found) values.add(cents); }
  }
  if(values.size===0) {
    for(let i=0;i<lines.length;i++) {
      const line=lines[i];
      if(excluded.has(i)||metadata.test(line)||dateTime.test(line)) continue;
      for(const candidate of line.matchAll(amountToken)) for(const cents of amountValuesFromLine(candidate[0])) values.add(cents);
    }
    if(values.size) source='currency';
  }
  if(values.size===0&&(labelsFound>0||/(?:จ่ายบิลสำเร็จ|โอนเงินสำเร็จ|ชำระเงินสำเร็จ|SCB|K\+|K\s?PLUS|ไทยพาณิชย์|กสิกร)/i.test(sourceText))) {
    for(let i=0;i<lines.length;i++) {
      const line=lines[i];
      if(excluded.has(i)||metadata.test(line)||dateTime.test(line)) continue;
      const decimals=line.match(/(?:฿\s*|THB\s*)?(?:\d{1,3}(?:,\d{3})+|\d{1,7})\.\d{1,2}\s*(?:บาท|THB)?/gi)||[];
      for(const decimal of decimals) for(const cents of amountValuesFromLine(decimal)) values.add(cents);
    }
    if(values.size) source=labelsFound?'label-decimal':'decimal';
  }
  return {amountCents:values.size===1?[...values][0]:null,textLength:sourceText.length,labelsFound,candidateCount:values.size,source,candidates:[...values]};
}
function parseSlipAmount(ocrText) { return diagnoseSlipAmount(ocrText).amountCents; }
function slipLayoutRows(visionPage) {
  const words=[];
  function add(value,box,scaleX=1,scaleY=1) {
    if(!value||words.length>=1000) return;
    const v=box?.vertices||box?.normalizedVertices; if(!Array.isArray(v)||v.length<4) return;
    const normalized=!box.vertices;
    const xs=v.map(p=>Number(p.x||0)*(normalized?scaleX:1)),ys=v.map(p=>Number(p.y||0)*(normalized?scaleY:1));
    const left=Math.min(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
    if(!Number.isFinite(left+top+bottom)||bottom<=top) return;
    words.push({value,left,top,bottom,cy:(top+bottom)/2,height:bottom-top});
  }
  const pages=visionPage?.fullTextAnnotation?.pages||[];
  if(pages.length>1) return [];
  for(const page of pages) for(const block of page.blocks||[]) for(const para of block.paragraphs||[]) for(const word of para.words||[]) {
    add((word.symbols||[]).map(s=>s.text||'').join(''),word.boundingBox,page.width||1,page.height||1);
  }
  if(!words.length) for(const item of (visionPage?.textAnnotations||[]).slice(1)) add(item.description,item.boundingPoly);
  if(words.length<2||words.length>=1000) return [];
  const heights=words.map(w=>w.height).sort((a,b)=>a-b),median=heights[Math.floor(heights.length/2)];
  const rows=[];
  for(const word of words.sort((a,b)=>a.cy-b.cy||a.left-b.left)) {
    let row=null,best=Infinity;
    for(const candidate of rows) {
      const distance=Math.abs(candidate.cy-word.cy);
      const overlap=Math.min(candidate.bottom,word.bottom)-Math.max(candidate.top,word.top);
      if((distance<=median*.45||overlap>=Math.min(candidate.bottom-candidate.top,word.height)*.55)&&distance<best) {row=candidate;best=distance;}
    }
    if(!row) {rows.push({parts:[word],cy:word.cy,top:word.top,bottom:word.bottom});continue;}
    row.cy=(row.cy*row.parts.length+word.cy)/(row.parts.length+1);row.parts.push(word);
    row.top=Math.min(row.top,word.top);row.bottom=Math.max(row.bottom,word.bottom);
  }
  return rows.sort((a,b)=>a.cy-b.cy).map(row=>({cy:row.cy,height:row.bottom-row.top,text:row.parts.sort((a,b)=>a.left-b.left).map(w=>w.value).join(' ').replace(/จำนวน\s+เงิน/g,'จำนวนเงิน').replace(/ค่า\s*ธรรม\s*เนียม/g,'ค่าธรรมเนียม').replace(/ยอด\s+เงิน/g,'ยอดเงิน').replace(/คง\s+เหลือ/g,'คงเหลือ')}));
}
function diagnoseSlipVision(visionPage,ocrText) {
  const raw=diagnoseSlipAmount(ocrText);
  const rows=slipLayoutRows(visionPage);
  const normalizeRow=value=>normalizeThaiDigits(value).replace(/([\u0e00-\u0e7f])\s+(?=[\u0e00-\u0e7f])/g,'$1').replace(/\u0e4d\u0e32/g,'\u0e33').replace(/(\d)\s*([.,])\s*(?=\d)/g,'$1$2').trim();
  const amountLabel=/(?:จำนวนเงิน(?:ที่โอน|ที่ชำระ)?|ยอด(?:เงิน|โอน|ชำระ|รวม)|ยอดที่โอน|transfer\s+amount|\bamount\b|^\s*จำนวน|^\s*ยอด|^\s*total)\s*[:：]?\s*/i;
  const exclude=/คงเหลือ|ในบัญชี|ก่อนโอน|หลังโอน|balance|ค่าธรรมเนียม|ค่าบริการ|fee/i;
  const metadata=/วันที่|เวลา|เลขที่|หมายเลข|อ้างอิง|รหัส|biller|reference|account/i;
  const dateTime=/\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}:\d{2}|\d{1,2}\.\d{1,2}\.\d{2,4}/;
  const valueOnly=/^\s*(?:฿\s*|THB\s*)?\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:บาท|THB|฿)?\s*$/i;
  const decimalValues=value=>{
    const values=new Set();
    for(const match of value.matchAll(/(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d{1,9})\.\d{2}(?![\d.])/g)) for(const cents of amountValuesFromLine(match[0])) values.add(cents);
    return values;
  };
  const layoutCandidates=new Set(), anchoredDecimals=new Set();let layoutConflict=false,layoutLabelRows=0;
  for(let i=0;i<rows.length;i++) {
    const row=rows[i],line=normalizeRow(row.text),match=amountLabel.exec(line);
    if(!match||exclude.test(line)) continue;
    layoutLabelRows++;
    let input=line.slice(match.index);
    let rest=line.slice(match.index+match[0].length).trim();
    const sameRowRest=rest;
    if(!rest&&i+1<rows.length) {
      const next=rows[i+1],nextText=normalizeRow(next.text);
      if(next.cy-row.cy<=4*Math.max(row.height,next.height)&&valueOnly.test(nextText)) {input+='\n'+nextText;rest=nextText;}
    }
    const result=diagnoseSlipAmount(input);
    const exactRowDecimals=decimalValues(sameRowRest);
    if(result.source==='label'&&result.amountCents) {layoutCandidates.add(result.amountCents);if(exactRowDecimals.size===1&&exactRowDecimals.has(result.amountCents)) anchoredDecimals.add(result.amountCents);continue;}
    // On a visually anchored amount row, one two-decimal value can be separated from incidental bare digits.
    if(result.source==='label'&&result.candidateCount>1) {
      const decimals=decimalValues(rest);
      if(decimals.size===1) {const chosen=[...decimals][0];layoutCandidates.add(chosen);if(exactRowDecimals.size===1&&exactRowDecimals.has(chosen)) anchoredDecimals.add(chosen);}
      else layoutConflict=true;
    }
  }
  const details={layoutRows:rows.length,layoutLabelRows,layoutCandidates:layoutCandidates.size};
  if(layoutConflict||layoutCandidates.size>1) return {...raw,...details,amountCents:null,source:'layout-conflict'};
  if(layoutCandidates.size===1) {
    const amount=[...layoutCandidates][0];
    if(raw.amountCents&&raw.source==='label'&&raw.amountCents!==amount) {
      // A bank bill may emit the label and amount far apart in linear OCR order.
      // Only reconcile if the clearly anchored same-row decimal is the sole positive
      // two-decimal monetary token in the full OCR, and no explicit currency value conflicts.
      const bank=/(?:\bSCB\b|ไทยพาณิชย์|กสิกร|K\s*\+|K\s*PLUS)/i.test(ocrText);
      const foreign=/\b(?:USD|SGD|EUR|GBP|JPY|CNY)\b|[$€£¥]/i.test(ocrText);
      const allText=normalizeThaiDigits(ocrText).replace(/(\d)\s*([.,])\s*(?=\d)/g,'$1$2');
      const textDecimals=decimalValues(allText), marked=new Set();
      const markedPattern=/(?:฿\s*|THB\s*)(?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,2})?|(?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,2})?\s*(?:บาท|THB|฿)/gi;
      for(const token of allText.matchAll(markedPattern)) for(const cents of amountValuesFromLine(token[0])) marked.add(cents);
      const agrees=bank&&!foreign&&layoutLabelRows===1&&raw.labelsFound===1&&anchoredDecimals.has(amount)&&textDecimals.size===1&&textDecimals.has(amount)&&[...marked].every(v=>v===amount);
      if(agrees) return {...raw,...details,amountCents:amount,source:'layout-decimal-consensus',textDecimalCount:1};
      return {...raw,...details,amountCents:null,source:'layout-conflict',textDecimalCount:textDecimals.size};
    }
    return {...raw,...details,amountCents:amount,source:'layout-label'};
  }
  // SCB and K PLUS THB slips can have a single decimal amount without a currency on the same OCR line.
  // Use this narrow fallback only with one recognized amount label and ambiguous bare digits, never for conflicting labeled amounts.
  if(!raw.amountCents&&raw.labelsFound===1&&raw.source==='label'&&raw.candidateCount>1&&/(?:\bSCB\b|ไทยพาณิชย์|กสิกร|K\s*\+|K\s*PLUS)/i.test(ocrText)&&!/\b(?:USD|SGD|EUR|GBP|JPY|CNY)\b|[$€£¥]/i.test(ocrText)) {
    const decimals=new Set();
    for(const sourceLine of String(ocrText||'').split('\n')) {
      const line=normalizeRow(sourceLine);
      if(exclude.test(line)||dateTime.test(line)||metadata.test(line)&&!amountLabel.test(line)) continue;
      for(const cents of decimalValues(line)) decimals.add(cents);
    }
    if(decimals.size===1&&raw.candidates.includes([...decimals][0])) return {...raw,...details,amountCents:[...decimals][0],source:'bank-single-decimal',bankDecimalCandidates:1};
    return {...raw,...details,bankDecimalCandidates:decimals.size};
  }
  return {...raw,...details};
}
function parseSlipNote(ocrText) {
  const lines=String(ocrText||'').replace(/\r/g,'').split('\n').map(line=>line.trim()).filter(Boolean);
  const label=/(หมายเหตุ(?:การโอน)?|บันทึกช่วยจำ|ข้อความถึงผู้รับ|memo|note)\s*[:：]?\s*/i;
  for (let i=0;i<lines.length;i++) {
    const match=label.exec(lines[i]); if(!match) continue;
    let note=lines[i].slice(match.index+match[0].length).trim();
    if (!note&&lines[i+1]) note=lines[i+1].trim();
    if (/^(?:-|ไม่มี|ไม่ระบุ|none)$/i.test(note)) return '';
    return note.replace(/[\r\n\t]+/g,' ').slice(0,120);
  }
  return '';
}
async function slipAction(env,event,id,category,expires,intent,purpose,buttonLabel=category) {
  const payload=toUrl(bytesToBase64(encoder.encode(JSON.stringify([id,category,expires]))));
  const binding=[event.source.groupId,event.source.userId,payload].join('|');
  const sig=await sign(env.LINE_SHEETS_SECRET,purpose+'|'+binding);
  const data=intent+'.'+payload+'.'+sig;
  if (data.length>300) throw Error('slip action exceeds LINE limit');
  return {type:'postback',label:String(buttonLabel||category||'ยืนยัน').slice(0,20),data,displayText:String(buttonLabel||category||'ยืนยัน')};
}
async function slipCategoryPrompt(env,event,id,cents,expires) {
  const actions=await Promise.all([
    ...slipExpenseCategories.map(category=>slipAction(env,event,id,category,expires,'e','slip-choice')),
    slipAction(env,event,id,'',expires,'u','slip-edit-start','แก้ยอด')
  ]);
  return {type:'text',text:'อ่านยอดได้ '+money(cents)+'\nเลือกหมวดรายจ่าย หรือกดแก้ยอด:',quickReply:{items:actions.map(action=>({type:'action',action}))}};
}

async function expenseSlipPrompt(env,event) {
  if (!env.VISION_API_KEY) return reply(env,event.replyToken,[text('OCR ยังไม่ได้ตั้งค่า กรุณาพิมพ์ ลงบัญชี เพื่อกรอกเอง')]);
  const reserve=await callSheet(env,'ocrReserve',{eventId:event.webhookEventId});
  if (!reserve.ok) return reply(env,event.replyToken,[text(reserve.message||'ตรวจโควตา OCR ไม่ได้')]);
  if (reserve.duplicate) return;
  if (!reserve.allowed) return reply(env,event.replyToken,[text('เดือนนี้ใช้ OCR ครบ 1,000 รูปแล้ว เพื่อไม่ให้เกินโควตาฟรี กรุณาพิมพ์ ลงบัญชี แล้วเลือก จ่ายเงิน เพื่อบันทึกเอง')]);
  const content=await fetch('https://api-data.line.me/v2/bot/message/'+encodeURIComponent(event.message.id)+'/content',{headers:{Authorization:'Bearer '+env.LINE_ACCESS_TOKEN},signal:AbortSignal.timeout(15000)});
  if (!content.ok) return reply(env,event.replyToken,[text('เปิดรูปสลิปไม่ได้ กรุณาส่งรูปอีกครั้ง หรือพิมพ์ ลงบัญชี')]);
  const image=await content.arrayBuffer();
  if (!image.byteLength||image.byteLength>6500000) return reply(env,event.replyToken,[text('รูปใหญ่หรืออ่านไม่ได้ กรุณาส่งรูปสลิปที่ชัดและไม่เกิน 6 MB')]);
  const vision=await fetch('https://vision.googleapis.com/v1/images:annotate',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':env.VISION_API_KEY},body:JSON.stringify({requests:[{image:{content:arrayBufferToBase64(image)},features:[{type:'DOCUMENT_TEXT_DETECTION',maxResults:1}]}]}),signal:AbortSignal.timeout(20000)});
  if (!vision.ok) return reply(env,event.replyToken,[text('อ่านสลิปไม่สำเร็จ กรุณาส่งรูปใหม่ หรือพิมพ์ ลงบัญชี')]);
  const visionResult=await vision.json();
  const visionPage=visionResult?.responses?.[0];
  if (visionPage?.error) {
    console.log('slip_ocr_provider_error',JSON.stringify({code:Number(visionPage.error.code)||0}));
    return reply(env,event.replyToken,[text('ระบบ OCR อ่านรูปไม่ได้ชั่วคราว กรุณาลองอีกครั้ง หรือพิมพ์ ลงบัญชี เพื่อกรอกเอง')]);
  }
  const ocrText=String(visionPage?.fullTextAnnotation?.text||visionPage?.textAnnotations?.[0]?.description||'');
  if (!ocrText.trim()) {
    console.log('slip_ocr_no_text');
    return reply(env,event.replyToken,[text('OCR ไม่พบข้อความในรูป กรุณาส่งสลิปต้นฉบับที่เห็นยอด หรือพิมพ์ ลงบัญชี เพื่อกรอกเอง')]);
  }
  const slipOcr=diagnoseSlipVision(visionPage,ocrText);
  const {amountCents:_,candidates:__,...safeDiagnostic}=slipOcr;
  console.log('slip_ocr_diagnostic',JSON.stringify({...safeDiagnostic,hasAmount:!!slipOcr.amountCents}));
  const cents=slipOcr.amountCents;
  if (!cents) return reply(env,event.replyToken,[text('ยังอ่านยอดจากสลิปได้ไม่ชัด กรุณาส่งรูปใหม่ให้เห็นยอดเต็ม หรือพิมพ์ ลงบัญชี แล้วเลือก จ่ายเงิน')]);
  const id=/^[0-9A-HJKMNP-TV-Z]{26}$/.test(String(event.webhookEventId||''))?event.webhookEventId:makeFlowId();
  const note=parseSlipNote(ocrText);
  const prepared=await callSheet(env,'slipPrepare',{id,groupId:event.source.groupId,userId:event.source.userId,cents,note});
  if (!prepared.ok) return reply(env,event.replyToken,[text(prepared.message||'เตรียมรายการสลิปไม่ได้ กรุณาลองใหม่')]);
  return reply(env,event.replyToken,[await slipCategoryPrompt(env,event,id,cents,prepared.expires)]);
}

const configuredStaff = env => new Set((env.LINE_STAFF_IDS||'').split(',').map(value=>value.trim()).filter(Boolean));
const flowIdFor = event => /^[0-9A-HJKMNP-TV-Z]{26}$/.test(String(event.webhookEventId||'')) ? event.webhookEventId : makeFlowId();
const makeFlowId = () => { const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ'; const bytes=crypto.getRandomValues(new Uint8Array(26)); return Array.from(bytes,n=>alphabet[n&31]).join(''); };
async function flowPostbackAction(env,event,button) {
  const payload=toUrl(bytesToBase64(encoder.encode(JSON.stringify([String(button.text),Date.now()+10*60*1000,button.id||null]))));
  const binding=[event.source.groupId,event.source.userId,payload].join('|');
  const sig=await sign(env.LINE_SHEETS_SECRET,'flow|'+binding);
  const data='f.'+payload+'.'+sig;
  if(data.length>300) throw Error('flow postback exceeds LINE limit');
  return {type:'postback',label:String(button.label).slice(0,20),data};
}
async function flowMessage(env,event,result) {
  if (result.saved) {
    const lines=['บันทึกบัญชีแล้ว',result.category+' · '+money(result.cashAmount)];
    if (result.model) {
      lines.push([result.model,result.color,result.tier,result.days+' วัน'].filter(Boolean).join(' · '));
    }
    if (result.savedAt) lines.push(result.savedAt);
    if (result.rentalId) lines.push('บิล '+result.rentalId);
    else if (result.id) lines.push('อ้างอิง '+result.id.slice(-8));
    return {type:'text',text:lines.join('\n')};
  }
  const buttons=result.confirm?[{label:'บันทึกยอด',text:'บันทึกยอด',id:result.id},{label:'ยกเลิก',text:'ยกเลิก'}]:(result.buttons||[]);
  const messageText=result.confirm?result.summary:(result.prompt||'');
  if(buttons.length&&buttons.length<=4) {
    const actions=await Promise.all(buttons.map(button=>flowPostbackAction(env,event,button)));
    return {type:'template',altText:String(messageText).slice(0,400),template:{type:'buttons',text:String(messageText).slice(0,160),actions}};
  }
  const fallback=buttons.length>4?messageText+'\nพิมพ์ตัวเลือกที่ต้องการ:\n'+buttons.map(button=>'• '+button.label).join('\n'):messageText;
  const message={type:'text',text:fallback};
  if (buttons.length) message.quickReply={items:buttons.slice(0,13).map(b=>({type:'action',action:{type:'message',label:String(b.label).slice(0,20),text:String(b.text)}}))};
  return message;
}
async function callSheet(env, phase, command) {
  const body = JSON.stringify({phase,issued:Date.now(),command}).replace(/[^\x20-\x7e]/g,c=>String.fromCharCode(92)+'u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const sig = await sign(env.LINE_SHEETS_SECRET,body);
  const res = await fetch(env.LINE_SHEETS_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body,sig}),signal:AbortSignal.timeout(18000)});
  if(!res.ok) throw Error('Sheets service error');
  return res.json();
}
const uncertainCommitMessage='ยังยืนยันผลไม่ได้ กดปุ่มเดิมเพื่อเช็กอีกครั้ง อย่าเปิดรายการใหม่สำหรับยอดนี้';
async function confirmLedger(env, command) {
  try {
    const result=await callSheet(env,'flowConfirm',command);
    if (result.saved&&result.outcome==='committed') return result;
    if (result.outcome==='rejected') return result;
  } catch {
    // A timeout can occur after the sheet has committed the row.
  }
  try {
    const observed=await callSheet(env,'flowStatus',command);
    if (observed.saved&&observed.outcome==='committed') return observed;
  } catch {
    // Keep the same transaction ID when staff retries.
  }
  return {outcome:'unknown',message:uncertainCommitMessage};
}
async function reply(env, replyToken, messages) {
  const res = await fetch('https://api.line.me/v2/bot/message/reply',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.LINE_ACCESS_TOKEN},body:JSON.stringify({replyToken,messages}),signal:AbortSignal.timeout(8000)});
  if(!res.ok) throw Error('LINE reply error '+res.status);
}
async function createPrompt(env,event,command,preview) {
  const compact = JSON.stringify([command.mode,command.mode==='V'?command.gear:preview.gear,command.tier,command.days,command.id,Date.now()+10*60*1000,preview.amount]);
  const payload = toUrl(bytesToBase64(encoder.encode(compact)));
  const binding = [event.source.groupId,event.source.userId,payload].join('|');
  const sig = await sign(env.LINE_SHEETS_SECRET,'confirm|'+binding);
  const data = 'a.'+payload+'.'+sig;
  if(data.length>300) throw Error('postback exceeds LINE limit');
  const details = [command.mode==='V'?'ยกเลิกยอด':'ราคาเช่าเต็ม',preview.gear,preview.color,preview.tier,preview.days+' วัน',money(preview.amount)].filter(Boolean).join(' · ');
  const message = {type:'template',altText:'ตรวจยอดก่อนยืนยัน · '+details,template:{type:'buttons',text:details,actions:[{type:'postback',label:'ยืนยัน',data} ]}};
  await reply(env,event.replyToken,[message]);
}
async function datePickAction(env,event,item) {
  const payload=toUrl(bytesToBase64(encoder.encode(JSON.stringify([item.bookingId,Date.now()+10*60*1000]))));
  const binding=[event.source.groupId,event.source.userId,payload].join('|');
  const sig=await sign(env.LINE_SHEETS_SECRET,'date-pick|'+binding);
  const data='s.'+payload+'.'+sig;
  if(data.length>300) throw Error('date pick postback exceeds LINE limit');
  const label=(String(item.gear||'กล้อง').slice(0,9)+' '+String(item.days||0)+'ว #'+String(item.bookingId).slice(-4)).slice(0,20);
  return {type:'postback',label,data};
}
async function dateMoreAction(env,event,offset) {
  const payload=toUrl(bytesToBase64(encoder.encode(JSON.stringify([offset,Date.now()+10*60*1000]))));
  const binding=[event.source.groupId,event.source.userId,payload].join('|');
  const sig=await sign(env.LINE_SHEETS_SECRET,'date-more|'+binding);
  return {type:'postback',label:'ดูรายการถัดไป',data:'m.'+payload+'.'+sig};
}
async function dateListPrompt(env,event,page) {
  if(!page.items||!page.items.length) return reply(env,event.replyToken,[text(page.offset?'ไม่มีรายการถัดไป':'ไม่มีบิลที่ยังใช้งาน')]);
  const lines=page.items.map(item=>('#'+String(item.bookingId).slice(-4)+' '+String(item.gear||'').slice(0,12)+' · '+item.days+'วัน · '+money(item.amount)+' · '+(item.pickupLocation||item.returnLocation||'ไม่ระบุที่')).slice(0,48));
  const actions=await Promise.all(page.items.map(item=>datePickAction(env,event,item)));
  if(page.nextOffset!==null&&page.nextOffset!==undefined) actions.push(await dateMoreAction(env,event,page.nextOffset));
  return reply(env,event.replyToken,[{type:'template',altText:'เลือกบิลที่ต้องการแก้วัน',template:{type:'buttons',text:(lines.join('\n')+'\nกดปุ่มของบิลที่ต้องการ').slice(0,160),actions}}]);
}
async function dateConfirmPrompt(env,event,command,preview) {
  const compact=JSON.stringify([command.bookingId,command.pickupDate,command.pickupTime,command.returnDate,command.returnTime,command.pickupLocation||'',command.returnLocation||'',Date.now()+10*60*1000]);
  const payload=toUrl(bytesToBase64(encoder.encode(compact)));
  const binding=[event.source.groupId,event.source.userId,payload].join('|');
  const sig=await sign(env.LINE_SHEETS_SECRET,'date-confirm|'+binding);
  const data='d.'+payload+'.'+sig;
  if(data.length>300) throw Error('date confirm postback exceeds LINE limit');
  const details=['แก้วัน #'+String(command.bookingId).slice(-4),preview.gear,'รับ '+preview.pickup+' @ '+(preview.pickupLocation||'ไม่ระบุที่'),'คืน '+preview.return+' @ '+(preview.returnLocation||'ไม่ระบุที่')].join(' · ');
  return reply(env,event.replyToken,[{type:'template',altText:'ยืนยันวันรับ/คืน · '+details,template:{type:'buttons',text:details.slice(0,160),actions:[{type:'postback',label:'ยืนยันวัน',data}]}}]);
}

async function onPostback(env,event) {
  const [intent,payload,sig,extra] = String(event.postback?.data||'').split('.');
  if (!payload||!sig||extra||payload.length>244) return;
  const binding=[event.source.groupId,event.source.userId,payload].join('|');
  if(intent==='f') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('flow|'+binding))) return reply(env,event.replyToken,[text('ปุ่มนี้ไม่ถูกต้อง กรุณาเริ่มแบบฟอร์มใหม่')]);
    const [choice,expires,id]=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload))));
    const who={groupId:event.source.groupId,userId:event.source.userId};
    if (choice==='บันทึกยอด'&&/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id||'')) {
      const command={...who,id};
      let result;
      if (Date.now()<=expires) result=await confirmLedger(env,command);
      else {
        try { result=await callSheet(env,'flowStatus',command); } catch {}
      }
      const message=result?.outcome==='committed'&&result.saved
        ? await flowMessage(env,event,result)
        : text(result?.message||uncertainCommitMessage);
      return reply(env,event.replyToken,[message]);
    }
    if(Date.now()>expires) return reply(env,event.replyToken,[text('ปุ่มหมดอายุ พิมพ์ ลงบัญชี เพื่อเริ่มใหม่')]);
    if(choice==='บันทึกยอด') return reply(env,event.replyToken,[text('ปุ่มรุ่นเดิม พิมพ์ ดูยอดก่อนบันทึก เพื่อเปิดปุ่มใหม่')]);
    const flow=await callSheet(env,'flowStep',{groupId:event.source.groupId,userId:event.source.userId,text:choice,eventId:event.webhookEventId});
    if(!flow.ok) return reply(env,event.replyToken,[text(flow.message||'ระบบชีตยังไม่พร้อม')]);
    if(flow.saved||flow.active) return reply(env,event.replyToken,[await flowMessage(env,event,flow)]);
    return reply(env,event.replyToken,[text('ไม่พบแบบฟอร์มที่กำลังกรอก พิมพ์ ลงบัญชี เพื่อเริ่มใหม่')]);
  }
  if(intent==='m') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('date-more|'+binding))) return reply(env,event.replyToken,[text('ปุ่มหมดอายุ พิมพ์ แก้วัน เพื่อเริ่มใหม่')]);
    const [offset,expires]=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload))));
    if(Date.now()>expires) return reply(env,event.replyToken,[text('ปุ่มหมดอายุ พิมพ์ แก้วัน เพื่อเริ่มใหม่')]);
    const page=await callSheet(env,'bookingDateList',{offset});
    if(!page.ok) return reply(env,event.replyToken,[text(page.message||'ดูรายการจองไม่ได้')]);
    return dateListPrompt(env,event,page);
  }
  if(intent==='s') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('date-pick|'+binding))) return reply(env,event.replyToken,[text('ให้คนที่พิมพ์ แก้วัน เป็นคนเลือกบิล')]);
    const [bookingId,expires]=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload))));
    if(Date.now()>expires) return reply(env,event.replyToken,[text('ปุ่มหมดอายุ พิมพ์ แก้วัน เพื่อเริ่มใหม่')]);
    const selected=await callSheet(env,'bookingDateSelect',{bookingId,groupId:event.source.groupId,userId:event.source.userId});
    if(!selected.ok) return reply(env,event.replyToken,[text(selected.message||'เลือกรายการนี้ไม่ได้')]);
    return reply(env,event.replyToken,[text('เลือก '+selected.gear+' · '+selected.days+' วัน · '+money(selected.amount)+'\nส่งวัน/เวลา พร้อมสถานที่รับ หรือใส่สถานที่รับและคืนแยกด้วย |\n20/12/2569 10:00 22/12/2569 18:00 | สยาม')]);
  }
  if(intent==='d') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('date-confirm|'+binding))) return reply(env,event.replyToken,[text('ปุ่มนี้ไม่ถูกต้อง กรุณาแก้วันใหม่')]);
    const [bookingId,pickupDate,pickupTime,returnDate,returnTime,pickupLocation,returnLocation,expires]=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload))));
    if(Date.now()>expires) return reply(env,event.replyToken,[text('ปุ่มหมดอายุ กรุณาเลือกบิลและวันใหม่')]);
    const result=await callSheet(env,'bookingDateConfirm',{bookingId,pickupDate,pickupTime,returnDate,returnTime,pickupLocation,returnLocation,groupId:event.source.groupId,userId:event.source.userId});
    if(!result.ok) return reply(env,event.replyToken,[text(result.message||'แก้วันนัดไม่ได้')]);
    return reply(env,event.replyToken,[text((result.message||'บันทึกวันนัดแล้ว')+'\n'+result.gear+'\nรับ '+result.pickup+' @ '+(result.pickupLocation||'ไม่ระบุที่')+'\nคืน '+result.return+' @ '+(result.returnLocation||'ไม่ระบุที่'))]);
  }
  if(intent==='u') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('slip-edit-start|'+binding))) return reply(env,event.replyToken,[text('ปุ่มแก้ยอดไม่ถูกต้อง ส่งสลิปใหม่')]);
    let values; try { values=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload)))); } catch { return reply(env,event.replyToken,[text('รายการสลิปหมดอายุ ส่งสลิปใหม่')]); }
    const [id,,expires]=values;
    if(Date.now()>expires) return reply(env,event.replyToken,[text('รายการหมดเวลา ส่งสลิปใหม่')]);
    const result=await callSheet(env,'slipEditStart',{id,groupId:event.source.groupId,userId:event.source.userId});
    if(!result.ok) return reply(env,event.replyToken,[text(result.message||'เริ่มแก้ยอดไม่ได้ ส่งสลิปใหม่')]);
    return reply(env,event.replyToken,[text('พิมพ์ยอดที่ถูกต้องเป็นบาท เช่น 30 หรือ 30.50\nพิมพ์ ยกเลิกแก้ยอด หากไม่ต้องการแก้')]);
  }
  if(intent==='e') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('slip-choice|'+binding))) return reply(env,event.replyToken,[text('ปุ่มเลือกหมวดไม่ถูกต้อง ส่งสลิปใหม่')]);
    let values; try { values=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload)))); } catch { return reply(env,event.replyToken,[text('ปุ่มหมดอายุ ส่งสลิปใหม่')]); }
    const [id,category,expires]=values;
    if(Date.now()>expires) return reply(env,event.replyToken,[text('รายการหมดเวลา ส่งสลิปใหม่')]);
    const preview=await callSheet(env,'slipPreview',{id,category,groupId:event.source.groupId,userId:event.source.userId});
    if(!preview.ok) return reply(env,event.replyToken,[text(preview.message||'เปิดรายการสลิปไม่ได้ ส่งสลิปใหม่')]);
    const confirmAction=await slipAction(env,event,id,category,expires,'x','slip-confirm','บันทึก');
    const cancelAction=await slipAction(env,event,id,category,expires,'z','slip-cancel','ยกเลิก');
    const summary=['ตรวจรายการรายจ่าย',category+' · '+money(preview.cents)+' · โอน',preview.note?'หมายเหตุ '+String(preview.note).slice(0,64):null].filter(Boolean).join('\n');
    return reply(env,event.replyToken,[{type:'template',altText:summary.slice(0,400),template:{type:'buttons',text:summary.slice(0,160),actions:[confirmAction,cancelAction]}}]);
  }
  if(intent==='x') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('slip-confirm|'+binding))) return reply(env,event.replyToken,[text('ให้คนที่ส่งสลิปเป็นคนกดยืนยัน')]);
    let values; try { values=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload)))); } catch { return reply(env,event.replyToken,[text('ปุ่มหมดอายุ ส่งสลิปใหม่')]); }
    const [id,category,expires]=values;
    if(Date.now()>expires) return reply(env,event.replyToken,[text('รายการหมดเวลา ส่งสลิปใหม่')]);
    const result=await callSheet(env,'slipConfirm',{id,category,groupId:event.source.groupId,userId:event.source.userId});
    if(!result.ok) return reply(env,event.replyToken,[text(result.message||'ลงรายจ่ายไม่ได้')]);
    if(result.duplicate) return reply(env,event.replyToken,[text('รายการนี้ลงบัญชีแล้ว ไม่มีการบันทึกซ้ำ')]);
    return reply(env,event.replyToken,[text('บันทึกรายจ่ายแล้ว\n'+result.category+' · '+money(result.cashAmount)+' · โอน'+(result.note?'\nหมายเหตุ '+result.note:'')+'\nอ้างอิง '+result.id)]);
  }
  if(intent==='z') {
    if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('slip-cancel|'+binding))) return reply(env,event.replyToken,[text('ให้คนที่ส่งสลิปเป็นคนยกเลิก')]);
    let values; try { values=JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload)))); } catch { return reply(env,event.replyToken,[text('ปุ่มหมดอายุ ส่งสลิปใหม่')]); }
    const [id,category,expires]=values;
    if(Date.now()>expires) return reply(env,event.replyToken,[text('รายการหมดเวลา ไม่มีการลงบัญชี')]);
    const result=await callSheet(env,'slipCancel',{id,category,groupId:event.source.groupId,userId:event.source.userId});
    if(!result.ok) return reply(env,event.replyToken,[text(result.message||'ยกเลิกรายการสลิปไม่ได้')]);
    return reply(env,event.replyToken,[text(result.duplicate?'รายการสลิปนี้หมดหรือยกเลิกไปแล้ว ไม่มีการลงบัญชี':'ยกเลิกรายการสลิปแล้ว ไม่มีการลงบัญชี')]);
  }
  if(intent!=='a') return;
  if(!await isSigned(env.LINE_SHEETS_SECRET,fromUrl(sig),encoder.encode('confirm|'+binding))) return reply(env,event.replyToken,[text('ให้คนที่พิมพ์คำสั่งเป็นคนกดยืนยัน')]);
  const [mode,gear,tier,days,id,expires,expected] = JSON.parse(new TextDecoder().decode(base64ToBytes(fromUrl(payload))));
  if(Date.now()>expires) return reply(env,event.replyToken,[text('รายการหมดเวลาแล้ว กรุณาพิมพ์คำสั่งใหม่')]);
  const result = await callSheet(env,'confirm',{mode,gear,tier,days,id,expected});
  if(!result.ok) return reply(env,event.replyToken,[text(result.message||'ระบบชีตยังไม่พร้อม')]);
  const status = result.voided ? (result.duplicate?'ยกเลิกไว้แล้ว':'ยกเลิกแล้ว') : (result.duplicate?'เคยลงยอดนี้แล้ว':'บันทึกยอดและบิลจองแล้ว');
  return reply(env,event.replyToken,[text(status+' · '+money(result.amount)+'\nรหัสรายการ '+result.id+(result.voided?'':'\nพิมพ์ แก้วัน เพื่อใส่วันนัด'))]);
}
function accountingSummaryMessage(result) {
  const render=(value)=>'รับ '+money(value.incomeCents)+' · จ่าย '+money(value.expenseCents)+' · สุทธิ '+money(value.netCents);
  const top=Array.isArray(result.month?.topExpenses)?result.month.topExpenses:[];
  const expenseLines=top.length?top.map(item=>'• '+item.category+' · '+money(item.cents)).join('\n'):'• ยังไม่มีรายจ่ายที่บันทึกครบ';
  return text('สรุปบัญชี\nวันนี้ '+(result.today?.date||'')+'\n'+render(result.today||{})+'\n\nเดือนนี้ '+(result.month?.label||'')+'\n'+render(result.month||{})+(result.total?'\n\nยอดสะสมทั้งหมด\n'+render(result.total):'')+'\n\nหมวดรายจ่ายสูงสุดเดือนนี้\n'+expenseLines);
}

async function sendDailyDigest(env) {
  if(!env.LINE_TEAM_GROUP_ID||!env.LINE_ACCESS_TOKEN) throw Error('reminder target not configured');
  const due=await callSheet(env,'dailyReminderDue',{});
  if(!due.ok) throw Error(due.message||'could not read today schedule');
  if(!Array.isArray(due.events)||!due.events.length) return;
  const lines=due.events.map(item=>'• '+item.kind+' '+item.time+' · '+item.gear+' · '+(item.location||'ไม่ระบุสถานที่')+' · #'+String(item.bookingId).slice(-4));
  const message='คิววันนี้ '+due.date+'\n'+lines.join('\n');
  const response=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',headers:{'Authorization':'Bearer '+env.LINE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:env.LINE_TEAM_GROUP_ID,messages:[{type:'text',text:message.slice(0,4500)}]})});
  if(!response.ok) throw Error('LINE push failed '+response.status);
  const marked=await callSheet(env,'dailyReminderMarkSent',{keys:due.events.map(item=>item.key)});
  if(!marked.ok) throw Error(marked.message||'could not mark reminders sent');
}
async function onEvent(env,event) {
  const {source,replyToken} = event;
  if(event.mode==='standby'||!source||!replyToken) return;
  const staff=configuredStaff(env);
  const isText=event.type==='message'&&event.message?.type==='text';
  const input=isText?event.message.text.trim():'';
  if(!env.LINE_TEAM_GROUP_ID&&source.type==='group'&&isText&&input==='รหัสกลุ่ม'&&staff.has(source.userId)) return reply(env,replyToken,[text('รหัสกลุ่มสำหรับตั้งค่า Worker\n'+source.groupId)]);
  if(source.type!=='group'||source.groupId!==env.LINE_TEAM_GROUP_ID) return;
  if(isText&&input==='ขอสิทธิ์บอต') return reply(env,replyToken,[text('LINE user ID ของบัญชีนี้:\n'+source.userId+'\nส่ง ID นี้ให้เจ้าของร้านเพื่อเปิดสิทธิ์')]);
  if(!staff.has(source.userId)) return;
  if(event.type==='message'&&event.message?.type==='image') {
    try { return await expenseSlipPrompt(env,event); }
    catch { return reply(env,replyToken,[text('อ่านสลิปไม่สำเร็จ กรุณาส่งรูปใหม่ หรือพิมพ์ ลงบัญชี')]); }
  }
  if(event.type==='postback') {
    try { return await onPostback(env,event); }
    catch { return reply(env,replyToken,[text('ยังยืนยันผลไม่ได้ กดปุ่มเดิมอีกครั้งเพื่อเช็กผล')]); }
  }
  if(!isText) return;
  if(input==='ยกเลิกแก้ยอด') {
    try { const result=await callSheet(env,'slipEditCancel',{groupId:source.groupId,userId:source.userId}); return reply(env,replyToken,[text(result.ok?'ยกเลิกการแก้ยอดแล้ว':'ไม่พบรายการที่กำลังแก้ยอด')]); }
    catch { return reply(env,replyToken,[text('ยกเลิกการแก้ยอดไม่ได้ กรุณาลองใหม่')]); }
  }
  if(/^(?:\d{1,7})(?:\.\d{1,2})?\s*(?:บาท)?$/u.test(input)) {
    const numeric=Number(input.replace(/\s*บาท$/u,''));
    const cents=Math.round(numeric*100);
    try {
      const result=await callSheet(env,'slipAmountUpdate',{groupId:source.groupId,userId:source.userId,cents});
      if(result.updated) return reply(env,replyToken,[await slipCategoryPrompt(env,event,result.id,result.cents,result.expires)]);
      if(result.expired) return reply(env,replyToken,[text('รายการสลิปหมดเวลา ส่งสลิปใหม่เพื่อแก้ยอด')]);
    } catch { return reply(env,replyToken,[text('แก้ยอดไม่ได้ กรุณาส่งสลิปใหม่')]); }
  }
  if(['สรุปบัญชี','สรุปยอด','สรุปวันนี้','สรุปเดือนนี้'].includes(input)) {
    try { const result=await callSheet(env,'dailyReminderSummary',{}); if(!result.ok) return reply(env,replyToken,[text(result.message||'อ่านสรุปบัญชีไม่ได้')]); return reply(env,replyToken,[accountingSummaryMessage(result)]); }
    catch { return reply(env,replyToken,[text('อ่านสรุปบัญชีไม่ได้ กรุณาลองใหม่')]); }
  }
  if(['วิธีเช็กเรท','วิธีจดยอด','เช็กเรท'].includes(input)) return reply(env,replyToken,[text(help)]);
  if(input==='แก้วัน') {
    try { const page=await callSheet(env,'bookingDateList',{offset:0}); if(!page.ok) return reply(env,replyToken,[text(page.message||'ดูรายการจองไม่ได้')]); return dateListPrompt(env,event,page); }
    catch { return reply(env,replyToken,[text('ดูรายการจองไม่ได้ กรุณาลองอีกครั้ง')]); }
  }
  if(input.startsWith('แก้วัน')) return reply(env,replyToken,[text('พิมพ์ แก้วัน แล้วเลือกบิลจากปุ่ม')]);
  const datePair=/^(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})(?:\s*\|\s*([^|]{1,120})(?:\s*\|\s*([^|]{1,120}))?)?$/.exec(input);
  if(datePair) {
    const command={groupId:source.groupId,userId:source.userId,pickupDate:datePair[1],pickupTime:datePair[2],returnDate:datePair[3],returnTime:datePair[4],pickupLocation:datePair[5]?.trim(),returnLocation:datePair[6]?.trim()||datePair[5]?.trim()};
    try { const preview=await callSheet(env,'bookingDateSelectedPreview',command); if(!preview.ok) return reply(env,replyToken,[text(preview.message||'แก้วันไม่ได้ กรุณาพิมพ์ แก้วัน แล้วเลือกบิลก่อน')]); command.bookingId=preview.bookingId; return await dateConfirmPrompt(env,event,command,preview); }
    catch { return reply(env,replyToken,[text('ทำตัวอย่างวันนัดไม่ได้ กรุณาลองใหม่')]); }
  }
  if (input==='ลงยอด') {
    const action=formAction(env);
    if (!action) return reply(env,replyToken,[text('ฟอร์มลงยอดยังไม่เปิดใช้งาน พิมพ์ ลงบัญชี ได้ตามเดิม')]);
    return reply(env,replyToken,[{type:'template',altText:'เปิดฟอร์มลงยอด Angel Eyes',
      template:{type:'buttons',text:'ลงค่าเช่า รายรับ หรือรายจ่ายในฟอร์มเดียว',actions:[action]}}]);
  }
  if(input==='ลงบัญชี') {
    try { const flow=await callSheet(env,'flowStart',{id:flowIdFor(event),groupId:source.groupId,userId:source.userId}); if(!flow.ok) return reply(env,replyToken,[text(flow.message||'เริ่มแบบฟอร์มไม่ได้')]); return reply(env,replyToken,[await flowMessage(env,event,flow)]); }
    catch { return reply(env,replyToken,[text('เริ่มแบบฟอร์มไม่ได้ กรุณาลองใหม่')]); }
  }
  const mini12Only = /^mini\s*12$/i.test(input);
  // A complete rental shortcut must not be consumed by an unfinished form.
  if(!input.toUpperCase().startsWith('ยกเลิก LN-') && !mini12Only && parseCommand(input)?.mode !== 'Q') {
    try { const flow=await callSheet(env,'flowStep',{groupId:source.groupId,userId:source.userId,text:input,eventId:event.webhookEventId}); if(!flow.ok) return reply(env,replyToken,[text(input==='บันทึกยอด'&&flow.outcome!=='rejected'?uncertainCommitMessage:(flow.message||'ระบบชีตยังไม่พร้อม'))]); if(input==='บันทึกยอด'&&flow.outcome==='unknown') return reply(env,replyToken,[text(uncertainCommitMessage)]); if(flow.saved||flow.active) return reply(env,replyToken,[await flowMessage(env,event,flow)]); if(['รับเงิน','จ่ายเงิน'].includes(input)) return reply(env,replyToken,[text('ไม่พบแบบฟอร์มที่กำลังกรอก พิมพ์ ลงบัญชี เพื่อเริ่มใหม่')]); }
    catch { return reply(env,replyToken,[text(input==='บันทึกยอด'?uncertainCommitMessage:'แบบฟอร์มยังเชื่อมชีตไม่ได้ กรุณาลองส่งอีกครั้ง')]); }
  }
if(!mini12Only && !/^(?:บันทึกเช่า:|ลงบัญชี|เช็กเรท|เช็คเรท|เช็กราคา|เช็คราคา|ยกเลิก)|\s+(?:เรท\s*)?(?:ใน|นอก)(?:\s*ฬ|\s*จุฬา)?\s*(?:\d{1,3}|หนึ่ง)\s*(?:วัน)?(?:\s+(?:ปีเกิด|เกิด)\s*\d{4})?(?:\s+(?:เต็ม|รับเต็ม|มัดจำ(?:\s*40%)?|ค้าง|ยังไม่รับ|(?:รับบางส่วน|รับ)\s*\d+(?:\.\d{1,2})?(?:\s*บาท)?))?$/u.test(input)) return;
  const parsed=mini12Only ? {mode:'Q',input:'Fujifilm Instax Mini 12',payment:null,paymentAmount:null} : parseCommand(input);
  if(!parsed) return reply(env,replyToken,[text(help)]);
  if(parsed.mode==='Q') {
  try {
    let flow=await callSheet(env,'flowStart',{id:flowIdFor(event),groupId:source.groupId,userId:source.userId});
    if(!flow.ok) return reply(env,replyToken,[text(flow.message||'เริ่มแบบฟอร์มไม่ได้')]);
    const steps=['รับเงิน','ค่าเช่า','เช่าใหม่',parsed.input];
    // Record the full rental amount after confirmation; legacy payment suffixes are ignored.
    for(let i=0;i<steps.length;i++) {
      flow=await callSheet(env,'flowStep',{groupId:source.groupId,userId:source.userId,text:steps[i],eventId:String(event.webhookEventId)+':rental:'+i});
      if(!flow.ok) return reply(env,replyToken,[text(flow.message||'ระบบบัญชีบันทึกรายการไม่ได้')]);
    }
    return reply(env,replyToken,[await flowMessage(env,event,flow)]);
  } catch(e) { return reply(env,replyToken,[text('ลงรายการเช่าไม่ได้ กรุณาพิมพ์ “ลงบัญชี” เพื่อเริ่มใหม่')]); }
}
const command={...parsed,id:event.webhookEventId};
  try {
    const preview=await callSheet(env,'preview',command);
    if(!preview.ok) return await reply(env,replyToken,[text(preview.message||'ระบบชีตยังไม่พร้อม')]);
    return await createPrompt(env,event,command,preview);
  } catch { return reply(env,replyToken,[text('เปิดตัวอย่างยอดไม่ได้ กรุณาลองใหม่')]); }
}
async function formTransactionId(env,userId,requestId) {
  const signature=await sign(env.LINE_SHEETS_SECRET,'ledger-form|'+userId+'|'+requestId);
  return Array.from(base64ToBytes(fromUrl(signature)),byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,26).toUpperCase();
}

export default {
  async fetch(request,env,ctx) {
    const path=new URL(request.url).pathname;
    if (path==='/form'||path.startsWith('/form/')) return handleForm(request,env,{staff:configuredStaff(env),callSheet,transactionId:formTransactionId});
    if(request.method!=='POST'||new URL(request.url).pathname!=='/line') return new Response('Not found',{status:404});
    if(!env.LINE_CHANNEL_SECRET||!env.LINE_SHEETS_SECRET||!env.LINE_ACCESS_TOKEN) return new Response('Not configured',{status:503});
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength>512*1024) return new Response('Request too large',{status:413});
    if(!await isSigned(env.LINE_CHANNEL_SECRET,request.headers.get('x-line-signature'),bytes)) return new Response('Unauthorized',{status:401});
    let payload;
    try {payload=JSON.parse(new TextDecoder().decode(bytes));} catch {return new Response('Invalid request',{status:400});}
    if(!Array.isArray(payload?.events)) return new Response('Invalid request',{status:400});
    ctx.waitUntil(Promise.allSettled(payload.events.map(event=>onEvent(env,event))));
    return new Response('OK');
  },
  async scheduled(controller,env,ctx) {
    ctx.waitUntil(sendDailyDigest(env).catch(error=>console.error('daily digest failed',error?.message||'unknown')));
  }
};

