import { TUTORIAL_COUNTIN_BEATS, TUTORIAL_STEPS, isAccentNote } from '../chart';
import type { ToneDirection, TutorialStepSpec } from '../chart';
import {
  ACCURACY_WEIGHT,
  computeGrade,
  formatKeyCode,
  getPresetBindings,
} from '../engine';
import type { FrameSnapshot, KeyBindings, NoteRuntimeState, ScoreStats } from '../engine';

export interface TutorialEvaluation {
  readonly passed: boolean;
  readonly summary: string;
  readonly retryTip: string;
}

export interface TutorialLiveProgress {
  readonly label: string;
  readonly cleared: boolean;
  readonly nextTone?: ToneDirection;
  readonly toneStates?: ReadonlyMap<ToneDirection, 'hit' | 'missed'>;
}

export interface TutorialCallbacks {
  onStartStep: () => void;
  onRetryStep: () => void;
  onSkipStep: () => void;
  onSelectStep: (stepIndex: number) => void;
  onExit: () => void;
}

type TutorialModalMode = 'briefing' | 'retry';

interface ResolvedTutKeys {
  leftLabel: string;
  rightLabel: string;
  accentLabel: string;
  odLabel: string;
  leftCodes: string;
  rightCodes: string;
  accentCodes: string;
  odCodes: string;
  toneLabel: Record<ToneDirection, string>;
  toneCodes: Record<ToneDirection, string>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function resolveTutKeys(kb: KeyBindings): ResolvedTutKeys {
  const firstLabel = (arr: readonly string[], fb: string): string =>
    arr.length > 0 ? formatKeyCode(arr[0]!) : fb;
  const joinCodes = (arr: readonly string[], fb: string): string =>
    arr.length > 0 ? arr.join(',') : fb;
  const hasBothShifts =
    kb.overdrive.includes('ShiftLeft') && kb.overdrive.includes('ShiftRight');

  return {
    leftLabel: firstLabel(kb.baseLeft, 'F'),
    rightLabel: firstLabel(kb.baseRight, 'J'),
    accentLabel: firstLabel(kb.accent, 'SPACE'),
    odLabel: hasBothShifts ? 'SHIFT' : firstLabel(kb.overdrive, 'SHIFT'),
    leftCodes: joinCodes(kb.baseLeft, 'KeyF,KeyD'),
    rightCodes: joinCodes(kb.baseRight, 'KeyJ,KeyK'),
    accentCodes: joinCodes(kb.accent, 'Space'),
    odCodes: joinCodes(kb.overdrive, 'ShiftLeft,ShiftRight'),
    toneLabel: {
      1: firstLabel(kb.tone[1], '→'),
      2: firstLabel(kb.tone[2], '↑'),
      3: firstLabel(kb.tone[3], '←'),
      4: firstLabel(kb.tone[4], '↓'),
    },
    toneCodes: {
      1: joinCodes(kb.tone[1], 'ArrowRight,KeyD'),
      2: joinCodes(kb.tone[2], 'ArrowUp,KeyW'),
      3: joinCodes(kb.tone[3], 'ArrowLeft,KeyA'),
      4: joinCodes(kb.tone[4], 'ArrowDown,KeyS'),
    },
  };
}

export function evaluateTutorialStep(
  step: TutorialStepSpec,
  notes: readonly NoteRuntimeState[],
): TutorialEvaluation {
  let total = 0;
  let hitCount = 0;
  let accentHits = 0;
  let accentTotal = 0;
  let holdEarlyReleases = 0;
  let bendsHitCount = 0;
  let bendsTotal = 0;
  let pingzeHits = 0;
  let pingzeTotal = 0;
  let fuseHits = 0;
  let fuseTotal = 0;
  let splitHits = 0;
  let splitTotal = 0;
  let corruptHits = 0;
  let corruptTotal = 0;
  let restPassed = 0;
  let restTotal = 0;
  let earlyBias = 0;
  let lateBias = 0;

  for (const st of notes) {
    if (st.active === false && st.status === 'pending') continue;
    total += 1;
    const isHit = st.status === 'hit';
    if (isHit) hitCount += 1;

    if (isAccentNote(st.note) && st.note.type === 'tap') {
      accentTotal += 1;
      if (isHit) accentHits += 1;
    }

    if (st.note.type === 'hold') {
      if (st.status === 'missed' && st.hitTimeMs !== undefined && !st.holdCompleted) {
        holdEarlyReleases += 1;
      }
      if (st.bendsHit) {
        bendsTotal += st.bendsHit.length;
        for (const bh of st.bendsHit) {
          if (bh) bendsHitCount += 1;
        }
      }
    }

    if (st.note.type === 'pingze') {
      pingzeTotal += 1;
      if (isHit) pingzeHits += 1;
    }
    if (st.note.type === 'fuse') {
      fuseTotal += 1;
      if (isHit) fuseHits += 1;
    }
    if (st.note.type === 'split') {
      splitTotal += 1;
      if (isHit) splitHits += 1;
    }
    if (st.note.type === 'corrupt') {
      corruptTotal += 1;
      if (isHit) corruptHits += 1;
    }
    if (st.note.type === 'rest') {
      restTotal += 1;
      if (isHit) restPassed += 1;
    }

    if (st.hitDeltaMs !== undefined && Math.abs(st.hitDeltaMs) > 35) {
      if (st.hitDeltaMs < 0) earlyBias += 1;
      else lateBias += 1;
    }
  }

  switch (step.kind) {
    case 'tap_accent': {
      const reqAcc = step.requireAccentHits ?? accentTotal;
      const passed = hitCount >= step.requiredHits && accentHits >= reqAcc;
      const allNormalHit = hitCount - accentHits >= total - accentTotal;
      let retryTip = '听着木鱼拍子，普通圆圈按 F / J，方框重音按 Space。';
      if (accentHits < reqAcc && allNormalHit) {
        retryTip = '普通落印很稳啦！遇到醒目的朱砂方框重音字（斩 / 印）时，记得改按空格键（Space）。';
      } else if (earlyBias > lateBias) {
        retryTip = '本次落键略早：稍微多等半拍，让外侧缩圈贴紧汉字边缘时再按下。';
      } else if (lateBias > earlyBias) {
        retryTip = '本次落键略晚：跟着木鱼鼓点提前一点点落键会更精准。';
      }
      return {
        passed,
        summary: `命中 ${hitCount} / ${total} · 重音 ${accentHits} / ${accentTotal}`,
        retryTip,
      };
    }

    case 'hold_adv': {
      const reqBends = step.requireBendsHit ?? 0;
      const passed = hitCount >= step.requiredHits && bendsHitCount >= reqBends;
      let retryTip = '按住字头不放划至末端，遇到菱形箭头时用另一只手按一下对应方向键。';
      if (holdEarlyReleases > 0) {
        retryTip = '松手稍早了：命中字头后请持续按住不松，直到光点划到轨迹末端再松开。';
      } else if (hitCount >= step.requiredHits && bendsHitCount < reqBends) {
        retryTip = '长按已经很稳啦！第二条「云」划到中间遇到菱形 ↑ 折笔时，保持按住长按不松，另一只手按一下 ↑（或 W）即可触发折笔！';
      }
      return {
        passed,
        summary: `长按 ${hitCount} / ${total} · 折笔 ${bendsHitCount} / ${bendsTotal}`,
        retryTip,
      };
    }

    case 'tone_pingze': {
      const reqPz = step.requirePingzeHits ?? 0;
      const passed = hitCount >= step.requiredHits && pingzeHits >= reqPz;
      const retryTip =
        pingzeHits < reqPz
          ? '注意最后两个圆角方框字：「平」按 → 或 ↑ 任一键，「仄」按 ← 或 ↓ 任一键，同样享有 ×2 连击！'
          : '留意字旁箭头与顶部提示：风 →(D)、流 ↑(W)、影 ←(A)、落 ↓(S)，平(→/↑)、仄(←/↓)。';
      return {
        passed,
        summary: `声律 ${hitCount} / ${total} · 平仄 ${pingzeHits} / ${pingzeTotal}`,
        retryTip,
      };
    }

    case 'gliss': {
      const passed = hitCount >= step.requiredHits;
      return {
        passed,
        summary: `滑调 ${hitCount} / ${total}`,
        retryTip: '戏腔滑调要连续按多个方向键：鸣(↑→)、浪(↓↑)、舞(←↑)，顺着弯弧亮起的箭头依次连按即可。',
      };
    }

    case 'fuse_split': {
      const reqFuse = step.requireFuseHits ?? 0;
      const reqSplit = step.requireSplitHits ?? 0;
      const passed =
        hitCount >= step.requiredHits && fuseHits >= reqFuse && splitHits >= reqSplit;
      let retryTip = '「合字」部件聚拢时同时按双键，「拆字」带裂纹时按提示依次敲击。';
      if (fuseHits < reqFuse) {
        retryTip = '「明」需同时按下 F+J，「花」需同时按下 Space+F（120ms 宽容窗口），两个键一起拍下去就能轻松合字！';
      } else if (splitHits < reqSplit) {
        retryTip = '拆字是依次连按：破(F→J)、裂(F→Space)、晶(F→J→Space)，跟着字下提示节奏一气劈开！';
      }
      return {
        passed,
        summary: `合字 ${fuseHits} / ${fuseTotal} · 拆字 ${splitHits} / ${splitTotal}`,
        retryTip,
      };
    }

    case 'charge': {
      const passed = hitCount >= step.requiredHits;
      return {
        passed,
        summary: `顿笔 ${hitCount} / ${total}`,
        retryTip: '顿笔和普通音符相反：看到内侧虚线圈缩进来时就**提前按住**对应键（F / J / Space）蓄墨，等实心缩圈与圆环重合的瞬间**松手**落印！',
      };
    }

    case 'mash_charge': {
      const rapid = notes.find((n) => n.note.type === 'mash' && n.note.mashMode !== 'chargeSeq');
      const chargeSeq = notes.find((n) => n.note.type === 'mash' && n.note.mashMode === 'chargeSeq');
      const rapidHit = rapid?.status === 'hit';
      const chargeHit = chargeSeq?.status === 'hit';
      const passed = hitCount >= step.requiredHits;
      let retryTip = '第一个「破」快速交替连敲 F / J；第二个「字里行间」先按住 Space 不放再敲 F / J 4 次！';
      if (rapidHit && !chargeHit) {
        retryTip = '普通连打已过关！「字里行间」是蓄力连打：必须**先按住 Space 不放**，再敲 4 下 F / J 点亮四字（不按住 Space 时敲 F / J 不会判定）！';
      } else if (!rapidHit && chargeHit) {
        retryTip = '蓄力连打已掌握！第一个「破」直接快速交替连按 F / J 击破即可。';
      }
      return {
        passed,
        summary: `普通连打 ${rapid?.mashCount ?? 0}/${rapid?.mashTarget ?? 6} · 蓄力连打 ${chargeSeq?.mashCount ?? 0}/${chargeSeq?.mashTarget ?? 4}`,
        retryTip,
      };
    }

    case 'corrupt_rest': {
      const reqCorrupt = step.requireCorruptHits ?? corruptTotal;
      const reqRest = step.requireRestPassed ?? 1;
      const passed =
        hitCount >= step.requiredHits && corruptHits >= reqCorrupt && restPassed >= reqRest;
      let retryTip = '红框抖动的错字按 Space 净化，虚线红叉的「✕ 留白」绝对不要按键！';
      if (corruptHits < reqCorrupt) {
        retryTip = '看到红框抖动的错字（洪→鸿、境→镜）时，必须按下空格键（Space）才能一刀净化！';
      } else if (restPassed < reqRest) {
        retryTip = '遇到带虚线红叉「✕ 留白 · 勿按」的字时请把手松开，切勿按任何键，等它安静飘过就能拿到 PERFECT！';
      }
      return {
        passed,
        summary: `勘误 ${corruptHits} / ${corruptTotal} · 留白 ${restPassed} / ${restTotal}`,
        retryTip,
      };
    }

    case 'finale': {
      const passed = hitCount >= step.requiredHits;
      return {
        passed,
        summary: `命中 ${hitCount} / ${total}`,
        retryTip: `本次命中 ${hitCount} / ${total}：副歌双牌按 F/J 择字，满墨可按 Shift 破境，末尾「初墨试笔」记得先按住 Space 再敲 F/J！`,
      };
    }
  }
}

export function getTutorialLiveProgress(
  step: TutorialStepSpec,
  notes: readonly NoteRuntimeState[],
  snapshot?: FrameSnapshot,
): TutorialLiveProgress {
  let hitCount = 0;
  let activeTotal = 0;
  for (const st of notes) {
    if (st.active === false && st.status === 'pending') continue;
    activeTotal += 1;
    if (st.status === 'hit') hitCount += 1;
  }

  switch (step.kind) {
    case 'tap_accent': {
      let accentHits = 0;
      for (const st of notes) {
        if (isAccentNote(st.note) && st.status === 'hit') accentHits += 1;
      }
      const reqAcc = step.requireAccentHits ?? 2;
      const cleared = hitCount >= step.requiredHits && accentHits >= reqAcc;
      return {
        label: cleared
          ? `✓ 达成 ${hitCount}/${activeTotal}`
          : `命中 ${hitCount}/${step.requiredHits} · 重音 ${accentHits}/${reqAcc}`,
        cleared,
      };
    }

    case 'hold_adv': {
      let bendsHit = 0;
      for (const st of notes) {
        if (st.bendsHit) {
          for (const b of st.bendsHit) if (b) bendsHit += 1;
        }
      }
      const reqBends = step.requireBendsHit ?? 1;
      const cleared = hitCount >= step.requiredHits && bendsHit >= reqBends;
      return {
        label: cleared
          ? `✓ 折笔达成`
          : `长按 ${hitCount}/${step.requiredHits} · 折笔 ${bendsHit}/${reqBends}`,
        cleared,
      };
    }

    case 'tone_pingze': {
      let pingzeHits = 0;
      const toneStates = new Map<ToneDirection, 'hit' | 'missed'>();
      let nextTone: ToneDirection | undefined;
      for (const st of notes) {
        if (st.note.type === 'pingze' && st.status === 'hit') pingzeHits += 1;
        if (st.note.type !== 'tone') continue;
        const t = st.note.tone ?? 1;
        if (st.status === 'hit') toneStates.set(t, 'hit');
        else if (st.status === 'missed') toneStates.set(t, 'missed');
        else if (nextTone === undefined) nextTone = t;
      }
      const cleared = hitCount >= step.requiredHits && pingzeHits >= (step.requirePingzeHits ?? 0);
      return {
        label: cleared ? `✓ 达成 ${hitCount}/${activeTotal}` : `声律 ${hitCount}/${step.requiredHits}`,
        cleared,
        nextTone,
        toneStates,
      };
    }

    case 'fuse_split': {
      let fuseHits = 0;
      let splitHits = 0;
      for (const st of notes) {
        if (st.note.type === 'fuse' && st.status === 'hit') fuseHits += 1;
        if (st.note.type === 'split' && st.status === 'hit') splitHits += 1;
      }
      const cleared =
        hitCount >= step.requiredHits &&
        fuseHits >= (step.requireFuseHits ?? 0) &&
        splitHits >= (step.requireSplitHits ?? 0);
      return {
        label: cleared ? `✓ 合拆达成` : `合 ${fuseHits}/2 · 拆 ${splitHits}/3`,
        cleared,
      };
    }

    case 'mash_charge': {
      const rapid = notes.find((n) => n.note.type === 'mash' && n.note.mashMode !== 'chargeSeq');
      const chargeSeq = notes.find((n) => n.note.type === 'mash' && n.note.mashMode === 'chargeSeq');
      const cleared = hitCount >= step.requiredHits;
      if (cleared) {
        return { label: '✓ 全部击破', cleared: true };
      }
      if (rapid && rapid.status !== 'hit' && rapid.status !== 'missed') {
        return {
          label: `连打 ${rapid.mashCount}/${rapid.mashTarget}`,
          cleared: false,
        };
      }
      if (chargeSeq) {
        return {
          label: `蓄力 ${chargeSeq.mashCount}/${chargeSeq.mashTarget}`,
          cleared: false,
        };
      }
      return { label: `击破 ${hitCount}/${step.requiredHits}`, cleared: false };
    }

    case 'corrupt_rest': {
      let corruptHits = 0;
      let restPassed = 0;
      for (const st of notes) {
        if (st.note.type === 'corrupt' && st.status === 'hit') corruptHits += 1;
        if (st.note.type === 'rest' && st.status === 'hit') restPassed += 1;
      }
      const cleared =
        hitCount >= step.requiredHits &&
        corruptHits >= (step.requireCorruptHits ?? 2) &&
        restPassed >= (step.requireRestPassed ?? 1);
      return {
        label: cleared ? `✓ 净化避让达成` : `勘误 ${corruptHits}/2 · 留白 ${restPassed}/2`,
        cleared,
      };
    }

    case 'finale': {
      const cleared = hitCount >= step.requiredHits;
      const ink = snapshot?.ink;
      if (ink?.overdriveActive) {
        return { label: `✦ 破境中 · ${hitCount}/${activeTotal}`, cleared };
      }
      if (ink && ink.gauge >= 100) {
        return { label: `满墨! 按 Shift 破境`, cleared };
      }
      return {
        label: cleared ? `✓ 结业达成 ${hitCount}/${activeTotal}` : `命中 ${hitCount}/${step.requiredHits}`,
        cleared,
      };
    }

    default: {
      const cleared = hitCount >= step.requiredHits;
      return {
        label: cleared ? `✓ 达成 ${hitCount}/${activeTotal}` : `命中 ${hitCount}/${step.requiredHits}`,
        cleared,
      };
    }
  }
}

export function combineTutorialStats(results: readonly (ScoreStats | null)[]): {
  stats: ScoreStats;
  passedCount: number;
} {
  let score = 0;
  let maxCombo = 0;
  let perfect = 0;
  let great = 0;
  let good = 0;
  let miss = 0;
  let totalJudged = 0;
  let totalExpected = 0;
  let passedCount = 0;

  for (const r of results) {
    if (!r) continue;
    passedCount += 1;
    score += r.score;
    maxCombo = Math.max(maxCombo, r.maxCombo);
    perfect += r.perfect;
    great += r.great;
    good += r.good;
    miss += r.miss;
    totalJudged += r.totalJudged;
    totalExpected += r.totalExpected;
  }

  const rawAccuracy =
    totalJudged === 0
      ? 0
      : ((perfect * ACCURACY_WEIGHT.PERFECT +
          great * ACCURACY_WEIGHT.GREAT +
          good * ACCURACY_WEIGHT.GOOD) /
          totalJudged) *
        100;
  const accuracy = Math.round(rawAccuracy * 100) / 100;
  const isFullCombo = miss === 0 && totalJudged > 0;
  const isAllPerfect = isFullCombo && great === 0 && good === 0;

  return {
    passedCount,
    stats: {
      score,
      combo: 0,
      maxCombo,
      accuracy,
      grade: computeGrade(accuracy),
      perfect,
      great,
      good,
      miss,
      totalJudged,
      totalExpected,
      isFullCombo,
      isAllPerfect,
    },
  };
}

function buildVisualMarkup(step: TutorialStepSpec, keys: ResolvedTutKeys): string {
  switch (step.kind) {
    case 'tap_accent':
      return `
        <div class="tut-demo tut-pair-grid">
          <div class="tut-mini-card">
            <div class="tut-glyph-stage tut-glyph-stage--compact" aria-hidden="true">
              <span class="tut-ring-outer"></span>
              <span class="tut-ring-target"></span>
              <span class="tut-glyph tut-glyph--sm">墨</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <span class="tut-key-or">/</span>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
            </div>
            <span class="tut-key-caption">普通落印 · 缩圈重合按下</span>
          </div>
          <div class="tut-mini-card">
            <div class="tut-glyph-stage tut-glyph-stage--compact tut-glyph-stage--accent" aria-hidden="true">
              <span class="tut-stamp-outer"></span>
              <span class="tut-stamp-target"></span>
              <span class="tut-glyph tut-glyph--sm tut-glyph--accent">斩</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            </div>
            <span class="tut-key-caption">方框重音 · 1.25× 得分</span>
          </div>
        </div>
      `;

    case 'hold_adv':
      return `
        <div class="tut-demo tut-demo--col">
          <div class="tut-hold-track tut-hold-track--adv" aria-hidden="true">
            <span class="tut-glyph tut-glyph--sm">云</span>
            <div class="tut-hold-bar tut-hold-bar--wide">
              <span class="tut-hold-fill"></span>
              <span class="tut-hold-bend"><span class="tut-hold-bend-arrow">↑</span></span>
              <span class="tut-hold-head"></span>
            </div>
            <span class="tut-hold-tip-tag">◆ ${keys.accentLabel} / ○ 提笔</span>
          </div>
          <div class="tut-keys-group">
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
              <span class="tut-hold-pill">按住不放</span>
              <span class="tut-key-or">+</span>
              <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[2]}">↑</kbd>
              <span class="tut-key-or">折笔</span>
              <span class="tut-key-or">+</span>
              <kbd class="tut-key tut-key--sm tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            </div>
            <span class="tut-key-caption">长按中途用另一手轻按方向键折笔，尾端松手或敲 ${keys.accentLabel} 收笔加分</span>
          </div>
        </div>
      `;

    case 'tone_pingze': {
      const seq = step.toneSequence ?? [];
      const items = seq
        .map(
          (item) => `
            <div class="tut-tone-chip" data-codes="${keys.toneCodes[item.tone]}">
              <span class="tut-tone-arrow">${item.arrow}</span>
              <span class="tut-tone-char">${item.text}</span>
              <span class="tut-tone-meta">${item.pinyin} · ${item.label}</span>
              <span class="tut-tone-alt">${keys.toneLabel[item.tone]}</span>
            </div>
          `,
        )
        .join('');
      return `
        <div class="tut-demo tut-demo--tone">
          <div class="tut-tone-grid">${items}</div>
          <div class="tut-pingze-row">
            <span class="tut-pz-badge tut-pz-badge--ping" data-codes="${keys.toneCodes[1]},${keys.toneCodes[2]}">
              <strong>平</strong> → 或 ↑ 任一
            </span>
            <span class="tut-pz-badge tut-pz-badge--ze" data-codes="${keys.toneCodes[3]},${keys.toneCodes[4]}">
              <strong>仄</strong> ← 或 ↓ 任一
            </span>
            <span class="tut-key-caption">均享 <strong>×2 连击与得分</strong></span>
          </div>
        </div>
      `;
    }

    case 'gliss':
      return `
        <div class="tut-demo tut-demo--col">
          <div class="tut-gliss-showcase">
            <div class="tut-gliss-item">
              <span class="tut-gliss-char">鸣</span>
              <div class="tut-gliss-steps">
                <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[2]}">↑</kbd>
                <span class="tut-key-or">→</span>
                <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[1]}">→</kbd>
              </div>
            </div>
            <div class="tut-gliss-item">
              <span class="tut-gliss-char">浪</span>
              <div class="tut-gliss-steps">
                <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[4]}">↓</kbd>
                <span class="tut-key-or">→</span>
                <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[2]}">↑</kbd>
              </div>
            </div>
            <div class="tut-gliss-item">
              <span class="tut-gliss-char">舞</span>
              <div class="tut-gliss-steps">
                <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[3]}">←</kbd>
                <span class="tut-key-or">→</span>
                <kbd class="tut-key tut-key--sm tut-key--gold" data-codes="${keys.toneCodes[2]}">↑</kbd>
              </div>
            </div>
          </div>
          <span class="tut-key-caption">沿着字下弯弧亮起的箭头<strong>依次连按方向键</strong>（×2 连击）</span>
        </div>
      `;

    case 'fuse_split':
      return `
        <div class="tut-demo tut-pair-grid">
          <div class="tut-mini-card">
            <div class="tut-struct-preview" aria-hidden="true">
              <span class="tut-part-chip tut-part-l">日</span>
              <span class="tut-part-arrow">⇢ ⇠</span>
              <span class="tut-part-chip tut-part-r">月</span>
              <span class="tut-part-eq">=</span>
              <span class="tut-glyph tut-glyph--sm tut-glyph--accent">明</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <span class="tut-key-or">+</span>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
              <span class="tut-key-or">/</span>
              <kbd class="tut-key tut-key--sm tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            </div>
            <span class="tut-key-caption"><strong>合字 · 同时按</strong>（左右 ${keys.leftLabel}+${keys.rightLabel}，上下 ${keys.accentLabel}+${keys.leftLabel}）</span>
          </div>
          <div class="tut-mini-card">
            <div class="tut-struct-preview" aria-hidden="true">
              <span class="tut-glyph tut-glyph--sm">晶</span>
              <span class="tut-part-eq">⚡</span>
              <span class="tut-part-chip">日</span>
              <span class="tut-part-chip">日</span>
              <span class="tut-part-chip">日</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <span class="tut-key-or">→</span>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
              <span class="tut-key-or">→</span>
              <kbd class="tut-key tut-key--sm tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            </div>
            <span class="tut-key-caption"><strong>拆字 · 依次按</strong>（左右 ${keys.leftLabel}→${keys.rightLabel}，上下 ${keys.leftLabel}→${keys.accentLabel}，三部 ${keys.leftLabel}→${keys.rightLabel}→${keys.accentLabel}）</span>
          </div>
        </div>
      `;

    case 'charge':
      return `
        <div class="tut-demo">
          <div class="tut-charge-well" aria-hidden="true">
            <span class="tut-charge-liquid"></span>
            <span class="tut-charge-dash"></span>
            <span class="tut-glyph tut-glyph--sm">开</span>
          </div>
          <div class="tut-keys-group">
            <div class="tut-charge-steps">
              <span class="tut-charge-step is-hold">① 虚线圈到 → 提前按住蓄墨</span>
              <span class="tut-key-or">→</span>
              <span class="tut-charge-step is-release">② 实线圈重合 → 松手落印！</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
              <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            </div>
            <span class="tut-key-caption">与普通点按相反：<strong>先按住、到点松手</strong></span>
          </div>
        </div>
      `;

    case 'mash_charge':
      return `
        <div class="tut-demo tut-pair-grid">
          <div class="tut-mini-card">
            <div class="tut-glyph-stage tut-glyph-stage--compact tut-glyph-stage--mash" aria-hidden="true">
              <span class="tut-ring-target tut-ring-target--mash"></span>
              <span class="tut-glyph tut-glyph--sm tut-glyph--mash">破</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--sm tut-key--alt-l" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <span class="tut-key-or">⇄</span>
              <kbd class="tut-key tut-key--sm tut-key--alt-r" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
            </div>
            <span class="tut-key-caption"><strong>急速连打</strong> · 交替狂敲击破</span>
          </div>
          <div class="tut-mini-card tut-mini-card--highlight">
            <div class="tut-charge-seq-col" aria-hidden="true">
              <span class="is-lit">字</span><span class="is-lit">里</span><span>行</span><span>间</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="${keys.accentCodes}">按住 ${keys.accentLabel}</kbd>
              <span class="tut-key-or">+</span>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
              <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
            </div>
            <span class="tut-key-caption"><strong>蓄力连打</strong> · 必须先按住 ${keys.accentLabel} 再敲 ${keys.leftLabel}/${keys.rightLabel}</span>
          </div>
        </div>
      `;

    case 'corrupt_rest':
      return `
        <div class="tut-demo tut-pair-grid">
          <div class="tut-mini-card">
            <div class="tut-corrupt-box" aria-hidden="true">
              <span class="tut-corrupt-bad">洪</span>
              <span class="tut-corrupt-arrow">→</span>
              <span class="tut-corrupt-good">鸿</span>
            </div>
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            </div>
            <span class="tut-key-caption"><strong>勘误字</strong> · 红框抖动错字按 ${keys.accentLabel} 净化</span>
          </div>
          <div class="tut-mini-card">
            <div class="tut-rest-box" aria-hidden="true">
              <span class="tut-rest-x">✕</span>
              <span class="tut-rest-char">留</span>
            </div>
            <span class="tut-rest-pill">松开双手 · 切勿按键</span>
            <span class="tut-key-caption"><strong>留白</strong> · 静待飘过即获 PERFECT</span>
          </div>
        </div>
      `;

    case 'finale':
      return `
        <div class="tut-demo tut-demo--finale">
          <div class="tut-choice-pair" aria-hidden="true">
            <span class="tut-split-pill tut-split-pill--ink">${keys.leftLabel} ← 表 · 守墨</span>
            <span class="tut-split-arrow">择字</span>
            <span class="tut-split-pill tut-split-pill--glitch">里 · 破境 → ${keys.rightLabel}</span>
          </div>
          <div class="tut-key-row">
            <kbd class="tut-key tut-key--sm" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
            <kbd class="tut-key tut-key--sm" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
            <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
            <kbd class="tut-key tut-key--wide tut-key--gold" data-codes="${keys.odCodes}">${keys.odLabel} 破境</kbd>
          </div>
          <span class="tut-key-caption">墨韵蓄满 100% 时按 <strong>${keys.odLabel}</strong> 破境反转境界并显现隐藏〔里句〕</span>
        </div>
      `;
  }
}

function buildDockKeysMarkup(step: TutorialStepSpec, keys: ResolvedTutKeys): string {
  switch (step.kind) {
    case 'tap_accent':
    case 'fuse_split':
    case 'charge':
    case 'mash_charge':
      return `
        <kbd class="tut-dock-key" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide tut-dock-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
      `;
    case 'hold_adv':
      return `
        <kbd class="tut-dock-key" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.toneCodes[2]}">↑</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide tut-dock-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
      `;
    case 'tone_pingze': {
      const seq = step.toneSequence ?? [];
      return seq
        .map(
          (item) =>
            `<span class="tut-dock-tone" data-tone="${item.tone}" data-codes="${keys.toneCodes[item.tone]}">${item.arrow}${item.text}</span>`,
        )
        .join('');
    }
    case 'gliss':
      return `
        <kbd class="tut-dock-key" data-codes="${keys.toneCodes[2]}">↑</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.toneCodes[1]}">→</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.toneCodes[4]}">↓</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.toneCodes[3]}">←</kbd>
      `;
    case 'corrupt_rest':
      return `
        <kbd class="tut-dock-key" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide tut-dock-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
      `;
    case 'finale':
      return `
        <kbd class="tut-dock-key" data-codes="${keys.leftCodes}">${keys.leftLabel}</kbd>
        <kbd class="tut-dock-key" data-codes="${keys.rightCodes}">${keys.rightLabel}</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide tut-dock-key--accent" data-codes="${keys.accentCodes}">${keys.accentLabel}</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide" data-codes="${keys.odCodes}">${keys.odLabel}</kbd>
      `;
  }
}

interface KeyCapBinding {
  readonly el: HTMLElement;
  readonly codes: readonly string[];
}

export class TutorialView {
  public readonly el: HTMLElement;

