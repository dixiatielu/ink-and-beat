import type { ThemeId } from '../chart';
import type { Grade } from '../engine';

export interface DivaSongVisual {
  readonly jacket: string;
  readonly voicebank: string;
  readonly genreBadge: string;
  readonly accentHex: string;
  readonly line: string;
}

export interface OverdriveCutinCopy {
  readonly image: string;
  readonly kicker: string;
  readonly title: string;
  readonly quote: string;
  readonly voiceTag: string;
}

export const DIVA_PROFILE = {
  name: '墨璃',
  romaji: 'MOLI',
  voicebankId: 'CN-V5 · 0421',
  inkFormTitle: '水墨流光形态',
  glitchFormTitle: '星虹歌姬形态',
  sprites: {
    ink: './assets/diva-ink.png',
    glitch: './assets/diva-glitch.png',
    resultS: './assets/diva-result-s.png',
    resultCheer: './assets/diva-result-cheer.png',
  },
  cutins: {
    ink: './assets/cutin-ink.png',
    glitch: './assets/cutin-glitch.png',
  },
} as const;

export const SONG_VISUALS: Readonly<Record<string, DivaSongVisual>> = {
  moren: {
    jacket: './assets/jacket-moren.png',
    voicebank: '筝 × 长笛',
    genreBadge: '国风流行 · PV',
    accentHex: '#2ca8e8',
    line: '《墨刃惊鸿》！先听筝弹一句，再跟着长笛走♪',
  },
  chixia: {
    jacket: './assets/jacket-chixia.png',
    voicebank: '钢琴 × 弦乐',
    genreBadge: '戏韵古风 · PV',
    accentHex: '#e2363c',
    line: '《赤霞戏梦》里，试着跟着钢琴数「一二三、一二三」♪',
  },
  saibo: {
    jacket: './assets/jacket-saibo.png',
    voicebank: '钟音 × 合成器',
    genreBadge: '霓虹碎拍 · PV',
    accentHex: '#9d6bff',
    line: '142 BPM《赛博残卷》！手指热身好了吗？星虹舞台全开✨',
  },
};

export const FALLBACK_SONG_VISUAL: DivaSongVisual = {
  jacket: './assets/jacket-moren.png',
  voicebank: '墨璃 V5 · 自定义曲目',
  genreBadge: '自制 PV',
  accentHex: '#38b6ff',
  line: '你导入的新曲子吗？已经准备好跟着你的歌词开唱啦♪',
};

export function getSongVisual(songId?: string | null): DivaSongVisual {
  if (songId && SONG_VISUALS[songId]) {
    return SONG_VISUALS[songId]!;
  }
  return FALLBACK_SONG_VISUAL;
}

export const DIVA_LINES: Readonly<Record<ThemeId, readonly string[]>> = {
  ink: [
    '纸墨已研好，今天也一起唱出字里行间的光芒吧♪',
    '轻戳我的话……可是会掉落隐藏灵感的哦！',
    '笔锋起落之间，每个声调都是我们的节拍～',
    '点左上角切到「星虹电墨」，看我换上霓虹演出服✨',
    '砚台墨韵蓄满时按下 Shift，就能和我一起发动「破境」大招！',
  ],
  glitch: [
    '节拍同步 100%！墨璃 V5 星虹歌姬模式启动✨',
    '戴上耳机，把旋律拉满——副歌的高光时刻马上到来♪',
    '墨韵满溢时按下 Shift，全频星虹破境由我来领奏！',
    '就算切换成星虹电墨，水墨的魂也一直藏在音符里哦～',
    '今天想挑战标准还是大师谱面？我随时都能跟上你的手速！',
  ],
};

export const OVERDRIVE_CUTIN_COPY: Readonly<Record<ThemeId, OverdriveCutinCopy>> = {
  ink: {
    image: DIVA_PROFILE.cutins.ink,
    kicker: 'MOLI V5 OVERDRIVE // 1.5× SCORE',
    title: '破境 · 墨韵流光',
    quote: '「以墨为弦，落笔成光——全境解放！」',
    voiceTag: '墨璃 · 水墨境',
  },
  glitch: {
    image: DIVA_PROFILE.cutins.glitch,
    kicker: 'MOLI V5 OVERDRIVE // 1.5× SCORE',
    title: '破境 · 星虹共鸣',
    quote: '「声频同步 100%——星海舞台，全开！」',
    voiceTag: '墨璃 · 星虹境',
  },
};

