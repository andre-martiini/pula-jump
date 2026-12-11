// Testes de regressão do Pula Jump (navegador headless). Uso: npm test
// Precisa do Chrome instalado; o caminho vem de CHROME_PATH (padrão: Chrome do Windows).
import { chromium } from 'playwright-core';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const game = pathToFileURL(path.join(here, '..', 'index.html')).href;
const executablePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
const falhas = [];
const verifica = (ok, msg) => { if (!ok) falhas.push(msg); console.log((ok ? 'ok   ' : 'FALHA ') + msg); };

try {
  // 1) Girar o celular no meio da partida não pode encerrar o jogo.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 750 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    await page.waitForTimeout(500);
    await page.setViewportSize({ width: 390, height: 300 });
    await page.waitForTimeout(1500);
    verifica(!(await page.locator('#gameOverOverlay').isVisible()), 'redimensionar a tela na partida não encerra o jogo');
    verifica(erros.length === 0, 'redimensionar sem erro de página');
    await page.close();
  }
  // 2) Perder o foco zera as setas seguradas.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 750 } });
    await page.goto(game, { waitUntil: 'load' });
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(100);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const ativo = await page.locator('#btnRight').evaluate((el) => el.classList.contains('active'));
    await page.keyboard.up('ArrowRight');
    verifica(!ativo, 'perder o foco solta a seta direita');
    await page.close();
  }
} finally {
  await browser.close();
}
if (falhas.length) { console.log(`${falhas.length} falha(s)`); process.exit(1); }
console.log('TODOS OK');
