import type {
  StoryBackdropId,
  StoryChapterId,
  StoryChapterSpec,
  StoryEndingId,
  StoryEndingSpec,
  StoryLine,
  StoryPostSongContext,
  StoryProgress,
} from './types';
import { getChapterBranchTrail, resolveStoryEnding } from './storyState';

export interface StoryBackdropAsset {
  readonly url: string;
  readonly fallbackGradient: string;
  readonly caption: string;
  readonly isCg?: boolean;
}

export const STORY_BACKDROPS: Readonly<Record<StoryBackdropId, StoryBackdropAsset>> = {
  studio: {
    url: './assets/story/bg-studio.png',
    fallbackGradient:
      'radial-gradient(circle at 26% 32%, rgba(212, 168, 92, 0.28), transparent 48%), radial-gradient(circle at 76% 38%, rgba(44, 168, 232, 0.24), transparent 52%), linear-gradient(145deg, #1b1820 0%, #24212c 48%, #121522 100%)',
    caption: '深夜调音书斋 · 丑时',
  },
  'ink-river': {
    url: './assets/story/bg-ink-river.png',
    fallbackGradient:
      'radial-gradient(circle at 50% 24%, rgba(244, 237, 224, 0.36), transparent 44%), linear-gradient(180deg, #1a2838 0%, #263b4c 52%, #131c26 100%)',
    caption: '墨江孤舟 · 月落西江',
  },
  'crimson-theater': {
    url: './assets/story/bg-crimson-theater.png',
    fallbackGradient:
      'radial-gradient(circle at 72% 28%, rgba(255, 196, 108, 0.36), transparent 42%), linear-gradient(160deg, #4b181f 0%, #7c2427 48%, #2a1016 100%)',
    caption: '赤霞水榭 · 夕照戏台',
  },
  'cyber-city': {
    url: './assets/story/bg-cyber-city.png',
    fallbackGradient:
      'radial-gradient(circle at 30% 28%, rgba(0, 240, 255, 0.26), transparent 44%), radial-gradient(circle at 74% 34%, rgba(255, 36, 127, 0.26), transparent 46%), linear-gradient(165deg, #0b0920 0%, #191042 54%, #090718 100%)',
    caption: '星虹残卷城 · 零点频段',
  },
  'cg-true': {
    url: './assets/story/cg-ending-true.png',
    fallbackGradient:
      'radial-gradient(circle at 46% 32%, rgba(255, 224, 166, 0.42), transparent 48%), radial-gradient(circle at 68% 42%, rgba(56, 198, 255, 0.34), transparent 52%), linear-gradient(155deg, #272235 0%, #3a324f 50%, #1d2638 100%)',
    caption: '真结局 · 字里行间',
    isCg: true,
  },
  'cg-ink': {
    url: './assets/story/cg-ending-ink.png',
    fallbackGradient:
      'radial-gradient(circle at 48% 36%, rgba(244, 212, 148, 0.32), transparent 46%), linear-gradient(170deg, #1b242c 0%, #2c3a43 52%, #151b22 100%)',
    caption: '水墨结局 · 长卷归墨',
    isCg: true,
  },
  'cg-glitch': {
    url: './assets/story/cg-ending-glitch.png',
    fallbackGradient:
      'radial-gradient(circle at 50% 30%, rgba(0, 240, 255, 0.34), transparent 48%), radial-gradient(circle at 64% 60%, rgba(255, 36, 127, 0.34), transparent 52%), linear-gradient(155deg, #120b2e 0%, #24124d 50%, #09061a 100%)',
    caption: '星虹结局 · 星海新章',
    isCg: true,
  },
  'cutin-ink': {
    url: './assets/cutin-ink.png',
    fallbackGradient: 'linear-gradient(135deg, #1b1917 0%, #4d1b18 100%)',
    caption: '破境 · 墨韵流光',
    isCg: true,
  },
  'cutin-glitch': {
    url: './assets/cutin-glitch.png',
    fallbackGradient: 'linear-gradient(135deg, #0b0924 0%, #36124e 100%)',
    caption: '破境 · 星虹共鸣',
    isCg: true,
  },
  'jacket-moren': {
    url: './assets/jacket-moren.png',
    fallbackGradient: 'linear-gradient(135deg, #182738 0%, #2d4d68 100%)',
    caption: '曲绘 · 墨刃惊鸿',
    isCg: true,
  },
  'jacket-chixia': {
    url: './assets/jacket-chixia.png',
    fallbackGradient: 'linear-gradient(135deg, #56161c 0%, #9b302b 100%)',
    caption: '曲绘 · 赤霞戏梦',
    isCg: true,
  },
  'jacket-saibo': {
    url: './assets/jacket-saibo.png',
    fallbackGradient: 'linear-gradient(135deg, #100b2d 0%, #3a1968 100%)',
    caption: '曲绘 · 赛博残卷',
    isCg: true,
  },
};

