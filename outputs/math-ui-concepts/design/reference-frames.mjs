import {Browser} from "file:///C:/Users/20601/.codex/skills/design-taste-frontend/scripts/lib/cdp.mjs";
import {resolve} from "node:path";
const browser=await Browser.launch();
try{
  for(const [name,url] of [
    ["agi","https://bimp.hdslb.com/videoshotpvhdboss/42246409074_1amzib-0001.jpg"],
    ["math","https://bimp.hdslb.com/videoshotpvhdboss/42291823762_3o3yrb-0001.jpg"]
  ]){
    const page=await browser.newPage({width:1600,height:900});
    await page.goto(url,{settleMs:200,timeoutMs:15000});
    const info=await page.eval(()=>({title:document.title,images:[...document.images].map(i=>({width:i.naturalWidth,height:i.naturalHeight}))}));
    console.log(name,JSON.stringify(info));
    if(info.images[0]?.width){
      await page.eval(()=>{document.body.style.cssText="margin:0;background:#181818";const i=document.images[0];i.style.cssText="display:block;width:1600px;height:auto;max-width:none";});
      await page.screenshot({path:resolve(import.meta.dirname,name+"-reference.jpg"),quality:95});
    }
    await page.close();
  }
}finally{await browser.close()}
