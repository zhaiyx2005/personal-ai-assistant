import { Browser } from "file:///C:/Users/20601/.codex/skills/design-taste-frontend/scripts/lib/cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const root=resolve(import.meta.dirname,"..");
mkdirSync(resolve(root,"previews"),{recursive:true});
const browser=await Browser.launch();
const results=[];
async function click(page,selector){
  const box=await page.eval(s=>{const el=document.querySelector(s);if(!el)throw Error("Missing "+s);el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}},selector);
  await page.send("Input.dispatchMouseEvent",{type:"mousePressed",...box,button:"left",clickCount:1});
  await page.send("Input.dispatchMouseEvent",{type:"mouseReleased",...box,button:"left",clickCount:1});
}
try{
  for(const [id,name] of [["a","a-coordinate"],["b","b-orbit"],["c","c-manifold"]]){
    const page=await browser.newPage({width:1440,height:900});
    for(const theme of ["light","dark"]){
      await page.goto(pathToFileURL(resolve(root,name+".html")).href+"?theme="+theme,{settleMs:300});
      await page.eval(()=>document.fonts.ready);
      assert.equal(await page.eval(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.screenshot({path:resolve(root,"previews",id+"-"+theme+".jpg"),quality:90});
    }
    let state=await page.eval(()=>window.conceptDemo.snapshot());
    assert.equal(state.total,300);assert.equal(state.tasks,6);
    await click(page,'[data-check="t1"]');
    state=await page.eval(()=>window.conceptDemo.snapshot());assert.equal(state.completed,1);
    await click(page,'[data-task="t1"]');
    assert.equal(await page.eval(()=>document.querySelector("dialog").open),true);
    await page.eval(()=>{const s=document.querySelector("#task-quadrant");s.value="q3";s.dispatchEvent(new Event("change",{bubbles:true}))});
    assert.equal(await page.eval(()=>window.conceptDemo.snapshot().quadrants.t1),"q3");
    await click(page,"#close-dialog");
    await click(page,'[data-view="suggestions"]');
    await click(page,'[data-accept="s1"]');
    state=await page.eval(()=>window.conceptDemo.snapshot());assert.equal(state.total,320);assert.equal(state.tasks,7);assert.equal(state.accepted,1);
    await click(page,'[data-accept="s2"]');
    state=await page.eval(()=>window.conceptDemo.snapshot());assert.equal(state.total,345);assert.equal(state.tasks,8);
    await click(page,"#close-dialog");
    await click(page,'[data-news="0"]');
    assert.equal(await page.eval(()=>document.querySelector("#dialog-content").textContent.includes("为什么推荐给你")),true);
    await click(page,"#close-dialog");
    await click(page,".theme-toggle");
    assert.equal(await page.eval(()=>document.documentElement.dataset.theme),"light");
    if(id!=="c"){await click(page,".focus-button");assert.equal(await page.eval(()=>document.querySelector(".focus-button").textContent.includes("暂停专注")),true);await click(page,".focus-button")}
    if(id==="b"){await click(page,".motion-toggle");assert.equal(await page.eval(()=>document.querySelector(".orbit-visual").classList.contains("moving")),true)}
    if(id==="c"){
      const before=await page.eval(()=>document.querySelector(".surface-grid").innerHTML);
      await page.eval(()=>{const s=document.querySelector("#surface-angle");s.value="20";s.dispatchEvent(new Event("input",{bubbles:true}))});
      assert.notEqual(await page.eval(()=>document.querySelector(".surface-grid").innerHTML),before);
    }
    assert.equal(page.consoleErrors.length,0);
    results.push({concept:id,passed:true,checks:["self-contained file:// loading","both themes","no overflow","task completion","manual quadrant assignment","suggestion confirmation / budget sums","news details","theme toggle",id==="c"?"parametric surface control":"focus timer",...(id==="b"?["orbit animation"]:[])],consoleErrors:page.consoleErrors});
    await page.close();
  }
  const gallery=await browser.newPage({width:1440,height:900});
  await gallery.goto(pathToFileURL(resolve(root,"index.html")).href,{settleMs:200});
  assert.equal(await gallery.eval(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0)),true);
  await gallery.screenshot({path:resolve(root,"previews","comparison-light.jpg"),quality:90});
  await click(gallery,'button[data-theme="dark"]');
  await gallery.screenshot({path:resolve(root,"previews","comparison-dark.jpg"),quality:90});
  await gallery.close();
  writeFileSync(resolve(root,"qa","interaction-results.json"),JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
}finally{await browser.close()}