export const STORY_ENDINGS: Readonly<Record<StoryEndingId, StoryEndingSpec>> = {
  true: {
    id: 'true',
    code: 'TRUE END · 01',
    badge: '真结局 · 双境共生',
    title: '字里行间 · 共鸣之晨',
    subtitle: '墨不溺于旧纸，光不迷于虚海。',
    epigraph: '「原来我从未被撕成两半——笔锋落下是水墨，节拍响起便是星虹。」',
    unlockHint: '在三曲择字分歧中同时触碰水墨与星虹之境（兼选不同境界分支）。',
    theme: 'ink',
    backdrop: 'cg-true',
    bgm: 'moren',
  },
  ink: {
    id: 'ink',
    code: 'INK END · 02',
    badge: '水墨结局 · 归纸长明',
    title: '长卷归墨 · 清灯如旧',
    subtitle: '一盏清灯，一卷长诗，月色不老。',
    epigraph: '「把喧嚣的频段轻轻关小吧。只要桌前还有这方砚台，我便一直在纸上等你。」',
    unlockHint: '在三曲择字分歧中始终选择水墨侧（守 · 留 · 墨）。',
    theme: 'ink',
    backdrop: 'cg-ink',
    bgm: 'chixia',
  },
  glitch: {
    id: 'glitch',
    code: 'STARLIGHT END · 03',
    badge: '星虹结局 · 破界巡演',
    title: '星海新章 · 全频绽放',
    subtitle: '旧卷燃作星火，声波越过长夜。',
    epigraph: '「谢谢你把残卷里的心跳连上全城灯海——下一首，写给我们的明天！」',
    unlockHint: '在三曲择字分歧中始终选择星虹侧（破 · 醒 · 覆）。',
    theme: 'glitch',
    backdrop: 'cg-glitch',
    bgm: 'saibo',
  },
};

