// 회귀 검사 — 프리셋을 고정 조건으로 렌더해 기준 프레임(tests/golden.json)과 비교하고, 결정론(같은 조건 = 같은 프레임)을 확인한다.
//   node tests/regress.mjs            검사 (app/RESONANCE_LAB.html 기준 — 먼저 node build.mjs)
//   node tests/regress.mjs --update   기준 프레임 다시 저장 (의도한 화면 변경일 때만)
//   CHROME_PATH=... 로 크롬 경로 지정 가능. 렌더는 항상 SwiftShader(CPU)로 해서 PC·GPU가 달라도 같은 결과를 낸다.
/* global window, document, RL, app -- page.evaluate 안에서 브라우저 쪽 이름 */
import fs from 'fs';
import zlib from 'zlib';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'app/RESONANCE_LAB.html');
const GOLD = path.join(ROOT, 'tests/golden.json');
const UPDATE = process.argv.includes('--update');
// 기본: 해시가 다르면 실패 (같은 크롬 + SwiftShader 면 비트 단위로 같음).
// RLAB_LOOSE=1: 크롬 버전이 달라 생기는 미세 차(평균 픽셀 차 TOL 이하)는 통과
// RLAB_GOLDEN=report: 기준 프레임과 다른 것은 실패로 보지 않고 차이만 보고 (크롬 버전이 다른 자동 검사 서버용).
//   이때도 결정론(같은 조건 두 번 렌더가 같은지)·하얀 화면·페이지 오류는 실패. 유체처럼 누적되는 시뮬레이션은
//   크롬·SwiftShader 버전이 바뀌면 작은 부동소수 차이가 시간이 갈수록 커지므로 서버마다 기준을 맞출 수 없다.
// RLAB_DIFF_DIR=<폴더>: 실패한 케이스마다 [기준 | 지금] 축소본을 PNG 로 저장 (자동 검사에서 원인 확인용)
const LOOSE = !!process.env.RLAB_LOOSE, REPORT = process.env.RLAB_GOLDEN === 'report', TOL = 0.5, DIFF_DIR = process.env.RLAB_DIFF_DIR || '';
// 의존성 없는 PNG 저장 (RGBA 8bit)
function writePng(file, w, h, rgba) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'ascii'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
function saveDiff(id, g, a) {
  if (!DIFF_DIR) return;
  fs.mkdirSync(DIFF_DIR, { recursive: true });
  const L = g ? Buffer.from(g.thumb, 'base64') : null, R = Buffer.from(a.thumb, 'base64'), w = a.w, h = a.h, out = new Uint8Array((w * 2 + 4) * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 2 + 4; x++) {
    const d = (y * (w * 2 + 4) + x) * 4, src = x < w ? L : x >= w + 4 ? R : null, sx = x < w ? x : x - w - 4;
    if (src && src.length === w * h * 4) for (let c = 0; c < 4; c++) out[d + c] = src[(y * w + sx) * 4 + c];
    else { out[d] = 255; out[d + 3] = 255; }
  }
  writePng(path.join(DIFF_DIR, id.replace(/[^\w.-]+/g, '_') + '.png'), w * 2 + 4, h, out);
}
const W = +(process.env.RLAB_W || 640);   // 렌더 폭(px) — 문서 크기는 유지하고 배율로 줄임
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const TIMES = [0.5, 2.0, 4.0];

const CHROME = process.env.CHROME_PATH || [
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));