  private readonly modalWrapEl: HTMLElement;
  private readonly modalCardEl: HTMLElement;
  private readonly stepperEl: HTMLElement;
  private readonly passBannerEl: HTMLElement;
  private readonly kickerEl: HTMLElement;
  private readonly goalBadgeEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly descEl: HTMLElement;
  private readonly visualEl: HTMLElement;
  private readonly tipEl: HTMLElement;
  private readonly actionsEl: HTMLElement;
  private readonly primaryBtn: HTMLButtonElement;
  private readonly primaryLabelEl: HTMLElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly exitBtn: HTMLButtonElement;

  private readonly dockWrapEl: HTMLElement;
  private readonly dockStepEl: HTMLElement;
  private readonly dockCueEl: HTMLElement;
  private readonly dockKeysEl: HTMLElement;
  private readonly dockCountInEl: HTMLElement;
  private readonly dockPips: HTMLElement[];
  private readonly dockProgressEl: HTMLElement;

  private modalMode: TutorialModalMode = 'briefing';
  private activeStep: TutorialStepSpec | null = null;
  private activeStepSig = '';
  private resolvedKeys: ResolvedTutKeys = resolveTutKeys(getPresetBindings('standard'));
  private keyNodes: KeyCapBinding[] = [];
  private toneDockNodes: Map<ToneDirection, HTMLElement> = new Map();
  private lastCountInActive: boolean | null = null;
  private lastCountInBeat = -1;
  private lastProgressLabel = '';
  private lastProgressCleared: boolean | null = null;
  private lastToneSig = '';

