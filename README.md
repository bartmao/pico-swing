# 荡到顶！ 0.9.0 源码

单页 three.js 游戏（单击节奏荡秋千），Android 版用 WebView 加载打包好的 `game.html`。0.9.0 支持柴油秋千 / 动感秋千两台切换。

## 目录结构

```
assets/
  swing.glb            柴油秋千模型（Blender diesel_swing_v6 导出，未压缩，2.2 MB）
  swing_dj.glb         动感秋千模型（meshopt 压缩，1.4 MB，加载需 MeshoptDecoder）
  export_glb.py        柴油秋千 Blender 导出脚本
  export_dj_glb.py     动感秋千 Blender 导出脚本（重命名挂点、烘 UV、建 Canopy/Ram 节点等）
  build_dj.sh          动感秋千一键重建：Blender 导出 + gltfpack 压缩
  inspect.py           Blender 场景对象/面数清单（调试用）
game/
  src/main.js          全部游戏逻辑（见下文函数索引）
  src/audio.js         音效与背景音乐，全部用 WebAudio 实时合成，无音频文件
  src/index.html       页面、CSS、HUD/标题/暂停/结算 DOM；构建时注入 JS 和 GLB
  build.mjs            esbuild 打包 main.js，并把两个 GLB 以 base64 内联成 dist/game.html
  build-apk.sh         不用 Gradle：javac + d8 + aapt + zipalign + apksigner 出 APK
  android/             Android 工程（AndroidManifest.xml、MainActivity.java、启动图标 res）
  test.mjs view.mjs fxshot.mjs pose.mjs ride.mjs   Playwright 冒烟测试/截图脚本
icon/                  应用图标的渲染与合成脚本（Blender + Python）
```

贴图都嵌在 GLB 里（WEBP），没有单独的贴图文件。

## 依赖

工程里没有 package.json，依赖版本如下：

```
cd game
npm i three@0.187.0 esbuild@0.28.2
```

重建模型另需 Blender（`/Applications/Blender.app`）和 gltfpack（`build_dj.sh` 里用 `npx --yes gltfpack`）。

## 运行与构建

```
cd game
node build.mjs                 # 产出 dist/game.html（约 5.5 MB，单文件）
open dist/game.html            # 直接用 file:// 打开即可玩，不需要服务器
```

URL 参数：`?ride=0|1`（0 柴油、1 动感）、`?diff=0|1|2`、`?autoplay`（机器人自动玩）、`?debug`（暴露 `window.__three`）。
`window.__debug()` 返回当前状态快照，`window.__game` 是游戏状态对象。

APK：

```
cd game
DEVICE_TOOLS=<含 jdk/build-tools/platform 的目录> ./build-apk.sh   # 产出 dist/swing-top-0.9.0.apk
```

`build-apk.sh` 里的工具路径默认指向原机器的绝对路径，换机器时用 `DEVICE_TOOLS` / `JAVA_HOME` / `ANDROID_BUILD_TOOLS` / `ANDROID_PLATFORM_JAR` 覆盖。

重建动感秋千模型：`assets/build_dj.sh <动感秋千.blend 路径>`。

测试脚本里 Playwright 和 Chrome 用的是原机器的绝对路径，运行前需改成本机路径；它们读取 `dist/game.html`，截图写到 `game/shots/`。

## main.js 函数索引（行号对应 0.9.0）

主循环
- `loop(now)` 834：requestAnimationFrame 入口，算 dt 和 fps，依次调 `step` / `render`
- `step(dt)` 718：倒计时、计时、气球生成与命中、摆的物理（半隐式 Euler，4 子步）、过底/回环判定
- `render(dt)` 777：同步秋千姿态、顶棚升降、LED/灯效、音效强度、摄像机、渲染、HUD 刷新
- `energy()` 708 / `amplitude()` 712：摆的能量与振幅，e = 2 正好翻过顶
- 调参常量在文件开头：`PIVOT_Y/ARM/G_OVER_L` 13 起，难度表 `DIFFS` 20，`applyDiff` 28

摄像机
- `setCamBase([base, look])` 72：按当前秋千设定默认机位（距离/偏航/俯仰）
- `view` 79：玩家拖拽的 yaw/pitch/zoom，存在 localStorage `swing_view`
- `resize()` 101：fov 与竖屏 `camFit` 补偿
- 每帧机位计算在 `render` 内 807–822（环绕、跟随吊舱高度、顶棚升起时拉远、震屏）

输入
- `snapTap()` 407 / `tap(snap)` 412：按下时判定节奏窗口，抬起时生效（PERFECT/GOOD 加速，否则刹车）
- 指针事件 569–630：单指点按 = 荡，单指拖动 = 转视角，双指捏合/滚轮 = 缩放，空格 = 荡，Esc = 暂停
- 按钮绑定 `onBtn` 570–578；Android 返回键走 `window.onBack` 559（MainActivity 调用）

HUD 与界面
- `drawGauge(amp, e, hot)` 635：右下角角度表（可达范围、出手窗口、气球位置、指针）
- `judge(text, color)` 383：中间的 PERFECT/GOOD/+分 飘字
- `show(id)` 538 / `renderDiff()` 543：切换标题/HUD/暂停/结算界面，刷新难度与秋千按钮高亮
- `startGame` 472、`endGame` 498、`pauseGame` 511、`resumeGame` 519、`goTitle` 527
- 连击灯条 `ledEls` 633，在 `render` 里和模型 LED 一起更新

秋千切换
- `RIDES` 42：每台秋千的模型、缩放、转轴、摆臂、吊舱车道、气球半径、默认机位、阴影范围、最高分前缀
- `ride()` / `rideIdx` 48–49，最高分 key `bestKey()` 50
- `loadModel(i)` 135：解析 GLB（含 MeshoptDecoder），收集挂点，生成该秋千的 rig
- `setRide(i)` 183：切换可见模型、机位、阴影范围
- 标题页 `#ride` 按钮点击 552，选择存 localStorage `swing_ride`
- 启动时两个模型一起加载 848
- 灯效：`CABLES` 198、`cableMaterial` 213、`setupDieselFx` 237、`setupDjFx` 257、`updateLightFx` 272
- 动感秋千顶棚升降：`DJ_TOP` 302 / `updateCanopy` 303
- 吊舱位置 `gondolaPos` 326（双舱镜像），气球 `spawnBalloon` 332

## 未包含

- `node_modules`、`dist`（构建产物）、`shots`（测试截图）
- `game/signing/swing-top-debug.jks` 调试签名：没有时 `build-apk.sh` 会自动生成新的。新签名的 APK 不能覆盖安装旧版，需先卸载
- 旧模型 `swing_v5.glb`（已不使用）
- Blender 源文件（diesel_swing_v6.blend、动感秋千-原图中缝修正.blend）