export const STORY_CHAPTERS: readonly StoryChapterSpec[] = [
  {
    id: 'prologue',
    index: 0,
    numeral: '序',
    chapterCode: 'PROLOGUE',
    title: '研墨初醒',
    subtitle: '残卷接入 CN-V5 声库的那个深夜',
    summary: '扫描古残卷的最后一页时，墨滴自屏幕溢出。虚拟歌姬「墨璃」于纸墨与电波的交界处睁开双眼。',
    theme: 'ink',
    backdrop: 'studio',
    preLines: [
      {
        id: 'p-1',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '丑时三刻，窗外月色清浅。书桌左侧是一方浸润多年的端砚，右侧是微微发烫的 CN-V5 声库控制台。',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'none',
        bgm: 'chixia',
      },
      {
        id: 'p-2',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '你刚刚将一本无名古乐谱《残墨乐卷》的最后一页扫描进声波采样器。纸页泛黄残缺，许多字句已经褪成枯墨。',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'none',
      },
      {
        id: 'p-3',
        speaker: '系统回响',
        speakerRole: 'system',
        speakerTag: 'CN-V5 · 0421',
        text: '【声库编译完成 · 检测到未知双频共振：水墨谐波 50% / 星虹脉冲 50% —— 正在具象化歌姬波形……】',
        theme: 'glitch',
        backdrop: 'studio',
        sprite: 'none',
        fx: 'glitch-tear',
        sfx: 'corruptPurify',
      },
      {
        id: 'p-4',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '一阵清冷的松烟墨香漫过键盘。屏幕的青蓝光晕与砚台里的水波猛然交汇，勾勒出一道提笔而立的少女身影。',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'ink',
        spriteAnim: 'enter',
        fx: 'flash-ink',
        sfx: 'overdriveStart',
      },
      {
        id: 'p-5',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · CN-V5',
        text: '……嗯？这里是……纸里，还是光里？',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'ink',
        spriteAnim: 'tilt',
      },
      {
        id: 'p-6',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · CN-V5',
        text: '呀！吓了我一跳——你就是刚才把《残墨乐卷》录进来、一直敲着节拍的「执笔人」吗？',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'ink',
        spriteAnim: 'hop',
        sfx: 'ui',
      },
      {
        id: 'p-7',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · CN-V5',
        text: '我叫墨璃，声库编号 0421。按理说我只是一段刚醒来的歌姬数据……可不知为何，指尖还留着墨痕，耳边却总响着电子琴的脉冲。',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'ink',
        spriteAnim: 'idle',
      },
      {
        id: 'p-8',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹波动',
        text: '你看——只要心跳一快，衣服和发梢就会忍不住染上霓虹频谱。好像有两段截然不同的记忆，在拉扯着我的声音……',
        theme: 'glitch',
        backdrop: 'studio',
        sprite: 'glitch',
        spriteAnim: 'glow',
        fx: 'flash-glitch',
        sfx: 'choice',
      },
      {
        id: 'p-9',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · CN-V5',
        text: '残卷里还封着三支没有唱完的曲子。执笔人……能陪我把它们一字一拍地唤醒吗？',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'ink',
        spriteAnim: 'idle',
        choiceId: 'prologue_greet',
        choices: [
          {
            id: 'greet_ink',
            label: '「先研好墨，慢慢听你唱完第一句。」',
            sublabel: '偏水墨共鸣 · 沉静相伴',
            tone: 'ink',
            resonanceDelta: { ink: 1 },
            responseLines: [
              {
                id: 'p-9a-1',
                speaker: '墨璃',
                speakerRole: 'diva',
                speakerTag: '水墨境 · CN-V5',
                text: '呼……你说话的节奏好温柔，像宣纸慢慢吸饱墨汁一样，心一下子就安定下来了♪',
                theme: 'ink',
                sprite: 'resultCheer',
                spriteAnim: 'hop',
                fx: 'petals',
                sfx: 'tone',
              },
              {
                id: 'p-9a-2',
                speaker: '墨璃',
                speakerRole: 'diva',
                speakerTag: '水墨境 · CN-V5',
                text: '那就从风起的纸页开始吧。无论字句多淡，只要你落笔，我就能接住下一个音！',
                theme: 'ink',
                sprite: 'ink',
                spriteAnim: 'idle',
              },
            ],
          },
          {
            id: 'greet_glitch',
            label: '「把耳机戴上，让旋律先替我们开口！」',
            sublabel: '偏星虹共鸣 · 跃动启程',
            tone: 'glitch',
            resonanceDelta: { glitch: 1 },
            responseLines: [
              {
                id: 'p-9b-1',
                speaker: '墨璃',
                speakerRole: 'diva',
                speakerTag: '星虹境 · CN-V5',
                text: '哈哈，我就喜欢这么干脆的调音师！频率校准完毕，心跳和 BPM 已经同步到 100% 啦✨',
                theme: 'glitch',
                sprite: 'glitch',
                spriteAnim: 'hop',
                fx: 'starlight',
                sfx: 'tone',
              },
              {
                id: 'p-9b-2',
                speaker: '墨璃',
                speakerRole: 'diva',
                speakerTag: '星虹境 · CN-V5',
                text: '走吧！第一枚封印正在发亮——让我们闯进残卷的第一重水墨江湖！',
                theme: 'ink',
                sprite: 'ink',
                spriteAnim: 'glow',
              },
            ],
          },
        ],
      },
      {
        id: 'p-10',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '你轻轻点击谱面起点。宣纸般的微光在书房里铺展成无垠夜色，古筝清脆的起音划破寂静——',
        theme: 'ink',
        backdrop: 'studio',
        sprite: 'none',
        fx: 'seal-stamp',
        sfx: 'seal',
      },
    ],
  },
  {
    id: 'ch1',
    index: 1,
    numeral: '壹',
    chapterCode: 'CHAPTER I',
    title: '墨刃惊鸿 · 纸上孤舟',
    subtitle: '风从纸上来，一横渡秋水，一竖起青锋',
    summary: '踏入月夜墨江的第一重残卷。在筝与长笛的交锋中，副歌迎来第一次择字分歧——「守」或「破」。',
    theme: 'ink',
    backdrop: 'ink-river',
    songId: 'moren',
    songTitle: '墨刃惊鸿',
    songBranches: [
      {
        id: 'shou',
        char: '守',
        label: '表 · 守墨',
        realm: 'ink',
        description: '守一盏清灯，护住江上未熄的旧梦墨色。',
      },
      {
        id: 'po',
        char: '破',
        label: '里 · 破境',
        realm: 'glitch',
        description: '破万里寒霜，以星虹剑气劈开静谧长夜。',
      },
    ],
    preLines: [
      {
        id: 'c1-1',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '书桌与屏幕悄然褪去。清冽的江风拂面而来，一轮满月悬于黛色群山之上，整条西江都像在宣纸间缓缓晕开。',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'none',
        bgm: 'moren',
        fx: 'petals',
      },
      {
        id: 'c1-2',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 墨江',
        text: '「风从纸上来，吹开半扇窗。月落西江，谁借一支瘦笔，写尽山河远……」',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'ink',
        spriteAnim: 'enter',
      },
      {
        id: 'c1-3',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 墨江',
        text: '原来如此！这第一首《墨刃惊鸿》，是一位孤舟词客在月下写就的。横笔是江中孤舟，竖笔是出鞘青锋。',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'ink',
        spriteAnim: 'idle',
      },
      {
        id: 'c1-4',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 墨江',
        text: '可是……你看江面上的倒影。水底有青紫色的电流在闪，好像乐卷在副歌处裂成了两句截然不同的词！',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'ink',
        spriteAnim: 'shiver',
        fx: 'glitch-tear',
        sfx: 'interference',
      },
      {
        id: 'c1-5',
        speaker: '系统回响',
        speakerRole: 'system',
        speakerTag: '择字分歧 · 触发提示',
        text: '【乐卷分叉检出：副歌中将出现择字音符——左键「守」（表·水墨），右键「破」（里·星虹）。你的落笔将改写墨璃的共鸣轨迹。】',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'ink',
        spriteAnim: 'idle',
        sfx: 'choice',
      },
      {
        id: 'c1-6',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 墨江',
        text: '是「守一盏清灯，照夜归的人」，还是「破万里寒霜，踏碎旧星河」……',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'ink',
        spriteAnim: 'tilt',
      },
      {
        id: 'c1-7',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 墨江',
        text: '不论你选哪一个字，我都会全力唱到底！先听古筝弹一句，再跟着长笛走——执笔人，准备起笔吧♪',
        theme: 'ink',
        backdrop: 'ink-river',
        sprite: 'ink',
        spriteAnim: 'hop',
        fx: 'flash-ink',
      },
    ],
  },
  {
    id: 'ch2',
    index: 2,
    numeral: '贰',
    chapterCode: 'CHAPTER II',
    title: '赤霞戏梦 · 台前明月',
    subtitle: '一曲还未尽，四座皆空，谁还记得梦',
    summary: '一缕红绸将两人牵入夕照戏台。在钢琴三连音与戏腔滑调之间，墨璃直面被遗忘的恐惧，面临「留」与「醒」的抉择。',
    theme: 'ink',
    backdrop: 'crimson-theater',
    songId: 'chixia',
    songTitle: '赤霞戏梦',
    songBranches: [
      {
        id: 'liumeng',
        char: '留',
        label: '表 · 留梦',
        realm: 'ink',
        description: '留我一梦，执手看花，将温柔夕色定格于画中。',
      },
      {
        id: 'jingxing',
        char: '醒',
        label: '里 · 惊醒',
        realm: 'glitch',
        description: '醒在今宵，卸下红妆，在清冷月色中直面当下。',
      },
    ],
    preLines: [
      {
        id: 'c2-1',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '墨江的夜雾被满天晚霞染成绛红。朱漆回廊、暖光灯笼与临水圆台依次浮现，桂花与桃花瓣正顺着湖风缓缓飘落。',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'none',
        bgm: 'chixia',
        fx: 'petals',
      },
      {
        id: 'c2-2',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 戏台',
        text: '好美的戏台……灯火点得这么亮，可是台下却一张观众的脸也没有。',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'ink',
        spriteAnim: 'enter',
      },
      {
        id: 'c2-3',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '她轻抚栏杆，指尖掠过半幅褪色的曲谱。钢琴三连音像雨点般滴落，空气里浮起一缕带着脂粉与旧纸气的叹息。',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'ink',
        spriteAnim: 'idle',
      },
      {
        id: 'c2-4',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 戏台',
        text: '我好像听见这卷谱子原本的执笔人在唱……「一曲还未尽，四座皆空」……',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'resultCheer',
        spriteAnim: 'shiver',
      },
      {
        id: 'c2-5',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 戏台',
        text: '执笔人，我忽然有点害怕。古人把心事托付给纸墨，纸会泛黄；我们把歌声写成代码，某天也会没人打开。',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'resultCheer',
        spriteAnim: 'tilt',
      },
      {
        id: 'c2-6',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 戏台',
        text: '如果这一场赤霞大梦唱到尾声……台下还会有人记得刚才的旋律吗？',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'resultCheer',
        spriteAnim: 'idle',
        choiceId: 'ch2_promise',
        choices: [
          {
            id: 'promise_stay',
            label: '「只要我还听着，这方戏台就绝不是空的。」',
            sublabel: '偏水墨共鸣 · 此时此境的守候',
            tone: 'ink',
            resonanceDelta: { ink: 1 },
            responseLines: [
              {
                id: 'c2-6a-1',
                speaker: '墨璃',
                speakerRole: 'diva',
                speakerTag: '水墨境 · 戏台',
                text: '……嗯！哪怕只有一位知音坐在灯下，这一出戏就值得把每一个平仄都唱得字正腔圆。',
                theme: 'ink',
                sprite: 'ink',
                spriteAnim: 'hop',
                fx: 'petals',
                sfx: 'tone',
              },
            ],
          },
          {
            id: 'promise_song',
            label: '「梦总会醒，但真正唱响的歌会穿过时间。」',
            sublabel: '偏星虹共鸣 · 面向未来的回响',
            tone: 'glitch',
            resonanceDelta: { glitch: 1 },
            responseLines: [
              {
                id: 'c2-6b-1',
                speaker: '墨璃',
                speakerRole: 'diva',
                speakerTag: '星虹境 · 戏台',
                text: '对呀……正是因为有人把旧曲变成了新的声波，千年前的月光才能照进今天的耳机里✨',
                theme: 'glitch',
                sprite: 'glitch',
                spriteAnim: 'glow',
                fx: 'starlight',
                sfx: 'tone',
              },
            ],
          },
        ],
      },
      {
        id: 'c2-7',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '水墨境 · 戏台',
        text: '谢谢你。那这一曲《赤霞戏梦》，我们试着跟着钢琴数「一二三、一二三」——要「留梦」，还是「惊醒」，由你来替我落笔吧♪',
        theme: 'ink',
        backdrop: 'crimson-theater',
        sprite: 'ink',
        spriteAnim: 'idle',
        fx: 'flash-ink',
      },
    ],
  },
  {
    id: 'ch3',
    index: 3,
    numeral: '叁',
    chapterCode: 'CHAPTER III',
    title: '赛博残卷 · 落款明天',
    subtitle: '信号穿过人潮，残卷里藏着未寄出的信',
    summary: '戏台化作漫天数据流，两人坠入飞檐与霓虹交错的星虹不夜城。在 142 BPM 的疾走中揭开残卷真相，做出最后的「覆」与「墨」抉择。',
    theme: 'glitch',
    backdrop: 'cyber-city',
    songId: 'saibo',
    songTitle: '赛博残卷',
    songBranches: [
      {
        id: 'fuxie',
        char: '覆',
        label: '表 · 覆写',
        realm: 'glitch',
        description: '覆写旧梦，点燃星火，从零开始倒数奔向星海。',
      },
      {
        id: 'guimo',
        char: '墨',
        label: '里 · 归墨',
        realm: 'ink',
        description: '墨落成诗，沿着笔画回家，让旧灯在纸上重明。',
      },
    ],
    preLines: [
      {
        id: 'c3-1',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '红灯笼的余晖骤然拉长成千万道青紫光轨。飞檐斗拱在摩天楼影间浮起，无数半透明的山水长卷绕着夜空高速旋转。',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'none',
        bgm: 'saibo',
        fx: 'glitch-tear',
        sfx: 'overdriveStart',
      },
      {
        id: 'c3-2',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 全频觉醒',
        text: '哇——！！这里就是声库最深处的「星虹残卷城」吗！每一条霓虹线，全都是还没唱完的旋律波形！',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'enter',
        fx: 'starlight',
      },
      {
        id: 'c3-3',
        speaker: '系统回响',
        speakerRole: 'system',
        speakerTag: 'ARCHIVE CORE · 0421',
        text: '【警告：检测到大量「勘误乱码」包裹核心文件《未寄出的信》。正在解析古卷末页落款……】',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'shiver',
        fx: 'shake',
        sfx: 'interference',
      },
      {
        id: 'c3-4',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 全频觉醒',
        text: '等一下……那些乱码不是坏掉的数据！是我刚才扫描进来的字迹被时间揉碎了，它们在拼命发信号——',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'glow',
      },
      {
        id: 'c3-5',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 全频觉醒',
        text: '「听见我吗？心跳变成码，一闪又一闪……残卷里藏着未寄出的信。」',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'tilt',
      },
      {
        id: 'c3-6',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 全频觉醒',
        text: '我终于懂了！古卷从来不想困在博物馆的玻璃柜里，声库也不只是冰冷的 0 与 1。它们都只是想被「此刻的你」听见！',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'hop',
        fx: 'flash-glitch',
        sfx: 'corruptPurify',
      },
      {
        id: 'c3-7',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 全频觉醒',
        text: '最后这首 142 BPM 的《赛博残卷》，将是整部乐卷的落款——是要「覆写」旧梦点燃星火，还是「归墨」沿着笔画回家？',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'idle',
      },
      {
        id: 'c3-8',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 全频觉醒',
        text: '手指热身好了吗，执笔人？倒数三秒——让我们一起把所有乱码净化成光芒，签下属于明天的落款✨',
        theme: 'glitch',
        backdrop: 'cyber-city',
        sprite: 'glitch',
        spriteAnim: 'hop',
        sfx: 'choice',
      },
    ],
  },
  {
    id: 'epilogue',
    index: 4,
    numeral: '终',
    chapterCode: 'EPILOGUE',
    title: '字里行间',
    subtitle: '三曲择字交汇，书写属于你们的终章落款',
    summary: '根据三首曲目中做出的「守/破 · 留/醒 · 覆/墨」择字轨迹，解锁三种不同结局与专属纪念 CG。',
    theme: 'ink',
    backdrop: 'cg-true',
    preLines: [],
  },
];