  constructor(callbacks: TutorialCallbacks) {
    this.el = document.createElement('section');
    this.el.className = 'screen tutorial-screen';
    this.el.setAttribute('aria-label', '新手教程');
    this.el.hidden = true;

    const stepperHtml = TUTORIAL_STEPS.map(
      (step) => `
        <button type="button" class="tut-step-pill" data-step-idx="${step.index}" title="${step.title}">
          <span class="tut-step-num">${pad2(step.index + 1)}</span>
          <span class="tut-step-name">${step.shortLabel}</span>
        </button>
      `,
    ).join('');

    this.el.innerHTML = `
      <div class="tutorial-modal" role="dialog" aria-modal="true" aria-labelledby="tutorial-modal-title" hidden>
        <div class="editorial-card tutorial-card">
          <span class="card-corners" aria-hidden="true"></span>

          <nav class="tutorial-stepper" aria-label="教程章节">${stepperHtml}</nav>

          <div class="tutorial-pass-banner" data-role="pass-banner" hidden></div>

          <header class="tutorial-header">
            <div class="tutorial-kicker-row">
              <span class="tutorial-kicker" data-role="kicker"></span>
              <span class="tutorial-goal-badge" data-role="goal-badge"></span>
            </div>
            <h2 id="tutorial-modal-title" class="tutorial-title" data-role="title"></h2>
            <p class="tutorial-desc" data-role="desc"></p>
          </header>

          <div class="tutorial-visual" data-role="visual"></div>

          <p class="tutorial-tip" data-role="tip"></p>

          <footer class="tutorial-actions">
            <button type="button" class="btn btn--primary" data-role="primary">
              <span data-role="primary-label">开始本节</span>
              <kbd class="kbd kbd--subtle">Enter</kbd>
            </button>
            <button type="button" class="btn" data-role="skip">跳过本节</button>
            <button type="button" class="btn btn--ghost" data-role="exit">
              <span>退出教程</span>
              <kbd class="kbd kbd--subtle">ESC</kbd>
            </button>
          </footer>
        </div>
      </div>

      <div class="tutorial-dock-wrap" hidden>
        <div class="tutorial-dock" role="status" aria-live="polite">
          <span class="tut-dock-step" data-role="dock-step"></span>
          <span class="tut-dock-sep" aria-hidden="true"></span>
          <span class="tut-dock-cue" data-role="dock-cue"></span>
          <div class="tut-dock-keys" data-role="dock-keys"></div>
          <div class="tut-dock-status">
            <div class="tut-countin" data-role="dock-countin" aria-label="预备拍">
              <span class="tut-countin-label">预备</span>
              <span class="tut-pip" data-pip="0"></span>
              <span class="tut-pip" data-pip="1"></span>
              <span class="tut-pip" data-pip="2"></span>
              <span class="tut-pip" data-pip="3"></span>
            </div>
            <span class="tut-dock-progress" data-role="dock-progress" hidden></span>
          </div>
        </div>
      </div>
    `;

    this.modalWrapEl = this.query<HTMLElement>('.tutorial-modal');
    this.modalCardEl = this.query<HTMLElement>('.tutorial-card');
    this.stepperEl = this.query<HTMLElement>('.tutorial-stepper');
    this.passBannerEl = this.query<HTMLElement>('[data-role="pass-banner"]');
    this.kickerEl = this.query<HTMLElement>('[data-role="kicker"]');
    this.goalBadgeEl = this.query<HTMLElement>('[data-role="goal-badge"]');
    this.titleEl = this.query<HTMLElement>('[data-role="title"]');
    this.descEl = this.query<HTMLElement>('[data-role="desc"]');
    this.visualEl = this.query<HTMLElement>('[data-role="visual"]');
    this.tipEl = this.query<HTMLElement>('[data-role="tip"]');
    this.actionsEl = this.query<HTMLElement>('.tutorial-actions');
    this.primaryBtn = this.query<HTMLButtonElement>('[data-role="primary"]');
    this.primaryLabelEl = this.query<HTMLElement>('[data-role="primary-label"]');
    this.skipBtn = this.query<HTMLButtonElement>('[data-role="skip"]');
    this.exitBtn = this.query<HTMLButtonElement>('[data-role="exit"]');

    this.dockWrapEl = this.query<HTMLElement>('.tutorial-dock-wrap');
    this.dockStepEl = this.query<HTMLElement>('[data-role="dock-step"]');
    this.dockCueEl = this.query<HTMLElement>('[data-role="dock-cue"]');
    this.dockKeysEl = this.query<HTMLElement>('[data-role="dock-keys"]');
    this.dockCountInEl = this.query<HTMLElement>('[data-role="dock-countin"]');
    this.dockPips = Array.from(this.dockCountInEl.querySelectorAll<HTMLElement>('.tut-pip'));
    this.dockProgressEl = this.query<HTMLElement>('[data-role="dock-progress"]');

    this.primaryBtn.addEventListener('click', () => {
      this.primaryBtn.blur();
      if (this.modalMode === 'retry') {
        callbacks.onRetryStep();
      } else {
        callbacks.onStartStep();
      }
    });

    this.skipBtn.addEventListener('click', () => {
      this.skipBtn.blur();
      callbacks.onSkipStep();
    });

    this.exitBtn.addEventListener('click', () => {
      this.exitBtn.blur();
      callbacks.onExit();
    });

    this.stepperEl.addEventListener('click', (event) => {
      const target =
        event.target instanceof HTMLElement
          ? event.target.closest<HTMLButtonElement>('.tut-step-pill')
          : null;
      if (!target) return;
      const idx = Number(target.dataset.stepIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < TUTORIAL_STEPS.length) {
        target.blur();
        callbacks.onSelectStep(idx);
      }
    });
  }

