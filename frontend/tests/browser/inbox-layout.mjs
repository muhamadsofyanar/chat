// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const agent={id:1,name:'Nara',number:'628123000001',system_prompt:'Asisten toko pakaian. Ramah dan jujur.',tone:'ramah',response_length:'balanced',agentic_enabled:false,ai_enabled:true,ai_reply_delay_min:4,ai_reply_delay_max:8};
let knowledge=[{id:1,question:'Berapa harga Kaos Premium?',answer:'Rp75.000 per buah.',active:true,review_status:'published',scope:'general',source:'manual',updated_at:'2026-09-07T00:00:00Z'}, {id:2,question:'Berapa harga Kaos Premium?',answer:'Rp99.000 per buah.',active:false,review_status:'draft',scope:'general',source:'text',supersedes_id:1,source_excerpt:'Harga baru Kaos Premium Rp99.000 mulai September.',updated_at:'2026-09-07T00:00:00Z'}];
const handoff={id:1,sender:'628111111111',status:'waiting',reason:'insufficient_evidence',last_msg:'Apakah ada garansi 10 tahun?',summary:'Pelanggan menanyakan garansi 10 tahun. Kebijakan belum tersedia. CS perlu memastikan syarat garansi.',created_at:'2026-09-07T07:00:00Z'};
// Browser regression: all API requests are intercepted. No real WhatsApp data,
// messages, deletions, or AI-provider requests are used.
const scenario=process.argv[2] || 'short';
const syncMessage='Riwayat penuh belum tersedia melalui koneksi WhatsApp ini. Riwayat yang sudah tersimpan tetap ditampilkan.';
const cases={
 sync:[{message:'P'}],
 short:['Apa','?','OK','Ya'].map((reply,i)=>({reply,from_human:i!==3})),
 media:[{media_type:'image'},{media_type:'video',message:'Scene 2'},{media_type:'image',reply:'Foto pesanan',from_human:true}],
 calls:[{kind:'voice',status:'missed',incoming:true},{kind:'video',status:'connected',incoming:false,duration_seconds:125},{kind:'voice',status:'accepted_elsewhere',incoming:true}].map(call=>({media_type:'call',call,from_human:!call.incoming})),
};
assert.ok(cases[scenario], 'Choose short, media, calls, or sync');
const messages=cases[scenario].map((row,i)=>({id:i+1,sender:handoff.sender,message:'',reply:'',from_human:false,media_type:'',wa_msg_id:`fixture-${i+1}`,delivery_status:'read',media_available:true,media_downloadable:true,created_at:new Date(Date.UTC(2026,8,7,9,23+i)).toISOString(),...row}));
await page.route('**/api/**',async route=>{
 const req=route.request(), u=new URL(req.url()), p=u.pathname,method=req.method();let data={};
 if(p.includes('/media/'))return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="280" height="210"><rect width="280" height="210" fill="#c9e9d5"/><text x="40" y="100">Media uji</text></svg>'});
 if(p==='/api/agents')data={data:[agent]};
 else if(p==='/api/agents-status')data={data:{1:'connected'}};
 else if(p.includes('unread'))data={total_unread:1,total_needs_human:1,agents:[],data:[]};
 else if(p.endsWith('/statuses'))data={data:{1:{status:'connected',number:agent.number}}};
 else if(p.endsWith('/status'))data={status:'connected',number:agent.number};
 else if(p.endsWith('/knowledge')&&method==='GET')data={data:knowledge};
 else if(p.endsWith('/review')) {const body=req.postDataJSON();if(body.action==='publish'){knowledge=knowledge.map(k=>k.id===2?{...k,active:true,review_status:'published'}:{...k,active:false,review_status:'archived'});} data={data:knowledge[1]};}
 else if(p==='/api/agents/1'&&method==='PUT'){Object.assign(agent,req.postDataJSON());data={data:agent};}
 else if(p.endsWith('/handoffs'))data={data:[handoff]};
 else if(p.endsWith('/claim')){handoff.status='handling';handoff.assigned_user_id=7;data={message:'claimed'};}
 else if(p.includes('/handoffs/')&&method==='DELETE'){handoff.status='resolved';data={message:'resumed'};}
 else if(p.endsWith('/contacts'))data={data:[{sender:handoff.sender,name:'Pelanggan Uji',last_msg:handoff.last_msg,last_at:messages.at(-1).created_at,unread_count:1,needs_human:handoff.status!=='resolved'}]};
 else if(p.endsWith('/conversation'))data={data:messages,sender:handoff.sender,has_more:false,loaded_count:600,needs_human:handoff.status!=='resolved',handoff,media_token:'fixture'};
 else if(p.includes('/events'))return route.fulfill({status:200,contentType:'text/event-stream',body:''});
 else if(p.includes('history-sync'))data={data:scenario==='sync'?{state:'failed',sender:handoff.sender,mode:'deep',response_code:'ERROR_HOSTED_DEVICE_NOT_CONNECTED',progress:0,imported:0,skipped:0,error:syncMessage}:{state:'idle',progress:0,imported:0,skipped:0}};
 else if(p.includes('brief'))data={data:{intent:'Konfirmasi pesanan pelanggan',stage:'transaction',summary:'Pelanggan menunggu konfirmasi kesiapan pesanan.',open_items:[],key_facts:[],confidence:1,needs_human:true}};
 else if(p.includes('knowledge-usage')||p.includes('knowledge/usage'))data={knowledge:2,total:2,used:200,semantic_search:false};
 else if(p.includes('crawl'))data={data:[],job:null,pages:[]};
 else if(p.includes('models'))data={data:[],models:[],presets:[]};
 else if(p.includes('analytics'))data={total_incoming:600,ai_replies:300,human_replies:0,contacts:1,open_handoffs:1,daily:[]};
 else data={data:[],forms:[],events:[],revision:0};
 return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});
