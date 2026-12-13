# 工程架构

[交接进度](Progress.md) · [玩法与数值](GameDesign.md) · [设计决策](Decisions.md) · [候选方向](Roadmap.md) · [后端协议](../ServerProtocol.md)

## 启动路径

1. Creator 3.8.8 从 [Main.scene](../assets/scenes/Main.scene) 启动。`Canvas/Loading` 上的 [Loading](../assets/script/Loading/Loading.ts) 设置 720 × 1280 适配，初始化语言、remote 资源包、配置 ZIP、字体和全局管理器。
2. `onBootstrapReady()` 动态挂载 [TataGame](../assets/script/Tata/TataGame.ts) 并等待 `enter()`。编辑场景中只显示启动节点。主界面、机台、战场和弹窗都在运行时创建。
3. [TataAssets](../assets/script/Tata/TataAssets.ts) 按资源类型读取 `remote` 下的 `Res/Tata`。通过 `AssetMgr.acquireRes` 持有引用，界面通过 `BaseSprite.setBorrowedFrame` 借用贴图，场景销毁时归还。书法字库为 `Type/Brush.ttf` 子集，新增文字后检查字形。授权见 [MaShanZheng-OFL.txt](../MaShanZheng-OFL.txt)。
4. `TataGame` 读取档案，创建 `Journey`、`Battle`、`MachineWorld` 和 `CoinTable`。进入未完成的战斗、上次结算或机台主页。页面切换集中在 `open()`，由 `action()` 处理操作，`update()` 只推进当前玩法。

## 状态与代码位置

| 职责 | 主要入口 | 修改时关注 |
| --- | --- | --- |
| 局外养成 | [Journey.ts](../assets/script/Tata/Journey.ts) | 悬赏、品质、经验节点、战前属性快照、挑战编号和首胜奖励 |
| 页面与导航 | [JourneyView.ts](../assets/script/Tata/JourneyView.ts)、[HallUI.ts](../assets/script/Tata/HallUI.ts) | 章节地图、布阵、禁用、冲刺榜、仓库、成长及结算 |
| 机台输入和表现 | [CoinPusher.ts](../assets/script/Tata/CoinPusher.ts) | 投币、倍率、八格跑灯、提示和五个入口。动画消费结算结果 |
| 机台规则 | [CoinTable.ts](../assets/script/Tata/CoinTable.ts) | 组授权、逐币出膛、独立保底、动作互斥、入库去重、切页收尾 |
| 机台物理 | [MachinePhysics.ts](../assets/script/Tata/MachinePhysics.ts)、[MachineTypes.ts](../assets/script/Tata/MachineTypes.ts) | 独立 Cannon 刚体世界，位置、朝向、线速度、角速度、堆叠、币塔和入库 |
| 机台渲染 | [MachineWorld.ts](../assets/script/Tata/MachineWorld.ts)、[MachineModels.ts](../assets/script/Tata/MachineModels.ts) | 透视相机、专用层、模型复用、刚体姿态和 [MachineMetal.effect](../assets/remote/Res/Tata/World/MachineMetal.effect) |
| 样例表和发牌 | [Rules.ts](../assets/script/Tata/Rules.ts)、[BattleDeck.ts](../assets/script/Tata/BattleDeck.ts) | 关卡、刷怪行、武器、17 项技能、禁用、引导、品质上限、宝箱和随机状态 |
| 战斗裁定 | [Battle.ts](../assets/script/Tata/Battle.ts) | 局内会话、触控瞄准、多枪射击、飞弹、怪物行为、弱点、选卡、胜负和快照 |
| 战斗画面 | [MountainPass.ts](../assets/script/Tata/MountainPass.ts)、[SpiritPose.ts](../assets/script/Tata/SpiritPose.ts)、[BattleEffects.ts](../assets/script/Tata/BattleEffects.ts) | 角色、五个枪位、飞弹轨迹、飞剑、盾和命中飘字 |
| 战斗界面 | [BattleHud.ts](../assets/script/Tata/BattleHud.ts)、[HudChoices.ts](../assets/script/Tata/HudChoices.ts)、[HudPanel.ts](../assets/script/Tata/HudPanel.ts) | 临时轮盘、集火、升级、技能箱、暂停和放弃确认。[HudElements.ts](../assets/script/Tata/HudElements.ts) 装配 Pure 基础组件 |

## 时钟与相机

