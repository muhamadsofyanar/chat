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
handoff.sender='120363000000001@g.us';
const messages=[
 {message:'Budi: Halo grup',participant_name:'Budi',participant_jid:'628111111111@s.whatsapp.net'},
 {message:'📄 video.mp4',media_type:'document',file_name:'video.mp4',media_available:true,media_downloadable:true,participant_name:'Siti',participant_jid:'628222222222@s.whatsapp.net'},
 {message:'Siti menyematkan pesan',media_type:'system',participant_name:'Siti',reply_to:'fixture-0'},
 {message:'Anda menyematkan pesan',media_type:'system',participant_name:'Anda',from_human:true,reply_to:'fixture-0'},
 {message:'Jam: 10.00',participant_jid:'123456@lid'},
 {message:'',reply:'Saya balas dari HP',from_human:true},
].map((m,i)=>({id:i+1,sender:handoff.sender,reply:'',from_human:false,media_type:'',created_at:`2026-09-09T00:28:0${i}Z`,wa_msg_id:`fixture-${i}`,delivery_status:'sent',...m}));
await page.route('**/api/**',async route=>{
 const p=new URL(route.request().url()).pathname; let data={};
 if(p.includes('/media/'))return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="280" height="210"><rect width="280" height="210" fill="#c9e9d5"/><text x="40" y="100">Media uji</text></svg>'});
 if(p==='/api/agents')data={data:[agent]};
 else if(p==='/api/agents-status')data={data:{1:'connected'}};
 else if(p.includes('unread'))data={total_unread:1,total_needs_human:1,agents:[],data:[]};
 else if(p.endsWith('/statuses'))data={data:{1:{status:'connected',number:agent.number}}};
 else if(p.endsWith('/status'))data={status:'connected',number:agent.number};
 else if(p.endsWith('/handoffs'))data={data:[handoff]};
 else if(p.endsWith('/contacts'))data={data:[{sender:handoff.sender,name:'Grup Uji',last_msg:handoff.last_msg,last_at:messages.at(-1).created_at,unread_count:1,needs_human:false}]};
 else if(p.endsWith('/conversation'))data={data:messages,sender:handoff.sender,has_more:false,loaded_count:messages.length,needs_human:false,handoff,media_token:'fixture'};
 else if(p.includes('/events'))return route.fulfill({status:200,contentType:'text/event-stream',body:''});
 else if(p.includes('history-sync'))data={data:{state:'idle',progress:0,imported:0,skipped:0}};
 else if(p.includes('brief'))data={data:{intent:'Percakapan internal',summary:'',open_items:[],key_facts:[],confidence:1}};
 else data={data:[],forms:[],events:[],revision:0};
 return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});


await page.addInitScript(()=>{localStorage.setItem('token','fixture-only');localStorage.setItem('user',JSON.stringify({name:'Admin Uji',role:'admin'}));localStorage.setItem('wai_tab','inbox');localStorage.setItem('wai_agent','1');localStorage.setItem('chatloop_inbox_sound','off');});
await page.goto(process.env.INBOX_URL || 'http://127.0.0.1:8181/app');
await page.getByText('Grup Uji',{exact:true}).first().click();
await page.getByRole('textbox',{name:'Pesan WhatsApp'}).waitFor();

const row = id => page.locator(`[data-local-message-id="${id}"]`);
await row(1).locator('[data-message-author]').waitFor({timeout:6000});
assert.equal(await row(1).locator('[data-message-author]').innerText(),'Budi');
assert.equal(await row(1).getByText('Budi: Halo grup',{exact:true}).count(),0);
await row(1).getByText('Halo grup',{exact:true}).waitFor();
assert.equal(await row(2).locator('[data-message-author]').innerText(),'Siti');
for(const id of [3,4]) {
 const activity=row(id).locator('[data-group-activity]');await activity.waitFor();
 assert.equal(await row(id).getByRole('button',{name:/aksi pesan/i}).count(),0);
 const bounds=await activity.boundingBox(), area=await row(id).boundingBox();
 assert(Math.abs(bounds.x+bounds.width/2-(area.x+area.width/2))<3,'activity is not centered');
}
await row(3).getByText('Siti menyematkan pesan',{exact:true}).waitFor();
await row(4).getByText('Anda menyematkan pesan',{exact:true}).waitFor();
assert.equal(await row(5).locator('[data-message-author]').innerText(),'Anggota grup');
await row(5).getByText('Jam: 10.00',{exact:true}).waitFor();
assert.equal(await row(6).locator('[data-message-author]').innerText(),'Anda');
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
await mkdir('/private/tmp/chatloop-group-ui',{recursive:true});
await page.screenshot({path:`/private/tmp/chatloop-group-ui/inbox-${width}.png`});
assert.deepEqual(errors,[]);console.log(`Group sender and pin activity ${width}: PASS`);
await page.close();
}
} finally {await browser.close();}