  public setKeyBindings(kb: KeyBindings): void {
    this.resolvedKeys = resolveTutKeys(kb);
    this.activeStepSig = '';
    if (this.activeStep) {
      this.mountStepVisuals(this.activeStep);
    }
  }

  public setVisible(visible: boolean): void {
    this.el.hidden = !visible;
  }

  public showBriefing(
    step: TutorialStepSpec,
    passedIndices: ReadonlySet<number>,
    prevPassNote: string | null,
    totalSteps: number,
  ): void {
    this.modalMode = 'briefing';
    this.modalCardEl.classList.remove('is-retry');
    this.updateStepper(step.index, passedIndices);
    this.mountStepVisuals(step);

    if (prevPassNote) {
      this.passBannerEl.textContent = prevPassNote;
      this.passBannerEl.hidden = false;
    } else {
      this.passBannerEl.textContent = '';
      this.passBannerEl.hidden = true;
    }

    this.kickerEl.textContent = `STEP ${pad2(step.index + 1)} / ${pad2(totalSteps)} · ${step.codeLabel}`;
    this.goalBadgeEl.textContent = `目标：${step.goalLabel}`;
    this.titleEl.textContent = step.title;
    this.descEl.textContent = step.instruction;
    this.tipEl.textContent = step.tip;
    this.primaryBtn.disabled = false;
    this.primaryLabelEl.textContent = '开始本节';

    this.updateSkipButton(step.index, passedIndices.size, totalSteps);

    this.dockWrapEl.hidden = true;
    this.modalWrapEl.hidden = false;
    this.el.hidden = false;
    this.restartCardAnimation();
    this.primaryBtn.focus({ preventScroll: true });
  }

