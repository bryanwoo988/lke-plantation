// Login page at many screen sizes (demo copy, no Firebase): screenshots after the photos fade in.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const BASE = 'http://localhost:8080', OUT = 'shots-out';
fs.mkdirSync(OUT, {recursive: true});
const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
const sizes = [
  ['android-dark', 412, 915, true], ['iphone-max', 430, 932, true], ['phone', 390, 844, true], ['phone-s', 360, 780, true], ['phone-se', 375, 667, true],
  ['sideways', 844, 390, true], ['fold', 673, 841, true],
  ['ipad', 820, 1180, true], ['ipad-land', 1180, 820, true], ['desktop', 1440, 900, false],
];
const report = [];
for (const app of ['workers', 'management']) for (const [name, w, h, mob] of sizes) {
  const p = await b.newPage();
  await p.setViewport({width: w, height: h, deviceScaleFactor: 2, isMobile: mob, hasTouch: mob});
  if (name.endsWith('-dark')) await p.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'dark'}]);
  p.on('pageerror', e => report.push(`${app}-${name} pageerror ${e.message}`));
  await p.goto(`${BASE}/${app}/index.html`, {waitUntil: 'networkidle0'});
  await p.evaluate(() => { localStorage.setItem('dp.lang', 'zh-Hans'); localStorage.removeItem('dp.demo.session'); });
  await p.reload({waitUntil: 'networkidle0'});
  try { await p.waitForSelector('.lform input[name=p]', {timeout: 20000}); }
  catch (e) { report.push(`${app}-${name} no login form`); await p.close(); continue; }
  await new Promise(r => setTimeout(r, 3500));
  await p.screenshot({path: `${OUT}/${app}-${name}.png`});
  const info = await p.evaluate(() => {
    const out = [], vw = innerWidth, vh = innerHeight;
    const imgs = [...document.querySelectorAll('.lphotos .ph')].filter(e => e.getBoundingClientRect().width > 0);
    out.push(`tiles ${imgs.length}, loaded ${[...document.querySelectorAll('.lphotos img')].filter(i => i.complete && i.naturalWidth).length}`);
    for (const s of ['.llogo', '.lhero .tt', '.wcard', '.wlang', '.lform button.primary']) {
      const e = document.querySelector(s); if (!e) { out.push(s + ' missing'); continue; }
      const r = e.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) out.push(`${s} sticks out sideways`);
      if (r.bottom > vh + 1) out.push(`${s} below fold by ${Math.round(r.bottom - vh)}px`);
    }
    if (document.documentElement.scrollWidth > vw + 2) out.push('page scrolls sideways');
    return out.join('; ');
  });
  report.push(`${app}-${name} ${w}x${h}: ${info}`);
  await p.close();
}
fs.writeFileSync(`${OUT}/report.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
await b.close();
