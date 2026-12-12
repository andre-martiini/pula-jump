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
  // 3) Em tela baixa (celular deitado) o botão Jogar continua alcançável.
  {
    const page = await browser.newPage({ viewport: { width: 640, height: 180 } });
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn', { timeout: 3000 });
    verifica(!(await page.locator('#startOverlay').isVisible()), 'Jogar é clicável em tela baixa (640x180)');
    await page.close();
  }
  // 4) Encolher a largura no meio da partida não deixa o jogo impossível.
  {
    const page = await browser.newPage({ viewport: { width: 480, height: 750 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    await page.waitForTimeout(500);
    await page.setViewportSize({ width: 280, height: 750 });
    await page.waitForTimeout(800);
    verifica(erros.length === 0, 'encolher a largura na partida sem erro de página');
    await page.close();
  }
  // 5) Música: começa ao clicar em Jogar, o botão desliga e a escolha fica guardada.
  {
    const page = await browser.newPage({ viewport: { width: 380, height: 760 } });
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    await page.waitForTimeout(400);
    verifica((await page.evaluate(() => window.__pulaJump.info().music)) === true, 'música toca depois de Jogar');
    await page.click('#musicToggle');
    verifica((await page.evaluate(() => window.__pulaJump.info().music)) === false, 'botão de música desliga a música');
    await page.reload({ waitUntil: 'load' });
    await page.click('#startBtn');
    await page.waitForTimeout(300);
    verifica((await page.evaluate(() => window.__pulaJump.info().music)) === false, 'música desligada continua desligada ao reabrir');
    verifica((await page.locator('#musicToggle').getAttribute('aria-pressed')) === 'false', 'botão de música mostra que está desligada');
    await page.evaluate(() => localStorage.clear());
    await page.close();
  }
  // 6) Subir por todas as fases do céu com todos os enfeites de fundo, sem erro.
  {
    const page = await browser.newPage({ viewport: { width: 380, height: 760 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    const tipos = ['towers', 'train', 'plane', 'birds', 'kite', 'balloon', 'shootingStar', 'aurora', 'comet', 'satellite', 'ufo', 'astronaut'];
    const zonas = [];
    for (const m of [200, 400, 650, 950, 1400]) {
      await page.evaluate((m) => window.__pulaJump.teleport(m), m);
      for (const t of tipos) await page.evaluate((t) => window.__pulaJump.spawnEvent(t), t);
      await page.waitForTimeout(400);
      zonas.push((await page.evaluate(() => window.__pulaJump.info())).zone);
    }
    verifica(zonas.join(',') === 'Tarde,Pôr do sol,Noite,Céu estrelado,Espaço', `fases do céu na ordem (${zonas.join(', ')})`);
    verifica(erros.length === 0, `fases e enfeites sem erro de página ${erros.join(' | ')}`);
    await page.close();
  }
  // 7) Fim de jogo mostra altura e até onde chegou.
  {
    const page = await browser.newPage({ viewport: { width: 380, height: 760 } });
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    await page.evaluate(() => { window.__pulaJump.teleport(380); window.__pulaJump.removeJumps(); });
    await page.waitForFunction(() => window.__pulaJump.info().gameState === 'gameover', null, { timeout: 10000 });
    const altura = await page.locator('#finalHeight').textContent();
    verifica(/^\d+ m$/.test(altura) && parseInt(altura, 10) >= 380, `fim de jogo mostra a altura (${altura})`);
    verifica((await page.locator('#finalZone').textContent()).includes('Pôr do sol'), 'fim de jogo mostra a fase alcançada');
    verifica((await page.evaluate(() => window.__pulaJump.info().music)) === false, 'música para no fim de jogo');
    await page.close();
  }
} finally {
  await browser.close();
}
if (falhas.length) { console.log(`${falhas.length} falha(s)`); process.exit(1); }
console.log('TODOS OK');