// 리듬게임 다중참여 경로도 검사하도록 추가 케이스
const EXTRA = {
  rg_crowd: { base: 'rg_bass', rhythm: { crowd: 60, crowdRate: 0.6, crowdSync: 0.3, crowdFree: 0.4, fxCat: 'all', sizeRand: 1, sizeVar: 0.8 } },
  rg_classic: { base: 'rg_bass', rhythm: { effectType: 'random', crowd: 20 } },
  // set: 레이어 종류별로 값 덮어쓰기
  ln_points: { base: 's1_4', set: { line: { eqStyle: 'points', join: 'seamless', ptCount: 9, ptPattern: 'zigzag', ptBillow: 1.6 } } },   // 리듬선 제어점 너울
  ln_same: { base: 's1_4', set: { line: { eqStyle: 'points', join: 'seamless', ptPattern: 'same', ptCurve: 0.4, ptSettle: 0.5 } } },
  sf_wide: { base: 's1_5', set: { surface: { width: 2.6, widthVar: 0.2 } } },                                                           // 면 겹침 (폭 > 1)
  dt_heights: { base: 's1_3', set: { dot: { hitYMode: 'random', hitY: 0.5, hitYRange: 0.9 } } },                                         // 도트 타격 높이 골고루
  gl_dot: { base: 's1_3', set: { dot: { gResp: 'glide', hitYMode: 'alt', hitYRange: 0.7 } } },                                            // 쓰윽 — 도트
  gl_wave: { base: 's1_4', set: { wave: { gResp: 'glide' } } },                                                                         // 쓰윽 — 파장(crest)
  gl_surf: { base: 's1_5', set: { surface: { gResp: 'glide', gShape: 0.6 } } },                                                         // 쓰윽 — 면(박자)
  bm_many: { base: 's1_1', set: { beam: { placement: 'even', count: 24, brightVar: 0.7 } } },                                              // 조명 줄 수·밝기 편차
  st_multi: { base: 's1_6', set: { line: { flowMode: 'multi', guideCount: 4 } } },                                                      // 가로지르기 가상 중심선 4개
  st_free: { base: 's1_6', set: { line: { flowMode: 'free' } } },                                                                       // 가로지르기 자유 흐름
  cw_surf: { base: 's1_5', common: { surface: { cwAmt: 0.7, cwPeriod: 2, cwDim: 0.3 } } },                                              // 색 흔들림
};

