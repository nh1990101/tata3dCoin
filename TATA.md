# 塔塔联盟 · 云阙关

Cocos Creator 3.8.8 竖屏单机工程。主页是聚宝阁三维推币机，战斗是固定机位、第一人称守墙。十章三十关、三把主武器、17 项技能和双期冲刺榜均使用演示配置。正式技能明细、关卡数据、奖励库和后端接入仍待确认。

[项目进度](AIContext/Progress.md) · [玩法与数值](AIContext/GameDesign.md) · [架构与存档](AIContext/Architecture.md) · [后端协议设计](ServerProtocol.md)

## 启动本次单机包

在装有 Node.js 的 Windows 电脑上，双击根目录的 [启动单机版.cmd](启动单机版.cmd)。脚本通过 [preview.cjs](tools/tata/preview.cjs) 从 `build/web-mobile` 启动仅本机可访问的服务并打开浏览器。保留窗口，结束时按 Ctrl+C。其它系统可执行 `node tools/tata/preview.cjs` 并打开 [本机预览](http://127.0.0.1:18788/)。

脚本使用固定地址以便读取同一份浏览器存档。切换浏览器、端口、设备或清除站点数据会进入独立档案。待机台入库后再切页，避免正在收尾时强行关闭。通过 Git 重新克隆需要先用 Creator 构建。发布包的 `THIRD-PARTY-NOTICES.txt` 包括独立物理库和书法字库许可，重建后请一并保留。

## 打开与预览

1. 安装 Creator 3.8.8 和 Node.js。首次拉取后在项目根目录执行下列命令。已有依赖的工作区无需重复安装。
2. 在 Creator 中导入包含 `package.json` 的工程根目录。新增资源或脚本后刷新资源，等待导入和编译完成。打开 [Main.scene](assets/scenes/Main.scene)，检查 `Canvas/Loading` 的 `Loading` 组件与 `lb_notice` 引用。
3. 点击预览。框架初始化后动态创建机台与页面，编辑场景只显示启动节点。新档进入聚宝阁，有未结束的挑战时优先恢复。

```powershell
npm.cmd ci
npm.cmd ci --prefix "extensions/protobufjs自动化"
```

## 首次游玩

1. 在聚宝阁点「投币」或点台面选择落点，按住可以连续投。左下倍率决定每组数量。物资落台后还要推进入库口才能获得。点亮的事件格可查看效果。库存用完时点击「领补给」，也能通过悬赏或挑战关卡获得战币。
2. 底部五个入口从左至右为「悬赏」「仓库」「关卡挑战」「布阵」「养成」。领取悬赏解锁币品与禁用数，仓库查看已入库物资，布阵选择英雄、武器、灵宠、套装与禁用技能。上方冲刺榜展示本地活动分数和模拟对手，周末同时开启研究积分。
3. 打开「关卡挑战」。地图自动定位当前关，点击「挑战」或「挑战首领」。挑战和失败重试免费。点「世界地图」查看各章关卡和当前进度。六关旧档可直接从第 7 关续玩。每章三关，第 30 关有六波决战。
4. 战斗自动开火。拖动临时轮盘切入手动瞄准，松手后沿最后方向续射。轻点妖灵、油桶或红框弱点集火。自动模式下青框追踪，橙框表示临时集火。优先击破鬼王蓄能时的红框部位。
5. 升级后可选增枪、武器升级或战斗技能。最多五枪共用一个准星，各自换弹。战斗技能最多六项，达到条件自动触发。技能箱打开时已发放，点「继续」关闭。守住城墙并清场后结算，首胜可进入下一关的地图。

## 单机 GM 调试

选关面板按每页六关排列，共五页。进入时自动定位当前关所在页。

电脑按 F2，触屏从「养成」「关卡挑战」地图或结算页右上角点「GM」。机台收尾时，请等切页完成后再打开。面板只修改当前浏览器的本地存档，测试包包含这个入口，接入线上服务前应移除。

1. **重设关卡**　选任一关，点「保存并去选关」，再点「挑战」。选 1-1 可从第一关重打。重设会结束当前战斗，已有英雄、装备、币池、库存和养成都保留。可重新获得通关奖励。再次点击选中的关卡可以取消选择。
2. **增加战币**　点击 +1、+10、+100、+1000 可累加，也可点「补满库存」。预览无误后点底部保存。超过 180 枚的部分存为储备，投币后自动补回。只加币时不重设关卡。关闭或按 Esc 放弃未保存草稿。
3. **恢复备份**　提交修改前自动保存一份完整档案。点「恢复备份」再确认，可以恢复最近一次修改前的进度和台面。备份之后发生的收益、选卡和关卡进度也会回退。下一次 GM 保存会替换这份备份。
4. 战斗中按 F2 会暂停，关闭后可继续。升级或宝箱界面打开 GM 时保留当前面板。设置关卡后从地图重新挑战，已结束的局不会再结算。

## 快捷键

| 场景 | 操作 | 快捷键 |
| --- | --- | --- |
| 主页 | 点台面选路投币，长按连投，库存耗尽可领补给 | 方向键选路、空格投币或补给 |
| 主页 | 打开关卡地图 | G 或 Enter |
| 关卡地图、失败结算 | 挑战当前关、免费重试 | Enter |
| 子页面 | 返回，禁用页先回布阵 | Esc |
| 战斗 | 移动准星、集火 | 按住鼠标拖动、单击目标 |
| 战斗 | 切换手动或自动瞄准 | A |
| 战斗、暂停 | 暂停或继续 | P 或 Esc |
| 升级 | 选第 1～3 项 | 1、2、3 或方向键选择后按 Enter |
| 技能箱 | 关闭结果 | Enter 或空格 |
| 全局 | 切换静音 | M |

## 飘字与反馈

- 聚宝阁的入库火花标记实际落点。完整特效下，经验、钻石和榜分等分列在出币口两侧。短时间内连续获得同类收益时，数字原位累加。底部仍显示最近一次入库明细，法宝仍按顺序展示。
- 事件格的待机轮闪使用浅色细边，跑灯使用亮色边，中奖和生效中的事件使用金框。点击格子查看原有效果。
- 战斗中的米白数字表示普通伤害，青色表示法术伤害，较大的金色数字表示暴击。连续命中时数字尽量错开，并避开左侧技能栏。
- 完整特效中，落袋星光沿弧线回收到对应的收益条。连落时入库口显示当前件数，配合六阶玉磬音。同一时刻的多枚共用一次提示音。聚宝阁右上角可静音。
- 暴击增加朱金斩痕、冲击金弧和短墨底。飞剑有青色轨迹。怪物受击时局部高亮，便于连续开火时看清轮廓。

## 机台的两种特效

点击聚宝阁右下角「养成」。面板显示当前模式，底部按钮显示可切换到的另一档，选择结果保存在本机。

| 模式 | 普通币 | 机台特效 |
| --- | --- | --- |
| 完整 | 576 个三角面，立体印纹、动态金属扫光、双层投影 | 落地短闪、星屑、入库弧光、连落金印、喷口流光、动作预警圈、分类累计飘字 |
| 精简 | 176 个三角面，保留方孔与八棱轮廓，简化光影 | 省去上述装饰效果，保留法宝图案、跑灯、横幅、入库提示、音效与奖励 |

两档共用刚体、固定步、重力、判奖和存档。此开关只作用于聚宝阁。掉帧时可以先选精简；显示压力小的设备可保留完整模式。

## 切页与恢复

在机台主动切页按方案 B 执行。界面提示正在结算时停止接收新组，当前已扣组和排队动作执行完才切走。已留在台面的币和物资及双倍剩余时长随台面保存。应用切后台会停止输入并保存，战斗会自动暂停。

本机档案键为 `tata.alliance.v2`，静音键为 `tata.mute`。重新启动时，进行中的战斗回到暂停，待选卡牌或技能箱原样恢复。暂停菜单中再次确认「放弃战斗」会清空本局成长并回主页。强退后以最近一次成功保存为准，换设备或清除浏览器数据会失去本机档案。线上同步和真实排行尚未接入。

## 工程结构与改动清单 · Changed Files

沿用 Pure 的主场景、配置启动、`remote` 包、`AssetMgr` 引用管理和 `BaseComp / BaseBtn / BaseLabel / BaseSprite`。业务脚本位于 [assets/script/Tata](assets/script/Tata)，美术资源位于 [assets/remote/Res/Tata](assets/remote/Res/Tata)。以下按用途列出本版改动和沿用的入口。

| 文件或目录 | 作用 |
| --- | --- |
| [Loading.ts](assets/script/Loading/Loading.ts)、[engine.json](settings/v2/packages/engine.json) | 沿用框架启动、3D 与 Primitive 设置，启动后等待 `TataGame.enter()` |
| [TataGame.ts](assets/script/Tata/TataGame.ts)、[TataAssets.ts](assets/script/Tata/TataAssets.ts) | 页面切换、输入、相机适配、局内外档案、资源引用及音频 |
| [GMPanel.ts](assets/script/Tata/GMPanel.ts)、[LocalGM.ts](assets/script/Tata/LocalGM.ts) | 新增单机改档面板、加币与选关预览，绑定由 TataGame 在运行时创建 |
| [Journey.ts](assets/script/Tata/Journey.ts)、[HallUI.ts](assets/script/Tata/HallUI.ts)、[JourneyView.ts](assets/script/Tata/JourneyView.ts) | 新增局外进度、属性快照、主页控件、章节地图、战前配置、仓库、榜单和结算 |
| [CoinPusher.ts](assets/script/Tata/CoinPusher.ts)、[CoinTable.ts](assets/script/Tata/CoinTable.ts) | 主页交互、投币、逐币事件、保底、逐件入库与切页收尾 |
| [MachineContact.ts](assets/script/Tata/MachineContact.ts)、[MachineClip.ts](assets/script/Tata/MachineClip.ts) | 新增机台局部的碰撞投影缓存、等价轴去重和接触裁切缓冲复用，脚本直接导入，无需新增场景挂点 |
| [MachineTypes.ts](assets/script/Tata/MachineTypes.ts)、[MachinePhysics.ts](assets/script/Tata/MachinePhysics.ts) | 新增机台实体、物理步进、币塔、漏斗网、刚体快照和恢复 |
| [MachineCannon.js](assets/script/Tata/MachineCannon.js)、[MachineCannon.d.ts](assets/script/Tata/MachineCannon.d.ts) | 机台独立三维刚体引擎及类型，保留原许可 |
| [MachineModels.ts](assets/script/Tata/MachineModels.ts)、[MachineWorld.ts](assets/script/Tata/MachineWorld.ts)、[MachineMetal.effect](assets/remote/Res/Tata/World/MachineMetal.effect) | 新增机台程序化网格、专属相机、刚体表现与金属材质 |
| [Rules.ts](assets/script/Tata/Rules.ts)、[BattleDeck.ts](assets/script/Tata/BattleDeck.ts) | 样例关卡、刷怪行、武器与技能，新增卡池、引导、禁用和宝箱逻辑 |
| [Battle.ts](assets/script/Tata/Battle.ts) | 触摸瞄准、增枪、独立弹匣、飞弹、怪物、弱点、胜负和战斗快照 |
| [SpiritPose.ts](assets/script/Tata/SpiritPose.ts)、[MaskSpirit.effect](assets/remote/Res/Tata/World/MaskSpirit.effect) | 新增快照驱动的姿态计算，修正起手、收招、受击、失衡、退场和原地踏步。脚本直接导入，无需新增场景挂点 |
| [MountainPass.ts](assets/script/Tata/MountainPass.ts)、[PassBorder.ts](assets/script/Tata/PassBorder.ts) | 三维战场、五个枪位、妖灵和宽高比适配 |
| [BattleEffects.ts](assets/script/Tata/BattleEffects.ts)、[BattleHud.ts](assets/script/Tata/BattleHud.ts) | 轮盘、集火框、技能槽、头部与击杀计数、飞弹和技能表现 |
| [HudElements.ts](assets/script/Tata/HudElements.ts)、[HudChoices.ts](assets/script/Tata/HudChoices.ts)、[HudPanel.ts](assets/script/Tata/HudPanel.ts) | Pure 控件、选卡、宝箱、暂停和放弃确认 |
| [Hud/Hall.png](assets/remote/Res/Tata/Hud/Hall.png)、[Hud/Mountain.png](assets/remote/Res/Tata/Hud/Mountain.png)、[Hud/sigil0.png 至 sigil12.png](assets/remote/Res/Tata/Hud) | 新增主页与山景底图、13 张图标 |
| [启动单机版.cmd](启动单机版.cmd)、[tools/tata/preview.cjs](tools/tata/preview.cjs) | 本机预览服务与 Windows 启动入口 |
| [tools/tata/tata.test.cjs](tools/tata/tata.test.cjs)、[tools/tata/machine.test.cjs](tools/tata/machine.test.cjs) | 重写战斗回归，新增机台、养成与三维物理测试 |
| [AGENTS.md](AGENTS.md)、[README.md](README.md)、[TATA.md](TATA.md)、[AIContext](AIContext)、[ServerProtocol.md](ServerProtocol.md) | 接续约定、操作说明、项目记忆与后端联调设计 |

新增脚本及资源第一次导入后，应在 Creator 中刷新，检查导入错误、材质引用与场景挂点。保留 Creator 生成的对应 `.meta`，无需手工设置 UUID。修改书法文案后检查 `Type/Brush.ttf` 的字形覆盖，授权见 [MaShanZheng-OFL.txt](MaShanZheng-OFL.txt)。

## 画面与模型

模板使用 720 × 1280 设计分辨率，游戏逻辑在中央 540 × 960 坐标系运行。机台与战斗分别使用透视相机。机台用三维刚体和网格模拟翻滚、堆叠与落袋，战场角色和法器用 `MeshRenderer`。固定机位下山门和远景由预渲染背景图呈现。

`World` 下的 `.bin` 为战斗模型顶点流，经 `MountainPass.model` 创建网格。修改妖怪摆动和受击颜色可编辑 `MaskSpirit.effect`，法器表面与发光见 `Jade.effect`。飞剑、飘叶和部分战斗特效由 Creator Graphics 绘制。

## 投币重量与落点复测

对比视频在本地 build/preview。物理脚本按每秒 60 个逻辑步运行，有新物件飞行时每步细分三次，其余细分两次。新档中路投币后先听见出币声，约 0.3 秒听到首次撞击声，再看到近沿的青霄剑落袋。力度、推板相位或旧档布局不同时，掉落数量会变化。机台配套音效为 gate.mp3、strike.mp3。

## 验证与构建

回归测试默认从 `D:/cocos/Creator/3.8.8` 取编译器。其他安装目录请设置 `COCOS_CREATOR_ROOT`。两组测试独立编译到 `temp`，可分别运行。

```powershell
$env:COCOS_CREATOR_ROOT = 'D:/cocos/Creator/3.8.8'
node --test tools/tata/tata.test.cjs tools/tata/machine.test.cjs
```

业务逻辑测试不覆盖编辑器资源导入、画面、触摸、字体、音频与手机性能。当前验证记录见 [Progress.md](AIContext/Progress.md)。

在 Creator 的构建发布面板选择 Web Mobile，启动场景选 `Main.scene`，关闭调试。将 `build/web-mobile` 整个目录部署到静态服务器，保留子目录。该目录由 `.gitignore` 忽略。若在本机通过 HTTP 预览，可在装有 Python 的电脑上从工程根目录执行下列命令并打开 [本机页面](http://127.0.0.1:8080/)。

```powershell
python -m http.server 8080 --bind 127.0.0.1 --directory build/web-mobile
```

微信小游戏需要单独选择目标平台构建并真机验证。当前工程未配置微信 AppID、支付、广告或线上服务。
