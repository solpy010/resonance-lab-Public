// 화면 동작 검사 — 실제 화면을 띄워 메뉴·레이어·인스펙터·되돌리기·씬 백업·타임라인·출력 창을 눌러 보고
// 페이지 오류가 없는지 확인한다 (렌더 결과는 regress.mjs 가 본다). 수십 초.
//   node tests/ui.mjs     (app/RESONANCE_LAB.html 기준 — 먼저 node build.mjs)
/* global window, document, KeyboardEvent, Event */
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'app/RESONANCE_LAB.html');
const CHROME = process.env.CHROME_PATH || [
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));

const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 960 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e.stack || e)));
page.on('dialog', (d) => d.accept());
await page.goto(pathToFileURL(HTML).href);
await page.waitForFunction(() => window.app && window.app.menus);
// 렌더 비용을 줄인다 (동작만 본다)
await page.evaluate(() => { window.app.engine.scale = 0.25; });

const results = [];
async function step(name, fn) {
  const before = pageErrors.length;
  try {
    const r = await page.evaluate(fn);
    await page.waitForTimeout(30);
    if (r !== true) throw new Error('결과: ' + JSON.stringify(r));
    if (pageErrors.length > before) throw new Error(pageErrors.slice(before).join('\n'));
    results.push([true, name]);
  } catch (e) { results.push([false, name, e.message.split('\n').slice(0, 4).join('\n')]); }
}

await step('메뉴 막대: 모든 메뉴 열기 (항목 수 확인) → 닫기', async () => {
  const A = window.app, tops = [...document.querySelectorAll('#menubar .mi')], bad = [];
  for (const [i, mi] of tops.entries()) {
    mi.dispatchEvent(new Event('mousedown', { bubbles: true }));
    const n = mi.querySelectorAll('.it').length, want = A.menus[i][1].filter((x) => x !== '-' && !x.sub).length;
    if (!mi.classList.contains('open') || n !== want) bad.push(A.menus[i][0] + ':' + n + '/' + want);
    window.dispatchEvent(new Event('mousedown'));
    if (mi.classList.contains('open')) bad.push(A.menus[i][0] + ' 안 닫힘');
  }
  return (tops.length === A.menus.length && !bad.length) || { tops: tops.length, bad };
});

await step('레이어: 모든 종류 추가 → 선택 → 인스펙터', async () => {
  const A = window.app, R = window.RL;
  A.newProject && (window.confirm = () => true);
  const types = Object.keys(R.modules), bad = [];
  for (const k of types) {
    A.addLayer(k);
    const L = A.project.layers[A.project.layers.length - 1];
    A.sel = L.id; A.renderLayerList(); A.renderInspector();
    const rows = document.querySelectorAll('#inspector input, #inspector select').length;
    if (L.type !== k || rows < 3) bad.push(k + ':' + rows);
  }
  A.engine.render();
  return bad.length ? bad : true;
});

await step('인스펙터: 슬라이더·선택 바꾸기 → 값 반영', async () => {
  const A = window.app;
  const L = A.project.layers.find((l) => l.type === 'particle') || A.project.layers[0];
  A.sel = L.id; A.renderInspector();
  const r = /** @type {any} */ (document.querySelector('#inspector input[type=range]'));
  const before = JSON.stringify(L.params);
  r.value = String((+r.min + +r.max) / 2 + +r.step); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true }));
  const s = /** @type {any} */ (document.querySelector('#inspector select'));
  if (s && s.options.length > 1) { s.selectedIndex = (s.selectedIndex + 1) % s.options.length; s.dispatchEvent(new Event('change', { bubbles: true })); }
  return JSON.stringify(L.params) !== before || 'unchanged';
});

await step('레이어 동작: 숨기기·위/아래·복제·삭제', async () => {
  const A = window.app, P = A.project, n = P.layers.length, id = P.layers[1].id;
  A.layerAction(id, 'toggle'); A.layerAction(id, 'up'); A.layerAction(id, 'down'); A.layerAction(id, 'dup');
  if (P.layers.length !== n + 1) return 'dup';
  A.layerAction(A.sel, 'del');
  return P.layers.length === n || 'del';
});

await step('되돌리기·다시 실행', async () => {
  const A = window.app;
  A.flushHistory(); A.historyReset();
  const n = A.project.layers.length;
  A.addLayer('dot'); A.flushHistory();
  A.undo(); const a = A.project.layers.length;
  A.redo(); const b = A.project.layers.length;
  return (a === n && b === n + 1) || { n, a, b };
});

