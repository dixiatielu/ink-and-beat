# 内置曲目制作

三首器乐曲的成品在 [public/music](../public/music)。游戏和 Vite 构建直接使用这些文件。只有修改音乐时才需要 Python 和单音采样。

| 曲目 | 拍号和速度 | 主旋律与配器 |
| --- | --- | --- |
| [墨刃惊鸿](../public/music/moren.mp3) | 4/4，128 BPM | D 小调。筝先弹出主题，长笛接过旋律，副歌加弦乐对位与框鼓。 |
| [赤霞戏梦](../public/music/chixia.mp3) | 12/8，每分钟 112 个附点四分音符 | G 大调。钢琴与大提琴铺底，弦乐、筝和长笛换句，过门借用小四级和弦。 |
| [赛博残卷](../public/music/saibo.mp3) | 4/4，142 BPM | 升 F 小调。钟音和电子主奏呼应，切分低音与碎拍在两段副歌展开。 |

## 改谱与校验

选曲试听按 `scores.json` 中的 `preview.firstBar` 和 `preview.lastBar` 截取副歌。小节从 1 开始编号，试听包含首尾两小节。调整范围无需重新渲染音频。

[scores.json](scores.json) 同时供离线编曲和游戏谱面读取。每个小节有四大拍，前一项为和弦，后一项为等时值的主旋律格。三首分别使用每小节 8、12、16 格。音名含八度，中央 C 为 C4。短横线延续上一个音，点号休止。

[demoChart.ts](../src/chart/demoChart.ts) 和 [extraCharts.ts](../src/chart/extraCharts.ts) 每行给出一句词和入门、标准、大师三种按法。每次旋律起音对应一字，每字占一个按法记号。具体记号见 [performance.ts](../src/chart/performance.ts)。第 1 小节听奏，第 13 至 16 小节分支，第 17 小节合流。保留原有曲目 ID、速度和时长，旧版自制谱的落点仍需按新旋律复核。

安装项目依赖后，在根目录运行 `node music/check.mjs`。它按默认键位向判定引擎发送按键和松键事件，检查三曲、三档、两条分支的 18 种组合。测试不触发破境，隐藏音符另在自动演奏中覆盖。

## 重新制作音频

在项目根目录运行以下命令。环境使用 Python 3.9，下载采样需要 curl。单音缓存在 `~/.cache/ink-and-beat/`，约 137 MB。

```sh
python3 -m venv /tmp/ink-beat-render
source /tmp/ink-beat-render/bin/activate
python -m pip install -r music/requirements.txt
python music/samples.py
python music/render.py
```

[render.py](render.py) 包含和弦配位、旋律分配、鼓组与伴奏。[studio.py](studio.py) 负责采样回放、合成、混音和导出。渲染会覆盖相应的 44.1 kHz 立体声 MP3。可用 `python music/render.py chixia` 只更新一首。修改音高、节奏或速度后，请重新渲染对应文件，并运行谱面校验。

## 采样

原曲编配使用 Versilian Studios 的两套 CC0 单音库。文件路径与版本固定在 [samples.py](samples.py)。

- [Versilian Community Sample Library](https://github.com/sgossner/VCSL) 提供 Kawai 三角钢琴、越南筝（đàn tranh）、框鼓、小鼓、通鼓、镲、木块、拍手和沙锤。
- [VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) 提供长笛、小提琴组和大提琴组。

合成器主奏、钟音、电子低音、底鼓与过渡噪声由制作脚本生成。
