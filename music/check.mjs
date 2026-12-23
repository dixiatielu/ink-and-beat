// Exercise the actual keyboard handler (including multi-step inputs) for both routes.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const arrows = ['', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'];

function inputs(chart, route) {
  const actions = [];
  function press(time, key, duration = 55) {
    actions.push({ time, key, down: true }, { time: time + duration, key, down: false });
  }

  for (const n of chart.notes) {
    if (n.inner || (n.branchId && n.branchId !== route.id)) continue;
    const t = n.timeMs;
    const key = n.keyHint === 'SPACE' ? 'Space' : 'Key' + n.keyHint;
    switch (n.type) {
      case 'choice': press(t, route.side === 'L' ? 'KeyF' : 'KeyJ'); break;
      case 'tap':
      case 'corrupt': press(t, key); break;
      case 'hold':
        press(t, key, n.durationMs);
        for (const bend of n.bends ?? []) {
          press(t + Math.round(n.durationMs * bend.progress), arrows[bend.tone]);
        }
        break;
      case 'charge': press(t - n.chargeMs, key, n.chargeMs); break;
      case 'mash':
        if (n.mashMode === 'chargeSeq') press(t - 20, 'Space', n.durationMs);
        for (let i = 0; i < n.targetHits; ++i) {
          press(t + Math.round(i * n.durationMs / n.targetHits), i % 2 ? 'KeyJ' : 'KeyF');
        }
        break;
      case 'tone':
      case 'pingze': press(t, arrows[n.tone]); break;
      case 'gliss': n.toneSeq.forEach((tone, i) => press(t + i * n.stepMs, arrows[tone])); break;
      case 'split':
      case 'fuse': {
        const keys = { lr: ['KeyF', 'KeyJ'], tb: ['KeyF', 'Space'], tri: ['KeyF', 'KeyJ', 'Space'] };
        keys[n.structure].forEach((k, i) => press(t + i * (n.stepMs ?? 0), k));
        break;
      }
      case 'rest': break;
      default: throw new Error(n.type);
    }
  }
  return actions.sort((a, b) => a.time - b.time);
}

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { createBuiltInChart, BUILT_IN_SONGS } = await server.ssrLoadModule('/src/chart/index.ts');
  const { SYNTH_TRACK_SPECS } = await server.ssrLoadModule('/src/chart/tracks.ts');
  const { GameEngine } = await server.ssrLoadModule('/src/engine/gameEngine.ts');
  for (const { id, durationMs } of BUILT_IN_SONGS) {
    const { preview } = SYNTH_TRACK_SPECS[id];
    assert.ok(preview.startSec >= 0 && preview.durationSec > 0);
    assert.ok((preview.startSec + preview.durationSec) * 1000 <= durationMs);

    // A temporary mirror flash must never swap the player's touch regions.
    const chart = createBuiltInChart(id, 'normal');
    const choice = chart.notes.find(n => n.type === 'choice');
    const flash = { type: 'fx', fx: 'mirror', timeMs: choice.timeMs - 100 };
    for (const modifiers of [[], ['jinghua']]) {
      for (const branch of choice.branches) {
        const engine = new GameEngine({ ...chart, notes: [choice], events: [flash] }, { modifiers });
        engine.update(flash.timeMs);
        assert.ok(engine.getSnapshot(choice.timeMs).ink.mirrorUntilMs > choice.timeMs);
        const left = (branch.side === 'L') !== modifiers.includes('jinghua');
        engine.handlePointerAction({ kind: 'tap', nx: left ? .25 : .75, ny: choice.y }, choice.timeMs);
        assert.deepEqual(engine.getStats().chosenBranches, [branch.id]);
      }
    }

    for (const difficulty of ['easy', 'normal', 'master']) {
      const chart = createBuiltInChart(id, difficulty);
      for (const route of chart.notes.find(n => n.type === 'choice').branches) {
        const engine = new GameEngine(chart);
        const held = new Set();
        let clock = 0;
        for (const { time, key, down } of inputs(chart, route)) {
          while (clock < time) engine.update(clock += Math.min(8, time - clock));
          assert.notEqual(held.has(key), down, `${id} ${route.id} @ ${time} ${key}`);
          if (down) {
            held.add(key);
            engine.handleKeyDown(key, time);
          } else {
            held.delete(key);
            engine.handleKeyUp(key, time);
          }
        }
        while (clock < chart.meta.durationMs) engine.update(clock += 8);
        const stats = engine.getStats();
        console.log(id, difficulty, route.id, stats.totalJudged, stats.accuracy, stats.miss);
        assert.deepEqual(stats.chosenBranches, [route.id]);
        assert.ok(stats.isAllPerfect);
      }
    }
  }
} finally {
  await server.close();
}