  public showRetry(
    step: TutorialStepSpec,
    passedIndices: ReadonlySet<number>,
    evaluation: TutorialEvaluation,
    totalSteps: number,
  ): void {
    this.modalMode = 'retry';
    this.modalCardEl.classList.add('is-retry');
    this.updateStepper(step.index, passedIndices);
    this.mountStepVisuals(step);

    this.passBannerEl.textContent = '';
    this.passBannerEl.hidden = true;

    this.kickerEl.textContent = `STEP ${pad2(step.index + 1)} / ${pad2(totalSteps)} · 再试一次`;
    this.goalBadgeEl.textContent = evaluation.summary;
    this.titleEl.textContent = `差一点就掌握「${step.shortLabel}」了`;
    this.descEl.textContent = evaluation.retryTip;
    this.tipEl.textContent = step.tip;
    this.primaryBtn.disabled = false;
    this.primaryLabelEl.textContent = '重试本节';

    this.updateSkipButton(step.index, passedIndices.size, totalSteps);

    this.dockWrapEl.hidden = true;
    this.modalWrapEl.hidden = false;
    this.el.hidden = false;
    this.restartCardAnimation();
    this.primaryBtn.focus({ preventScroll: true });
  }

  public showPlaying(step: TutorialStepSpec, totalSteps: number): void {
    this.mountStepVisuals(step);
    this.dockStepEl.textContent = `${pad2(step.index + 1)}/${pad2(totalSteps)} · ${step.shortLabel}`;
    this.dockCueEl.textContent = step.dockCue;

    this.lastCountInActive = null;
    this.lastCountInBeat = -1;
    this.lastProgressLabel = '';
    this.lastProgressCleared = null;
    this.lastToneSig = '';
    this.dockProgressEl.classList.remove('is-cleared');

    this.modalWrapEl.hidden = true;
    this.dockWrapEl.hidden = false;
    this.el.hidden = false;
  }

