# 镇妖录 · 交接进度

**2026-12-13 · 可运行的单机版本**。当前主线是 Cocos Creator 3.8.8 工程。场景、资源、玩法和回归测试均在本仓库内，换机无需取得旧电脑上的网页原型或聊天记录。

| 开发前先了解 | 入口 |
| --- | --- |
| 玩法、成长数值和币池结算 | [GameDesign.md](GameDesign.md) |
| 代码入口、资源生命周期和坐标系 | [Architecture.md](Architecture.md) |
| 用户确认的方向与本版技术取舍 | [Decisions.md](Decisions.md) |
| 尚未排期的改进项 | [Roadmap.md](Roadmap.md) |
| 新电脑安装、启动与构建 | [TATA.md](../TATA.md) |

## 换机接续

先在新电脑上克隆 [nh1990101/tata](https://github.com/nh1990101/tata)，从包含 `package.json` 的仓库根目录打开 Codex 和 Creator。检查当前分支、工作区和最近提交，避免覆盖别人的修改。阅读 [AGENTS.md](../AGENTS.md) 和本页后，按任务查看相应文档。仓库记录的是项目上下文，原会话、登录信息和本机存档不在其中。

## 已交付

- 竖屏第一人称固定站位战斗，拖动瞄准、自动追敌、飞剑、金钟罩、万剑归宗、五波守关、鬼王及无尽模式。
- 14 种局内功法、突破三选一、推币机与四种实体法宝，普通铜钱落袋抽符印。
- 原生三维战斗模型、着色器、预渲染山门、机台和界面贴图、音效及音乐。超长屏与横向窗口以远山填充两侧或上下空间。
- 模板底版为 `694b141`。当前工程以 [Loading.ts](../assets/script/Loading/Loading.ts) 为入口，业务位于 [assets/script/Tata](../assets/script/Tata)，游戏美术和音频位于 [assets/remote/Res/Tata](../assets/remote/Res/Tata)。

## 本次验证记录

| 检查 | 实际结果 |
| --- | --- |
| `node --test tools/tata/tata.test.cjs` | 12 项通过。覆盖战斗投影、暂停与恢复、升级、首枚与保底、法宝结算、鬼王、重开、五波及无尽首波、20/30/60/90 Hz 推币守恒 |
| 仓库的定向 TypeScript 检查 | `Loading.ts` 与 13 个业务脚本共 14 个文件通过，0 错误 |
| Creator 3.8.8 Web Mobile | 关闭调试的构建成功。浏览器实测开战、瞄准、投币、落袋获青霄剑、回到战斗飞剑增加、三选一生效。调试版另测暂停、静音和恢复 |
| 布局 | 浏览器模拟 405 × 720、390 × 844 和 1080 × 720。参见 [开战](screenshots/battle.png)、[推币](screenshots/pusher.png)、[突破](screenshots/choice.png) |
| 未验证 | 微信小游戏、真实手机性能、长时间运行内存、跨设备存档。生成的 Web 目录与依赖不会跟随 Git 克隆 |

下次交接时，先核对实际代码与测试结果，再更新变化的条目。若改变玩法约束，同时更新设计决策并注明确认情况。
