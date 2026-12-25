/* Run from the game directory: node tests/browser-smoke.cjs */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const server = spawn('python3', ['-m', 'http.server', '8768', '--bind', '127.0.0.1'], {stdio:'ignore'});
const url = 'http://127.0.0.1:8768/';
(async()=>{
 let browser;
 try {
  for(let i=0;i<30;i++){try{if((await fetch(url)).ok)break}catch{} await new Promise(r=>setTimeout(r,200))}
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.sdkEvents=[];window.CrazyGames={SDK:{init:async()=>{},game:{gameplayStart:()=>window.sdkEvents.push('start'),gameplayStop:()=>window.sdkEvents.push('stop')},data:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)}}}});
  await page.goto(url);
  await page.waitForSelector('.blueprint');
  await page.waitForFunction(()=>window.sdkEvents.includes('start'));
  assert.equal(await page.locator('#missionTitle').textContent(),'First extraction');
  // Starter deposit is immediately east of the command hub.
  await page.locator('#world').focus(); await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
  await page.locator('#claim').click();
  assert.equal(await page.locator('#missionTitle').textContent(),'Power the frontier');
  await page.locator('#pause').click();assert.ok(await page.locator('#modal').isVisible());
  assert.equal(await page.evaluate(()=>window.sdkEvents.at(-1)),'stop');
  await page.locator('#resume').click();
  await page.waitForFunction(()=>window.sdkEvents.at(-1)==='start');
  await page.reload(); await page.waitForSelector('.blueprint');
  assert.equal(await page.locator('#missionTitle').textContent(),'Power the frontier');
  await page.locator('#fly').click();
  await page.waitForSelector('#flightScreen:not([hidden])');
  const canvas=await page.locator('#flightWorld').boundingBox(),scale=Math.min(canvas.width/1000,canvas.height/650),ox=(canvas.width-1000*scale)/2,oy=(canvas.height-650*scale)/2;
  await page.mouse.click(canvas.x+ox+220*scale,canvas.y+oy+325*scale);
  await page.waitForTimeout(950);
  await page.keyboard.down('Space');
  await page.waitForFunction(()=>document.getElementById('flightProgress').textContent==='6 / 6',{},{timeout:12000});
  await page.keyboard.up('Space');
  await page.locator('#home').click();
  await page.waitForFunction(()=>!document.getElementById('dock').disabled,{},{timeout:12000});
  await page.locator('#dock').click();
  await page.waitForFunction(()=>document.getElementById('flightRecord').textContent==='1 mission won');
  await page.locator('#research').click();
  await page.locator('#researchTree .research-card').first().getByRole('button',{name:'Upgrade'}).click();
  assert.ok((await page.locator('#researchTree .research-card').first().textContent()).includes('Lv 1/3'));
  await page.locator('#researchDone').click();
  await page.reload();await page.waitForSelector('.blueprint');
  assert.equal(await page.locator('#flightRecord').textContent(),'1 mission won');
  for(const size of [{width:800,height:450},{width:390,height:844}]){
   await page.setViewportSize(size);await page.waitForTimeout(200);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.ok(await page.locator('#world').isVisible());
  }
  await page.locator('#fly').click();
  await page.waitForSelector('#flightScreen:not([hidden])');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.ok(await page.locator('#flightWorld').isVisible());
  assert.deepEqual(errors,[]);
  console.log('Desktop and mobile smoke passed: keyboard gameplay, contract, pause/resume, SDK events and save reload.');
 } finally {if(browser)await browser.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