try {
await page.addInitScript(()=>{localStorage.setItem('token','fixture-only');localStorage.setItem('user',JSON.stringify({name:'Admin Uji',role:'admin'}));localStorage.setItem('wai_tab','inbox');localStorage.setItem('wai_agent','1');});
await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:8181/app');
await page.getByText('Pelanggan Uji',{exact:true}).first().click();
await page.getByRole('textbox',{name:'Pesan WhatsApp'}).waitFor();
await page.waitForTimeout(1600);

const nav=await page.getByRole('navigation',{name:'Menu utama'}).evaluate(n=>({gap:parseFloat(getComputedStyle(n).rowGap),height:n.querySelector('.nav-item').getBoundingClientRect().height}));
assert.ok(nav.gap<=2 && nav.height<=42, `Sidebar too spacious: ${JSON.stringify(nav)}`);
for (const width of [1440,390]) {
 await page.setViewportSize({width,height:1000});await page.waitForTimeout(300);
 if(width===390){await page.getByText('Pelanggan Uji',{exact:true}).first().click();}
 const rows=page.locator('[data-local-message-id]');
 assert.equal(await rows.count(),messages.length);
 if(scenario==='short') {
  const times=await rows.evaluateAll(rows=>rows.map(row=>{const time=[...row.querySelectorAll('span')].find(n=>/^\d{2}[.:]\d{2}$/.test(n.textContent));return time?.getBoundingClientRect().height;}));
  for(const height of times)assert.ok(height>0 && height<=16,`Timestamp wrapped: ${height}px`);
 }
 if(scenario==='media'){
  for(const row of await rows.all()){
   await row.scrollIntoViewIfNeeded();await page.waitForTimeout(200);
   const margin=await row.evaluate(row=>{const media=row.querySelector('img[alt="Media WhatsApp"],video');const bubble=row.querySelector('.message-actions').parentElement;const b=bubble.getBoundingClientRect(),m=media.getBoundingClientRect();return {left:m.left-b.left,right:b.right-m.right,top:m.top-b.top};});
   assert.ok(Object.values(margin).every(v=>v<=4 && v>=0),`Media padding: ${JSON.stringify(margin)}`);
  }
  assert.equal(await rows.getByRole('button',{name:'Analisis gambar',exact:true}).count(),0);
  const first=rows.first();await first.scrollIntoViewIfNeeded();await first.hover();
  await first.getByRole('button',{name:'Opsi pesan'}).click();
  await page.getByRole('menuitem',{name:'Analisis gambar',exact:true}).click();
  await page.getByRole('dialog',{name:'Analisis ulang gambar'}).waitFor();
  await page.getByRole('button',{name:'Batal',exact:true}).click();
 }
 if(scenario==='sync'){
  await page.getByRole('alert').filter({hasText:syncMessage}).waitFor();
  assert.equal(await page.getByText(/HP utama belum mengirim|Buka chat tersebut di HP/).count(),0);
  assert.equal(await rows.getByText('P',{exact:true}).count(),1);
 }
 if(scenario==='calls'){
  await page.getByText('Panggilan suara tak terjawab',{exact:true}).waitFor();
  assert.equal(await page.getByText('2 mnt 5 dtk',{exact:true}).count(),1);
  assert.equal(await page.getByText('Dijawab di perangkat lain',{exact:true}).count(),1);
  assert.equal(await rows.getByRole('button',{name:'Opsi pesan'}).count(),0);
  assert.equal(await rows.getByText('Asisten AI',{exact:true}).count(),0);
 }
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
}
assert.deepEqual(errors,[]);
console.log(`Inbox ${scenario}: desktop/mobile passed`);
} finally {await browser.close();}