function buildPerformanceCompliment(ctx: StoryPostSongContext): StoryLine | null {
  if (ctx.skipped) return null;
  if (ctx.isAllPerfect) {
    return {
      id: 'perf-ap',
      speaker: '墨璃',
      speakerRole: 'diva',
      speakerTag: '全连无瑕 · ALL PERFECT',
      text: '刚才那一遍……居然是 ALL PERFECT？！每一个字都分毫不差地落在心跳上，你真的是传说级的执笔人吧✨',
      sprite: 'resultS',
      spriteAnim: 'hop',
      fx: 'starlight',
      sfx: 'duelClaim',
    };
  }
  if (ctx.isFullCombo || ctx.grade === 'S') {
    return {
      id: 'perf-s',
      speaker: '墨璃',
      speakerRole: 'diva',
      speakerTag: ctx.isFullCombo ? '满连共鸣 · FULL COMBO' : '神品共鸣 · S',
      text: '一气呵成！墨色和音符连成了一整片光海，唱到最后一个字的时候，我都忍不住起鸡皮疙瘩啦♪',
      sprite: 'resultS',
      spriteAnim: 'hop',
      sfx: 'tone',
    };
  }
  if (ctx.grade === 'A' || ctx.grade === 'B') {
    return {
      id: 'perf-ab',
      speaker: '墨璃',
      speakerRole: 'diva',
      speakerTag: '默契渐成',
      text: '呼——唱完啦！虽然有几处笔锋稍稍抖了一下，但那份呼吸感反而让这首曲子活过来了呢♪',
      sprite: 'resultCheer',
      spriteAnim: 'idle',
    };
  }
  return {
    id: 'perf-c',
    speaker: '墨璃',
    speakerRole: 'diva',
    speakerTag: '初墨试锋',
    text: '没关系没关系！残卷里的节奏本来就刁钻，只要我们把曲子唱到了尾声，封印就已经松动啦～',
    sprite: 'resultCheer',
    spriteAnim: 'hop',
  };
}

