'use strict';
import { RL } from './core/rl.js';
import * as webgl from './gl.js';
import * as batches from './batch.js';
import * as eng from './engine.js';
import * as registry from './core/registry.js';
// LINE — 리듬선(가로 요동) / 가로지르기(시작 면→끝 면, 속도) / 낙하 스크래치. 네온 관 모델 렌더.
// 선의 현재 위치·속도를 engine.colliders에 공개 → 기하 물리 도형이 부딪혀 튕긴다.

registry.modules.line = {
  label: '라인', icon: '∿', blend: 'add',
  schema: [
    { id: 'mode', rerender: true, label: '방식', type: 'select', options: [['eq', '리듬선(진폭·진동)'], ['streak', '가로지르기(속도)'], ['rain', '선운동 스크래치(가로·세로)']], default: 'eq', group: '형태' },
    { id: 'eqStyle', rerender: true, when: (P) => P.mode === 'eq', label: '리듬선 움직임', type: 'select', options: [['points', '제어점 너울 (타격마다 위·아래로 쓰윽)'], ['dance', '너울 춤 (BPM에 맞춰 흐름)'], ['classic', '면별 진동 (구버전)']], default: 'points', group: '형태', hint: '제어점 너울: 선 위 점들이 박자·타격마다 위·아래로 부드럽게 미끄러지고 점 사이는 곡선으로 이어짐. 너울 춤: 물결 언덕이 박자에 맞춰 부풀며 흘러감. 구버전: 면마다 정해진 횟수로 위아래 진동' },
    { id: 'count', when: (P) => P.mode === 'eq', label: '선 수', type: 'range', min: 1, max: 80, step: 1, default: 3, group: '형태' },
    { id: 'baseY', when: (P) => P.mode === 'eq', label: '기준 높이', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5, group: '형태', key: true },
    { id: 'spacing', when: (P) => P.mode === 'eq', label: '선 간격', type: 'range', min: 0, max: 0.4, step: 0.005, default: 0.04, group: '형태', key: true },
    { id: 'amp', when: (P) => P.mode === 'eq', label: '진폭', type: 'range', min: 0, max: 0.5, step: 0.005, default: 0.12, group: '움직임', key: true },
    { id: 'faceCounts', when: (P) => P.mode === 'eq' && P.eqStyle === 'classic', label: '면별 요동 횟수 (A,B,C…)', type: 'text', default: '5,3,1,5,3,1', group: '움직임', hint: '연출안 1_4: A 5회·B 3회·C 1회' },
    { id: 'oscSpeed', when: (P) => P.mode === 'eq' && P.eqStyle === 'classic', label: '요동 속도(Hz)', type: 'range', min: 0, max: 6, step: 0.01, default: 0.8, group: '움직임', key: true },
    { id: 'bpm', when: (P) => P.mode === 'eq' && P.eqStyle !== 'classic', label: 'BPM (큐시트 템포)', type: 'range', min: 40, max: 200, step: 1, default: 120, group: '움직임', key: true, hint: '박자마다 물결이 부풀고, 박자 흐름에 맞춰 언덕이 좌우로 너울거림' },
    { id: 'waves', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '물결 언덕 수(전체 폭)', type: 'range', min: 0.5, max: 16, step: 0.1, default: 3, group: '움직임', key: true, hint: '360° 연결이면 정수로 맞춰 이음새 없이 이어짐' },
    { id: 'travel', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '흐름 속도(언덕/박자)', type: 'range', min: -1, max: 1, step: 0.005, default: 0.06, group: '움직임', key: true, hint: '물결이 옆으로 흘러가는 속도. 0이면 제자리에서 너울만' },
    { id: 'beatAmt', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '박자 부풂', type: 'range', min: 0, max: 1, step: 0.01, default: 0.45, group: '움직임', key: true, hint: '박자마다 언덕이 부드럽게 솟았다 가라앉는 정도' },
    { id: 'groove', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '그루브(좌우 흔들림)', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5, group: '움직임', key: true, hint: '2박마다 물결이 좌우로 몸을 흔드는 정도' },
    { id: 'morph', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '모양 변화', type: 'range', min: 0, max: 1, step: 0.01, default: 0.55, group: '움직임', key: true, hint: '언덕 높이·간격이 천천히 바뀌며 같은 모양이 반복되지 않게' },
    { id: 'morphBeats', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '모양 변화 주기(박)', type: 'range', min: 2, max: 64, step: 1, default: 16, group: '움직임' },
    { id: 'bell', when: (P) => P.mode === 'eq' && P.eqStyle === 'dance', label: '언덕 모양(0 사인 ↔ 1 종 모양)', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5, group: '움직임', key: true, hint: '1에 가까울수록 바닥은 평평하고 언덕만 솟는 종 모양' },
    { id: 'fan', when: (P) => P.mode === 'eq' && P.eqStyle !== 'classic', label: '언덕에서 선 벌어짐', type: 'range', min: 0, max: 1, step: 0.01, default: 0.55, group: '움직임', key: true, hint: '여러 가닥이 언덕 꼭대기에서 부채처럼 벌어지고 골에서 모임' },
    // 제어점 너울: 선 위 N개의 점이 타격(박자·마커)마다 위·아래 목표로 부드럽게 미끄러지고, 점 사이는 곡선으로 잇는다
    { id: 'ptTrigger', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '움직이는 때', type: 'select', options: [['beat', 'BPM 박자마다'], ['event', '마커·소리 타격마다'], ['both', '박자 + 타격']], default: 'beat', group: '움직임', hint: '띵·동·땡 마커에 맞추려면 「마커·소리 타격마다」' },
    { id: 'ptEvery', when: (P) => P.mode === 'eq' && P.eqStyle === 'points' && P.ptTrigger !== 'event', label: '몇 박마다', type: 'range', min: 0.25, max: 8, step: 0.25, default: 1, group: '움직임', key: true },
    { id: 'ptCount', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '제어점 수', type: 'range', min: 3, max: 48, step: 1, default: 7, group: '움직임', key: true, hint: '선을 이루는 점 개수 — 많을수록 굽이가 잘게 나뉨' },
    { id: 'ptPattern', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '위·아래 배치', type: 'select', options: [['zigzag', '이웃 점 번갈아 (파도)'], ['same', '모든 점 함께 (선 전체가 위↔아래)'], ['random', '점마다 무작위']], default: 'zigzag', group: '움직임', hint: '타격마다 방향이 뒤집혀 위로 쓰윽 → 아래로 쓰윽' },
    { id: 'ptVar', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '점별 진폭 편차', type: 'range', min: 0, max: 1, step: 0.01, default: 0.55, group: '움직임', key: true, hint: '0=모든 점이 같은 높이, 1=점마다·타격마다 높이가 크게 다름' },
    { id: 'ptGlide', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '쓰윽 시간(초)', type: 'range', min: 0.05, max: 3, step: 0.01, default: 0.45, group: '움직임', key: true, hint: '목표 높이까지 미끄러지는 시간. 다음 타격이 먼저 오면 그 자리에서 이어서 움직임' },
    { id: 'ptEase', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '가속·감속 부드러움', type: 'range', min: 0, max: 1, step: 0.01, default: 0.7, group: '움직임', hint: '0=일정한 속도, 1=천천히 출발해 빨라졌다가 천천히 멈춤' },
    { id: 'ptSettle', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '타격 사이 기준선 복귀', type: 'range', min: 0, max: 1, step: 0.01, default: 0, group: '움직임', key: true, hint: '0=다음 타격까지 그 높이 유지, 1=쓰윽 뒤 기준선으로 천천히 돌아옴' },
    { id: 'ptCurve', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '선 곡률 (0 직선 ↔ 1 곡선)', type: 'range', min: 0, max: 1, step: 0.01, default: 1, group: '움직임', key: true, hint: '0=점과 점을 곧게 잇는 꺾은선(정직), 1=점을 부드럽게 지나는 곡선' },
    { id: 'ptBillow', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '너울짐 최대(오버슈트)', type: 'range', min: 0, max: 3, step: 0.01, default: 1, group: '움직임', key: true, hint: '곡선이 점을 지나며 바깥으로 부푸는 정도. 1=기본 곡선, 2~3=크게 출렁' },
    { id: 'ptEnds', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '양 끝 점 기준선에 고정', type: 'bool', default: true, group: '움직임', hint: '360° 연결이면 무시(고리로 이어짐)' },
    { id: 'ptLag', when: (P) => P.mode === 'eq' && P.eqStyle === 'points', label: '가닥 따라오기 지연(초)', type: 'range', min: 0, max: 0.5, step: 0.005, default: 0.05, group: '움직임', hint: '선이 여러 가닥이면 뒤 가닥이 이만큼 늦게 따라와 띠처럼 보임' },
    { id: 'phaseStep', when: (P) => P.mode === 'eq' && P.eqStyle !== 'points', label: '선 간 위상차', type: 'range', min: 0, max: 3.14, step: 0.01, default: 0.6, group: '움직임' },
    { id: 'noise', when: (P) => P.mode === 'eq', label: '거칠기', type: 'range', min: 0, max: 1.5, step: 0.01, default: 0.2, group: '움직임', key: true },
    { id: 'noiseSpeed', when: (P) => P.mode === 'eq', label: '거칠기 흐름 속도', type: 'range', min: 0, max: 6, step: 0.01, default: 0.8, group: '움직임', key: true },
    { id: 'sync', when: (P) => P.mode !== 'rain', label: '흐름 싱크(0 따로 ↔ 1 통일)', type: 'range', min: 0, max: 1, step: 0.01, default: 0, group: '움직임', key: true, hint: '0=선들이 완전히 따로, 1=하나의 중심 운동으로 밀집. 가로지르기·리듬선에 적용' },
    { id: 'pulseSpeed', when: (P) => P.mode === 'eq' && P.eqStyle !== 'points', label: '이벤트 펄스 전파 속도', type: 'range', min: 0, max: 3, step: 0.01, default: 0.9, group: '반응' },
    { id: 'pulseAmp', when: (P) => P.mode === 'eq' && P.eqStyle !== 'points', label: '이벤트 펄스 높이', type: 'range', min: 0, max: 0.6, step: 0.005, default: 0.15, group: '반응' },
    { id: 'pulseWidth', when: (P) => P.mode === 'eq' && P.eqStyle !== 'points', label: '이벤트 펄스 폭', type: 'range', min: 0.005, max: 0.3, step: 0.005, default: 0.04, group: '반응' },
    // streak
    { id: 'from', when: (P) => P.mode === 'streak', label: '시작 면 (A~F / 랜덤)', type: 'text', default: 'A', group: '가로지르기', hint: '여러 개 쓰면 그중 무작위: 예) A,B  ·  "랜덤"은 모든 면' },
    { id: 'to', when: (P) => P.mode === 'streak', label: '끝 면 (A~F / 랜덤)', type: 'text', default: 'F', group: '가로지르기' },
    { id: 'flowMode', when: (P) => P.mode === 'streak', label: '흐름 길', type: 'select', options: [['multi', '가상 중심선 여러 개'], ['free', '자유 흐름 (선마다 제 길)'], ['classic', '하나의 흐름 (예전)']], default: 'multi', group: '가로지르기', hint: '가상 중심선: 너울대는 보이지 않는 선 몇 개를 따라 흐름 · 자유: 선마다 따로 굽이침 · 예전: 시작·끝 높이와 휘어짐·물결로만' },
    { id: 'guideCount', when: (P) => P.mode === 'streak' && P.flowMode === 'multi', label: '가상 중심선 수', type: 'range', min: 1, max: 16, step: 1, default: 3, group: '가로지르기', key: true, hint: '높이 범위 안에 고르게 놓이고, 선마다 하나를 골라 그 길을 따라 흐름' },
    { id: 'guideSpread', when: (P) => P.mode === 'streak' && P.flowMode === 'multi', label: '중심선 주변 퍼짐', type: 'range', min: 0, max: 0.3, step: 0.002, default: 0.035, group: '가로지르기', key: true, hint: '0=중심선에 딱 붙어 흐름 (흐름 싱크를 올리면 더 모임)' },
    { id: 'guideWave', when: (P) => P.mode === 'streak' && P.flowMode !== 'classic', label: '흐름 길 너울 크기', type: 'range', min: 0, max: 0.4, step: 0.002, default: 0.14, group: '가로지르기', key: true },
    { id: 'guideFreq', when: (P) => P.mode === 'streak' && P.flowMode !== 'classic', label: '흐름 길 굽이 수', type: 'range', min: 0.1, max: 10, step: 0.05, default: 1.5, group: '가로지르기', key: true },
    { id: 'guideSpeed', when: (P) => P.mode === 'streak' && P.flowMode !== 'classic', label: '흐름 길 움직임 속도', type: 'range', min: 0, max: 2, step: 0.01, default: 0.25, group: '가로지르기', key: true, hint: '너울 모양이 시간에 따라 바뀌는 빠르기 (0=고정된 길)' },
    { id: 'streakRate', when: (P) => P.mode === 'streak', label: '초당 발사', type: 'range', min: 0, max: 60, step: 0.1, default: 3, group: '가로지르기', key: true },
    { id: 'streakSpeed', when: (P) => P.mode === 'streak', label: '속도(화면 폭/초)', type: 'range', min: 0.02, max: 6, step: 0.01, default: 0.9, group: '가로지르기', key: true },
    { id: 'speedVar', when: (P) => P.mode === 'streak', label: '속도 편차', type: 'range', min: 0, max: 1, step: 0.01, default: 0.3, group: '가로지르기' },
    { id: 'streakLen', when: (P) => P.mode === 'streak', label: '꼬리 길이(화면 폭 대비)', type: 'range', min: 0.01, max: 1, step: 0.005, default: 0.18, group: '가로지르기', key: true },
    { id: 'yMin', when: (P) => P.mode === 'streak', label: '높이 범위 아래', type: 'range', min: 0, max: 1, step: 0.01, default: 0.15, group: '가로지르기' },
    { id: 'yMax', when: (P) => P.mode === 'streak', label: '높이 범위 위', type: 'range', min: 0, max: 1, step: 0.01, default: 0.85, group: '가로지르기' },
    { id: 'arc', when: (P) => P.mode === 'streak', label: '궤적 휘어짐', type: 'range', min: -0.6, max: 0.6, step: 0.005, default: 0.08, group: '가로지르기', key: true },
    { id: 'wave', when: (P) => P.mode === 'streak' && P.flowMode === 'classic', label: '궤적 물결', type: 'range', min: 0, max: 0.3, step: 0.002, default: 0.02, group: '가로지르기', key: true },
    { id: 'waveFreq', when: (P) => P.mode === 'streak' && P.flowMode === 'classic', label: '물결 수', type: 'range', min: 0.1, max: 20, step: 0.1, default: 3, group: '가로지르기' },
    { id: 'taper', when: (P) => P.mode === 'streak', label: '꼬리 페이드', type: 'range', min: 0, max: 3, step: 0.01, default: 1.2, group: '가로지르기' },
    { id: 'headGlow', when: (P) => P.mode === 'streak', label: '머리 광채', type: 'range', min: 0, max: 3, step: 0.01, default: 1, group: '가로지르기' },
    { id: 'finish', when: (P) => P.mode === 'streak', label: '도착 머리 페이드', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5, group: '가로지르기', hint: '끝 면 랜덤 위치에 도달하면 광채 머리가 이만큼 부드럽게 페이드아웃되며 마무리(0=툭 꺼짐, 1=길게 사라짐)' },
    { id: 'startMargin', when: (P) => P.mode === 'streak', label: '면 안쪽 랜덤 여백', type: 'range', min: 0, max: 0.45, step: 0.01, default: 0.12, group: '가로지르기', hint: '시작·끝 면 영역 안에서 가장자리를 피해 무작위 출발/도달하는 여백' },
    { id: 'streakBurst', when: (P) => P.mode === 'streak', label: '마커당 발사', type: 'range', min: 0, max: 40, step: 1, default: 4, group: '가로지르기' },
    // scratch (line-motion: any direction)
    { id: 'flowDir', rerender: true, when: (P) => P.mode === 'rain', label: '흐름 방향', type: 'select', options: [['down', '아래로 ↓'], ['up', '위로 ↑'], ['right', '오른쪽 →'], ['left', '왼쪽 ←']], default: 'down', group: '스크래치', hint: '선운동 스크래치가 흐르는 방향 — 세로(위/아래)·가로(좌/우) 모두 가능' },
    { id: 'rainRate', when: (P) => P.mode === 'rain', label: '스크래치 생성(초당)', type: 'range', min: 0, max: 400, step: 1, default: 40, group: '스크래치' },
    { id: 'rainLen', when: (P) => P.mode === 'rain', label: '스크래치 길이', type: 'range', min: 0.02, max: 1.5, step: 0.01, default: 0.35, group: '스크래치' },
    { id: 'rainSpeed', when: (P) => P.mode === 'rain', label: '흐름 속도', type: 'range', min: 0.05, max: 5, step: 0.01, default: 1.4, group: '스크래치' },
    { id: 'rainAngle', when: (P) => P.mode === 'rain', label: '선 기울기(도)', type: 'range', min: -60, max: 60, step: 1, default: 0, group: '스크래치', hint: '스크래치 선 자체의 기울기(흐름 방향과 별개)' },
    { id: 'rainSpread', when: (P) => P.mode === 'rain', label: '퍼짐 범위', type: 'range', min: 0, max: 1, step: 0.01, default: 1, group: '스크래치', hint: '생성 위치가 퍼지는 폭(흐름과 수직 방향)' },
    { id: 'rainBurst', when: (P) => P.mode === 'rain', label: '이벤트당 생성', type: 'range', min: 0, max: 200, step: 1, default: 20, group: '스크래치' },
    // material
    { id: 'style', label: '선 재질', type: 'select', options: [['neon', '네온(빛)'], ['tube', '튜브(입체 원통)'], ['ribbon', '리본(납작한 띠)'], ['brush', '붓 터치'], ['flat', '평면(매트)'], ['beads', '구슬 연결']], default: 'neon', group: '물성', hint: '빛 이외의 입체·평면 재질. 레이어 합성(곱하기·하드라이트 등)과 함께 쓰면 효과적' },
    { id: 'join', label: '선 이음 처리', type: 'select', options: [['seamless', '매끈하게 (점 무늬 없음)'], ['legacy', '예전 방식 (이음점이 겹쳐 밝음 · 점 무늬)']], default: 'seamless', group: '물성', hint: '선은 짧은 조각을 이어 그립니다. 예전 방식은 이음점마다 빛이 겹쳐 구슬처럼 보였고, 매끈하게는 겹침 없이 한 줄로 흐릅니다. 예전에 만든 리듬선은 모양을 지키려고 예전 방식으로 열림' },
    { id: 'core', label: '선 두께(px)', type: 'range', min: 0.5, max: 80, step: 0.1, default: 3, group: '물성', key: true },
    { id: 'coreVar', label: '두께 편차', type: 'range', min: 0, max: 1, step: 0.01, default: 0.3, group: '물성', hint: '선마다 두께를 무작위로 가감(0=모두 같은 두께)' },
    { id: 'halo', label: '확산(px)', type: 'range', min: 0, max: 80, step: 0.5, default: 10, group: '물성', key: true },
    { id: 'white', label: '코어 백열 / 하이라이트', type: 'range', min: 0, max: 1, step: 0.01, default: 0.55, group: '물성' },
    { id: 'bloom', label: '재질 선 주변 빛', type: 'range', min: 0, max: 1, step: 0.01, default: 0, group: '물성', hint: '튜브·리본 등 빛이 아닌 재질에 은은한 발광 추가' },
    { id: 'shadow', label: '그림자', type: 'range', min: 0, max: 1, step: 0.01, default: 0, group: '물성', key: true, hint: '선 아래 어두운 그림자 → 바닥에서 떠 있는 깊이감(일반 합성일 때 잘 보임)' },
    { id: 'shadowX', label: '그림자 거리 X(px)', type: 'range', min: -80, max: 80, step: 1, default: 6, group: '물성' },
    { id: 'shadowY', label: '그림자 거리 Y(px)', type: 'range', min: -80, max: 80, step: 1, default: -10, group: '물성' },
    { id: 'shadowBlur', label: '그림자 번짐(px)', type: 'range', min: 0, max: 80, step: 0.5, default: 14, group: '물성' },
    { id: 'echo', label: '시간 잔상 개수', type: 'range', min: 0, max: 8, step: 1, default: 0, group: '물성', hint: '지나간 모양을 겹겹이 남겨 층을 만듦(리듬선)' },
    { id: 'echoGap', label: '잔상 간격(프레임)', type: 'range', min: 1, max: 20, step: 1, default: 4, group: '물성' },
    { id: 'echoFade', label: '잔상 감쇠', type: 'range', min: 0.1, max: 0.95, step: 0.01, default: 0.55, group: '물성' },
    { id: 'echoShift', label: '잔상 밀림 Y', type: 'range', min: -0.1, max: 0.1, step: 0.001, default: 0, group: '물성' },
    { id: 'colorMode', label: '색 배치', type: 'select', options: [['line', '선마다 팔레트'], ['x', '가로 위치 그라데이션'], ['depth', '잔상 깊이 따라']], default: 'line', group: '색상' },
    { id: 'colors', label: '팔레트', type: 'colors', default: ['#ff4fd8', '#5cf0ff', '#ffd23f'], group: '색상' },
    { id: 'intensity', label: '밝기', type: 'range', min: 0, max: 3, step: 0.01, default: 1, group: '색상', key: true },
    { id: 'collider', label: '물리 도형과 충돌', type: 'bool', default: true, group: '반응' },
  ],
  // 예전 프로젝트 열기: 새 항목이 없던 레이어는 예전 모습 그대로 (리듬선 → 너울 춤·예전 이음, 가로지르기·스크래치 → 매끈한 이음)
  migrate(P, raw) {
    if (raw.eqStyle === undefined) P.eqStyle = 'dance';
    if (raw.join === undefined) P.join = P.mode === 'eq' ? 'legacy' : 'seamless';
    if (raw.flowMode === undefined) P.flowMode = 'classic';
  },
  create(engine, L) {
    const gl = engine.gl;
    const inst = {
      reset(rng, P) { this.hits = []; this.lastBeat = -1; this.hitK = 0; this.rng = rng; this.time = 0; this.nt = 0; this.pulses = []; this.drops = []; this.streaks = []; this.acc = 0; this.sacc = 0; this.polys = []; this.hist = []; this.prevY = []; this.seeds = Array.from({ length: 80 }, () => rng() * 100); },
      pickFace(str, n) {
        const s = String(str || '').trim();
        if (!s || /랜덤|random|\*/i.test(s)) return this.rng.int(n);
        const list = eng.parseFaces(s, n);
        return list.length ? list[this.rng.int(list.length)] : 0;
      },
      spawnStreak(P, sNow) {
        const n = engine.project.faces, r = this.rng, WR = !!engine.project.wrap;
        const f = this.pickFace(P.from, n), t = this.pickFace(P.to, n);
        const m = Math.min(0.49, P.startMargin ?? 0.12), rx = () => m + r() * (1 - 2 * m);
        // random position WITHIN each face (not the face edge) → no boundary banding, natural scatter
        let x0 = (f + rx()) / n, x1 = (t + rx()) / n, dir, span;
        if (WR) { let d = x1 - x0; d -= Math.round(d); if (Math.abs(d) < 0.3 / n) d += (d < 0 ? -1 : 1) * 0.5 / n; dir = Math.sign(d) || 1; span = Math.abs(d); x1 = x0 + d; }
        else { if (Math.abs(x1 - x0) < 0.3 / n) x1 += (x1 < x0 ? -1 : 1) * 0.5 / n; dir = Math.sign(x1 - x0) || 1; span = Math.abs(x1 - x0); }
        // flow sync: blend each streak's path/speed/phase toward a shared drifting centre (1 = dense bundle)
        const sync = P.sync || 0, cen = this.central || { y: (P.yMin + P.yMax) / 2, v: P.streakSpeed, ph: 0 };
        const yr0 = P.yMin + r() * Math.max(0, P.yMax - P.yMin), yr1 = P.yMin + r() * Math.max(0, P.yMax - P.yMin);
        const y0 = yr0 * (1 - sync) + (cen.y + (r() - 0.5) * 0.05) * sync;
        const y1 = yr1 * (1 - sync) + (cen.y + (r() - 0.5) * 0.05) * sync;
        const v = (P.streakSpeed * (1 + (r() - 0.5) * 2 * P.speedVar)) * (1 - sync) + cen.v * sync;
        const ph = (r() * 6.283) * (1 - sync) + cen.ph * sync;
        const w = Math.max(0.05, 1 + (r() - 0.5) * 2 * (P.coreVar ?? 0));
        // 흐름 길: 가상 중심선 번호·주변 위치 / 자유 흐름용 고유 굽이 (classic 은 쓰지 않음 — 예전과 같은 난수 순서 유지)
        const fm = P.flowMode || 'classic', ex = fm === 'classic' ? null : { g: r(), off: r() - 0.5, fs: r(), fa: r(), seed: r() * 100 };
        this.streaks.push({ x0, x1, y0, y1, dir, span, trav: 0, len: P.streakLen * (0.7 + r() * 0.6), v, c: r(), ph, w, s: sNow || 1, arrived: false, fadeT: 0, ex });
      },
      // 흐름 길 높이: 가상 중심선(여러 개) 또는 선마다 제 길 — 둘 다 x·시간의 부드러운 노이즈 곡선 (360° 이음새 없음)
      flowY(P, s, xx, u) {
        const A = engine.aspect, WR = !!engine.project.wrap, e = s.ex, T = this.time * (P.guideSpeed ?? 0.25);
        const curve = (key, freq) => {
          if (WR) { const th = xx * Math.PI * 2, R1 = freq * A / (Math.PI * 2) * 0.5; return webgl.noise.n3(Math.cos(th) * R1 + key, Math.sin(th) * R1, T); }
          return webgl.noise.n2(xx * freq * A * 0.5 + key, T);
        };
        const lo = Math.min(P.yMin, P.yMax), hi = Math.max(P.yMin, P.yMax), arc = P.arc * Math.sin(Math.PI * u);
        if (P.flowMode === 'free') {
          // 선마다 제 높이에서 출발해 제 굽이로 흐름 (중심선 없음)
          const base = s.y0 + (s.y1 - s.y0) * u, f = (P.guideFreq ?? 1.5) * (0.5 + e.fs);
          return base + curve(e.seed, f) * (P.guideWave ?? 0.14) * (0.5 + e.fa) * 1.6 + arc;
        }
        const K = Math.max(1, Math.round(P.guideCount || 3)), k = Math.min(K - 1, Math.floor(e.g * K));
        const baseK = lo + (hi - lo) * (k + 0.5) / K, sync = P.sync || 0;
        return baseK + curve(k * 17.31 + 3.7, P.guideFreq ?? 1.5) * (P.guideWave ?? 0.14) * 1.6 + e.off * 2 * (P.guideSpread ?? 0.035) * (1 - sync * 0.85) + arc;
      },
      step(dt, t, evs, P) {
        this.time += dt; this.nt += dt * P.noiseSpeed;
        const n = engine.project.faces;
        for (const e of evs) {
          this.pulses.push({ u: e.u, age: 0, s: e.s });
          if (P.mode === 'rain') { const vert = (P.flowDir || 'down') === 'down' || (P.flowDir || 'down') === 'up'; for (let k = 0; k < P.rainBurst * e.s; k++) this.spawnDrop(P, vert ? e.u + (this.rng() - 0.5) / n : this.rng()); }
          if (P.mode === 'streak') for (let k = 0; k < P.streakBurst; k++) this.spawnStreak(P, e.s);
        }
        for (const p of this.pulses) p.age += dt;
        this.pulses = this.pulses.filter(p => p.age * P.pulseSpeed < 1.2);
        if (P.mode === 'rain') {
          this.acc += P.rainRate * dt; let k = Math.floor(this.acc); this.acc -= k;
          while (k-- > 0) this.spawnDrop(P, this.rng());
          const dir = P.flowDir || 'down';
          for (const d of this.drops) { const dist = d.v * dt; if (dir === 'down') d.y -= dist; else if (dir === 'up') d.y += dist; else if (dir === 'right') d.x += dist; else d.x -= dist; }
          this.drops = this.drops.filter(d => d.x > -0.4 && d.x < 1.4 && d.y > -0.4 && d.y < 1.4);
        }
        if (P.mode === 'streak') {
          const ym = (P.yMin + P.yMax) / 2, yr = Math.max(0, P.yMax - P.yMin);
          this.central = { y: ym + webgl.noise.n2(this.time * 0.25, 11.3) * yr * 0.4, v: P.streakSpeed * (1 + webgl.noise.n2(this.time * 0.3, 5.1) * 0.3), ph: this.time * 2 };
          this.sacc += P.streakRate * dt; let k = Math.floor(this.sacc); this.sacc -= k;
          while (k-- > 0) this.spawnStreak(P);
          const fadeTime = 0.05 + (P.finish ?? 0.5) * 0.75;
          for (const s of this.streaks) { s.trav += s.v * dt; if (!s.arrived && s.trav >= s.span) { s.arrived = true; s.trav = s.span; } if (s.arrived) s.fadeT += dt; }
          this.streaks = this.streaks.filter(s => !s.arrived || s.fadeT < fadeTime);
        }
        if (P.mode === 'eq' && P.eqStyle === 'points') this.ptStep(P, evs);
        this.buildGeometry(P, dt);
      },
      // ---------------- 제어점 너울 ----------------
      // 타격 k 마다 점 i 의 목표 높이(-1..1)가 정해지고, 점은 직전 위치에서 목표까지 「쓰윽」 미끄러진다.
      // 목표는 (타격 번호, 점 번호, 레이어 시드)만으로 정해지는 값이라 어느 프레임을 다시 렌더해도 같다.
      ptHash(k, i) {
        let x = (Math.imul(k + 0x9e37, 0x85ebca6b) ^ Math.imul(i + 0x632b, 0xc2b2ae35) ^ Math.floor(this.seeds[0] * 1e6)) >>> 0;
        x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0; x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0; x = (x ^ (x >>> 16)) >>> 0;
        return x / 4294967296;
      },
      ptNum(P) { return Math.max(3, Math.min(48, Math.round(P.ptCount || 7))); },
      ptTarget(P, k, i, N) {
        if (!engine.project.wrap && P.ptEnds !== false && (i === 0 || i === N - 1)) return 0;
        const pat = P.ptPattern || 'zigzag';
        const sg = pat === 'same' ? (k % 2 ? -1 : 1) : pat === 'zigzag' ? ((i + k) % 2 ? -1 : 1) : (this.ptHash(k, i + 997) < 0.5 ? -1 : 1);
        const v = P.ptVar ?? 0.55, r = 0.4 * this.ptHash(-7, i) + 0.6 * this.ptHash(k, i);   // 점 고유 성격 + 타격마다 변화
        return sg * (1 - v * (1 - r));
      },
      ptValue(P, t, i, N) {
        const H = this.hits; let j = H.length - 1;
        while (j >= 0 && H[j].t > t) j--;
        if (j < 0) return 0;
        const h = H[j], g = Math.max(0.01, P.ptGlide ?? 0.45), u = Math.min(1, Math.max(0, (t - h.t) / g));
        const sm = u * u * u * (u * (u * 6 - 15) + 10), e = u + ((P.ptEase ?? 0.7) * (sm - u));
        const to = this.ptTarget(P, h.k, i, N), fr = h.from[i] ?? 0;
        if ((P.ptSettle || 0) > 0 && t - h.t > g) return to * Math.exp(-(t - h.t - g) * P.ptSettle * 3);
        return fr + (to - fr) * e;
      },
      ptStep(P, evs) {
        const N = this.ptNum(P), trig = P.ptTrigger || 'beat', T = this.time;
        const add = (t) => {
          const from = new Float32Array(N);
          for (let i = 0; i < N; i++) from[i] = this.ptValue(P, t, i, N);
          this.hits.push({ t, k: this.hitK++, from });
          if (this.hits.length > 32) this.hits.shift();
        };
        if (trig !== 'event') {
          const iv = 60 / Math.max(1, P.bpm || 120) * Math.max(0.25, P.ptEvery || 1), b = Math.floor(T / iv + 1e-9);
          if (b > this.lastBeat) { for (let q = Math.max(this.lastBeat + 1, b - 2); q <= b; q++) add(q * iv); this.lastBeat = b; }
        }
        if (trig !== 'beat' && evs.length) add(T);
      },
      buildPoints(P, dt, polys, col) {
        const A = engine.aspect, WR = !!engine.project.wrap, N = this.ptNum(P);
        const M = Math.min(900, Math.max(160, Math.round(140 * A)));
        const cnt = Math.max(1, P.count), mid = (cnt - 1) / 2, sync = P.sync || 0;
        const nseg = WR ? N : N - 1, bil = P.ptBillow ?? 1, cur = P.ptCurve ?? 1, vals = new Float64Array(N);
        for (let li = 0; li < cnt; li++) {
          const c = cnt > 1 ? (li - mid) / mid : 0;
          const lw = Math.max(0.05, 1 + ((this.seeds[li % 80] * 7.13 % 1) - 0.5) * 2 * (P.coreVar ?? 0));
          const ampMul = 1 + c * 0.12 * (1 - sync), tl = this.time - li * (P.ptLag ?? 0.05) * (1 - sync);
          for (let i = 0; i < N; i++) vals[i] = this.ptValue(P, tl, i, N) * P.amp * ampMul;
          const at = (i) => WR ? vals[((i % N) + N) % N] : vals[Math.max(0, Math.min(N - 1, i))];
          const pts = new Float32Array((M + 1) * 2), prev = this.prevY[li];
          for (let k = 0; k <= M; k++) {
            const u = k / M, x = u * nseg, j = Math.min(nseg - 1, Math.floor(x)), s = x - j;
            const pm = at(j - 1), p0 = at(j), p1 = at(j + 1), p2 = at(j + 2);
            const lin = p0 + (p1 - p0) * s;
            // 점을 지나는 곡선(에르미트): 접선 = 너울짐 × 이웃 점 차이 — 1 이면 기본 곡선, 클수록 점 바깥으로 부풂(오버슈트)
            const m0 = bil * (p1 - pm) * 0.5, m1 = bil * (p2 - p0) * 0.5, s2 = s * s, s3 = s2 * s;
            const herm = (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
            let y = lin + (herm - lin) * cur;
            const spread = (li - mid) * P.spacing * (1 - sync * 0.85) * (1 + P.fan * 2 * Math.min(1.5, Math.abs(y) / Math.max(P.amp, 1e-3)));
            if (P.noise > 0) {
              let nz;
              if (WR) { const th = u * Math.PI * 2, R1 = A * 1.5 / (Math.PI * 2); nz = webgl.noise.n3(Math.cos(th) * R1 + this.seeds[li % 80], Math.sin(th) * R1, this.nt * 0.5 + li * 0.3); }
              else nz = webgl.noise.n2(u * A * 1.5 + this.seeds[li % 80], this.nt * 0.5 + li * 0.3);
              y += nz * P.noise * 0.35 * Math.max(P.amp, 0.05);
            }
            pts[k * 2] = u; pts[k * 2 + 1] = P.baseY + y + spread;
          }
          polys.push({ pts, ci: li, alpha: null, w: lw });
          if (P.collider) for (let k = 0; k < M; k++) {
            const vy = prev && dt > 0 ? (pts[k * 2 + 1] - prev[k * 2 + 1]) / dt : 0;
            col.push(pts[k * 2] * A, pts[k * 2 + 1], pts[k * 2 + 2] * A, pts[k * 2 + 3], 0, vy);
          }
          this.prevY[li] = pts;
        }
      },
      spawnDrop(P, pos) {
        const r = this.rng, dir = P.flowDir || 'down';
        const sp = P.rainSpread ?? 1, a = 0.5 + (pos - 0.5) * sp;      // position along the entry edge
        const w = Math.max(0.05, 1 + (r() - 0.5) * 2 * (P.coreVar ?? 0));
        const base = { len: P.rainLen * (0.4 + r()), v: P.rainSpeed * (0.6 + r() * 0.8), c: r(), w, dir };
        if (dir === 'down') this.drops.push(Object.assign({ x: a, y: 1.05 + r() * 0.2 }, base));
        else if (dir === 'up') this.drops.push(Object.assign({ x: a, y: -0.05 - r() * 0.2 }, base));
        else if (dir === 'right') this.drops.push(Object.assign({ x: -0.05 - r() * 0.2, y: a }, base));
        else this.drops.push(Object.assign({ x: 1.05 + r() * 0.2, y: a }, base));
      },
      // 너울 춤: smooth humps that swell on each beat, sway with the groove and slowly morph — never sharp
      buildDance(P, dt, polys, col) {
        const A = engine.aspect, WR = !!engine.project.wrap;
        const M = Math.min(900, Math.max(160, Math.round(140 * A)));
        const T = this.time, beat = 60 / Math.max(1, P.bpm || 120), bt = T / beat, bp = bt - Math.floor(bt);
        // beat swell: quick soft rise, long ease-out; continuous across beat boundaries
        const rise = Math.min(1, bp / 0.14), env = (1 - (1 - rise) * (1 - rise)) * Math.pow(1 - bp, 2.2);
        const Aamp = P.amp * (1 - P.beatAmt * 0.45 + P.beatAmt * 0.9 * env);
        let k1 = P.waves; if (WR) k1 = Math.max(1, Math.round(k1));
        const mb = Math.max(1, P.morphBeats || 16);
        const m2 = P.morph * Math.sin(2 * Math.PI * bt / mb), m3 = P.morph * Math.cos(2 * Math.PI * bt / (mb * 1.618) + 0.7);
        const norm = 1 + 0.55 * Math.abs(m2) + 0.35 * Math.abs(m3);
        const phi = 2 * Math.PI * (P.travel * bt) + P.groove * 0.9 * Math.sin(Math.PI * bt) + P.groove * 0.25 * Math.sin(2 * Math.PI * bt / 4 + 1.3);
        const ex = 1 + 3.2 * P.bell, sync = P.sync || 0, cnt = Math.max(1, P.count), mid = (cnt - 1) / 2;
        const kE = WR ? 1 : 0.7, lean = P.groove * 0.11 / k1 * Math.sin(Math.PI * bt + 0.4);
        const wave = (u) => {
          u += lean * Math.sin(2 * Math.PI * k1 * u - phi);      // humps lean left/right with the groove
          let s = Math.sin(2 * Math.PI * k1 * u - phi) + 0.55 * m2 * Math.sin(2 * Math.PI * 2 * k1 * u + phi * 1.3 + 1.1) + 0.35 * m3 * Math.sin(2 * Math.PI * (WR ? 1 : 0.5) * k1 * u - phi * 0.6 + 2.3);
          s /= norm; const b = Math.max(0, (s + 1) * 0.5);
          const hv = 1 - 0.55 * P.morph * (0.5 + 0.5 * Math.sin(2 * Math.PI * kE * u + 2 * Math.PI * bt / mb * 0.75 + 1.9));   // humps differ in height
          const pb = Math.pow(b, ex);
          return { h: (2 * pb - 1) * hv - (1 - hv), b: pb * hv };    // h in [-1,1], b in [0,1]
        };
        for (let li = 0; li < cnt; li++) {
          const c = cnt > 1 ? (li - mid) / mid : 0;                 // -1..1 across the bundle
          const lw = Math.max(0.05, 1 + ((this.seeds[li % 80] * 7.13 % 1) - 0.5) * 2 * (P.coreVar ?? 0));
          const du = c * (P.phaseStep / (2 * Math.PI * k1)) * 0.25 * (1 - sync);   // small strand lag → not parallel copies
          const ampMul = 1 + c * 0.12 * (1 - sync);
          const pts = new Float32Array((M + 1) * 2), prev = this.prevY[li];
          for (let k = 0; k <= M; k++) {
            const u = k / M, w = wave(u + du);
            let y = w.h * Aamp * ampMul;
            const spread = (li - mid) * P.spacing * (1 - sync * 0.85) * (1 + P.fan * 3 * w.b);
            if (P.noise > 0) {
              let nz;
              if (WR) { const th = u * Math.PI * 2, R1 = A * 1.5 / (Math.PI * 2); nz = webgl.noise.n3(Math.cos(th) * R1 + this.seeds[li % 80], Math.sin(th) * R1, this.nt * 0.5 + li * 0.3); }
              else nz = webgl.noise.n2(u * A * 1.5 + this.seeds[li % 80], this.nt * 0.5 + li * 0.3);
              y += nz * P.noise * 0.35 * Math.max(P.amp, 0.05);
            }
            for (const p of this.pulses) {
              let dd = u - p.u; if (WR) dd -= Math.round(dd);
              const front = p.age * P.pulseSpeed, d = Math.abs(dd * A) - front, pw = Math.max(P.pulseWidth * 2.5, 0.14);
              y += Math.exp(-(d * d) / (pw * pw)) * P.pulseAmp * p.s * Math.exp(-p.age * 0.9);
            }
            pts[k * 2] = u; pts[k * 2 + 1] = P.baseY + y + spread;
          }
          polys.push({ pts, ci: li, alpha: null, w: lw });
          if (P.collider) for (let k = 0; k < M; k++) {
            const vy = prev && dt > 0 ? (pts[k * 2 + 1] - prev[k * 2 + 1]) / dt : 0;
            col.push(pts[k * 2] * A, pts[k * 2 + 1], pts[k * 2 + 2] * A, pts[k * 2 + 3], 0, vy);
          }
          this.prevY[li] = pts;
        }
      },
      // geometry for rendering + colliders (normalized coords; colliders in physical units x*aspect)
      buildGeometry(P, dt) {
        const A = engine.aspect, n = engine.project.faces, WR = !!engine.project.wrap;
        const polys = [];   // {pts:[x,y,...], ci, alpha:[...] or null, w}
        const col = [];      // collider segs
        if (P.mode === 'eq' && P.eqStyle === 'points') {
          this.buildPoints(P, dt, polys, col);
        } else if (P.mode === 'eq' && P.eqStyle !== 'classic') {
          this.buildDance(P, dt, polys, col);
        } else if (P.mode === 'eq') {
          const counts = String(P.faceCounts).split(/[\s,]+/).map(Number).filter(v => !isNaN(v));
          const M = Math.min(900, Math.max(120, Math.round(120 * A)));
          const T = this.time;
          for (let li = 0; li < P.count; li++) {
            const yb = P.baseY + (li - (P.count - 1) / 2) * P.spacing;
            const sync = P.sync || 0, ph = li * P.phaseStep * (1 - sync), sd = this.seeds[(sync > 0.995 ? 0 : li) % 80];
            const lw = Math.max(0.05, 1 + ((this.seeds[li % 80] * 7.13 % 1) - 0.5) * 2 * (P.coreVar ?? 0));
            const pts = new Float32Array((M + 1) * 2);
            const prev = this.prevY[li];
            for (let k = 0; k <= M; k++) {
              const u = k / M;
              const f = Math.min(n - 1, Math.floor(u * n)), lu = u * n - f;
              const cnt = counts.length ? counts[f % counts.length] : 1;
              let y = Math.sin(Math.PI * cnt * lu) * Math.sin(T * Math.PI * 2 * P.oscSpeed + ph + f * 0.7 * (1 - sync)) * P.amp;
              if (P.noise > 0) {
                let nz;
                if (WR) { const th = u * Math.PI * 2, R1 = A * 3 / (Math.PI * 2), R2 = A * 9 / (Math.PI * 2);
                  nz = webgl.noise.n3(Math.cos(th) * R1 + sd, Math.sin(th) * R1, this.nt + li) + 0.5 * webgl.noise.n3(Math.cos(th) * R2 + sd, Math.sin(th) * R2, this.nt * 1.7 + li); }
                else nz = webgl.noise.n2(u * A * 3 + sd, this.nt + li) + 0.5 * webgl.noise.n2(u * A * 9 + sd, this.nt * 1.7 + li);
                y += nz * P.noise * Math.max(P.amp, 0.05);
              }
              for (const p of this.pulses) {
                let du = u - p.u; if (WR) du -= Math.round(du);
                const front = p.age * P.pulseSpeed, d = Math.abs(du * A) - front;
                y += Math.exp(-(d * d) / (P.pulseWidth * P.pulseWidth)) * P.pulseAmp * p.s * Math.exp(-p.age * 0.9) * Math.sin(li + 1.3);
              }
              pts[k * 2] = u; pts[k * 2 + 1] = yb + y;
            }
            polys.push({ pts, ci: li, alpha: null, w: lw });
            if (P.collider) for (let k = 0; k < M; k++) {
              const vy = prev && dt > 0 ? (pts[k * 2 + 1] - prev[k * 2 + 1]) / dt : 0;
              col.push(pts[k * 2] * A, pts[k * 2 + 1], pts[k * 2 + 2] * A, pts[k * 2 + 3], 0, vy);
            }
            this.prevY[li] = pts;
          }
        } else if (P.mode === 'streak') {
          const fadeTime = 0.05 + (P.finish ?? 0.5) * 0.75;
          for (const s of this.streaks) {
            const span = s.span;
            const head = Math.min(s.trav, span + s.len), tail = Math.max(0, s.trav - s.len);
            const hd = Math.min(head, span), tl = Math.min(tail, span);
            if (hd - tl <= 1e-5) continue;
            const fadeMul = s.arrived ? Math.max(0, 1 - s.fadeT / fadeTime) : 1;
            if (fadeMul <= 0.002) continue;
            const segN = P.join === 'legacy' ? Math.max(6, Math.round((hd - tl) * A * 40)) : Math.min(600, Math.max(8, Math.round((hd - tl) * A * 120)));   // 촘촘하게 → 꺾임 없이 매끈한 곡선
            const pts = new Float32Array((segN + 1) * 2), al = new Float32Array(segN + 1);
            for (let k = 0; k <= segN; k++) {
              const d = tl + (hd - tl) * k / segN, u = d / span;
              let xx = s.x0 + s.dir * d; if (WR) xx -= Math.floor(xx);
              const yy = s.ex ? this.flowY(P, s, xx, u) : s.y0 + (s.y1 - s.y0) * u + P.arc * Math.sin(Math.PI * u) + P.wave * Math.sin(xx * P.waveFreq * Math.PI * 2 * A / 3 + s.ph + this.time * 2);
              pts[k * 2] = xx; pts[k * 2 + 1] = yy;
              al[k] = Math.pow(k / segN, P.taper) * fadeMul;
            }
            polys.push({ pts, ci: s.c, alpha: al, w: s.w, head: true, s: s.s * fadeMul });
            if (P.collider) for (let k = 0; k < segN; k++) { if (Math.abs(pts[k * 2 + 2] - pts[k * 2]) > 0.5) continue; col.push(pts[k * 2] * A, pts[k * 2 + 1], pts[k * 2 + 2] * A, pts[k * 2 + 3], s.dir * s.v * A, 0); }
          }
        } else {
          const ang = P.rainAngle * Math.PI / 180, c = Math.cos(ang), sn = Math.sin(ang), dir = P.flowDir || 'down';
          for (const d of this.drops) {
            let x1, y1, vx = 0, vy = 0;
            if (dir === 'down') { x1 = d.x + sn * d.len / A; y1 = d.y + c * d.len; vy = -d.v; }
            else if (dir === 'up') { x1 = d.x + sn * d.len / A; y1 = d.y - c * d.len; vy = d.v; }
            else if (dir === 'right') { x1 = d.x - c * d.len / A; y1 = d.y + sn * d.len; vx = d.v; }
            else { x1 = d.x + c * d.len / A; y1 = d.y + sn * d.len; vx = -d.v; }
            polys.push({ pts: new Float32Array([d.x, d.y, x1, y1]), ci: d.c, alpha: null, w: d.w });
            if (P.collider) col.push(d.x * A, d.y, x1 * A, y1, vx * A, vy);
          }
        }
        this.polys = polys;
        if (P.echo > 0 && P.mode === 'eq') {
          this.hist.unshift(polys);
          const keep = Math.round(P.echo) * Math.round(P.echoGap) + 1;
          if (this.hist.length > keep) this.hist.length = keep;
        } else this.hist.length = 0;
        if (P.collider && col.length) engine.colliders.set(L.id, { segs: new Float32Array(col), n: col.length / 6, thick: P.core * 0.5 / engine.docH });
        else engine.colliders.delete(L.id);
      },
      render(target, P) {
        webgl.clear(gl, target);
        if (!L.def.enabled) return;
        const sg = engine.segs, cols = (P.colors && P.colors.length ? P.colors : ['#ffffff']).map(webgl.hexToRgb);
        const style = batches.LINE_STYLES[P.style] ?? 0, docW = engine.docW, docH = engine.docH;
        sg.begin();
        const ramp = (f) => { const n = cols.length; if (n === 1) return cols[0]; const p = Math.min(n - 1.0001, Math.max(0, f * (n - 1))); const i = Math.floor(p), w = p - i, a = cols[i], b = cols[i + 1]; return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]; };
        const colorOf = (p, u, depthF) => P.colorMode === 'x' ? ramp(u) : P.colorMode === 'depth' ? ramp(depthF) : (P.mode === 'eq' ? cols[p.ci % cols.length] : cols[Math.floor(p.ci * cols.length) % cols.length]);
        // draw one polyline set. kind: 'main' | 'shadow'
        const drawPolys = (polys, alphaMul, dy, depthF, kind) => {
          const sx = kind === 'shadow' ? P.shadowX / docW : 0, sy = kind === 'shadow' ? P.shadowY / docH : 0;
          for (const p of polys) {
            const pts = p.pts, m = pts.length / 2;
            // 선분 방향(문서 px, 단위 벡터). 360° 이음새를 건너뛰는 선분·길이 0 선분은 0 → 그 이음점은 둥근 끝
            const dir = new Float32Array(Math.max(0, m - 1) * 2);
            for (let k = 0; k < m - 1; k++) {
              const ddx = (pts[k * 2 + 2] - pts[k * 2]) * docW, ddy = (pts[k * 2 + 3] - pts[k * 2 + 1]) * docH, l = Math.hypot(ddx, ddy);
              if (Math.abs(pts[k * 2 + 2] - pts[k * 2]) > 0.5 || l < 1e-6) continue;
              dir[k * 2] = ddx / l; dir[k * 2 + 1] = ddy / l;
            }
            const has = (k) => k >= 0 && k < m - 1 && (dir[k * 2] !== 0 || dir[k * 2 + 1] !== 0);
            const legacy = P.join === 'legacy';
            let along = 0;
            for (let k = 0; k < m - 1; k++) {
              const x0 = pts[k * 2], y0 = pts[k * 2 + 1], x1 = pts[k * 2 + 2], y1 = pts[k * 2 + 3];
              const segLen = Math.hypot((x1 - x0) * docW, (y1 - y0) * docH);
              if (legacy ? Math.abs(x1 - x0) > 0.5 : !has(k)) { along += segLen; continue; }   // seam jump (360° wrap) / zero length
              const mul = P.intensity * alphaMul;
              let a0 = (p.alpha ? p.alpha[k] : 1) * mul, a1 = (p.alpha ? p.alpha[k + 1] : 1) * mul;
              if (legacy) a0 = a1;                                                          // 예전 방식: 선분 끝 값 하나
              if (Math.max(a0, a1) < 0.003) { along += segLen; continue; }
              // 이음점 접선(앞뒤 선분 방향의 합) — 이웃 선분과 이등분선으로 나눠 그려 이음점마다 빛이 겹치는 구슬 무늬를 없앰
              let t0x = 0, t0y = 0, t1x = 0, t1y = 0;
              if (!legacy && has(k - 1)) { t0x = (dir[k * 2 - 2] + dir[k * 2]) / docW; t0y = (dir[k * 2 - 1] + dir[k * 2 + 1]) / docH; }
              if (!legacy && has(k + 1)) { t1x = (dir[k * 2] + dir[k * 2 + 2]) / docW; t1y = (dir[k * 2 + 1] + dir[k * 2 + 3]) / docH; }
              const aE = legacy ? -1 : a1;
              if (kind === 'shadow') sg.push(x0 + sx, y0 + sy + dy, x1 + sx, y1 + sy + dy, P.core * p.w, P.shadowBlur, 0, 0, 0, a0 * P.shadow, 0, 6, along, 0, t0x, t0y, t1x, t1y, legacy ? -1 : a1 * P.shadow);
              else {
                const c = colorOf(p, (x0 + x1) * 0.5, depthF);
                sg.push(x0, y0 + dy, x1, y1 + dy, P.core * p.w, P.halo * p.w, c[0], c[1], c[2], a0, P.white, style, along, P.bloom, t0x, t0y, t1x, t1y, aE);
              }
              along += segLen;
            }
            if (kind === 'main' && p.head && P.headGlow > 0 && m > 1) {
              const hx = pts[(m - 1) * 2], hy = pts[(m - 1) * 2 + 1], c = colorOf(p, hx, depthF);
              sg.push(hx, hy + dy, hx + 1e-4, hy + dy, P.core * p.w * (1 + P.headGlow), P.halo * p.w * (1 + P.headGlow * 1.5) + P.core, c[0], c[1], c[2], Math.min(1.5, P.intensity * p.s), 1, 0, 0, 0);
            }
          }
        };
        const layers = [];   // [polys, alphaMul, dy, depthF] back→front
        if (P.echo > 0 && P.mode === 'eq' && this.hist.length > 1) {
          const gap = Math.round(P.echoGap);
          for (let e = Math.round(P.echo); e >= 1; e--) { const h = this.hist[e * gap]; if (h) layers.push([h, Math.pow(P.echoFade, e), P.echoShift * e, e / (P.echo + 1)]); }
        }
        layers.push([this.polys, 1, 0, 0]);
        const solid = style !== 0;
        if (P.shadow > 0) { for (const [pl, am, dy] of layers) drawPolys(pl, am, dy, 0, 'shadow'); sg.flush(target, docW, 'over'); }
        for (const [pl, am, dy, df] of layers) { drawPolys(pl, am, dy, df, 'main'); if (solid) sg.flush(target, docW, 'over'); }
        sg.flush(target, docW, solid ? 'over' : 'screen');
      },
      dispose() { engine.colliders.delete(L.id); },
    };
    return inst;
  },
};
