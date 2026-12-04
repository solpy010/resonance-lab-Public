// 타격 「쓰윽」 — 박자·마커 타격마다 값이 목표로 부드럽게 미끄러지는 공통 장치 (파장·도트·면 레이어).
// 타격 k 의 목표는 레이어가 정하고(위·아래 번갈아 등), 이 장치는 직전 값 → 목표를 가속·감속 곡선으로 잇는다.
// 다음 타격이 먼저 오면 그 순간 값에서 이어서 움직여 튀지 않는다. 시간·타격 번호만으로 정해져 결정론 유지.

/** 스키마 항목 — opts: { when, trigger: 기본 '움직이는 때', hasBpm: 레이어에 bpm 항목이 이미 있으면 true, ampLabel } */
export function glideSchema(opts = {}) {
  const base = opts.when || (() => true);
  const on = (P) => base(P) && P.gResp === 'glide';
  const G = '반응 · 쓰윽';
  /** @type {import('../types/rlab').SchemaField[]} */
  const f = [
    { id: 'gResp', when: base, label: '타격 반응', type: 'select', options: [['impulse', '튕김 (타격마다 톡 튐 · 예전)'], ['glide', '쓰윽 (위·아래로 부드럽게 미끄러짐)']], default: 'impulse', group: G, hint: '쓰윽: 띵·동·땡 타격마다 위로 쓰윽 → 아래로 쓰윽 → 위로 쓰윽' },
    { id: 'gTrigger', when: on, label: '움직이는 때', type: 'select', options: [['event', '마커·소리 타격마다'], ['beat', 'BPM 박자마다'], ['both', '박자 + 타격']], default: opts.trigger || 'event', group: G },
  ];
  if (!opts.hasBpm) f.push({ id: 'gBpm', when: (P) => on(P) && P.gTrigger !== 'event', label: 'BPM', type: 'range', min: 40, max: 200, step: 1, default: 120, group: G, key: true });
  f.push(
    { id: 'gEvery', when: (P) => on(P) && P.gTrigger !== 'event', label: '몇 박마다', type: 'range', min: 0.25, max: 8, step: 0.25, default: 1, group: G, key: true },
    { id: 'gPattern', when: on, label: '방향', type: 'select', options: [['alt', '위·아래 번갈아'], ['up', '항상 위(돌출) 쪽'], ['down', '항상 아래(반대) 쪽']], default: 'alt', group: G },
    { id: 'gAmp', when: on, label: opts.ampLabel || '쓰윽 세기', type: 'range', min: 0, max: 3, step: 0.01, default: 1, group: G, key: true },
    { id: 'gGlide', when: on, label: '쓰윽 시간(초)', type: 'range', min: 0.05, max: 3, step: 0.01, default: 0.45, group: G, key: true, hint: '목표까지 미끄러지는 시간. 다음 타격이 먼저 오면 그 자리에서 이어서 움직임' },
    { id: 'gEase', when: on, label: '가속·감속 부드러움', type: 'range', min: 0, max: 1, step: 0.01, default: 0.7, group: G, hint: '0=일정한 속도, 1=천천히 출발해 빨라졌다가 천천히 멈춤' },
    { id: 'gSettle', when: on, label: '타격 사이 제자리 복귀', type: 'range', min: 0, max: 1, step: 0.01, default: 0, group: G, key: true, hint: '0=다음 타격까지 그 위치 유지, 1=쓰윽 뒤 제자리로 천천히 돌아옴' },
  );
  return f;
}

/** 타격 번호 k 의 방향(+1 위 / -1 아래) */
export const glideSign = (k, P) => (P.gPattern === 'up' ? 1 : P.gPattern === 'down' ? -1 : (k % 2 ? -1 : 1));

/** 0..1 결정론 해시 (타격 번호·채널·시드) */
export function glideHash(k, i, seed) {
  let x = (Math.imul(k + 0x9e37, 0x85ebca6b) ^ Math.imul(i + 0x632b, 0xc2b2ae35) ^ (seed | 0)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0; x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0; x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

export class GlideTrack {
  constructor() { this.reset(); }
  reset() { this.hits = []; this.k = 0; this.lastBeat = -1; }
  /** 이번 프레임에 생긴 타격 시각들 — 박자는 정확한 박 시각, 마커는 지금 시각 */
  poll(P, T, evs, bpm) {
    const out = [], trig = P.gTrigger || 'event';
    if (trig !== 'event') {
      const iv = 60 / Math.max(1, bpm || 120) * Math.max(0.25, P.gEvery || 1), b = Math.floor(T / iv + 1e-9);
      if (b > this.lastBeat) { for (let q = Math.max(this.lastBeat + 1, b - 2); q <= b; q++) out.push({ t: q * iv, evs: [] }); this.lastBeat = b; }
    }
    if (trig !== 'beat' && evs.length) out.push({ t: T, evs });
    return out;
  }
  /** 타격 추가: to = 이 타격의 목표 값들(채널 수만큼). 시작값은 그 순간 보이던 값 */
  add(t, to, P) {
    const from = new Float32Array(to.length);
    this.sample(t, P, from);
    const k = this.k++;
    this.hits.push({ t, k, from, to });
    if (this.hits.length > 24) this.hits.shift();
    return k;
  }
  /** 다음에 추가될 타격 번호 */
  get next() { return this.k; }
  /** 시각 t 의 값들을 out 에 (채널 수 = out.length) */
  sample(t, P, out) {
    const H = this.hits; let j = H.length - 1;
    while (j >= 0 && H[j].t > t) j--;
    if (j < 0) { out.fill(0); return out; }
    const h = H[j], g = Math.max(0.01, P.gGlide ?? 0.45), dt = t - h.t, u = Math.min(1, Math.max(0, dt / g));
    const sm = u * u * u * (u * (u * 6 - 15) + 10), e = u + (P.gEase ?? 0.7) * (sm - u);
    const settle = (P.gSettle || 0) > 0 && dt > g ? Math.exp(-(dt - g) * P.gSettle * 3) : -1;
    const n = Math.min(out.length, h.to.length);
    for (let i = 0; i < n; i++) out[i] = settle >= 0 ? h.to[i] * settle : (h.from[i] ?? 0) + (h.to[i] - (h.from[i] ?? 0)) * e;
    for (let i = n; i < out.length; i++) out[i] = 0;
    return out;
  }
}
