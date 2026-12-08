// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const sender='628111111111';
const common={sender,created_at:'2026-10-09T00:00:00Z',media_type:'image',mimetype:'image/png',media_available:true,media_downloadable:true,delivery_status:'read'};
const messages=[
 {id:1,wa_msg_id:'ai-image',message:'',reply:'Ini pratinjau dari AI.',from_human:false},
 {id:2,wa_msg_id:'manual-image',message:'',reply:'Ini gambar dari CS.',from_human:true},
 {id:3,wa_msg_id:'customer-image',message:'Foto pelanggan.',reply:'',from_human:false},
 {id:4,wa_msg_id:'legacy-image',message:'Foto lama pelanggan.',reply:'Terima kasih, fotonya diterima.',from_human:false},
].map(m=>({...common,...m}));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
await page.route('**/api/**',async route=>{
 const p=new URL(route.request().url()).pathname;
 if(!p.startsWith('/api/'))return route.continue();
 let data={data:[]};
 if(p==='/api/agents')data={data:[{id:1,name:'Nomor Uji',ai_enabled:true}]};
 else if(p==='/api/agents-status')data={data:{1:'connected'}};
 else if(p.endsWith('/status'))data={status:'connected'};
 else if(p.endsWith('/contacts'))data={data:[{sender,name:'Penguji gambar',last_msg:'Foto',last_at:common.created_at}]};
 else if(p.endsWith('/conversation'))data={data:messages,sender,media_token:'fixture',has_more:false};
 else if(p.endsWith('/conversation-work'))data={data:[],operators:[],current_user_id:1,can_manage:true};
 else if(p.endsWith('/incoming-cursor'))data={data:{cursor:0,events:[],has_more:false}};
 else if(p.endsWith('/events'))return route.fulfill({contentType:'text/event-stream',body:''});
 else if(p.includes('/media/'))return route.fulfill({contentType:'image/png',body:png});
 else if(p.includes('profile-picture'))return route.fulfill({status:404,body:''});
 return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
});
await page.addInitScript(()=>{localStorage.setItem('token','fixture');localStorage.setItem('user',JSON.stringify({id:1,name:'Admin Uji',role:'admin'}));localStorage.setItem('wai_agent','1');localStorage.setItem('wai_tab','inbox');localStorage.setItem('chatloop_inbox_sound','off');});
try{
 await page.goto(process.env.APP_URL||'http://127.0.0.1:5173/app');
 await page.getByRole('button',{name:/Penguji gambar/}).first().click();
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  if(width===390)await page.getByRole('button',{name:/Penguji gambar/}).first().click();
  for(const id of [1,2,3,4]){
   const row=page.locator(`[data-local-message-id="${id}"]`);await row.waitFor();await row.scrollIntoViewIfNeeded();
   const side=id<=2?'right':'left';
   assert.equal(await row.locator(`[data-message-side="${side}"] img`).count(),1,`image ${id} must belong to ${side}`);
   const opposite=side==='right'?'left':'right';
   assert.equal(await row.locator(`[data-message-side="${opposite}"] img`).count(),0,`image ${id} duplicated or on wrong side`);
   assert.equal(await row.locator('[data-message-side]').count(),id===4?2:1,'legacy response must stay separate; canonical media must be one bubble');
   assert((await row.locator(`[data-message-side="${side}"]`).innerText()).includes(id<=2?messages[id-1].reply:messages[id-1].message));
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 assert.deepEqual(errors,[]);console.log('PASS: AI and manual media share their outgoing caption; incoming and legacy media stay incoming; desktop and mobile.');
}catch(e){await mkdir('.tmp/inbox-ai-image',{recursive:true});await page.screenshot({path:'.tmp/inbox-ai-image/failure.png'});console.error(errors);throw e;}finally{await browser.close();}