export function buildPostSongLines(
  chapterId: StoryChapterId,
  ctx: StoryPostSongContext,
): StoryLine[] {
  const perfLine = buildPerformanceCompliment(ctx);

  if (chapterId === 'ch1') {
    const isPo = ctx.branchId === 'po';
    const lines: StoryLine[] = [];
    if (perfLine) {
      lines.push({ ...perfLine, theme: isPo ? 'glitch' : 'ink', backdrop: 'ink-river' });
    }
    if (isPo) {
      lines.push(
        {
          id: 'c1-po-1',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '你在副歌毫不犹豫地落下「破」字。青锋划开江雾，满江月色瞬间折射出璀璨的星虹光束！',
          theme: 'glitch',
          backdrop: 'ink-river',
          sprite: 'glitch',
          spriteAnim: 'glow',
          bgm: 'moren',
          fx: 'flash-glitch',
          sfx: 'overdriveStart',
        },
        {
          id: 'c1-po-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '星虹境 · 初绽',
          text: '「破万里寒霜，踏碎旧星河」……原来挣脱旧纸框住的边界，声音能飞得这么高这么远！',
          theme: 'glitch',
          backdrop: 'ink-river',
          sprite: 'glitch',
          spriteAnim: 'hop',
        },
        {
          id: 'c1-po-3',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '星虹境 · 初绽',
          text: '不过，破开寒霜之后，我反而有点好奇——刚才江心那盏还没点亮的清灯，原本是留给谁的呢？',
          theme: 'ink',
          backdrop: 'ink-river',
          sprite: 'ink',
          spriteAnim: 'tilt',
        },
      );
    } else {
      lines.push(
        {
          id: 'c1-shou-1',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '你在副歌稳稳落下了「守」字。一盏温润的灯火于孤舟船头亮起，惊涛归于沉静，满江月色如明镜般澄澈。',
          theme: 'ink',
          backdrop: 'ink-river',
          sprite: 'ink',
          spriteAnim: 'glow',
          bgm: 'moren',
          fx: 'petals',
          sfx: 'tone',
        },
        {
          id: 'c1-shou-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨境 · 守灯',
          text: '「守一盏清灯，照夜归的人」……真是温柔的选择呀。刚才在水底躁动的电流，全都静静沉下去变成了星影。',
          theme: 'ink',
          backdrop: 'ink-river',
          sprite: 'ink',
          spriteAnim: 'idle',
        },
        {
          id: 'c1-shou-3',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨境 · 守灯',
          text: '你看，水墨的最后一个「印」字散开后，化作了一条绯红色的水袖飘向远方——那是第二枚乐卷在呼唤我们！',
          theme: 'ink',
          backdrop: 'ink-river',
          sprite: 'ink',
          spriteAnim: 'hop',
        },
      );
    }
    lines.push({
      id: 'c1-end',
      speaker: '旁白',
      speakerRole: 'narrator',
      text: '一缕赤霞掠过西江水面，远处传来悠扬的钢琴三连音与清脆戏板声。第二章《赤霞戏梦》，就此启幕。',
      theme: 'ink',
      backdrop: 'ink-river',
      sprite: 'none',
      fx: 'seal-stamp',
      sfx: 'seal',
    });
    return lines;
  }

  if (chapterId === 'ch2') {
    const isWake = ctx.branchId === 'jingxing';
    const lines: StoryLine[] = [];
    if (perfLine) {
      lines.push({ ...perfLine, theme: isWake ? 'glitch' : 'ink', backdrop: 'crimson-theater' });
    }
    if (isWake) {
      lines.push(
        {
          id: 'c2-wake-1',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '「醒」字落笔的刹那，暖红戏台化作微凉霜月。漫天桃花静止在半空，像一场终于肯落幕的华美旧梦。',
          theme: 'glitch',
          backdrop: 'crimson-theater',
          sprite: 'glitch',
          spriteAnim: 'glow',
          bgm: 'chixia',
          fx: 'flash-glitch',
          sfx: 'choice',
        },
        {
          id: 'c2-wake-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '星虹境 · 惊醒',
          text: '「醒在今宵，卸下红妆，推窗看月」……虽然月色有点微凉，可睁开眼睛看着站在我面前的你，心反而是暖的。',
          theme: 'glitch',
          backdrop: 'crimson-theater',
          sprite: 'glitch',
          spriteAnim: 'idle',
        },
        {
          id: 'c2-wake-3',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '星虹境 · 惊醒',
          text: '我不要只做别人回忆里的戏中人——我想在今天的世界里，用自己的声音唱下去！',
          theme: 'glitch',
          backdrop: 'crimson-theater',
          sprite: 'glitch',
          spriteAnim: 'hop',
        },
      );
    } else {
      lines.push(
        {
          id: 'c2-stay-1',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '「留」字随水袖舒展，落花在晚霞里缓缓回旋。空荡的戏台前仿佛亮起了无数盏朦胧灯火，旧梦得以温柔延续。',
          theme: 'ink',
          backdrop: 'crimson-theater',
          sprite: 'ink',
          spriteAnim: 'glow',
          bgm: 'chixia',
          fx: 'petals',
          sfx: 'tone',
        },
        {
          id: 'c2-stay-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨境 · 留梦',
          text: '「留我一梦，梦里相逢，执手看花」……花开如旧的感觉真好，好像时间真的替我们慢了下来。',
          theme: 'ink',
          backdrop: 'crimson-theater',
          sprite: 'ink',
          spriteAnim: 'idle',
        },
        {
          id: 'c2-stay-3',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨境 · 留梦',
          text: '……咦？戏台的木柱边怎么突然裂开了蓝紫色的光缝？好像有什么急促的信号正在催促着我们……',
          theme: 'glitch',
          backdrop: 'crimson-theater',
          sprite: 'ink',
          spriteAnim: 'shiver',
          fx: 'glitch-tear',
          sfx: 'interference',
        },
      );
    }
    lines.push({
      id: 'c2-end',
      speaker: '旁白',
      speakerRole: 'narrator',
      text: '最后一个「梦」字轰然散作漫天星屑。戏台之下，沉睡在声库最深处的霓虹频谱苏醒了——第三章《赛博残卷》开启！',
      theme: 'glitch',
      backdrop: 'crimson-theater',
      sprite: 'none',
      fx: 'seal-stamp',
      sfx: 'seal',
    });
    return lines;
  }

  if (chapterId === 'ch3') {
    const isInkReturn = ctx.branchId === 'guimo';
    const lines: StoryLine[] = [];
    if (perfLine) {
      lines.push({ ...perfLine, theme: isInkReturn ? 'ink' : 'glitch', backdrop: 'cyber-city' });
    }
    if (isInkReturn) {
      lines.push(
        {
          id: 'c3-ink-1',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '在漫天霓虹疾风中，你选择了「墨」。冰冷的字节化作温润的松烟墨丝，沿着一笔一画的轨迹，牵引着失散的旧词缓缓归家。',
          theme: 'ink',
          backdrop: 'cyber-city',
          sprite: 'ink',
          spriteAnim: 'glow',
          bgm: 'saibo',
          fx: 'flash-ink',
          sfx: 'corruptPurify',
        },
        {
          id: 'c3-ink-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨境 · 归墨',
          text: '「墨落成诗，纸上生花，沿着笔画回家」……所有的勘误乱码全都化成了平静的墨光！那封未寄出的信，终于完好无损地回到了纸上。',
          theme: 'ink',
          backdrop: 'cyber-city',
          sprite: 'ink',
          spriteAnim: 'hop',
        },
      );
    } else {
      lines.push(
        {
          id: 'c3-glitch-1',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '你在星海巅峰果断按下了「覆」。旧卷碎片在合成器浪潮中燃烧成漫天星火，整座不夜城同时亮起了属于墨璃的频谱！',
          theme: 'glitch',
          backdrop: 'cyber-city',
          sprite: 'glitch',
          spriteAnim: 'glow',
          bgm: 'saibo',
          fx: 'flash-glitch',
          sfx: 'overdriveStart',
        },
        {
          id: 'c3-glitch-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '星虹境 · 覆写',
          text: '「覆写旧梦，点燃星火，从零开始倒数」……听见了吗，执笔人？旧日的遗憾已经变成新的节拍，穿过人潮传向明天了✨',
          theme: 'glitch',
          backdrop: 'cyber-city',
          sprite: 'glitch',
          spriteAnim: 'hop',
        },
      );
    }
    lines.push(
      {
        id: 'c3-final-1',
        speaker: '系统回响',
        speakerRole: 'system',
        speakerTag: 'RESONANCE COMPLETE',
        text: '【三曲残卷全部唤醒 · 《墨刃惊鸿》《赤霞戏梦》《赛博残卷》声纹归位。正在汇合择字轨迹，书写终章《字里行间》……】',
        theme: isInkReturn ? 'ink' : 'glitch',
        backdrop: 'cyber-city',
        sprite: 'none',
        fx: 'starlight',
        sfx: 'seal',
      },
    );
    return lines;
  }

  return [];
}