  public setStartLoading(loading: boolean): void {
    this.primaryBtn.disabled = loading;
    if (loading) {
      this.primaryLabelEl.textContent = '准备音频…';
    } else {
      this.primaryLabelEl.textContent = this.modalMode === 'retry' ? '重试本节' : '开始本节';
    }
  }

  public updatePlaying(step: TutorialStepSpec, snapshot: FrameSnapshot): void {
    const beatFloor = Math.floor(snapshot.beat);
    const inCountIn = snapshot.beat < TUTORIAL_COUNTIN_BEATS;

    if (inCountIn !== this.lastCountInActive) {
      this.lastCountInActive = inCountIn;
      this.dockCountInEl.hidden = !inCountIn;
      this.dockProgressEl.hidden = inCountIn;
    }

    const progress =
      !inCountIn || step.kind === 'tone_pingze'
        ? getTutorialLiveProgress(step, snapshot.notes, snapshot)
        : null;

    if (inCountIn) {
      if (beatFloor !== this.lastCountInBeat) {
        this.lastCountInBeat = beatFloor;
        for (let i = 0; i < this.dockPips.length; i += 1) {
          this.dockPips[i].classList.toggle('is-lit', beatFloor >= 0 && i <= beatFloor);
          this.dockPips[i].classList.toggle('is-now', i === beatFloor);
        }
      }
    } else if (progress) {
      if (progress.label !== this.lastProgressLabel) {
        this.lastProgressLabel = progress.label;
        this.dockProgressEl.textContent = progress.label;
      }
      if (progress.cleared !== this.lastProgressCleared) {
        this.lastProgressCleared = progress.cleared;
        this.dockProgressEl.classList.toggle('is-cleared', progress.cleared);
      }
    }

    if (step.kind === 'tone_pingze' && this.toneDockNodes.size > 0 && progress) {
      const sig = `${progress.nextTone ?? 0}:${progress.toneStates?.get(1) ?? ''}:${progress.toneStates?.get(2) ?? ''}:${progress.toneStates?.get(3) ?? ''}:${progress.toneStates?.get(4) ?? ''}`;
      if (sig !== this.lastToneSig) {
        this.lastToneSig = sig;
        for (const [tone, node] of this.toneDockNodes.entries()) {
          const st = progress.toneStates?.get(tone);
          node.classList.toggle('is-next', progress.nextTone === tone);
          node.classList.toggle('is-done', st === 'hit');
          node.classList.toggle('is-missed', st === 'missed');
        }
      }
    }
  }