await step('씬 백업: 저장·불러오기·넘기기·액트 교체(자동 보관)', async () => {
  const A = window.app;
  A.shelf = []; A.shelfActive = -1;
  A.shelfSave(); A.addLayer('line'); A.shelfSave();
  if (A.shelf.length !== 2) return 'save';
  A.shelfLoad(0); A.shelfStep(1);
  if (A.shelfActive !== 1) return 'step ' + A.shelfActive;
  window.confirm = () => true;
  const act = JSON.stringify({ type: 'rlab-act', version: 1, scenes: [A.shelf[0]] });
  A.loadAct(act, 'x');
  const prev = JSON.parse(localStorage.getItem('rlab.shelf.prev') || 'null');
  return (A.shelf.length === 1 && prev && prev.scenes.length === 2) || { len: A.shelf.length, prev: prev && prev.scenes.length };
});

await step('레이어 복사·붙여넣기 (씬 사이)', async () => {
  const A = window.app, n = A.project.layers.length;
  A.copyLayers([A.project.layers[0]], A.project.assets || {}, 'test');
  A.pasteLayers(A.getLayerClip());
  return A.project.layers.length === n + 1 || 'paste';
});

await step('타임라인: 그리기·키프레임 추가·복사·붙여넣기·삭제', async () => {
  const A = window.app, L = A.project.layers.find((l) => window.RL.modules[l.type].schema.some((f) => f.type === 'range'));
  A.sel = L.id; A.renderInspector();
  const f = window.RL.modules[L.type].schema.find((x) => x.type === 'range');
  A.upsertKey(L, f.id, f.default ?? f.min);
  A.drawTimeline();
  const keys = (L.keys && L.keys[f.id]) || [];
  if (!keys.length) return 'nokey';
  A.kfSel = [{ L, keyId: f.id, key: keys[0] }];
  A.copyKeys(); A.engine.frame = 10; A.pasteKeys();
  const after = (L.keys[f.id] || []).length;
  A.deleteKeys(A.kfSel); A.drawTimeline();
  return after >= 1 || after;
});

await step('재생·정지·탐색 (Space, ←/→, Home)', async () => {
  const A = window.app, key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : k, bubbles: true }));
  key(' '); await new Promise((r) => setTimeout(r, 120)); const playing = A.playing; key(' ');
  key('Home'); key('ArrowRight'); key('ArrowRight');
  await new Promise((r) => setTimeout(r, 50));
  return (playing && !A.playing && A.engine.frame >= 1) || { playing, now: A.playing, frame: A.engine.frame };
});

await step('보기: 확대·맞춤·1:1, 패널 크기', async () => {
  const A = window.app;
  A.zoomBy(2, 100, 100); const z = A.zoom; A.zoomFit(); A.zoom1to1(); A.zoomFit();
  A.applyLayout({ lw: 320, rw: 400, bh: 220 }); A.layoutStage();
  return (z > 1 && A.layoutSz.lw === 320) || { z, L: A.layoutSz };
});

await step('출력 창: 열기·형식 바꾸기·닫기', async () => {
  const A = window.app;
  A.openModal(); A.updateModal();
  const m = document.querySelector('#modal');
  const open = m && !m.classList.contains('hidden');
  const sel = /** @type {any} */ (m && m.querySelector('select'));
  if (sel) for (let i = 0; i < sel.options.length; i++) { sel.selectedIndex = i; sel.dispatchEvent(new Event('change', { bubbles: true })); A.updateModal(); }
  m && m.classList.add('hidden');
  return open || 'modal';
});

await step('알림·우클릭 메뉴·도움말', async () => {
  const A = window.app;
  A.toast('테스트');
  A.ctxMenu(200, 200, [{ label: '항목', fn: () => {} }, '-', { label: '항목2', fn: () => {} }]);
  document.body.dispatchEvent(new Event('mousedown', { bubbles: true }));
  A.help('keys');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return true;
});

await step('씬 가져오기: 액트·프로젝트를 씬 백업 뒤에 붙이기 (지금 작업 그대로)', async () => {
  const A = window.app, R = window.RL;
  A.shelf = []; A.shelfActive = -1; A.shelfSave();
  const before = JSON.stringify(A.project), n0 = A.shelf.length;
  const act = { type: 'rlab-act', version: 1, scenes: [A.shelf[0], Object.assign({}, A.shelf[0], { name: '둘째' })] };
  const proj = R.presets.s1_2.make(); proj.name = '가져온 프로젝트';
  await A.appendScenes([{ text: JSON.stringify(act), name: 'a.rlab-act.json' }, { text: JSON.stringify(proj), name: 'p.json' }, { text: '{깨짐', name: 'x.json' }]);
  const last = A.shelf[A.shelf.length - 1];
  return (A.shelf.length === n0 + 3 && JSON.stringify(A.project) === before && last.name === '가져온 프로젝트' && /^data:image\/jpeg/.test(last.thumb)
    && new Set(A.shelf.map((x) => x.name)).size === A.shelf.length) || { n: A.shelf.length, names: A.shelf.map((x) => x.name), same: JSON.stringify(A.project) === before, thumb: (last.thumb || '').slice(0, 20) };
});