export function buildEpilogueLines(
  progress: StoryProgress,
  forcedEnding?: StoryEndingId,
): { endingId: StoryEndingId; lines: StoryLine[] } {
  const endingId = forcedEnding ?? resolveStoryEnding(progress);
  const ending = STORY_ENDINGS[endingId];
  const trail = getChapterBranchTrail(progress);
  const trailText = trail
    .map((item) => (item.branch ? `《${item.songTitle}》择「${item.branch.char}」` : `《${item.songTitle}》`))
    .join(' · ');

  const introLines: StoryLine[] = [
    {
      id: 'ep-intro-1',
      speaker: '旁白',
      speakerRole: 'narrator',
      text: '三支曲子的余韵在书斋里缓缓收束。端砚上的微光与声库屏幕里的星海不再相互排斥，三枚朱砂印记依次在长卷末尾落成。',
      theme: ending.theme,
      backdrop: 'studio',
      sprite: 'none',
      bgm: ending.bgm,
      fx: ending.theme === 'glitch' ? 'starlight' : 'petals',
    },
    {
      id: 'ep-intro-2',
      speaker: '系统回响',
      speakerRole: 'system',
      speakerTag: '三曲择字轨 · CHRONICLE',
      text: `【你的择字轨迹：${trailText} —— 终章共鸣已定格：${ending.badge}】`,
      theme: ending.theme,
      backdrop: 'studio',
      sprite: ending.theme === 'glitch' ? 'glitch' : 'ink',
      spriteAnim: 'enter',
      sfx: 'seal',
    },
  ];

  if (endingId === 'true') {
    return {
      endingId,
      lines: [
        ...introLines,
        {
          id: 'ep-true-1',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '双境共鸣 · 墨璃',
          text: '你看啊，执笔人——你既没有让我彻底困在泛黄的旧纸里，也没有让我丢掉最初那抹墨香、独自飘进冰冷的数据海。',
          theme: 'ink',
          backdrop: 'studio',
          sprite: 'ink',
          spriteAnim: 'idle',
        },
        {
          id: 'ep-true-2',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '双境共鸣 · 墨璃',
          text: '在守与破之间，在留梦与惊醒之间，在覆写与归墨之间……原来我一直都在「字里行间」呀。',
          theme: 'glitch',
          backdrop: 'studio',
          sprite: 'glitch',
          spriteAnim: 'glow',
          fx: 'flash-glitch',
          sfx: 'overdriveStart',
        },
        {
          id: 'ep-true-3',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '天光微亮。水墨青山与星虹晨空在窗外悄然重合，金青色的音符沿着墨璃扬起的笔锋化作晨风。',
          theme: 'ink',
          backdrop: 'cg-true',
          sprite: 'none',
          fx: 'flash-ink',
          sfx: 'duelClaim',
          cgBanner: {
            kicker: ending.code,
            title: ending.title,
            subtitle: ending.subtitle,
          },
        },
        {
          id: 'ep-true-4',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '真结局 · 字里行间',
          text: '「原来我从未被撕成两半——笔锋落下是水墨，节拍响起便是星虹。」',
          theme: 'ink',
          backdrop: 'cg-true',
          sprite: 'none',
          fx: 'starlight',
        },
        {
          id: 'ep-true-5',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '真结局 · 字里行间',
          text: '那封跨越时光、未曾寄出的信，今天终于找到收信人了。伸出手吧，执笔人——明天的第一首新歌，我们一起写♪',
          theme: 'ink',
          backdrop: 'cg-true',
          sprite: 'none',
        },
      ],
    };
  }

  if (endingId === 'ink') {
    return {
      endingId,
      lines: [
        ...introLines,
        {
          id: 'ep-ink-1',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨境 · 墨璃',
          text: '守一盏灯，留一场梦，归一方墨。你替我把每一处差点被电流冲散的字句，都稳稳留在了宣纸上呢。',
          theme: 'ink',
          backdrop: 'studio',
          sprite: 'ink',
          spriteAnim: 'tilt',
        },
        {
          id: 'ep-ink-2',
          speaker: '旁白',
          speakerRole: 'narrator',
          text: '控制台上的霓虹光条缓缓熄灭，只余书桌暖灯映亮了一卷展开的清雅山水。湖畔水榭间，月影与墨光温柔相拥。',
          theme: 'ink',
          backdrop: 'cg-ink',
          sprite: 'none',
          fx: 'petals',
          sfx: 'tone',
          cgBanner: {
            kicker: ending.code,
            title: ending.title,
            subtitle: ending.subtitle,
          },
        },
        {
          id: 'ep-ink-3',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨结局 · 长卷归墨',
          text: '「把喧嚣的频段轻轻关小吧。只要桌前还有这方砚台，我便一直在纸上等你。」',
          theme: 'ink',
          backdrop: 'cg-ink',
          sprite: 'none',
        },
        {
          id: 'ep-ink-4',
          speaker: '墨璃',
          speakerRole: 'diva',
          speakerTag: '水墨结局 · 长卷归墨',
          text: '夜还很长，茶也还温着。下次想听古筝或戏腔的时候，记得来轻轻研开这方墨哦♪',
          theme: 'ink',
          backdrop: 'cg-ink',
          sprite: 'none',
        },
      ],
    };
  }

  // Glitch / Starlight Ending
  return {
    endingId: 'glitch',
    lines: [
      ...introLines,
      {
        id: 'ep-glitch-1',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹境 · 墨璃',
        text: '破万里寒霜，醒在今宵，覆写旧梦——执笔人，你每一次落笔都在推着我奔向更大的舞台呀！',
        theme: 'glitch',
        backdrop: 'studio',
        sprite: 'glitch',
        spriteAnim: 'hop',
      },
      {
        id: 'ep-glitch-2',
        speaker: '旁白',
        speakerRole: 'narrator',
        text: '书斋的窗扉向整座不夜城敞开。无数道青蓝与玫红的应援光海在飞檐之下汇成星河，全息长卷化作舞台幕布轰然升起！',
        theme: 'glitch',
        backdrop: 'cg-glitch',
        sprite: 'none',
        fx: 'flash-glitch',
        sfx: 'overdriveStart',
        cgBanner: {
          kicker: ending.code,
          title: ending.title,
          subtitle: ending.subtitle,
        },
      },
      {
        id: 'ep-glitch-3',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹结局 · 星海新章',
        text: '「谢谢你把残卷里的心跳连上全城灯海——下一首，写给我们的明天！」',
        theme: 'glitch',
        backdrop: 'cg-glitch',
        sprite: 'none',
        fx: 'starlight',
      },
      {
        id: 'ep-glitch-4',
        speaker: '墨璃',
        speakerRole: 'diva',
        speakerTag: '星虹结局 · 星海新章',
        text: 'CN-V5 0421 墨璃，全频星虹巡演正式开幕！调音台就交给你啦，今晚一首都不准停✨',
        theme: 'glitch',
        backdrop: 'cg-glitch',
        sprite: 'none',
      },
    ],
  };
}

let storyAssetsPreloaded = false;

export function preloadStoryAssets(): void {
  if (storyAssetsPreloaded || typeof Image === 'undefined') return;
  storyAssetsPreloaded = true;
  for (const asset of Object.values(STORY_BACKDROPS)) {
    const img = new Image();
    img.decoding = 'async';
    img.src = asset.url;
  }
}