- 逻辑画布为 540 × 960，左上角原点。按可见宽高等比缩放，[PassBorder.ts](../assets/script/Tata/PassBorder.ts) 填充额外区域。UI 相机只清深度，机台和战斗各用专属透视相机。离场时恢复 UI 相机设置。
- 战斗相机在 (0, 2.25, 12)，俯仰角 -0.079 弧度，垂直视场角 74°。改变机位应同时检查 `Battle.project()`、弹道、五个枪口、远景和触摸投影。轮盘用逐次位移更新，准星边界见 `Rules.aimRect`。
- 战斗每个逻辑步最多 1/60 秒。选择、宝箱和暂停层冻结战斗时间。机台只在主页推进，1/60 秒一个逻辑步，内部再细分 2 或 3 个刚体子步。过网按首次下穿的子步插值，首次触台驱动短闪和金属声。存档同时记录待触发的后排推力和收尾截止时刻。低帧率或切后台时不追赶无限时长，性能验证应同时记录真实时间和游戏时间。
- `CoinTable` 仅依赖 `TableWorld` 接口。运行时由 `MachineWorld` 继承的 `MachinePhysics` 提供。测试既有受控台面，也有实际三维碰撞。Cannon 实现和类型声明一起维护，保留 [原始许可](../assets/script/Tata/MachineCannon.js)。

## 本机存档与恢复

- `sys.localStorage` 的 `tata.alliance.v2` 保存版本、页面、局外资料、机台规则与物理快照，以及挑战中的战斗快照。静音单独使用 `tata.mute`。同一份档案整体写入，切页、后台、业务关键节点和运行中的定时检查均可触发保存。
- `CoinTable.drain()` 停止接收新组并加速已触发的跑灯，`canLeave` 成立后才切页。重新打开时恢复组内剩余实体、动作、保底、随机状态、推板和刚体。完整入库按实体编号从 `live` 中移除，重复通知忽略。
- `Battle.snapshot()` 保存纯数据。启动时仅恢复未结算的挑战。进行中的战斗改为暂停，选择与宝箱保留已有面板。放弃时关闭该次挑战，重新挑战重新读取 `Journey.setup()`。胜负由 `Journey.finish()` 按挑战编号去重。
- 本地存储可能被浏览器清理或因空间不足写入失败。断电或进程强退只能恢复到最近一次成功保存的快照。服务端接入、跨设备恢复和多端冲突处理见 [后端协议设计](../ServerProtocol.md)，需另行联调。

## 机台性能边界

- [MachineContact.ts](../assets/script/Tata/MachineContact.ts) 在创建八棱战币、钻石、盒体时给机台实例安装投影优化。只合并严格反向的边，保留首个分离轴。普通币上下顶点成对，逐点求原投影的上下界。盒体按半长投影，钻石保留原顶点逐一投影。全局 Cannon 原型与第三方源码保持原状。
- [MachineClip.ts](../assets/script/Tata/MachineClip.ts) 预计算局部面邻接顺序，用临时缓冲裁切接触面。Cannon 1.2.8 在同一调用内复制碰撞结果，因此这里的点和法线不能跨碰撞对持有。更换引擎版本、形状或顶点顺序时，先运行 machine.test.cjs 中的原算法逐点对照，再确认接入。
- 机台物理步中处理入库、入网和撞击声。TataGame 在每次界面刷新前调用 MachineWorld.present，只同步一次最后姿态。渲染器按实体号关联、按网格复用，盘面收款移除物体不会导致后续所有币更换材料。切换精简模式只重绑显示对象。

## 单机 GM 与入库表现

[GMPanel](../assets/script/Tata/GMPanel.ts) 作为模态层拦截触摸与按键。[LocalGM](../assets/script/Tata/LocalGM.ts) 仅在副本中计算加币和关卡进度。保存入口在 TataGame.applyGM。使用原存档键 tata.alliance.v2，并在覆盖前保存完整快照到 tata.alliance.v2.beforeGM。关卡上限取自 Rules.stages.length，通关标志是最后一关编号加一。旧版进度 7 对应第三章首关。当前 GM 分五页显示 1–30 关。恢复时复用玩家引用、清除机台临时输入及提示，按快照重建台面和战斗。本机调试功能不接入服务端，正式服不得据此修改账号。

机台入库提示读取刚刚结算的实体编号、种类和品质。物理物体在入库时移除，法宝图案在原落点缩小并沿同色轨迹入袋。连续法宝在奖励栏按顺序展示，每件 90 个机台步。普通战币不打断正在展示的法宝。反馈不改动原始物理、品质与奖励。