await step('라인: 예전 프로젝트는 예전 모양, 새 레이어는 새 방식', async () => {
  const A = window.app, R = window.RL;
  const P = A.normalize({ layers: [
    { id: 'a', type: 'line', params: { mode: 'eq' } }, { id: 'b', type: 'line', params: { mode: 'streak' } },
    { id: 'c', type: 'line', params: { mode: 'eq', eqStyle: 'points', join: 'seamless' } }] });
  const fresh = A.normalize({ layers: [Object.assign({}, R.newLayer ? R.newLayer('line') : {}, { id: 'd', type: 'line' })] }).layers[0];
  const [a, b, c] = P.layers.map((l) => l.params);
  const ok = a.eqStyle === 'dance' && a.join === 'legacy' && b.join === 'seamless' && c.eqStyle === 'points' && c.join === 'seamless';
  return ok || { a: [a.eqStyle, a.join], b: b.join, c: [c.eqStyle, c.join], fresh: fresh && fresh.params.eqStyle };
});

await step('도트·파장·면: 쓰윽 항목, 예전 도트는 타격 높이 고정', async () => {
  const A = window.app, R = window.RL;
  const P = A.normalize({ layers: [{ id: 'a', type: 'dot', params: {} }] });
  const old = P.layers[0].params, fresh = R.newLayer('dot').params;
  const has = ['dot', 'wave', 'surface'].every((t) => ['gResp', 'gGlide', 'gPattern', 'gTrigger'].every((k) => R.modules[t].schema.some((f) => f.id === k)));
  return (old.hitYMode === 'fixed' && old.hitY === 0.3 && fresh.hitYMode === 'random' && fresh.gResp === 'impulse' && has) || { old: [old.hitYMode, old.hitY], fresh: fresh.hitYMode, has };
});

await step('도트 쓰윽: 타격마다 위↔아래로 미끄러지고 프레임마다 튀지 않음', async () => {
  const A = window.app;
  window.confirm = () => true; A.newProject();
  A.project.markers = [{ t: 0.5 }, { t: 1.0 }, { t: 1.5 }];
  A.addLayer('dot');
  const L = A.project.layers[A.project.layers.length - 1];
  Object.assign(L.params, { gResp: 'glide', gTrigger: 'event', hitYMode: 'fixed', hitY: 0.5, noiseAmp: 0, gGlide: 0.3, hitRadius: 0.2 });
  L.react.faces = 'all';
  A.engine.reset();
  const sums = [];
  for (let f = 1; f <= 60; f++) {
    A.engine.stepFrame();
    // 쓰윽 값 합계 (위 +, 아래 −)
    const L2 = A.engine.layers.find((x) => x.id === L.id);
    sums.push(L2.inst.glideSum ? L2.inst.glideSum() : 0);
  }
  const fps = A.project.fps, at = (t) => sums[Math.round(t * fps) - 1];
  const up = at(0.95), down = at(1.45), jump = Math.max(...sums.slice(1).map((v, i) => Math.abs(v - sums[i])));
  // 0.3초(9프레임)에 위→아래 전체를 지남 — 한 프레임에 전체 폭의 30% 넘게 바뀌면 움찔
  return (up > 0 && down < 0 && jump < (up - down) * 0.3) || { up, down, jump };
});

await step('조명: 새 레이어는 개수 자유·빠른 조절 맨 위, 예전 조명은 면 중심', async () => {
  const A = window.app, R = window.RL;
  const old = A.normalize({ layers: [{ id: 'a', type: 'beam', params: { sources: 'A,C' } }] }).layers[0].params;
  window.confirm = () => true; A.newProject(); A.addLayer('beam');
  const L = A.project.layers[A.project.layers.length - 1];
  L.params.count = 30; A.renderInspector(); A.engine.render();
  const heads = [...document.querySelectorAll('#inspector h3, #inspector .grp, #inspector .group-title')].map((x) => x.textContent);
  const firstGroup = R.modules.beam.schema[0].group;
  return (old.placement === 'faces' && L.params.placement === 'even' && firstGroup === '빠른 조절' && document.querySelector('#inspector').textContent.includes('조명 줄 수')) || { old: old.placement, now: L.params.placement, heads };
});

