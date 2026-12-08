// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try {
 for(const width of [1440,768,390]) {
  const page=await browser.newPage({viewport:{width,height:1100}}),errors=[],writes=[];
  let phase='crawled',polls=0;
  const fact={id:101,agent_id:1,question:'Kapan toko buka?',answer:'Senin sampai Jumat, pukul 08.00–17.00.',source:'web',source_url:'https://ngertikode.id',source_excerpt:'Toko buka Senin sampai Jumat pukul 08.00–17.00.',review_status:'draft',active:false,scope:'general',updated_at:'2026-09-07T12:00:00Z'};
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(url => url.pathname.startsWith('/api/'),async route=>{
   const req=route.request(),p=new URL(req.url()).pathname;
   let data={data:[]};
   if(req.method()!=='GET'&&!p.endsWith('/inbox/client-debug'))writes.push(p);
   if(p==='/api/agents')data={data:[{id:1,name:'CS Utama',ai_enabled:true,agentic_enabled:true,system_prompt:'Asisten toko.',tone:'ramah',response_length:'balanced'}]};
   else if(p.endsWith('/knowledge'))data={data:phase==='done'?[fact]:[]};
   else if(p.endsWith('/knowledge-usage'))data={used_chars:0,max_chars:0,max_pages:0,available_knowledge:fact.active?1:0,embedded_knowledge:0,embedding_configured:false,search_status:'unconfigured',indexing:false};
   else if(p.endsWith('/train')){assert.deepEqual(req.postDataJSON().page_ids,[3]);phase='training';data={started:true};}
   else if(p.endsWith('/review')){fact.review_status='published';fact.active=true;data={data:fact};}
   else if(p.endsWith('/crawl')){
    if(phase==='training' && ++polls>=3)phase='done';
    data={job:{id:3,agent_id:1,root_url:'https://ngertikode.id',domain:'ngertikode.id',status:phase==='training'?'training':'done',pages_found:2,draft_count:phase==='done'?1:0},pages:[{id:3,url:'https://ngertikode.id',title:'Jam operasional',status:phase==='done'?'trained':phase==='training'?'queued':'crawled',char_count:500,recommended:true},{id:4,url:'https://ngertikode.id/login',title:'Login',status:'crawled',char_count:100,recommended:false}]};
   }
   else if(p.includes('/events'))return route.fulfill({status:200,contentType:'text/event-stream',body:''});
   else if(p.endsWith('/status'))data={status:'connected'};
   else if(p.includes('unread'))data={total_unread:0,total_needs_human:0,data:[]};
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.addInitScript(()=>{localStorage.setItem('token','fixture');localStorage.setItem('user',JSON.stringify({name:'Admin',role:'admin'}));localStorage.setItem('wai_tab','knowledge');localStorage.setItem('wai_agent','1');});
  await page.goto(process.env.APP_URL||'http://127.0.0.1:8181/app');
  await page.getByText(/Pencarian memakai kata kunci dan konteks produk/).waitFor();
  await page.getByRole('button',{name:'Tambah bahan',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Ambil dari website',exact:true}).click();
  await dialog.getByRole('button',{name:'Susun draf dari 1 halaman',exact:true}).click({timeout:5000});
  assert.ok(await dialog.getByRole('button',{name:'Ambil halaman',exact:true}).isDisabled(),'Cannot replace a running preparation with another crawl');
  const review=dialog.getByRole('button',{name:'Tinjau 1 draf',exact:true});
  await review.waitFor({timeout:15000});
  assert.ok(await review.evaluate(n=>n.getBoundingClientRect().height>=44));
  assert.equal(await dialog.evaluate(n=>n.scrollWidth>n.clientWidth+1),false,`Dialog overflow ${width}`);
  if(process.env.SCREENSHOT_DIR)await page.screenshot({path:`${process.env.SCREENSHOT_DIR}/knowledge-import-${width}.png`});
  await review.click();await dialog.waitFor({state:'hidden'});
  await page.getByText(fact.question,{exact:true}).waitFor();
  assert.equal(await page.getByRole('tab',{name:'Perlu ditinjau (1)',exact:true}).getAttribute('aria-selected'),'true');
  await page.getByRole('button',{name:'Tinjau',exact:true}).click();
  await page.getByRole('dialog').getByText(fact.source_excerpt,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Terbitkan',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('tab',{name:'Aktif (1)',exact:true}).click();
  await page.getByText(fact.question,{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Page overflow ${width}`);
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,['/api/agents/1/crawl/3/train','/api/agents/1/knowledge/101/review']);
  if(process.env.SCREENSHOT_DIR)await page.screenshot({path:`${process.env.SCREENSHOT_DIR}/knowledge-center-${width}.png`});
  console.log(JSON.stringify({width,passed:true,flow:'select -> prepare -> review source -> publish',writes}));
  await page.close();
 }
}finally{await browser.close();}