  public setPressedKeys(pressedCodes: ReadonlySet<string>): void {
    for (let i = 0; i < this.keyNodes.length; i += 1) {
      const { el, codes } = this.keyNodes[i];
      let down = false;
      for (let j = 0; j < codes.length; j += 1) {
        if (pressedCodes.has(codes[j])) {
          down = true;
          break;
        }
      }
      el.classList.toggle('is-pressed', down);
    }
  }

  public isModalVisible(): boolean {
    return !this.el.hidden && !this.modalWrapEl.hidden;
  }

  private mountStepVisuals(step: TutorialStepSpec): void {
    this.activeStep = step;
    const keys = this.resolvedKeys;
    const sig = `${step.id}:${keys.leftCodes}:${keys.rightCodes}:${keys.accentCodes}:${keys.odCodes}:${keys.toneCodes[1]}:${keys.toneCodes[2]}`;
    if (this.activeStepSig === sig) return;
    this.activeStepSig = sig;
    this.visualEl.innerHTML = buildVisualMarkup(step, keys);
    this.dockKeysEl.innerHTML = buildDockKeysMarkup(step, keys);
    this.keyNodes = Array.from(this.el.querySelectorAll<HTMLElement>('[data-codes]'))
      .map((el) => ({ el, codes: (el.dataset.codes ?? '').split(',').filter(Boolean) }))
      .filter((item) => item.codes.length > 0);
    this.toneDockNodes.clear();
    const toneNodes = this.dockKeysEl.querySelectorAll<HTMLElement>('[data-tone]');
    for (const node of toneNodes) {
      const t = Number(node.dataset.tone) as ToneDirection;
      if (t >= 1 && t <= 4) {
        this.toneDockNodes.set(t, node);
      }
    }
  }

