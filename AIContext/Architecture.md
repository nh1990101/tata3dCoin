# 工程架构

[当前进度](Progress.md) · [玩法](GameDesign.md) · [设计决策](Decisions.md) · [候选方向](Roadmap.md)

## 启动与资源

1. Creator 3.8.8 从 [Main.scene](../assets/scenes/Main.scene) 启动。`Canvas/Loading` 上的 [Loading](../assets/script/Loading/Loading.ts) 设置 720 × 1280 适配，初始化语言、remote 资源包、配置 ZIP、字体和全局管理器。
2. `onBootstrapReady()` 动态挂载 [TataGame](../assets/script/Tata/TataGame.ts) 并等待 `enter()`。在场景编辑器中只能看到框架启动节点，点击预览才会建立完整游戏。
3. [TataAssets](../assets/script/Tata/TataAssets.ts) 在 `remote` 中按类型枚举 `Res/Tata` 的贴图、网格、效果和原声。场景通过 `AssetMgr.acquireRes` 持有资源引用，界面通过 `BaseSprite.setBorrowedFrame` 借用贴图，场景销毁时归还。书法字体为 `Type/Brush.ttf` 子集。
4. `TataGame` 统一分发输入、更新和生命周期事件。新局替换 `battle.p` 时同步重置特效和推币机。离开战斗进入聚宝阁会冻结战斗时钟，离开机台恢复进入前的模式。

## 修改位置

| 想改什么 | 主要入口 | 注意事项 |
| --- | --- | --- |
| 波数、功法、符印、法宝 | [Rules.ts](../assets/script/Tata/Rules.ts) | 同步检查数值上限、预览、掉落和升级后的即时补给 |
| 战斗、自动瞄准、飞剑命中、鬼王 | [Battle.ts](../assets/script/Tata/Battle.ts) | 逻辑与 Creator 分离，使用 `onEffect`、`onSound` 驱动表现 |
| 敌人、第一人称法器和透视 | [MountainPass.ts](../assets/script/Tata/MountainPass.ts) | 模型来自 `World/*.bin`，由 `utils.createMesh` 和 `MeshRenderer` 渲染 |
| 命中、飘字、飞剑和技能特效 | [BattleEffects.ts](../assets/script/Tata/BattleEffects.ts) | 跟随战斗时间，暂停期间特效不推进 |
| 主界面和弹窗 | [BattleHud.ts](../assets/script/Tata/BattleHud.ts)、[HudChoices.ts](../assets/script/Tata/HudChoices.ts)、[HudPanel.ts](../assets/script/Tata/HudPanel.ts) | [HudElements.ts](../assets/script/Tata/HudElements.ts) 复用 Pure 基础组件 |
| 推板、推币碰撞和结算 | [CoinTable.ts](../assets/script/Tata/CoinTable.ts) | 横向与深度两个坐标，固定 1/90 秒步长。成功扣款才放入新筹码，越线从碰撞池移除后结算 |
| 机台渲染、按住连投、到账动画 | [CoinPusher.ts](../assets/script/Tata/CoinPusher.ts) | 1080 × 1920 的机台画布缩放一半。展示层消费已结算的记录，避免重复发奖 |

## 关联约束

- 战斗界面用 540 × 960 左上角坐标。透视相机位置为 (0, 2.25, 12)，俯仰角为 -0.079 弧度，垂直视场角 74°。改变机位前应同时检查 `Battle.project`、射线、近景法器、背景透视与触点映射。
- [PassBorder.ts](../assets/script/Tata/PassBorder.ts) 绘制额外的屏幕区域。不同宽高比共享相同的可玩视野。
- 本机键名为 `tata.record`、`tata.time`、`tata.mute`。这些键不参与仓库同步。
- 新增脚本和资源由 Creator 导入，保留对应的 `.meta`。新增书法字形后检查字体子集，授权文件见 [MaShanZheng-OFL.txt](../MaShanZheng-OFL.txt)。
