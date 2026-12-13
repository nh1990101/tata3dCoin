# 镇妖录项目协作约定

本工程使用 Cocos Creator 3.8.8 和 TypeScript，基于 Pure 框架。编写或审查代码时遵循 [CODE_STYLE.md](./CODE_STYLE.md)。

## 跨设备接续

- 进入仓库后先读 [项目进度](./AIContext/Progress.md)，并核对当前分支及未提交改动。按任务查阅 [玩法与数值](./AIContext/GameDesign.md)、[工程架构](./AIContext/Architecture.md) 和 [设计决策](./AIContext/Decisions.md)。
- [候选方向](./AIContext/Roadmap.md) 用于讨论，只有明确选定的需求才进入实现。现版为竖屏固定机位、原生三维战斗和 2.5D 推币机。
- 当游戏行为、技术取舍或验证状态发生实质变化时，更新对应项目记忆，写清已验证与待确认的内容。只记录项目事实，不放入私人聊天、账号凭据或本机缓存。
- 游戏入口、操作和验证命令见 [TATA.md](./TATA.md)。游戏逻辑在 `assets/script/Tata`，单机回归使用 `node --test tools/tata/tata.test.cjs`。

## Pure 框架

- 公共管理器位于 `assets/script/Common/`，通用组件位于 `assets/script/Component/`，资源和启动方式见 [README.md](./README.md)。
- 协议源文件位于 `proto/protocol/`，协议工具与测试位于 `proto/tools/`。
