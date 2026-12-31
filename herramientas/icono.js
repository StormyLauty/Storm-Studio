const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', chromiumSandbox: false });
  const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent('<body style="margin:0;background:transparent"><svg width="512" height="512" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff3d7f"/><stop offset="1" stop-color="#8b6bff"/></linearGradient></defs><rect x="16" y="16" width="480" height="480" rx="128" fill="url(#g)"/><path d="M196 146 L378 256 L196 366 Z" fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"/><path d="M118 96 l13 35 35 13 -35 13 -13 35 -13 -35 -35 -13 35 -13z" fill="#fff" opacity=".9"/></svg>');
  await p.screenshot({ path: 'app/recursos/icono.png', omitBackground: true });
  await b.close();
})();
