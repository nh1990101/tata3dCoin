# 镇妖录 · 云阙关

这是一个 Cocos Creator 3.8.8 竖屏单机游戏。运行时只依赖本工程，游戏脚本和素材均位于 `assets` 内。

## 打开与预览

1. 用 Creator 3.8.8 导入包含 `package.json` 的工程根目录。若编辑器此前已打开，重新打开或刷新资源，等待编译结束。
2. 打开 [Main.scene](assets/scenes/Main.scene)，确认 `Canvas/Loading` 的 `Loading` 组件和 `lb_notice` 引用正常。点击预览。关卡和操作界面在框架初始化后创建，场景编辑状态只显示启动节点。
3. 若重新克隆，先按原模板要求安装 Node.js，再在项目根目录执行以下命令。已安装依赖的工作区无须重复执行。

```powershell
npm.cmd ci
npm.cmd ci --prefix "extensions/protobufjs自动化"
```

## 操作

| 功能 | 手机触控 | 键盘与鼠标 |
| --- | --- | --- |
| 开战 | 点击开战 | Enter |
| 瞄准 | 在战场按住拖动，松手自动追敌 | 鼠标按住拖动，松开自动攻击 |
| 金钟罩 | 点盾形按钮 | E 或空格 |
| 万剑归宗 | 剑意满后点飞剑按钮 | Q |
| 换符 | 点剩余灵符 | R |
| 突破 | 挑选一张功法 | 1、2、3 |
| 暂停或恢复 | 右上角暂停，点继续战斗 | P 或 Esc |
| 声音 | 暂停界面切换 | M |
| 推币机 | 点推币祈福，点通道或长按投币 | G 进出，左右键换道，空格投币 |

玩家固定守在山门前。击杀妖灵积累修为，突破时三选一。五波通关后可保留构筑进入无尽模式。聚宝阁内战斗暂停，普通铜钱落袋抽符印，青霄剑、金丹、玉葫芦和雷法卷落袋直接生效。退出机台再进入会保留本局币池。最高击杀、最佳通关时间和静音设置保存在本机，重新加载会开启新一局。

## 工程结构与改动清单 · Changed Files

沿用 Pure 的场景、配置启动、`remote` 包、`AssetMgr` 引用管理和 `BaseComp / BaseBtn / BaseLabel / BaseSprite`。界面沿用原型美术，战斗和推币属于常驻玩法，通过运行时节点装配。无需另建窗口预制体或手工填写资源 UUID。

| 路径 | 作用 |
| --- | --- |
| [assets/script/Loading/Loading.ts](assets/script/Loading/Loading.ts) | 模板初始化完成后等待 `TataGame.enter()`，加载失败沿用原有错误提示 |
| [settings/v2/packages/engine.json](settings/v2/packages/engine.json) | 为透视相机和程序化网格启用 3D 与 Primitive |
| [TataGame.ts](assets/script/Tata/TataGame.ts) | 业务挂载、输入、更新、适配和本地记录 |
| [TataAssets.ts](assets/script/Tata/TataAssets.ts) | 资源引用、回收以及两套背景音乐与音效 |
| [Rules.ts](assets/script/Tata/Rules.ts) | 波次、境界、14 种功法、抽取与法宝效果 |
| [Battle.ts](assets/script/Tata/Battle.ts) | 战斗状态、怪物、射击、鬼王预警、飞剑和奖励 |
| [MountainPass.ts](assets/script/Tata/MountainPass.ts) | 透视相机、3D 模型、网格复用与法器动画 |
| [PassBorder.ts](assets/script/Tata/PassBorder.ts) | 超出 9∶16 的屏幕区域绘制远山 |
| [BattleEffects.ts](assets/script/Tata/BattleEffects.ts) | 飞剑轨迹、命中、掉落、护盾与飘字 |
| [BattleHud.ts](assets/script/Tata/BattleHud.ts) | 战斗操作、瞄准和数值显示 |
| [HudElements.ts](assets/script/Tata/HudElements.ts) | Pure 基础组件的界面装配 |
| [HudChoices.ts](assets/script/Tata/HudChoices.ts) | 境界突破、选项和数值预览 |
| [HudPanel.ts](assets/script/Tata/HudPanel.ts) | 暂停、休整、通关与失败界面 |
| [CoinPusher.ts](assets/script/Tata/CoinPusher.ts) | 机台界面、投币交互、落袋奖励展示 |
| [CoinTable.ts](assets/script/Tata/CoinTable.ts) | 推板、碰撞、堆叠和落袋判定 |
| [assets/remote/Res/Tata](assets/remote/Res/Tata) | Hud 战斗贴图、Pool 机台贴图、World 模型与材质、Audio 原声、Type 书法字库 |
| [MaShanZheng-OFL.txt](MaShanZheng-OFL.txt) | 马善政楷体子集的授权文本 |
| [tools/tata/tata.test.cjs](tools/tata/tata.test.cjs) | 独立战斗与推币回归测试 |

新增引擎资源与脚本的 `.meta` 由 Creator 生成，版本管理时请一并保留。新增书法文案时应重新生成包含相应字形的 `Type/Brush.ttf`。

## 画面与模型

模板使用 720 × 1280 设计分辨率，游戏逻辑在中央 540 × 960 坐标系下运行。角色与法器使用 `MeshRenderer`。固定机位下，山门与远景由原场景预渲染成一张背景图。保持机位固定才能让远景、碰撞和 3D 透视对齐。

`World` 下的 `.bin` 是本项目的定点顶点流，通过 `MountainPass.model` 创建网格，解析方式见该函数。修改妖怪的摆动和受击颜色可编辑 `MaskSpirit.effect`，修改法器表面与发光可编辑 `Jade.effect`。飞剑、落叶及战斗特效由 Creator Graphics 绘制。

## 验证和构建

回归测试默认从 `D:/cocos/Creator/3.8.8` 取编译器。其它安装目录可设置环境变量 `COCOS_CREATOR_ROOT` 后运行。

```powershell
node --test tools/tata/tata.test.cjs
```

Creator 的构建发布面板中选择 Web Mobile，启动场景选 `Main.scene`，关闭调试。将 `build/web-mobile` 整个目录部署到静态服务器，保留原有子目录。该目录由 .gitignore 忽略。如需在本机通过 HTTP 预览，可在装有 Python 的电脑上从工程根目录执行以下命令并访问 [本机页面](http://127.0.0.1:8080/)。

```powershell
python -m http.server 8080 --bind 127.0.0.1 --directory build/web-mobile
```

微信小游戏需要独立构建和真机验证。当前代码未配置微信 AppID、支付、广告或线上服务。
