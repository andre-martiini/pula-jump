// Testes de regressão do Alex Jump (navegador headless). Uso: npm test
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

// Roda dentro da página. caminho(): confere cada passo do caminho garantido (jump firme -> p.next).
// simula(fps, metros): jogador que gasta toda nuvem que vê, erra o pulo seguinte de propósito e segue o caminho.
const ajudantes = () => {
  window.__caminho = () => {
    const G = window.__pulaJump;
    const { GRAVITY: g, JUMP_VELOCITY, MAX_VX, MOVE_ACCEL } = G.physics;
    const v = -JUMP_VELOCITY;
    const pulo = (v * v) / (2 * g);
    const ps = G.world().platforms;
    const firmes = ps.filter((p) => p.type === 'normal' || p.type === 'hammock');
    const topos = new Set(G.chains().map((c) => c.last));
    const out = { piorVao: 0, longe: 0, semProximo: 0, passos: 0, nuvens: 0, nuvemSozinha: 0, falsoColado: 0, pulo };
    for (const a of firmes) {
      const b = a.next;
      if (!b) { if (!topos.has(a)) out.semProximo++; continue; }
      out.passos++;
      const vao = a.y - b.y;
      out.piorVao = Math.max(out.piorVao, vao);
      // Distância que dá para andar no ar, saindo parado, até descer na altura do próximo jump.
      const t = (v + Math.sqrt(Math.max(0, v * v - 2 * g * vao))) / g;
      const alcance = MAX_VX * t - (MAX_VX * MAX_VX) / (2 * MOVE_ACCEL) + b.width / 2;
      if (vao < 0 || Math.abs(a.baseX - b.baseX) + a.moveAmp + b.moveAmp > alcance) out.longe++;
    }
    for (const p of ps) {
      if (p.type === 'cloud') {
        out.nuvens++;
        if (!firmes.some((f) => Math.abs(f.y - p.y) <= 20)) out.nuvemSozinha++;
      }
      if (p.type === 'fake' && firmes.some((f) => Math.abs(f.y - p.y) < 30 && Math.abs(f.baseX - p.x) < 92)) out.falsoColado++;
    }
    return out;
  };
  window.__simula = (fps, metros, continua) => {
    const G = window.__pulaJump;
    const { GRAVITY: g, JUMP_VELOCITY, MAX_VX, MOVE_ACCEL } = G.physics;
    const alcance = (vao) => { const v = -JUMP_VELOCITY, t = (v + Math.sqrt(Math.max(0, v * v - 2 * g * vao))) / g; return 0.8 * (MAX_VX * t - (MAX_VX * MAX_VX) / (2 * MOVE_ACCEL)); };
    const s = (continua && window.__simEstado) || { y0: G.world().player.y, ultimo: null, perdePulo: false, altura: 0, nuvens: 0 };
    window.__simEstado = s;
    let desde = 0, t = 0;
    while (s.altura < metros && G.info().gameState === 'playing' && t - desde < 25) {
      const w = G.world();
      const pl = w.player;
      w.collectibles.length = 0; // só a geometria dos jumps importa aqui
      w.fan.cooldown = 99;
      const firmes = w.platforms.filter((p) => p.type === 'normal' || p.type === 'hammock');
      const base = s.ultimo && w.platforms.includes(s.ultimo) ? s.ultimo : null;
      const acima = base && base.next;
      // nuvem que dá para alcançar dali (no mundo largo pode haver nuvem de outra trilha fora do alcance)
      const nuvem = base && w.platforms.find((p) => p.type === 'cloud' && !p.gone && p.y < base.y - 1 && base.y - p.y < 150 && Math.abs(p.x - base.x) + base.moveAmp < alcance(base.y - p.y));
      let alvo = s.perdePulo ? base : (nuvem || acima);
      if (!alvo || (pl.vy > 0 && pl.y > alvo.y + 10)) {
        // caindo (pulo errado ou depois do super pulo da rede): o jump mais alto abaixo que ainda dá para alcançar de lado
        const abaixo = firmes.filter((p) => p.y >= pl.y).sort((a, b) => a.y - b.y);
        alvo = abaixo.find((p) => Math.abs(p.x - pl.x) < (p.y - pl.y) * 0.8 + 40) || abaixo[0] || alvo;
      }
      const dx = alvo ? alvo.x - pl.x - pl.vx * 0.06 : 0;
      w.input.left = dx < -8;
      w.input.right = dx > 8;
      const caindo = pl.vy > 0;
      G.step(1 / fps);
      t += 1 / fps;
      if (caindo && pl.vy < 0) {
        const p = w.platforms.find((q) => q.y === pl.y);
        if (p && p.type === 'cloud') { s.perdePulo = true; s.nuvens++; }
        else { s.perdePulo = false; if (p) s.ultimo = p; }
      }
      const h = (s.y0 - pl.y) / 10;
      if (h > s.altura + 3) { s.altura = h; desde = t; }
    }
    s.estado = G.info().gameState;
    return { altura: s.altura, nuvens: s.nuvens, estado: s.estado };
  };
};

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
  // 8) Sempre existe caminho: de cada jump firme sai um próximo (p.next) que cabe no pulo normal, com folga.
  // Sorteio com semente fixa, 20 mundos de 3000 m em cada tela; as duas últimas são tablet deitado (mundo largo).
  const semente = () => { let a = 12345; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  for (const [width, height] of [[280, 760], [380, 760], [480, 760], [1180, 820], [1024, 768]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(semente);
    await page.addInitScript(ajudantes);
    await page.goto(game, { waitUntil: 'load' });
    const r = await page.evaluate(() => {
      const G = window.__pulaJump;
      const out = { piorVao: 0, longe: 0, semProximo: 0, passos: 0, nuvens: 0, nuvemSozinha: 0, falsoColado: 0, trilhas: 0, faixas: [0, 0, 0] };
      for (let n = 0; n < 20; n++) {
        document.getElementById('startBtn').click();
        G.generate(3000);
        const c = window.__caminho();
        out.pulo = c.pulo;
        out.piorVao = Math.max(out.piorVao, c.piorVao);
        for (const k of ['longe', 'semProximo', 'passos', 'nuvens', 'nuvemSozinha', 'falsoColado']) out[k] += c[k];
        out.trilhas = Math.max(out.trilhas, G.chains().length);
        const W = G.world().W;
        for (const p of G.world().platforms) out.faixas[Math.min(2, Math.floor(p.x / (W / 3)))]++;
      }
      return out;
    });
    const nome = `${width}x${height}`;
    verifica(r.piorVao <= r.pulo * 0.78, `${nome}: pior vão ${r.piorVao.toFixed(0)} px cabe com folga no pulo de ${r.pulo.toFixed(0)} px`);
    verifica(r.longe === 0 && r.semProximo === 0 && r.passos > 0, `${nome}: todo jump firme tem o próximo ao alcance (${r.passos} passos, ${r.longe} longe, ${r.semProximo} sem próximo)`);
    verifica(r.nuvens > 0 && r.nuvemSozinha === 0, `${nome}: toda nuvem tem um jump firme ao lado (${r.nuvemSozinha} sozinhas de ${r.nuvens})`);
    verifica(r.falsoColado === 0, `${nome}: jump falso nunca colado no verdadeiro (${r.falsoColado})`);
    if (width > height) {
      const [e, m, d] = r.faixas, total = e + m + d;
      verifica(r.trilhas >= 2 && e > total * 0.2 && d > total * 0.2, `${nome}: jumps espalhados pela largura toda (${r.trilhas} trilhas; esquerda ${e}, meio ${m}, direita ${d})`);
    }
    await page.close();
  }
  // 9) Jogador simulado: gasta toda nuvem que vê, erra o pulo seguinte de propósito e mesmo assim chega a 1500 m.
  for (const [width, height, fps] of [[280, 760, 60], [380, 760, 60], [480, 760, 60], [380, 760, 25], [380, 760, 120], [1180, 820, 60], [1024, 768, 30]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(semente);
    await page.addInitScript(ajudantes);
    await page.goto(game, { waitUntil: 'load' });
    const r = await page.evaluate((fps) => {
      const out = { presos: 0, quedas: 0, nuvens: 0, pior: 1e9 };
      for (let n = 0; n < 10; n++) {
        document.getElementById('startBtn').click();
        const s = window.__simula(fps, 1500);
        out.nuvens += s.nuvens;
        if (s.estado !== 'playing') out.quedas++;
        else if (s.altura < 1500) out.presos++;
        out.pior = Math.min(out.pior, Math.round(s.altura));
      }
      return out;
    }, fps);
    verifica(r.presos === 0 && r.quedas === 0 && r.nuvens > 0, `${width}x${height}, ${fps} fps: 10 partidas simuladas até 1500 m (${r.presos} presas, ${r.quedas} quedas, ${r.nuvens} nuvens gastas, pior ${r.pior} m)`);
    await page.close();
  }
  // 10) No começo, errar o primeiro jump não encerra a partida: o chão segura.
  {
    const page = await browser.newPage({ viewport: { width: 380, height: 760 } });
    await page.goto(game, { waitUntil: 'load' });
    const estado = await page.evaluate(() => {
      const G = window.__pulaJump;
      document.getElementById('startBtn').click();
      G.removeJumps();
      for (let i = 0; i < 600; i++) G.step(1 / 60);
      return G.info().gameState;
    });
    verifica(estado === 'playing', 'o chão do quintal segura quem erra o primeiro jump');
    await page.close();
  }
  // 11) Toque: escorregar o dedo de ◀ para ▶ troca a direção; tocar no lado do jogo também anda.
  {
    const page = await browser.newPage({ viewport: { width: 380, height: 760 } });
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    const centro = async (sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const lados = () => page.evaluate(() => { const i = window.__pulaJump.world().input; return `${!!i.left},${!!i.right}`; });
    await page.mouse.move(...await centro('#btnLeft'));
    await page.mouse.down();
    const antes = await lados();
    await page.mouse.move(...await centro('#btnRight'), { steps: 6 });
    const depois = await lados();
    await page.mouse.up();
    const solto = await lados();
    verifica(antes === 'true,false' && depois === 'false,true' && solto === 'false,false', `escorregar o dedo troca a direção (${antes} / ${depois} / ${solto})`);
    await page.mouse.move(60, 400);
    await page.mouse.down();
    const tela = await lados();
    await page.mouse.up();
    verifica(tela === 'true,false' && (await lados()) === 'false,false', 'tocar no lado esquerdo do jogo anda para a esquerda');
    // Segurar as duas setas: vale a última apertada.
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowRight');
    const vx = await page.evaluate(() => { const G = window.__pulaJump; for (let i = 0; i < 20; i++) G.step(1 / 60); return G.world().player.vx; });
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowLeft');
    verifica(vx > 0, 'com as duas setas apertadas vale a última');
    await page.close();
  }
  // 12) Nome do jogo.
  {
    const page = await browser.newPage({ viewport: { width: 380, height: 760 } });
    await page.goto(game, { waitUntil: 'load' });
    const textos = (await page.title()) + ' | ' + (await page.locator('.game-title').first().textContent());
    verifica(/^Alex Jump.*\| Alex Jump/.test(textos) && !/pula jump/i.test(textos), `nome do jogo é Alex Jump (${textos})`);
    await page.close();
  }
  // 13) Tablet, retrato e paisagem: nada sai da tela, sem rolagem, botões grandes. Em pé o mundo tem a largura
  // de sempre; deitado o jogo ocupa a tela toda (sem faixas dos lados) e o mundo fica mais largo, com a mesma altura de tela.
  for (const [w, h] of [[768, 1024], [1024, 768], [820, 1180], [1180, 820]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(game, { waitUntil: 'load' });
    const dentro = (b) => b && b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5;
    const caixa = (sel) => page.locator(sel).boundingBox();
    // tela inicial: cartão e botão Jogar inteiros e visíveis
    verifica(dentro(await caixa('#startOverlay .card')) && dentro(await caixa('#startBtn')), `${w}x${h}: tela inicial cabe`);
    await page.click('#startBtn', { timeout: 3000 });
    await page.waitForTimeout(400);
    const lay = await page.evaluate(() => {
      const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
      const G = window.__pulaJump.world();
      return {
        rolagem: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
        shell: r('.game-shell'), canvas: r('#gameCanvas'), cw: document.getElementById('gameCanvas').width, ch: document.getElementById('gameCanvas').height,
        esq: r('#btnLeft'), dir: r('#btnRight'), hud: r('.hud'), W: G.W, H: G.H,
      };
    });
    verifica(!lay.rolagem, `${w}x${h}: sem barra de rolagem`);
    verifica(lay.shell.x >= 0 && lay.shell.y >= 0 && lay.shell.x + lay.shell.w <= w + 0.5 && lay.shell.y + lay.shell.h <= h + 0.5, `${w}x${h}: jogo cabe na tela`);
    if (w < h) verifica(lay.W >= 280 && lay.W <= 480 && lay.H >= 400, `${w}x${h}: mundo com largura de celular (${lay.W}x${lay.H})`);
    else {
      verifica(lay.shell.x <= 0.5 && lay.shell.w >= w - 1 && lay.canvas.w >= w - 1, `${w}x${h}: jogo na tela toda, sem faixas dos lados (jogo ${Math.round(lay.canvas.w)} de ${w})`);
      verifica(lay.W >= 800 && lay.H >= 600 && lay.H <= 820 && Math.abs(lay.W / lay.H - lay.canvas.w / lay.canvas.h) < 0.02, `${w}x${h}: mundo mais largo sem distorcer (${lay.W}x${lay.H})`);
    }
    verifica(lay.cw >= lay.canvas.w - 2, `${w}x${h}: imagem nítida (canvas ${lay.cw}x${lay.ch})`);
    verifica(dentro({ x: lay.esq.x, y: lay.esq.y, width: lay.esq.w, height: lay.esq.h }) && dentro({ x: lay.dir.x, y: lay.dir.y, width: lay.dir.w, height: lay.dir.h }), `${w}x${h}: botões dentro da tela`);
    verifica(lay.esq.w >= 88 && lay.esq.h >= 80 && lay.dir.w >= 88 && lay.dir.h >= 80, `${w}x${h}: botões grandes (${Math.round(lay.esq.w)}x${Math.round(lay.esq.h)})`);
    verifica(lay.hud.x >= 0 && lay.hud.y >= 0 && lay.hud.x + lay.hud.w <= w, `${w}x${h}: placar dentro da tela`);
    // o toque no botão direito anda para a direita (em paisagem os botões ficam nos cantos)
    const b = await caixa('#btnRight');
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    const dirOk = await page.evaluate(() => { const i = window.__pulaJump.world().input; return i.right && !i.left; });
    await page.mouse.up();
    verifica(dirOk, `${w}x${h}: botão direito responde ao toque`);
    verifica(erros.length === 0, `${w}x${h}: sem erro de página`);
    await page.close();
  }
  // 14) Girar o tablet no meio da partida, nos dois sentidos: a partida continua, sem distorcer nem tirar o personagem da tela.
  for (const [a, b] of [[[768, 1024], [1024, 768]], [[1180, 820], [820, 1180]]]) {
    const page = await browser.newPage({ viewport: { width: a[0], height: a[1] } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(game, { waitUntil: 'load' });
    await page.click('#startBtn');
    await page.evaluate(() => window.__pulaJump.teleport(250));
    await page.waitForTimeout(500);
    const antes = await page.evaluate(() => { const G = window.__pulaJump; return { altura: G.world().player.y, estado: G.info().gameState }; });
    await page.setViewportSize({ width: b[0], height: b[1] });
    await page.waitForTimeout(1200);
    const depois = await page.evaluate(() => { const G = window.__pulaJump, w = G.world(); return { estado: G.info().gameState, x: w.player.x, y: w.player.y - w.cameraY, W: w.W, H: w.H }; });
    verifica(antes.estado === 'playing' && depois.estado === 'playing', `girar ${a.join('x')} → ${b.join('x')} não encerra a partida`);
    verifica(depois.x >= 0 && depois.x <= depois.W && depois.y >= 0 && depois.y <= depois.H, `girar ${a.join('x')} → ${b.join('x')}: personagem continua na tela (${Math.round(depois.x)},${Math.round(depois.y)} de ${depois.W}x${depois.H})`);
    await page.setViewportSize({ width: a[0], height: a[1] });
    await page.waitForTimeout(800);
    verifica((await page.evaluate(() => window.__pulaJump.info().gameState)) === 'playing' && erros.length === 0, `girar de ida e volta ${a.join('x')} sem erro`);
    await page.close();
  }
  // 15) Girar o tablet subindo: deitado -> em pé -> deitado (e o contrário). O caminho continua inteiro
  // (as trilhas a mais se juntam ao voltar para em pé) e o jogador simulado segue subindo sem cair.
  for (const ordem of [[[1180, 820], [820, 1180], [1180, 820]], [[768, 1024], [1024, 768], [768, 1024]]]) {
    const page = await browser.newPage({ viewport: { width: ordem[0][0], height: ordem[0][1] } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.addInitScript(semente);
    await page.addInitScript(ajudantes);
    await page.goto(game, { waitUntil: 'load' });
    await page.evaluate(() => document.getElementById('startBtn').click());
    const passos = [];
    let coladoAoGirar = 0; // injeção colada num jump firme logo depois de girar (o mundo foi apertado)
    for (let i = 0; i < ordem.length; i++) {
      if (i > 0) {
        await page.setViewportSize({ width: ordem[i][0], height: ordem[i][1] });
        await page.waitForFunction((w) => window.__pulaJump.world().W !== w, passos[i - 1].W, { timeout: 3000 }).catch(() => {});
        coladoAoGirar += await page.evaluate(() => window.__caminho().falsoColado);
      }
      const meta = 400 * (i + 1);
      const r = await page.evaluate(([continua, meta]) => {
        const s = window.__simula(60, meta, continua);
        const G = window.__pulaJump;
        const c = window.__caminho();
        return { s, W: G.world().W, trilhas: G.chains().length, longe: c.longe, semProximo: c.semProximo, falsoColado: c.falsoColado };
      }, [i > 0, meta]);
      passos.push(r);
    }
    const nome = ordem.map((t) => t.join('x')).join(' → ');
    const ok = passos.every((r, i) => r.s.estado === 'playing' && r.s.altura >= 400 * (i + 1) && r.longe === 0 && r.semProximo === 0 && r.falsoColado === 0);
    verifica(coladoAoGirar === 0, `${nome}: ao girar nenhuma injeção fica colada num jump firme (${coladoAoGirar})`);
    verifica(ok && erros.length === 0, `${nome}: girar subindo mantém o caminho e a partida (${passos.map((r) => `${Math.round(r.s.altura)} m, W ${r.W}, ${r.trilhas} trilha(s), ${r.longe + r.semProximo + r.falsoColado} falhas`).join(' | ')})`);
    await page.close();
  }
  // 16) Girar para deitado: o jump firme da trilha nova não nasce colado numa injeção que já estava lá.
  {
    const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
    await page.goto(game, { waitUntil: 'load' });
    await page.evaluate(() => {
      const G = window.__pulaJump;
      document.getElementById('startBtn').click();
      G.generate(300);
      const ps = G.world().platforms, topo = Math.min(...G.chains().map((c) => c.topY));
      // a trilha nova nasce no meio da faixa da direita (W 989 -> x 741,75); o mundo de antes vai para o meio (+274,5)
      const fake = { ...ps.find((p) => p.type === 'normal'), type: 'fake', x: 741.75 - 274.5 - 60, baseX: 741.75 - 274.5 - 60, moveAmp: 0, y: topo - 10, next: undefined };
      ps.push(fake);
    });
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForFunction(() => window.__pulaJump.world().W > 600, null, { timeout: 3000 });
    const colado = await page.evaluate(() => { const ps = window.__pulaJump.world().platforms; const f = ps.filter((p) => p.type === 'normal' || p.type === 'hammock'); return ps.filter((p) => p.type === 'fake' && f.some((q) => Math.abs(q.y - p.y) < 30 && Math.abs(q.baseX - p.x) < 92)).length; });
    verifica(colado === 0, `girar para deitado: trilha nova sem injeção colada (${colado})`);
    await page.close();
  }
} finally {
  await browser.close();
}
if (falhas.length) { console.log(`${falhas.length} falha(s)`); process.exit(1); }
console.log('TODOS OK');