export interface ResultDivaPresentation {
  readonly sprite: string;
  readonly mood: 'celebrate' | 'cheer';
  readonly badge: string;
  readonly quote: string;
}

export function getResultDivaPresentation(params: {
  grade: Grade;
  isAllPerfect: boolean;
  isFullCombo: boolean;
  failed?: boolean;
  isTutorial?: boolean;
  passedTutorial?: boolean;
}): ResultDivaPresentation {
  if (params.isTutorial) {
    return params.passedTutorial !== false
      ? {
          sprite: DIVA_PROFILE.sprites.resultS,
          mood: 'celebrate',
          badge: '墨璃 · 入门认证',
          quote: '「太棒啦！所有笔法都顺利掌握了，正式舞台见吧♪」',
        }
      : {
          sprite: DIVA_PROFILE.sprites.resultCheer,
          mood: 'cheer',
          badge: '墨璃 · 陪练中',
          quote: '「已经很有感觉啦！随时可以再回来和我一起热身哦～」',
        };
  }
  if (params.failed) {
    return {
      sprite: DIVA_PROFILE.sprites.resultCheer,
      mood: 'cheer',
      badge: '墨璃 · 打气应援',
      quote: '「别气馁！刚才的旋律我帮你记着呢，深呼吸再来一局吧♪」',
    };
  }
  if (params.isAllPerfect) {
    return {
      sprite: DIVA_PROFILE.sprites.resultS,
      mood: 'celebrate',
      badge: '墨璃 · 全连无瑕',
      quote: '「ALL PERFECT！！每一字都踩在心跳上，你就是传说级调教大师✨」',
    };
  }
  if (params.isFullCombo) {
    return {
      sprite: DIVA_PROFILE.sprites.resultS,
      mood: 'celebrate',
      badge: '墨璃 · 满连喝彩',
      quote: '「FULL COMBO 达成！一口气唱到终章的感觉真是太耀眼啦♪」',
    };
  }
  if (params.grade === 'S') {
    return {
      sprite: DIVA_PROFILE.sprites.resultS,
      mood: 'celebrate',
      badge: '墨璃 · 神品礼赞',
      quote: '「S 级神品！墨韵与星光完美交织，我们今天的演出超默契呢✨」',
    };
  }
  if (params.grade === 'A') {
    return {
      sprite: DIVA_PROFILE.sprites.resultCheer,
      mood: 'cheer',
      badge: '墨璃 · 妙品鼓励',
      quote: '「A 级妙品！已经非常流畅动听啦，下次一起冲击 S 级吧♪」',
    };
  }
  if (params.grade === 'B') {
    return {
      sprite: DIVA_PROFILE.sprites.resultCheer,
      mood: 'cheer',
      badge: '墨璃 · 舞台应援',
      quote: '「B 级佳品！副歌的节奏感很稳哦，再多试一遍就会惊艳全场～」',
    };
  }
  return {
    sprite: DIVA_PROFILE.sprites.resultCheer,
    mood: 'cheer',
    badge: '墨璃 · 暖心陪伴',
    quote: '「没关系没关系！熟悉一下歌词和拍子，我一直都在舞台上等你♪」',
  };
}

let preloaded = false;

/** Preloads Moli sprites, song jackets, and Overdrive Cut-ins for instant transitions. */
export function preloadDivaAssets(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  const urls = [
    DIVA_PROFILE.sprites.ink,
    DIVA_PROFILE.sprites.glitch,
    DIVA_PROFILE.sprites.resultS,
    DIVA_PROFILE.sprites.resultCheer,
    DIVA_PROFILE.cutins.ink,
    DIVA_PROFILE.cutins.glitch,
    SONG_VISUALS.moren!.jacket,
    SONG_VISUALS.chixia!.jacket,
    SONG_VISUALS.saibo!.jacket,
  ];
  for (const url of urls) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}