  private updateSkipButton(stepIndex: number, passedCount: number, totalSteps: number): void {
    const isLast = stepIndex >= totalSteps - 1;
    if (isLast && passedCount === 0) {
      this.skipBtn.hidden = true;
      this.actionsEl.classList.add('is-double');
      return;
    }
    this.skipBtn.hidden = false;
    this.actionsEl.classList.remove('is-double');
    this.skipBtn.textContent = isLast ? '跳过并结业' : '跳过本节';
  }

  private updateStepper(activeIndex: number, passedIndices: ReadonlySet<number>): void {
    const pills = this.stepperEl.querySelectorAll<HTMLButtonElement>('.tut-step-pill');
    for (const pill of pills) {
      const idx = Number(pill.dataset.stepIdx);
      const isActive = idx === activeIndex;
      const isPassed = passedIndices.has(idx);
      pill.classList.toggle('is-active', isActive);
      pill.classList.toggle('is-passed', isPassed);
      pill.setAttribute('aria-current', isActive ? 'step' : 'false');
      const numEl = pill.querySelector<HTMLElement>('.tut-step-num');
      if (numEl) {
        numEl.textContent = isPassed ? '✓' : pad2(idx + 1);
      }
    }
  }

  private restartCardAnimation(): void {
    this.modalCardEl.style.animation = 'none';
    void this.modalCardEl.offsetWidth;
    this.modalCardEl.style.animation = '';
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`TutorialView missing element: ${selector}`);
    }
    return node;
  }
}
