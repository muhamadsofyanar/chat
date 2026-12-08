// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROME_PATH, args:['--no-sandbox'] });
// Every API request is intercepted; no real WhatsApp or AI-provider requests.
try {
for (const width of [1440,390]) {
const page=await browser.newPage({viewport:{width,height:900}});
const errors=[]; page.on('pageerror', e=>errors.push(e.message));
const agent={id:1,name:'Asisten Uji',number:'628123000001',ai_enabled:true,agentic_enabled:true};
const handoff={sender:'628111111111',status:'resolved',last_msg:'Halo uji'};
const messages=[{id:1,sender:handoff.sender,message:'Halo uji',reply:'',created_at:'2026-09-09T00:28:00Z',from_human:false,wa_msg_id:'fixture',delivery_status:'sent'}];
let internal=true;
await page.route('**/api/**',async route=>{
 const p=new URL(route.request().url()).pathname; let data={};
 if(p.includes('/media/'))return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="280" height="210"><rect width="280" height="210" fill="#c9e9d5"/><text x="40" y="100">Media uji</text></svg>'});
 if(p==='/api/agents')data={data:[agent]};
 else if(p==='/api/agents-status')data={data:{1:'connected'}};
 else if(p.includes('unread'))data={total_unread:1,total_needs_human:1,agents:[],data:[]};
 else if(p.endsWith('/statuses'))data={data:{1:{status:'connected',number:agent.number}}};
 else if(p.endsWith('/status'))data={status:'connected',number:agent.number};
 else if(p.endsWith('/handoffs'))data={data:[handoff]};
 else if(p.endsWith('/contacts'))data={data:[{sender:handoff.sender,name:'Pelanggan Uji',last_msg:handoff.last_msg,last_at:messages.at(-1).created_at,unread_count:1,needs_human:false}]};
 else if(p.endsWith('/conversation'))data={internal_notification_recipient:internal,data:messages,sender:handoff.sender,has_more:false,loaded_count:600,needs_human:false,handoff,media_token:'fixture'};
 else if(p.includes('/events'))return route.fulfill({status:200,contentType:'text/event-stream',body:''});
 else if(p.includes('history-sync'))data={data:{state:'idle',progress:0,imported:0,skipped:0}};
 else if(p.includes('brief'))data={data:{intent:'Percakapan internal',summary:'',open_items:[],key_facts:[],confidence:1}};
 else data={data:[],forms:[],events:[],revision:0};
 return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});


await page.addInitScript(()=>{localStorage.setItem('token','fixture-only');localStorage.setItem('user',JSON.stringify({name:'Admin Uji',role:'admin'}));localStorage.setItem('wai_tab','inbox');localStorage.setItem('wai_agent','1');localStorage.setItem('chatloop_inbox_sound','off');});
await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:8181/app');
await page.getByText('Pelanggan Uji',{exact:true}).first().click();
await page.getByRole('textbox',{name:'Pesan WhatsApp'}).waitFor();
const notice=page.getByRole('alert').filter({hasText:'Nomor penerima notifikasi CS'});
await notice.waitFor({timeout:6000});
assert.match(await notice.innerText(), /AI tidak membalas otomatis/);
assert.equal(await page.getByText('AI aktif',{exact:true}).count(),0);
await page.getByRole('button',{name:'Info kontak',exact:true}).click();
await page.getByText('Nonaktif untuk nomor notifikasi CS',{exact:true}).waitFor();
// Reload after notifications are disabled: no stale internal label, normal AI status.
internal=false;
await page.reload();
await page.getByText('Pelanggan Uji',{exact:true}).first().click();
await page.getByRole('textbox',{name:'Pesan WhatsApp'}).waitFor();
assert.equal(await page.getByRole('alert').filter({hasText:'Nomor penerima notifikasi CS'}).count(),0);
if(width>600)await page.getByText('AI aktif',{exact:true}).waitFor();
internal=true;await page.reload();
await page.getByText('Pelanggan Uji',{exact:true}).first().click();
await page.getByRole('alert').filter({hasText:'Nomor penerima notifikasi CS'}).waitFor();
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
await mkdir('/private/tmp/chatloop-internal-number-ui',{recursive:true});
await page.screenshot({path:`/private/tmp/chatloop-internal-number-ui/inbox-${width}.png`});
assert.deepEqual(errors,[]);console.log(`Internal notification status ${width}: PASS`);
await page.close();
}
} finally {await browser.close();}