async function main() {
  if (!fs.existsSync(HTML)) throw new Error('app/RESONANCE_LAB.html 없음 — 먼저 node build.mjs');
  if (!CHROME) throw new Error('크롬/엣지를 찾지 못했습니다 — CHROME_PATH 를 지정하세요');
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(HTML).href);
  await page.waitForFunction(() => window.app && window.RL && RL.presets);

  const cases = await page.evaluate(({ TIMES, EXTRA }) => {
    const out = [];
    for (const k of Object.keys(RL.presets)) if (k !== 'empty') for (const t of TIMES) out.push([k, t]);
    for (const k of Object.keys(EXTRA)) for (const t of TIMES) out.push([k, t]);
    return out;
  }, { TIMES, EXTRA }).then((c) => ONLY ? c.filter(([k]) => ONLY.split(',').includes(k)) : c);

  // 한 케이스 렌더: UI와 분리된 엔진, 고정 레이어 ID, 고정 해상도
  const render = (k, t) => page.evaluate(async ({ k, t, W, EXTRA }) => {
    const ex = EXTRA[k], key = ex ? ex.base : k;
    const p = RL.presets[key].make();
    p.layers.forEach((l, i) => {
      l.id = 'T' + i;
      if (ex && ex.rhythm && l.type === 'rhythm') Object.assign(l.params, ex.rhythm);
      if (ex && ex.set && ex.set[l.type]) Object.assign(l.params, ex.set[l.type]);
      if (ex && ex.common && ex.common[l.type]) Object.assign(l, ex.common[l.type]);
    });
    const P = app.normalize(p);
    const E = new RL.Engine(document.createElement('canvas'));
    E.scale = Math.min(1, W / P.width);        // 문서 크기는 그대로, 미리보기처럼 렌더 배율만 낮춤
    E.load(P);
    await E.assetsReady();
    E.reset();
    const f = Math.max(1, Math.min(Math.round(t * P.fps), Math.round(P.duration * P.fps)));
    while (E.frame < f) E.stepFrame();
    E.render();
    const px = E.readFrame(), rw = E.rw, rh = E.rh;
    let hash = 2166136261;
    for (let i = 0; i < px.length; i++) hash = Math.imul(hash ^ px[i], 16777619) >>> 0;
    // 비교용 축소본 (160px 폭, 칸 평균 — 작은 이펙트도 반영됨)
    const tw = Math.min(160, rw), th = Math.max(8, Math.round(tw * rh / rw)), thumb = new Uint8Array(tw * th * 4), acc = new Float64Array(tw * th * 5);
    for (let y = 0; y < rh; y++) { const ty = Math.min(th - 1, Math.floor(y * th / rh)); for (let x = 0; x < rw; x++) {
      const tx = Math.min(tw - 1, Math.floor(x * tw / rw)), s = (y * rw + x) * 4, d = (ty * tw + tx) * 5;
      for (let c = 0; c < 4; c++) acc[d + c] += px[s + c]; acc[d + 4]++; } }
    for (let i = 0; i < tw * th; i++) for (let c = 0; c < 4; c++) thumb[i * 4 + c] = Math.round(acc[i * 5 + c] / Math.max(1, acc[i * 5 + 4]));
    E.gl.getExtension('WEBGL_lose_context')?.loseContext();
    let bin = ''; for (const b of thumb) bin += String.fromCharCode(b);
    return { hash: hash.toString(16), w: tw, h: th, thumb: btoa(bin) };
  }, { k, t, W, EXTRA });

  const gold = fs.existsSync(GOLD) ? JSON.parse(fs.readFileSync(GOLD, 'utf8')) : {};
  const next = {};
  let fail = 0, warn = 0, diffs = 0;
  const diff = (a, b) => { const x = Buffer.from(a, 'base64'), y = Buffer.from(b, 'base64'); if (x.length !== y.length) return 255; let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s / x.length; };

  for (const [k, t] of cases) {
    const id = `${k}@${t}`;
    const a = await render(k, t), b = await render(k, t);
    let status = 'ok', note = '';
    if (a.hash !== b.hash) { status = 'FAIL'; note = '결정론 깨짐 — 같은 조건 두 번 렌더가 다름'; }
    else if (!UPDATE && gold[id]) {
      if (gold[id].hash !== a.hash) {
        const d = diff(gold[id].thumb, a.thumb);
        if (LOOSE && d <= TOL) { status = 'warn'; note = `미세 차 ${d.toFixed(3)} (느슨한 모드 통과)`; }
        else if (REPORT) { status = 'diff'; note = `기준과 다름 (평균 픽셀 차 ${d.toFixed(3)}) — 보고만`; saveDiff(id, gold[id], a); }
        else { status = 'FAIL'; note = `기준과 다름 (평균 픽셀 차 ${d.toFixed(3)})`; }
      }
    } else if (!UPDATE) { status = 'new'; note = '기준 없음'; }
    if (status === 'FAIL') { fail++; saveDiff(id, gold[id], a); } if (status === 'warn') warn++; if (status === 'diff') diffs++;
    next[id] = a;
    const tb = Buffer.from(a.thumb, 'base64'); let lum = 0; for (let i = 0; i < tb.length; i += 4) lum += tb[i] + tb[i + 1] + tb[i + 2];
    lum /= tb.length / 4 * 3;
    if (lum > 250) { status = 'FAIL'; note += ' 화면이 거의 하얌(렌더 이상)'; fail++; }
    console.log(`${status.padEnd(4)} ${id.padEnd(16)} ${a.hash.padStart(8)} 밝기 ${lum.toFixed(0).padStart(3)} ${note}`);
  }
  await browser.close();
  if (errors.length) { console.log('페이지 오류:', errors.slice(0, 5)); fail++; }
  // --only 와 함께 쓰면 그 케이스만 바꾸고 나머지 기준은 그대로 둔다
  if (UPDATE) { const out = ONLY ? Object.assign({}, gold, next) : next; fs.writeFileSync(GOLD, JSON.stringify(out, null, 0)); console.log(`기준 프레임 ${Object.keys(next).length}개 갱신 (전체 ${Object.keys(out).length}개) → tests/golden.json`); return; }
  console.log(`\n${cases.length}개 중 실패 ${fail}${LOOSE ? `, 미세 차 통과 ${warn}` : ''}${REPORT ? `, 기준과 다름(보고) ${diffs}` : ''}`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