await step('색 흔들림: 시간에 따라 색이 바뀌고, 같은 시각은 늘 같은 색', async () => {
  const A = window.app, E = A.engine, R = window.RL;
  window.confirm = () => true; A.newProject(); A.addLayer('surface');
  const L = A.project.layers[A.project.layers.length - 1];
  L.cwAmt = 0.8; L.cwPeriod = 2; L.cwDim = 0.2;
  const Ls = E.layers.find((x) => x.id === L.id) || { def: L };
  const c1 = E.evalLayer(Ls, 1).colors.join(), c2 = E.evalLayer(Ls, 4).colors.join(), c1b = E.evalLayer(Ls, 1).colors.join();
  L.cwAmt = 0; L.cwDim = 0;
  const off = E.evalLayer(Ls, 4).colors.join(), base = L.params.colors.join();
  const hasGroup = R.layerCommonSchema.filter((s) => s.group === '색 흔들림').length === 5;
  return (c1 !== c2 && c1 === c1b && off === base && hasGroup) || { c1, c2, c1b, off, base };
});

await step('가로지르기: 예전 씬은 하나의 흐름, 새 라인은 가상 중심선', async () => {
  const A = window.app, R = window.RL;
  const old = A.normalize({ layers: [{ id: 'a', type: 'line', params: { mode: 'streak' } }] }).layers[0].params;
  const fresh = R.newLayer('line').params;
  return (old.flowMode === 'classic' && fresh.flowMode === 'multi' && fresh.guideCount === 3) || { old: old.flowMode, fresh: fresh.flowMode };
});

await step('인스펙터: 선택을 바꾸면 그에 딸린 항목 잠김이 바로 풀림', async () => {
  const A = window.app;
  window.confirm = () => true; A.newProject(); A.addLayer('line');
  const L = A.project.layers[A.project.layers.length - 1]; L.params.mode = 'streak'; L.params.flowMode = 'classic'; A.renderInspector();
  const locked = () => [...document.querySelectorAll('#inspector .locked')].filter((r) => r.textContent.includes('가상 중심선 수')).length;
  const before = locked();
  const sel = [...document.querySelectorAll('#inspector select')].find((x) => [...x.options].some((o) => o.value === 'multi'));
  sel.value = 'multi'; sel.dispatchEvent(new Event('change', { bubbles: true }));
  return (before === 1 && locked() === 0) || { before, after: locked() };
});

await step('라인 제어점 너울: 박자마다 위·아래가 뒤집히고 그 사이는 부드럽게', async () => {
  const A = window.app;
  window.confirm = () => true; A.newProject();
  A.addLayer('line');
  const L = A.project.layers[A.project.layers.length - 1];
  if (L.params.eqStyle !== 'points' || L.params.join !== 'seamless') return 'new layer defaults ' + L.params.eqStyle + ' ' + L.params.join;
  Object.assign(L.params, { count: 1, noise: 0, ptCount: 5, ptPattern: 'same', bpm: 120, ptGlide: 0.3, ptVar: 0, baseY: 0.5, amp: 0.2 });
  A.engine.reset();
  const inst = () => A.engine.layers.find((x) => x.id === L.id).inst;
  const yMid = () => { const p = inst().polys[0].pts, m = p.length / 2, k = Math.floor(m / 2); return p[k * 2 + 1]; };
  const ys = [];
  for (let f = 1; f <= 60; f++) { A.engine.stepFrame(); ys.push(yMid()); }
  const fps = A.project.fps, at = (t) => ys[Math.round(t * fps) - 1];
  const up = at(0.45) - 0.5, down = at(0.95) - 0.5, maxJump = Math.max(...ys.slice(1).map((y, i) => Math.abs(y - ys[i])));
  return (up > 0.15 && down < -0.15 && maxJump < 0.1)   // 0.4 높이를 0.3초 동안 — 한 프레임에 0.1 넘게 튀면 움찔 || { up, down, maxJump };
});

await step('새 프로젝트 → 프리셋 불러오기', async () => {
  const A = window.app, R = window.RL;
  window.confirm = () => true;
  A.newProject();
  if (A.project.layers.length) return 'new';
  A.loadProject(R.presets.s1_2.make(), true);
  return A.project.layers.length > 0 || 'preset';
});

await browser.close();
for (const [ok, name, why] of results) console.log((ok ? '  통과  ' : '  실패  ') + name + (why ? '\n        ' + why.replace(/\n/g, '\n        ') : ''));
const bad = results.filter((r) => !r[0]).length;
console.log(bad ? `화면 검사 실패 ${bad}건` : `화면 검사 통과 (${results.length}개)`);
process.exit(bad ? 1 : 0);
