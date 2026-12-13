# 塔塔联盟 · 云阙关

国风竖屏单机游戏，基于 **Cocos Creator 3.8.8**、TypeScript 和 [PureCocosProject](https://github.com/nh1990101/PureCocosProject)。在聚宝阁投币，让三维机台把战币和物资推进入库口。带上英雄、武器和宠物挑战山关，站定守墙，用升级三选一增枪、习得飞剑和法术，点选鬼王弱点打断蓄能。

[运行与构建](TATA.md) · [项目记忆与交接](AIContext/Progress.md) · [玩法设计](AIContext/GameDesign.md) · [工程架构](AIContext/Architecture.md) · [技术决策](AIContext/Decisions.md) · [候选方向](AIContext/Roadmap.md) · [后端协议设计](ServerProtocol.md)

| 三维推币机 | 固定机位守关 | 升级三选一 |
| --- | --- | --- |
| ![聚宝阁机台](AIContext/screenshots/pusher.png) | ![第一人称战斗](AIContext/screenshots/battle.png) | ![局内构筑](AIContext/screenshots/choice.png) |

已有 Web Mobile 发布目录时，用 Windows 双击 [启动单机版.cmd](启动单机版.cmd) 即可在本机体验，需安装 Node.js。

## 在新电脑上开始

安装 Creator 3.8.8 和 Node.js，模板推荐 Node.js 22 或更高版本。首次拉取在 PowerShell 中运行以下命令。

```powershell
git clone https://github.com/nh1990101/tata3dCoin.git
Set-Location tata3dCoin
npm.cmd ci
npm.cmd ci --prefix "extensions/protobufjs自动化"
```

用 Creator 导入当前目录，等待资源导入后打开 [Main.scene](assets/scenes/Main.scene)，点击预览。界面和关卡由启动脚本在运行时创建。

- **单机调试**　按 F2 或点「养成」右上角的 GM，可选关、加币或恢复最近一次改档前的备份。详见 [操作说明](TATA.md)。
- **机台**　点台面选落点或按方向键选路。点投币按钮或长按空格连续投币，宝物推落后才进入仓库。点击倍率可切换组内币数。底部入口依次为悬赏、仓库、关卡挑战、布阵和养成，顶部可查看冲刺榜。
- **挑战**　按 G 或点击「关卡挑战」打开章节地图。按 Enter 挑战当前关。战斗自动开火，拖动改手动瞄准，松手保留方向。轻点敌人或红框弱点集火。按 1、2、3 选择升级。
- **进度**　十章三十关、三种武器、17 项技能以及冲刺榜为单机样例。自动存档在本机，重启后未结束的战斗可从暂停或待操作面板继续。正式配置、服务器和跨设备同步待接入。

## 验证工程

在工程根目录运行两组逻辑回归。若 Creator 安装在其他位置，请将环境变量改为实际的版本目录。

```powershell
$env:COCOS_CREATOR_ROOT = 'D:/cocos/Creator/3.8.8'
node --test tools/tata/tata.test.cjs tools/tata/machine.test.cjs
```

构建时在 Creator 中选择 Web Mobile，启动场景使用 `Main.scene`。生成的 `build/web-mobile`、缓存和本地依赖按 [.gitignore](.gitignore) 排除。具体操作见 [TATA.md](TATA.md)，当前验证结果见 [Progress.md](AIContext/Progress.md)。

## Pure 框架参考

本工程沿用模板的公共 UI 组件、网络层、ZIP 配置表、多语言、资源管理、对象池及编辑器扩展。`assets/script/Tata` 与 `assets/remote/Res/Tata` 分别存放游戏业务和资源。以下保留模板的目录与扩展说明。

### 目录结构

```text
tata/
├── AtlasSource/                    # 图集原图目录（合图源图存放处，输出至 assets/remote/Res/Atlas）
├── extensions/                     # 7 个编辑器扩展插件
│   ├── auto-texture-compress/      # Res 目录纹理压缩预设自动同步（UI-alpha / UI-JPG）
│   ├── base-component-menu/        # 层级菜单快速创建 BaseComp 基础组件
│   ├── config-tools/               # 导出配置表 / 收集多语言菜单入口
│   ├── copy-node-variable/         # 快捷键复制 @child/@comp 装饰器代码
│   ├── game-font-tools/            # 替换、统一与裁剪游戏字体菜单
│   ├── protobufjs自动化/           # 编辑器一键构建 Proto 协议
│   └── 右键菜单-绑定脚本属性/      # 右键快速生成脚本并绑定节点/组件属性
├── proto/                          # 自包含协议模板与编译器
│   ├── protocol/                   # .proto 源码与 routes.json（内置心跳、重连、通用错误）
│   ├── tools/                      # 生成器、命名空间展平、单元测试
│   └── auto-compile.js             # CLI 编译 / --watch / --check
├── tools/font_subset/              # game-font-tools 依赖的字体裁剪脚本与母版
├── settings/v2/packages/           # Cocos 3.8.8 工程设置与压缩纹理预设
└── assets/
    ├── libs/                       # JSZip 全局插件脚本（配置解压依赖）
    ├── remote/                     # remote Asset Bundle（isBundle: true）
    │   ├── Common/                 # 公共 UI 预制体目录
    │   ├── Windows/                # 弹窗/界面预制体目录（按类名加载 Windows/<WinName>）
    │   └── Res/                    # Atlas / SingleImage / Sound / font
    ├── resources/                  # resources Bundle（含占位 ConfigForClient.zip）
    ├── scenes/Main.scene           # 精简可运行启动场景（Canvas + Loading + UIManager）
    └── script/
        ├── Common/                 # AssetMgr, DelayedAssetCache, EventManager, BaseMgr, LangMgr, SoundMgr, TimerMgr, RedPointMgr, Tools, CheckBox...
        ├── Component/              # UIMananger, BaseWin, BaseComp, BasePage, PageController, FlyNotice/FlyNoticeMgr, BaseComp/*...
        ├── Config/                 # ConfigMgr + 5 个基础表 Typings
        ├── Tata/                   # 塔塔联盟推币、关卡、战斗与界面逻辑
        ├── Loading/                # Loading 框架启动器
        └── WebSocket/              # GameWebSocket, ProtoNetworkMgr, ProtoConfig, WsPacket, Http/*, proto/*
```

### 协议工具

修改协议后执行 `npm.cmd run proto`，然后运行 `npm.cmd run proto:check` 和 `npm.cmd run proto:test`。

### 业务扩展指引

- **新增业务协议**：在 `proto/protocol/` 下新增 `.proto` 并在 `proto/protocol/routes.json` 登记 `messageId`，运行 `npm.cmd run proto` 或在编辑器点击 **扩展 → protobufjs → 构建**。
- **新增配置表**：在 `assets/script/Config/Typings/` 添加接口，在 `ConfigMgr.ts` 声明对应 `Map` 属性与 `TABLE_PRIMARY_KEYS`（若主键非首列），打包进 `assets/resources/ConfigForClient.zip` 即可自动解压并完成 `$Lang$` 多语言替换。
- **新增窗口**：在 `assets/remote/Windows/` 创建与窗口类同名的预制体，脚本继承 `BaseWin` 并添加 `@ccclass('MyWin')`，通过 `UIMananger.instance.showWin(MyWin, data)` 打开。
- **注册业务管理器**：在 `Loading.ts` 的 `onBootstrapReady()` 或 `GlobalData.initData([...])` 中传入自定义 `BaseMgr` 子类，或调用 `GlobalData.registerMgr(MyMgr)`。
- **自定义空窗口栈行为**：为 `UIMananger.instance.onEmptyWindowStack` 赋值回调（例如切回主界面）。
