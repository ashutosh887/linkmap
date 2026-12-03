import { chromium } from 'playwright';
import fs from 'fs';
const sites = ['ycombinator.com','linear.app','stripe.com','vercel.com','ramp.com','mercury.com','opensanctions.org','sayari.com'];
const b = await chromium.launch();
const out = {};
await Promise.all(sites.map(async s => {
  const ctx = await b.newContext({ viewport:{width:1280,height:800}, userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' });
  const p = await ctx.newPage();
  try {
    await p.goto('https://'+s, { waitUntil:'domcontentloaded', timeout:30000 }); await p.waitForTimeout(3500);
    await p.screenshot({ path:`results/design_study/${s}-hero.jpg`, type:'jpeg', quality:55 });
    await p.screenshot({ path:`results/design_study/${s}-full.jpg`, type:'jpeg', quality:35, fullPage:true, clip:undefined }).catch(()=>{});
    out[s] = await p.evaluate(() => {
      const cs = e => e && getComputedStyle(e);
      const pick = sel => { const e=document.querySelector(sel); if(!e) return null; const c=cs(e); return { text:e.textContent.trim().slice(0,90), size:c.fontSize, weight:c.fontWeight, lh:c.lineHeight, ls:c.letterSpacing, font:c.fontFamily.split(',')[0], color:c.color, width:Math.round(e.getBoundingClientRect().width) }; };
      const ps=[...document.querySelectorAll('p')].filter(e=>e.textContent.trim().length>60).slice(0,3).map(e=>{const c=cs(e);return {size:c.fontSize,lh:c.lineHeight,w:Math.round(e.getBoundingClientRect().width),color:c.color}});
      const h2=[...document.querySelectorAll('h2')].slice(0,6).map(e=>({t:e.textContent.trim().slice(0,70),size:cs(e).fontSize,w:cs(e).fontWeight}));
      let shadows=0, borders=0, radii={}, grads=0; const els=[...document.querySelectorAll('body *')].slice(0,4000);
      for(const e of els){const c=cs(e); if(c.boxShadow!=='none')shadows++; if(c.borderTopWidth!=='0px'&&c.borderTopStyle!=='none')borders++; if(c.backgroundImage.includes('gradient'))grads++; if(c.borderRadius!=='0px')radii[c.borderRadius]=(radii[c.borderRadius]||0)+1;}
      const topR=Object.entries(radii).sort((a,b)=>b[1]-a[1]).slice(0,5);
      return { title:document.title, bodyBg:cs(document.body).backgroundColor, h1:pick('h1'), h2, ps, shadows, borders, grads, topR, height:document.body.scrollHeight, sections:document.querySelectorAll('section').length, imgs:document.querySelectorAll('img,video,picture').length };
    });
  } catch(e){ out[s]={error:String(e).slice(0,120)}; }
  await ctx.close();
}));
await b.close();
fs.writeFileSync('results/design_study/measurements.json', JSON.stringify(out,null,1));
