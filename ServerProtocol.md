# 塔塔联盟 · 推币机与主线守关服务端接入方案

**交付范围**　本文供 C++、Lua、存储和客户端同事拆分任务、定协议与联调。当前提交仍是 Creator 3.8.8 单机实现。下文标为“拟定”的消息、路由、数据库表和进程职责尚未接入线上。本文没有生成或修改任何协议文件。

规则依据为《推币机系统策划文档 V1.0》和《塔塔联盟核心战斗策划文档》。与现有代码对照时按下表查找。

|业务|仓库内的实现与边界|
|---|---|
|跨局进度、库存、悬赏、英雄成长、结算|[Journey.ts](assets/script/Tata/Journey.ts) 的 `addStock / gainXp / setup / finish`。本地序号及持久化仅用于演示|
|组授权、出膛、十项事件、入库|[CoinTable.ts](assets/script/Tata/CoinTable.ts) 的 `authorize / launch / announce / action / advanceBoard / receive / drain`|
|机台实体、刚体快照、过网|[MachineTypes.ts](assets/script/Tata/MachineTypes.ts)、[MachinePhysics.ts](assets/script/Tata/MachinePhysics.ts) 的 `step / snapshot / restore`|
|关卡、战斗时序、存档|[Rules.ts](assets/script/Tata/Rules.ts)、[Battle.ts](assets/script/Tata/Battle.ts) 的 `begin / update / snapshot / restore`|
|抽卡与宝箱|[BattleDeck.ts](assets/script/Tata/BattleDeck.ts) 的 `candidates / offer / apply / rollBox / openBox`|
|线路与分发|[WsPacket.ts](assets/script/WebSocket/WsPacket.ts)、[ProtoNetworkMgr.ts](assets/script/WebSocket/ProtoNetworkMgr.ts)、[路由表](proto/protocol/routes.json)、[编译工具](proto/README.md)|

## 1. 先定清楚的裁定口径

1. **机台采用切页 B**。进入收尾后拒绝新组，已扣组及已中奖动作全部完成，确认入库回执并提交快照才能切页。未入库的台币、已成形的塔可保留。异常离线另走快照恢复。
2. **授权扣组，出膛逐枚判定**。授权只锁定整组的币号、库存流水、喷口档位、方向、币品和配置版本。每枚实际出膛才推进十项计数，读取当步币塔资格、判定新手补给和事件、刷新双倍。禁止在组授权时预抽整组，尤其不能复制第一枚时的币塔状态。
3. **一物一账**。中奖时锁定掉落库结果、品质与效果参数，形成待入库实体。币、钻石、装备等实际入库时才确认收益。仅战币按自己入库时的双倍状态结算人物经验。过网不会再抽一次。
4. **战斗由服务端裁定**。玩家输入只改变瞄准、集火、暂停及选卡。每枪的开火、消耗、弹道、受击、经验、胜负均从服务端状态产生。局内技能最多六格，同款主武器最多五把。墙归零优先，制胜击杀的升级先于宝箱，全部处理完才通关。
5. **三种时间分开**。活动资格按服务端首次收到该枚有效入库记录的 UTC 时间。组间隔、推板、双倍和漏斗按机台步。射击、弱点、冷却、持续伤害与连击按战斗步。角色在其他页面不会离线推币，暂停期间不会离线杀怪。
6. **一人单写**。拟按 `(zoneId,uid)` 路由至一个拥有有效租约的角色执行器，同一角色最多一个运行中的机台或战斗。服务器从鉴权连接取角色；客户端上传的身份、金币、品质、掉落、分数、伤害和时间不作为裁定值。

## 2. 现有网关与编译路径

### 2.1 包头已经存在

使用 WebSocket Binary Message。所有固定头字段为大端，正文为 protobuf 二进制。一个 WS 消息可顺序放多个完整逻辑包，不跨消息拼接半包。

|起始偏移|类型|含义|
|---|---|---|
|0|int32|长度 `17 + bodyLength`，不含自身 4 字节。沿用旧链路掩码时额外加 `0x10000000`|
|4|int32|正数 messageId，按 routes.json 查消息|
|8|64 位|sequence，高 32 位在前，低 32 位在后。客户端请求为正的安全整数，响应逐位回显，客户端按高低两段匹配|
|16|int32|bodyLength，非负|
|20|bytes|正好 bodyLength 字节|
|20 + bodyLength|uint8|flags，当前为 0|

上行聚合总长最多 1 MiB，单包正文最多 1,048,555 字节。下行解码检查去标志长度在 17 至 1,048,576，推荐双向均执行 1 MiB 聚合限制。校验前缀、余量、正文长度、路由、方向和尾标志后再解码。默认 `ProtoConfig.PROTO.ENCRYPT_OUTBOUND=false`。若兼容旧掩码，同一逻辑包从偏移 4 起按 `WsPacket.ts` 的循环 XOR 规则还原，每包重新从首字节开始。生产连接建议 WSS，网关先鉴权和绑定角色。

现有消息只有以下五个。普通业务成功码用 200，重连用 result=0。业务入口登录票据须由项目登录网关另行提供，不能将重连或心跳当成初次登录。

|已有请求 / 响应|约束|
|---|---|
|`ReqClientHeartbeat 120002` / `ResClientHeartbeat 210002`|请求 timestamp 为毫秒，响应 serverTime 为 Unix 秒，timezoneOffsetSeconds 为相对 UTC 的秒数|
|`ReqClientReconnect 120003` / `ResClientReconnect 210003`|按现有 `reconnect.proto` 交换原会话、版本、设备与令牌，成功后轮换令牌及会话，再执行 TataSync|
|`ErrorResponse 1000`|沿用原 sequence，sourceCode 写请求号，errorCode 对应提示表，errorMessage 给玩家时为空。params 依次为 `ErrorParamDTO(paramType,value)`，0 直接显示、1 本地翻译|

`ProtoNetworkMgr.request(reqName, data, responseName, timeout)` 依赖原 sequence 和期望的 Res 名称。Notify 不结束等待。拟定 Notify 使用独立的推送序号和业务 cursor，线路 sequence 与请求隔离。网络超时后重新发包可换线路 sequence，**必须保留业务 requestId**。

### 2.2 后续生成步骤

1. 后端先在服务端协议号总表查重。下文使用拟定 ID，不占用已存在编号。协议以 proto3 维护，按模块新增 `proto/protocol/tata/{session,machine,journey,battle}.proto`，共享结构放 `proto/protocol/dto/Tata*.proto`，从协议根目录导入。若平台自动导出协议，先改权威协议源，再同步该目录。
2. 消息名使用 `ReqTata*`、`ResTata*`、`NotifyTata*`。DTO 用全局唯一的 `Tata*DTO`，避免命名空间展平冲突。逐个将顶层线路名与 ID 登记到 `proto/protocol/routes.json`。例 `"ReqTataSync":121001`、`"ResTataSync":211001`。结构体和内部事件不进路由表。
3. 后端同一批 proto 生成 C++ 类型，Lua 侧由宿主注册相同描述符或导出已验证的结构。客户端在项目根目录执行以下命令。

```powershell
node proto/auto-compile.js
node proto/auto-compile.js --check
npm.cmd run proto:test
```

4. 核对生成的 `assets/script/WebSocket/proto/ProtoDefined.ts`、`proto/ProtoTypes.d.ts`、`ProtoMessageType.ts`、`ProtoRoutes.ts`，后面三个路径也相对于 `assets/script/WebSocket/`。只提交生成器产物，禁止手改。后续业务层用生成枚举注册推送和请求，接入公共错误及重连流程。交叉测试 C++ 编码、TS 解码及反向路径，比较字段值，勿用未规范化的序列化字节作为业务摘要。
5. 兼容变更只追加字段。删除字段保留原 tag 和名称为 reserved。配置包、协议版本和服务器实现分别管理，跨版本存量战斗必须继续使用开局版本。

## 3. 拟定线路协议

### 3.1 字段约定

本节及后续结构是可转成 proto3 的字段清单。表内 `字段 类型` 按书写顺序依次占用 tag，首个从 1 起。结构复用时使用嵌套消息。后续变更要在正式 proto 中固定 tag。

|简写|线路类型与边界|
|---|---|
|u / i / f / d / b / s|uint32、sint32、float、double、bool、string。数值必须有限，计数非负。向量和模拟时间使用 d，纯展示比例可用 f|
|id|非空 string，建议 1–64 个 ASCII 字符。角色、会话、流水、币、事件、奖励、战斗、投射物均使用不同命名域。空字符串仅表示“没有关联”|
|n|uint64，版本、游标、累计数和 Unix 毫秒。C++ 保留原位宽，Lua 绑定和 JS 使用 Long 或十进制字符串，无损转换，禁止转成双精度后再比较大 ID|
|`T[]` / `T?` / `enum`|repeated、可缺省的子消息、显式枚举。枚举 0 固定 UNSPECIFIED。下文大写枚举按列举顺序从 1 编号，业务键如 `air`、`swords` 为表内字符串|
|坐标与时间|战场为 540×960，左上为原点，+X 向右、+Y 向下。机台位置另见第 5 节。业务时戳统一 Unix 毫秒 UTC，帧号为从 0 开始的整数，区间采用左闭右开|

**公共包体**。以下前缀均为真实字段，不占 WS 头。

- 每个 Req 第 1 字段 `ctx TataRequestDTO`，后续表格请求列从 tag 2 起。字段为 `requestId id, sessionId id, lease n, schema u, configId id, scopeId id, baseVersion n, ackCursor n`。首次 Sync 允许 lease、baseVersion 为 0，scopeId 为空。其余 scopeId 指向角色、机台或战斗。客户端每条写命令先持久化 requestId，同请求重试保持正文一致。重连可替换连接、租约和 ackCursor。
- 每个 Res 第 1 字段 `code u`，第 2 字段 `meta TataReplyDTO`，响应列从 tag 3 起。每个 Notify 第 1 字段 `meta TataReplyDTO`，推送内容从 tag 2 起。meta 为 `requestId s, scopeId id, version n, cursor n, serverMs n, configId id, lease n, previousVersion n`。主动推送可不带 requestId。code=200 表示成功，拒绝优先走 1000。
- 拟将版本分为角色版本、机台版本和战斗版本。每次可见提交递增对应版本，`cursor` 为同一角色的可靠下行日志序号。高频输入按 inputSeq 和 frame 排序，独立于库存版本。增量必须接上 previousVersion，重复游标忽略，缺口补拉。推送丢弃后的恢复依据是服务端快照、事件与账单。
- 匹配同一请求的响应和推送可以乱序抵达，同一流水只应用一次。重放旧回执可展示历史结果，余额只合并较新版本。请求超时先查原 requestId；只有录入一条新的玩家指令才生成新号。

### 3.2 公共与角色路由

下表 `名称` 统一拼成 `ReqTata名称 / ResTata名称`。配对号为拟定请求号 / 响应号。每个请求都要返回明确成功或错误。

|名称|编号|请求正文|响应正文|
|---|---|---|---|
|Sync|121001 / 211001|`clientBuild s, knownCursor n, pendingRequestIds id[], knownSnapshot s`|`account Account, page enum, machine MachineView?, battle BattleView?, result Result?, periods Period[], replayFrom n, snapshot SnapshotRef?, receipts ReceiptRef[]`|
|Replay|121002 / 211002|`afterCursor n, limit u`，1–128|`entries LogEntry[], nextCursor n, more b, snapshot SnapshotRef?`|
|SnapshotPart|121003 / 211003|`snapshotId id, partIndex u`，从 0 起|`snapshotId id, partIndex u, payload bytes, checksum s`|
|Receipt|121004 / 211004|`requestIds id[], entityIds id[], battleId s`，各不超过 64|`requests ReceiptRef[], credits Credit[], result Result?`|
|Ack|121005 / 211005|`throughCursor n`，已连续应用到的最后位置|`acceptedCursor n`，只允许单调前进|
|Map|121010 / 211010|`chapter u`，0 表示当前章|`chapter Chapter, stages StageView[], currentStage u, completed b, loadout Loadout`|
|Loadout|121011 / 211011|`loadout Loadout, loadoutVersion n`|`loadout Loadout, loadoutVersion n, warningKeys s[], preview Setup`|
|ClaimBounty|121012 / 211012|`taskId id, tier u`|`grant Grant, account Account, nextThreshold n`|
|Refill|121013 / 211013|`sourceId id`，不给客户端填写赠币数|`grant Grant, account Account, refillAtMs n`|
|Periods|121014 / 211014|`machineId id`|`periods Period[], activeScores Score[]`|
|Rank|121015 / 211015|`periodId id, pageToken s, limit u`，1–100|`boardId id, asOf n, rows RankRow[], self RankRow?, nextToken s`|

- `Account` = `profileVersion n, currentStage u, completed b, claimedChapters u[], loadout Loadout, loadoutVersion n, coins u, stockLimit u, reserve n, diamonds n, materials n, equipment n, weapons n, rare n, level u, xp n, xpNeed n, nodeMask u, attack n, shots n, landed n, claimedBounties id[], tier u, banLimit u, refillAtMs n, scores Score[], activeBattleId s`。nodeMask 低三位对应本级 25%、50%、75%。
- `Loadout` = `heroId id, weaponId id, petId id, suitId id, banSkillIds id[]`。每个位置恰好一项，Ban 不得重复且只含解锁的战斗技能，数量不超过 2–6 的当前额度。校验归属、关卡进度与版本。全禁适配技能时给预警并按引导替补规则处理。
- `Item` = `itemId id, kind s, amount n, quality u, rare b, instanceId s`。数量必须为正，独立装备写实例号。`Grant` = `ledgerId id, reason s, sourceId id, items Item[], profileVersion n`。物品只认服务器物品表。
- `Chapter` = `chapterId u, titleKey id, finalReward Item[], claimed b, firstStage u, lastStage u`。`StageView` = `stage u, displayId s, boss b, bossAsset s, reward Item[], status enum, difficulty u, instanceId id, waves u`，状态依次为 CLEARED、CURRENT、LOCKED。
- `Period` = `periodId id, startMs n, endMs n, scoreId id, pointsPerCoin u, boardId id, netConfigId id, titleKey id, iconId id`。复开新建期次。`Score` = `periodId id, scoreId id, added u, total n, ledgerId id`。`RankRow` = `rank u, publicPlayerId id, displayName s, points n, achievedAtMs n`。名次建议积分降序、达分时间先后、稳定公开编号升序。
- `ReceiptRef` = `requestId id, state enum, responseId u, cursor n, reply bytes`，状态 UNKNOWN、PENDING、COMMITTED、REJECTED。UNKNOWN 只允许核对原号后原样重发。`LogEntry` = `cursor n, messageId u, body bytes`，body 只含对应消息体。
- `SnapshotRef` = `snapshotId id, scopeId id, version n, throughCursor n, schema u, configId id, partCount u, totalBytes n, checksum s`。分片建议每片最多 256 KiB，校验 SHA-256 后原子替换，随后重放 throughCursor 之后的提交。分片失败按同一版本补取，快照已过期则从 Sync 重取。

### 3.3 机台路由

|名称|编号|请求正文|响应正文|
|---|---|---|---|
|MachineEnter|121020 / 211020|`machineId id, knownFrame n, knownCreditSeq n`|`view MachineView, account Account, periods Period[], pendingCredits Credit[], snapshot SnapshotRef?`|
|CoinGroup|121021 / 211021|`machineId id, groupSeq n, requested u, observedFrame n, requestedLane u?`|`group Group, coins u, reserve n, nextAllowedFrame n, permitted u[]`|
|MachineReport|121022 / 211022|`fromFrame n, throughFrame n, reportSeq n, launches LaunchRef[], towers TowerObservation[], stateHash s`|`acceptedFrame n, expectedReportSeq n, launches Launch[], corrections SnapshotRef?`|
|Deposit|121023 / 211023|`firstDepositSeq n, observations DepositObservation[]`，1–64 件|`credits Credit[], throughDepositSeq n, nextExpectedSeq n, account Account`|
|MachineCheckpoint|121024 / 211024|`frame n, throughDepositSeq n, stateHash s, pendingEntityIds id[]`|`savedVersion n, savedFrame n, correction SnapshotRef?`|
|Drain|121025 / 211025|`destination enum, lastGroupSeq n`|`drainId id, state enum, remainingShots u, pendingActions u, pendingCredits u`|
|Leave|121026 / 211026|`drainId id, confirmedDepositSeq n, confirmedFrame n`|`snapshotId id, frozenFrame n, destination enum, account Account`|

`MachineReport` 为客户端观测批次，服务端按授权和机台模拟核对，不允许通过伪造未来帧快进。首版建议服务器持有与客户端同版本的机台模拟或可复核的权威物理执行器，按授权发射日志回放校验。仅上传 ID、X 和“已接住”布尔值无法证明入库。若 C++ 使用不同物理库，必须先建立权威位置修正与容差测试；在通过前，结果只能用于沙盒联调。

|主动推送名|拟定 ID|正文|
|---|---|---|
|NotifyTataLaunch|221020|`launch Launch, pity Counter[], nextShotFrame n`|
|NotifyTataMachine|221021|`view MachineView, spawned Entity[], removed id[], actions Action[], frame n`|
|NotifyTataCredit|221022|`credits Credit[], profileVersion n`|
|NotifyTataDrained|221023|`drainId id, finalFrame n, lastDepositSeq n`|
|NotifyTataAccount|221024|`account Account, grants Grant[], periods Period[]`|

**机台 DTO**。大量实体或记录通过 SnapshotRef 分片获取。表内均按顺序分配 tag。

|结构|字段与约束|
|---|---|
|MachineView|`machineId id, epoch n, state enum, frame n, lane u, direction i, turnLeft u, groupSize u, allowed u[], nextGroup n, nextShot n, group Group?, pity Counter[], tower Tower?, doubleEnd n, firstGift b, activeActions Action[], depositSeq n, roundLimit u, roundShots u, drainId s, snapshot SnapshotRef?`|
|Group|`groupId id, groupSeq n, debitId id, acceptedFrame n, size u, lane u, direction i, quality u, configId id, entityIds id[], launched u, nextGroupFrame n`。size 为 1/2/3/5，数组长度严格等于 size，序号从 1 开始，档位从 0 开始|
|LaunchRef / Launch|前者为 `groupId id, index u, entityId id, frame n`，index 从 0 起。后者为 `shot LaunchRef, cumulative n, eventIds id[], wins Win[], giftId s, doubleEnd n, towerBlocked b`|
|Counter|`eventKey s, progress u, totalHits n, eligible b, guarantee u`。只发布已裁定进度，未来随机数留在服务端|
|Win|`eventId id, eventKey s, triggerEntityId id, frame n, reason enum, configId id, bountyTier u, quality u, effectId id, poolId s, planned Item[], entityIds id[], grade u, executeAt n`。reason 为 RANDOM、GUARANTEE、STARTER；悬赏阶与展示品质独立存档|
|Action|`eventId id, key s, phase s, startFrame n, age i, remain u, nextDropTick d, originX d, originZ d, tokenId s, order n, shocksDone u, effectId id, quality u, configId id`。重复中奖保留多条，age=-1 为未执行|
|Entity|`entityId id, kind s, source s, quality u, baseXp u, eventId s, groupId s, towerId s, createdFrame n, status enum, grant Item?, configId id, dropRef s`。status 为 RESERVED、LIVE、CROSSED、CREDITED，kind 为 coin/diamond/material/equipment/weapon/sword/elixir/gourd/scroll。source 为 stock/seed/gift/rain/small/tower/refill/air/super/gem/welcome/relic|
|Tower / TowerObservation|前者为 `towerId id, state enum, lockedAt n, liftFrame n, members id[]`；状态 QUEUED、RISING、STANDING、COLLAPSED。后者为 `towerId id, frame n, upperCount u, poseHash s`，仅作复核依据|
|DepositObservation|`entityId id, seq n, frame n, fraction d, x d, z d, previousY d, currentY d, netPhase d, poseHash s`。fraction 在 0–1 内，位置为原型单位，帧内插值，seq 对单机台连续递增|
|Credit|`ledgerId id, entityId id, seq n, frame n, firstReceivedMs n, baseXp u, xpFactor u, xp u, items Item[], growth Growth[], netHit b, scores Score[], profileVersion n, source s, quality u`。非战币 xp=0，scores 为空|
|Growth|`level u, node u, attrId id, delta i, after n`，node 取 25、50、75、100，100 为升到下一级时本级的结算|

### 3.4 战斗路由

|名称|编号|请求正文|响应正文|
|---|---|---|---|
|BattleBegin|121030 / 211030|`stage u, difficulty u, loadoutVersion n, retryOf s`|`battleId id, setup Setup, view BattleView, snapshot SnapshotRef?`|
|BattleInput|121031 / 211031|`battleId id, firstInputSeq n, commands Command[]`，建议每批 1–16 条|`throughInputSeq n, frame n, aim Aim, nextInputSeq n`|
|BattlePause|121032 / 211032|`battleId id, pause b, lastInputSeq n`|`view BattleView, frame n`，显式传目标暂停状态|
|Choose|121033 / 211033|`battleId id, round u, offerId id, slot u, cardKey id`|`applied Card, view BattleView`。slot 为 1–3，映射到客户端数组下标减 1|
|ChestAck|121034 / 211034|`battleId id, chestId id`|`closedId id, view BattleView`。只关闭已经到账的结果|
|BattleResume|121035 / 211035|`battleId id, knownFrame n, lastInputSeq n, knownOffer s, knownChest s`|`view BattleView, snapshot SnapshotRef?, result Result?`|
|BattleGiveUp|121036 / 211036|`battleId id, confirmed b`，暂停页确认后发送|`battleId id, state enum, currentStage u, destination enum`，放弃后回机台|
|BattleResult|121037 / 211037|`battleId id`|`result Result, account Account`。查询已有结果，客户端不能上传胜负|
|ResultAck|121038 / 211038|`battleId id, resultId id, action enum`|`destination enum, currentStage u, chapter u, completed b`。action 为 RETURN、NEXT、RETRY；RETRY 只导航，创建新局另走 BattleBegin|

|主动推送名|拟定 ID|正文|
|---|---|---|
|NotifyTataBattleFrame|221030|`battleId id, fromFrame n, frame n, ackInputSeq n, view BattleView, effects Effect[], removedFoeIds id[], removedShotIds id[]`。高频显示帧可合并，关键状态另记可靠日志|
|NotifyTataOffer|221031|`battleId id, frame n, offer Offer`|
|NotifyTataChest|221032|`battleId id, frame n, chest Chest`|
|NotifyTataResult|221033|`result Result, profileVersion n`|
|NotifyTataBattleState|221034|`battleId id, state enum, frame n, lastInputSeq n, reason s`|

|结构|字段与约束|
|---|---|
|Setup|`stage u, difficulty u, chapter u, instanceId id, loadout Loadout, quality u, wallHp u, power d, rate d, maxSkillLevel u, configId id, ruleGroupId id, seedRef id`。后端从角色快照派生，不接受客户端传入的战斗属性；seedRef 为不透明回放编号|
|Command|`inputSeq n, clientFrame n, kind enum, x d, y d, targetId s, part s, auto b`。kind 为 SET_AUTO、DRAG、TAP、RELEASE。DRAG 传相邻触点差，TAP 传绝对坐标，part 为 body/head/weak。对象与部位仅供核对，服务端按历史受理帧重新校验。SET_AUTO 明确目标值，避免重复切换|
|Aim|`auto b, x d, y d, targetId s, lockedId s, lockedPart s`。targetId 为当前合法跟踪对象，lockedId 为玩家临时集火，空字符串表示无锁|
|BattleView|`battleId id, state enum, frame n, wave u, waveCount u, wallHp u, wallMax u, level u, xp u, needed u, weaponId id, weaponLevel u, guns Gun[], skills Skill[], aim Aim, foes Foe[], shots Shot[], headCount u, headRemain d, killCount u, killRemain d, kills u, offer Offer?, chest Chest?, nextInputSeq n, effectTime d, full b`。线路波次从 1 起，代码索引从 0 起；满级 needed=0，显示满级。full=false 时仅实体列表为按 ID 合并的变化量|
|Gun|`slot u, ammo u, capacity u, coolSec d, reloadProgress d, fire f, canAct b`，slot=0..4 分别为中、左一、右一、左二、右二；reloadProgress=0 空闲，换弹进度小于 1|
|Skill|`skillId id, level u, slot u, coolSec d, durationSec d, awakened b`，技能槽以获得顺序从 1 起，互不重叠|
|Vec3 / Foe|向量为 `x d, y d, z d`，战斗世界坐标。Foe 为 `foeId id, mid id, rank s, pos Vec3, hp u, maxHp u, shield u, maxShield u, weakHp u, weakMax u, weakAt Vec3?, weakRemain d, windup d, stun d, attack d, status s[], healingId s, spawn d, dead b, height s, phase d`。weakRemain 用于同步，不在弱点旁显示数字|
|Shot|`shotId id, ownerId id, slot u, pos Vec3, dir Vec3, speed d, age d, rangeLeft d, lifeLeft d, power d, ratio d, pierce u, hitIds id[], heights s[], aimX d, aimY d, weaponLevel u`。方向归一化，发射时快照；服务端保留完整命中集|
|Effect|`eventId id, kind s, sourceId s, targetId s, slot u, from Vec3?, to Vec3, amount u, head b, weak b, killed b, duration d, style s`。用于命中、施法、飘字等展示，不触发二次结算|
|Card|`key id, kind s, skillId s, fromLevel u, toLevel u, limit u, awakened b, titleKey id, infoKey id, iconId id`。kind 为 weapon、guns、skill；增枪时两个 level 字段代表把数，其他类型代表等级|
|Offer / Chest|Offer 为 `offerId id, round u, slots Card[], pendingRounds u`，候选有序且不重复。Chest 为 `chestId id, sourceFoeId id, ruleId id, cards Card[], applied b, order n`，cards 为实发顺序 1–5 项，可有同一技能的连续升级，展示时 applied 必为 true|
|Result|`resultId id, battleId id, outcome enum, stage u, chapter u, kills u, elapsedMs n, stageGrant Grant?, chapterGrant Grant?, currentStage u, completed b, actions enum[], savedAtMs n`。outcome 为 WIN、LOSE、GIVE_UP；后两者无奖励。重复查询返回相同编号与奖励内容|

## 4. 后端执行与持久化建议

### 4.1 模块边界

|模块|建议负责|交付给下一层|
|---|---|---|
|C++ 网关|连接鉴权、包长和路由校验、protobuf、心跳、限流、按 uid 和租约分发、入库接收时间|只读上下文与已解析的请求，包含可信 receivedMs、线路 sequence 和消息号|
|Lua 角色业务|库存与悬赏、配置查表、任务、换装、组授权、一币一账、事件资格与概率、章节推进、活动资格、奖励和榜单命令|状态变更计划、唯一业务键、账本分录和待提交推送|
|C++ 机台模拟|固定步、刚体、过网与入库、塔形、动作队列与冲击、状态校验、保存和重放|按机台步顺序给 Lua 发送 LaunchDue、TowerChanged、Crossed、Drained。Lua 同步返回该步新增的动作和效果|
|C++ 战斗实例|瞄准与目标合法性、刷怪、攻击、碰撞、AI、技能、升级与宝箱队列、暂停恢复、胜负|按战斗 ID 串行处理输入。输出幂等的待选、到账结果、战斗快照与终局事实|
|Lua 构筑规则|可选池、禁用、品质与觉醒、指定轮次、权重及宝箱规则，可实现为 C++ 调用的纯函数|只接收锁定的配置和构筑，不读系统时间、不自行落库。随机流、轮次、待选项均归战斗实例持有|
|C++ 存储适配|数据库事务、版本 CAS、唯一约束、快照、日志与 outbox 投递|只向客户端发送已提交的关键结果。榜单消费者按流水去重|

建议核心宿主接口为 `loadActor(uid)`、`runCommand(ctx,command)`、`stepMachine(frame)`、`stepBattle(frame)`、`saveCheckpoint(scope,version)`、`commit(plan,expectedVersion,lease)`。角色状态按命令串行推进。跨线程只传快照或不可变事件，不允许 Lua 与 C++ 各自推进同一份计时。客户端预测与权威不一致时以权威记录纠正。

### 4.2 表与唯一性

表名拟定。下表唯一键默认包含区服和角色。外部网关重新连接只改变 lease，不改变机台 epoch、实体或战斗身份。

|存储|唯一键|至少保存|
|---|---|---|
|actor_profile、loadout|uid|版本、当前关、章末标志、权益和装备、币仓及溢出仓、经验及属性、最近已确认游标、活动局 ID、租约代次|
|command_log|uid + request_id|业务名、规范化摘要、处理中/成功/失败、首次接收时刻、原响应与版本。摘要排除网络 sequence、连接、租约、ack 等重试字段|
|machine|machine_id + epoch|状态、版本、逻辑步、档位、方向、待发组、保底十计数、活动动作、双倍截止、塔锁、最后流水、快照地址|
|shot_group、shot|machine_id + epoch + group_seq；group_id + index|扣币账、锁定参数、全部币号、每枚实际帧、中奖结果与计数变更。另对 entity_id 唯一|
|win_event、entity|event_id；epoch + entity_id|触发币、事件键、阶、库版本、效果数据、掉落实物、实体生命周期、刚体引用。另设触发币 + 事件键唯一，新手补给按账号 + gift_id 唯一|
|deposit_inbox、deposit_ledger|epoch + entity_id；epoch + deposit_seq|首个通过归属检查的入库请求及服务器时间、观测与核验状态、完整 Credit。冲突顺序号不得覆盖旧实体|
|account_ledger、growth|reason + source_id + line_index；level + node + attr_id|库存增减、物品、角色经验与属性变化前后值。悬赏另设 task_id + tier 唯一|
|score_ledger、ranking_outbox|period_id + entity_id；outbox_id|首收时刻、物理过网证据、分值与累计、投递及消费状态。全局积分榜另以 period_id + uid 为主键|
|battle_instance、battle_input|battle_id；battle_id + input_seq|开局配置、状态、版本、权威步、最近命令、随机流、快照和动作日志|
|battle_offer、battle_box|battle_id + round；battle_id + chest_id|候选和顺序、选择编号、应用前后构筑、宝箱来源和实发列表、关闭状态。另对来源死亡事件 + 箱规则去重|
|battle_result、first_clear、chapter_bonus|battle_id；stage；chapter_id|结果、首通和章末奖励流水、关卡变更前后版本。按策划仅首通发奖|
|snapshot、stream、outbox|scope_id + version；cursor；outbox_id|格式版本、分片摘要、覆盖到的游标、增量及投递状态。未确认账目不得依赖短期缓存|

所有经济事务要么先提交再回包，要么整体回滚。不同业务请求号命中同一自然键时也要读取原流水。不可使用“先查再写”的无锁组合替代唯一键。断线导致成功包丢失时重发原结果，不再扣发。

```text
执行写命令(ctx, cmd)
    从鉴权连接取得角色，校验该连接的 lease
    digest = 规范化业务字段后计算摘要(cmd)
    开事务并锁定角色、业务对象、相关账本行
    若存在 command_log[uid, requestId]
        摘要不同 -> REQUEST_CONFLICT
        否则返回已记录结果或处理中状态
    若自然键已完成 -> 返回该业务的已提交结果
    检查所有权、活动页、配置、预期版本与序号
    生成变更计划，按固定顺序写入状态、分录、日志、outbox
    以旧版本与 lease 做条件更新，影响行数必须为 1
    记录原响应，提交事务
    向网关回包，异步投递已提交的 outbox
```

### 4.3 主时序和断线

```text
鉴权成功 → Sync → 应用快照 → Replay → 恢复相应页面 → Ack
机台 → CoinGroup → Launch 推送 × N → 物理步 → Deposit → Credit
机台 → Drain → 发完并收尾 → Drained → Leave → Map → Loadout → BattleBegin
战斗 → BattleInput → BattleFrame → Offer → Choose → Chest → ChestAck
战斗 → Result → ResultAck → Map 或 MachineEnter
断线 → ClientReconnect → Sync → Receipt/Replay → 恢复原组或原局
```

- 断线、后台或租约转移，先停止接受新写入。服务器保存最后可恢复的步与日志边界。恢复后旧连接无权提交；同一角色的新连接可以按原请求号查询和补发旧命令。未读到原下行时必须先补齐有序游标。
- 快照只接受服务器生成的版本。若允许上送客户端物理快照，仅用作位置候选，须对比服务器实体集合、动作、合法范围和运动连续性。授权、保底、掉落、分数和战果不能被快照回写。快照落库失败时保留旧快照及其后的日志。
- 预先分配稳定实体号和投射物号。原型 `c1`、`c2` 是本地序号，联机至少组合机台、epoch 和 serial。GM 重建机台须走独立授权操作，先封存旧 epoch 与未决流水；旧盘的重报只能查询原回执。重建铺币不重置账号级首局补给。
- 拟在每次扣币、出膛中奖、实体入库、首次补给、成长、开局、选卡、开箱、切页及终局写耐久日志。连续模拟按成本设置快照间隔，示例每 120 帧一次。恢复从快照后重放到最近提交步，未确认的奖励按原流水回传。不得在重放时调用实时随机或重复新增收益。

## 5. 推币机裁定

### 5.1 状态与授权

机台状态为 FROZEN → RUNNING → DRAINING → DRAINED → FROZEN，异常恢复临时进入 RECOVERING，完成校验之前不接受投币。destination 建议包含 MACHINE、MAP、LOADOUT、RANK、BATTLE、RESULT。离开台面的主动导航统一使用 B。其他只读浮层若不切页，可继续运行机台。

机台固定 60 Hz。以便于比较的整数帧实现 `max(0.5,(N-1)×23/60+0.15)` 秒的组间下限，即 `nextGroupFrame=start+max(30,(N-1)×23+9)`。授权当步发第一枚。原型通过 `nextGroup`、`pending` 和 `turn` 三个门闩共同实现同一限制。

|倍率 N|最低库存|相对出膛帧|下一组最早相对帧|
|---|---|---|---|
|1|1|0|30|
|2|50|0、23|32|
|3|100|0、23、46|55|
|5|150|0、23、46、69、92|101|

- 首次模拟库存 160，上限 180。库存不足当前倍率时，下组取不超过所选倍率的最高合法档位，0 则停止。服务端回传实际 size，客户端只显示实际扣组。扣 N 枚后按 `Journey.addStock(0)` 将 reserve 补至上限；已受理组不缩减。
- 每组锁定 lane、direction、quality、币号数组与配置。lane=0..9，币心 `x=-108+24×lane`、z=18。起始档 4，方向 +1。末枚后 9 帧转档，到 9 或 0 折返。长按与连点使用同一节拍，松手只停下一组。
- 默认关闭单轮限额。联调可配置 20 枚。判定时预留本组足额额度，实际出膛逐枚记数，剩余不够整组时等待收尾再开下一轮。额度不得截断已扣组，留台实体可跨轮入库。

```text
授权(groupSeq, requested)
    检查请求号、机台归属、RUNNING、无待发组、无转向、间隔及轮额度
    N = 当前库存允许且不超过 requested 的最高合法倍率
    同一事务扣 N，分配 N 个 RESERVED 实体，绑定方向、品质及版本，写 debitId
    在首个有效步按组内索引 0 出膛，后续每隔 23 帧发一枚

固定步(frame)
    更新时间和转档，转档结束更新 lane 与 direction
    到期的组内币优先出膛，否则检查新组请求
    每次真实出膛仅处理一次(groupId,index)
        RESERVED → LIVE，累计库存出膛数 +1
        达到 5 且首次标志未置位 → 置位并排入 10 枚 gift
        按十事件表固定顺序逐项处理，双倍立即刷新，塔中奖立即锁资格
    处理到期动作及物理，更新塔形，采集首次下穿的实体
    对入库观察记录排号，按序核验，提交回执
```

### 5.2 十项事件与资格

概率配置存 0–1 小数，要求 `0 ≤ P < 1`，C、H 为整数且 `0 ≤ C < H`。每个事件有独立进度，首次为 0。仅 stock 实际出膛时对十项各执行一次下列逻辑。同一币可以命中多项，命中币不计入下一轮。

```text
progress = min(H, progress + 1)
若为 tower 且存在排队、上升或保持塔形的塔 → 保存进度，跳过抽取
若 progress <= C → 保存进度，跳过抽取
若 progress >= H 或 本次抽样值 < P
    只将本项 progress 清零
    按 triggerEntityId + eventKey 创建唯一事件
    固化阶、效果版本、品质、掉落明细、执行顺序与必要的随机落点
```

抽样使用服务器私有随机流，保存流位置和已确定的结果。原型线性同余随机值仅用于离线复现。已排队的效果在后续升阶时保持原参数。库存币品按授权锁定，现有 `CoinTable.launch` 将本次库存币的 quality 传给事件。若将来悬赏阶与币品分表，出膛时锁事件快照，对已扣组沿用约定币品，禁止在动作开始时重新查当前品质。

|键与事件|冷却 C|概率 P|保底 H|首阶和升级参数，q 为 1–5 阶|
|---|---:|---:|---:|---|
|air 空投|30|0.04|55|普通装备、材料箱、武器权重 65/30/5，锁 1 件，约 0.7 秒落台|
|rain 大雨|40|0.012|115|20+2×(q−1) 枚，间隔 0.08 秒，模拟值|
|gem 钻石雨|35|0.008|130|20+2×(q−1) 件，间隔 0.10 秒，模拟每件 1 钻|
|super 超级空投|60|0.0035|260|1 件稀有奖励，首阶权重 90/10，次阶 85/15。原型映射稀有装备或武器，正式服按库 ID|
|wall 护墙夹击|20|0.02|85|0.45 秒合拢，各内移 50，维持 3+0.3×(q−1) 秒，再用 0.45 秒复位|
|magnet 磁铁|20|0.018|90|宽 4D+0.25D×(q−1)，前沿后 2D，1.2+0.1×(q−1) 秒，速度上限 1.25D/秒，位移上限 1.5D|
|sweep 扫币|30|0.014|110|推至 220 后回位，后排追加 15+2×(q−1) 枚，每 0.06 秒一枚|
|tower 币塔|45|0.007|170|24+3×(q−1) 枚，每层 3 枚，上升 4 秒|
|small 小雨|20|0.03|65|模拟各阶 8/10/12/14/16 枚，不等跑灯|
|double 双倍经验|30|0.018|95|模拟持续 720 帧，命中即设置 doubleEnd=frame+720，刷新时长不叠乘|

前八项对应水果机八格，后三种机械效果的执行以机台状态为准。小雨和双倍直接表现。光效可合并但事件不可合并或丢失；本地普通、重点、大奖延迟为 24、48、72 帧，30 帧内连中可合灯，切页时跳过跑灯。夹击与扫币相互排斥，同次先夹后扫，重入排队。磁铁并行暂取最大范围、共用速度上限。空投和雨独立执行。超级空投在约 0.8 秒后首震，再隔 0.2 秒两震，半径 5.4 场景单位，保护仅绑定该件奖励 0.95 秒，暂停恢复保留剩余保护和待发震次。

`gift` 取第 5 枚的品质，从上方落下 10 枚，绝不占用喷口、扣库存、推进事件或递归触发补给。seed、gift、rain、small、tower、refill 只在入库给经验并可参加活动。非战币物件只发其绑定物品。

### 5.3 模拟、快照和收尾

**单机验证版的新增约定**。以下参数是本机玩法调校值，正式服可通过配置和规则版本发布。旧机台保留原有实体，读旧快照时不得重铺或按历史投币次数追发。

- 请求中的 requestedLane 有值时是本次期望档位，范围 0 至 9，0 是有效值。未填写则自动往返。服务端在受理时锁定组的实际 lane，方向调整仅作用于尚未授权的组。为了兼容已有编号，新增字段放在请求尾部，使用 proto3 optional 或显式存在标记。
- 开台物资来源 welcome。累计实际库存出膛序号是 12 的正整数倍时，额外按 sword、elixir、gourd、scroll 顺序循环补一件，其来源为 relic。唯一键为角色、机台、累计触发序号。入库分别得到武器 1、材料 3、装备 1、钻石 3。宝物不再扣币或判事件，不加双倍经验或冲刺积分。客户端名依次为青霄剑、金丹、玉葫芦、雷法卷。
- 模拟步 60 Hz，存在飞行标记时每步 3 个刚体子步，其余 2 个。按子步插值推板与护栏，并在首次下穿网平面的子步判定。重力沿 Y 为 −100 场景单位/秒²。出生时角速度为 (−1.35, 0.31, 0.14) 弧度/秒。用 Cannon 1.2.8 时将摩擦冲量上限乘以子步秒数。创建或重载时设置最终姿态后刷新碰撞包围盒，再决定是否休眠。
- 单机后排助推是游戏化驱动。库存币首次落台后 0.065 秒触发一次，范围与力度见 MachinePhysics.transmit。快照新增 pulses 列表（库存实体号、档位横坐标、待生效时间，−1 表示尚未触台）和 forwardingUntil（机台秒数）。旧档缺省为空和 0，重报不得重复施力。前排仍由碰撞推动入库，推力本身不直接产生奖励。

- 原型尺寸与场景单位换算为 30:1。台宽 300，Z 轴正向朝入库口，前沿 Z=380。直径 D=45，厚 7.2，质量 1，直壁八边柱，初始绕竖轴 22.5°，新档 6×6，含 30 枚战币及 6 枚不同颜色的法宝，横向间隔 45，行距 42.15。初始铺币只执行一次。喷口高度 7.05、币心出生 6.22、向下速度 2 均为场景单位制。
- 常规推板每轮 165 帧，前推 72 至 130，停 9，回收 54，停 30。扫币总长 222 帧，前推 72，再伸 36 至 220，停 12，回收 72，停 30。固定台和推板材质摩擦/反弹 0.18/0.045，币 0.32/0.12，Cannon 组合按乘积。记录翻倒辅助、嵌币修正与接触系数版本。
- 塔存在含 QUEUED、RISING、STANDING。当前 `MachinePhysics` 对同塔高于 0.85 场景单位、币面法向 Y 绝对值大于 0.9 的枚数作塔形判定，升起后少于 3 枚视为塔形消失。散币仍保留 towerId。塔倒本身不会触发下一塔。
- 台面快照包含 `TableSave` 的 frame、remainder、lane/direction、turn、groupId、nextGroup、nextShot、pending、serial、live、pity、triggers、events、doubleEnd、lightStart/End/Slots、pushTick、sweep、firstGift、随机流位置、receipts。线上还要存 epoch、租约、轮额度、收尾去向、最后确认序号、首收记录、待确认入库和奖励流水。
- 刚体快照可用 `MachineSnapshot` 作为起点，包含 `bodies Pose[], motion Motion, towerId id, towerTime d, standing b, time d`。Pose 为 `token Entity, position Vec3, orientation Quaternion, velocity Vec3, angular Vec3, diameter d, sleeping b, flight b, towerId s, protect d`。Quaternion 为 xyzw 四个 d，归一化。Motion 为 `front d, wall d, magnetWidth d, netEnabled b, netX d, lane d`。刚体位置、直径、速度依照现有 snapshot 用场景单位，机台动作接口和过网 X 用原型单位。读档同步上一帧位姿，避免产生假速度。
- B 方案验收条件为已停接新组、pending 空、转档完毕、无飞行币、无未完成事件和扫币、入库序号全部收到回执。无需清空台面、推倒已成形的塔或等待双倍耗完。满足后在 DRAINED 固定帧，成功保存再 Leave，失败重试同一 drainId。异常中断按原编号补发未出膛币，处理已中奖未完成动作和未确认账单，冻结期间不扣双倍时长。

### 5.4 一币一账、成长与漏斗网

首次过网平面由上向下取样。原型 `netHeight=-0.52` 场景单位，前沿通道检查 `z≥380/30−0.1`。网心每 420 步往返一次，`netX(f)=105−abs(f%420−210)`，端点为 ±105。用相邻帧插值得到交点和当时网心。判 `abs(crossX−netX) ≤ 45`，压线命中。网口宽 90，单程 3.5 秒。同一机台只有一张物理网。

```text
入库观察到达
    先核验归属、实体存在与可入库状态，按 (uid,epoch,entityId) 插入首收记录
    保留首次服务端时间和观测值，乱序先等待连续 seq，缺号请求补传
    已有正式流水 → 返回原 Credit，不改首次时间
    服务器复核首次下穿位置、机台帧、过网轨迹、实体绑定与未结算状态
    在角色事务中
        如果为战币
            factor = 该枚入库帧位于已确认双倍窗口 ? 2 : 1
            xp = 实体冻结的 baseXp × factor
            逐个结算经过的节点、升级奖励与溢出，landed 加 1
            若命中物理网，对所有 startMs ≤ firstReceivedMs < endMs 的有效期次
                按 (uid,periodId,entityId) 唯一入分，更新总分与榜单 outbox
        否则按实体绑定的物品、数量、稀有标记入背包
        实体置 CREDITED，保存完整 Credit、角色版本和连续序号
    提交，回原币流水
```

- 服务端以首个可核验的入库记录为准，首次接收时间在排队或跨片前耐久保存。不得接受提前占用未来币号的虚假请求。延迟核算要查该帧的双倍区间历史，不能拿稍后刷新的 doubleEnd 倒推。有效期精确到服务端接收时刻，截止前到达而截止后回执仍计分；截止时或之后首次收到，该期为 0，经验照发。
- 所有品质和来源战币，包括活动前已铺台的币，均可按期得分。品质、倍率、双倍、武器抽取次数都不能放大积分。无活动时隐藏物理网和入口。重叠期使用同一过网事实，各期独立记账和排榜。当前本地按东八区自然周演示军械 +1，周末同时研究 +2，正式服改读活动日历。榜单消费者按 outboxId 去重，建议用带版本的绝对累计值更新，避免重复增量和乱序回退。
- 单机人物经验档位为铜、银、金、紫、赤，对应每枚 10、15、20、30、50。每级需要 `200+60×(level−1)`，每个 25%、50%、75% 节点给全体攻击 +2，升级另 +4。按 `xp×4≥need×节点序号` 判断，先发本级各节点再扣 need、升级、清本级掩码，循环到不足。策划提到的攻击 +10、+20 是示意，正式走成长表。
- 模拟悬赏门槛为累计实际出膛 15/45/95/175/300，逐档领取，每次库存 +30、钻石 +5；tier=min(5,1+已领档数)，Ban 数=min(6,2+已领档数)。原型库存耗尽可每 60 秒补 30，线上应绑定正式来源和可领条件，关闭无来源的自由补币。

## 6. 主线战斗裁定

### 6.1 入场和配置

机台中部导航进入当前章节，已通和锁定的关卡只读。世界地图由客户端按关卡表展示章节和预览，不接受跳关。BattleBegin 只允许当前未通关关卡，免费入场或重试。服务器校验进度、出战拥有关系、Ban 与装备版本，无活动局后生成 battleId，冻结规则和成长。若原请求已创建战斗，返回原局；若另一请求遇到活动局，返回 ACTIVE_BATTLE 并引导恢复。

当前单机原型为 10 章 30 关，每章 3 关，末关为章节首领。线路 stage 为 1–30，displayId 为 1-1 至 10-3。建议按当前关卡表长度判定全通。此版本 currentStage=31 且 completed=true 时地图定位末章，不再允许挑战。旧版已通六关可从第 7 关继续，无需重发前两章奖励。

|关序|名称|各波基础目标数|首领|关卡系数 / 每波增量|
|---|---|---|---|---|
|1|溪桥|10、14、18|无|1 / 0.10|
|2|竹林|12、16、22|无|1.18 / 0.11|
|3|云阙关|14、18、23|有|1.27 / 0.12|
|4|赤枫渡|13、16、20、24|无|1.47 / 0.10|
|5|焚天栈道|15、20、24、28|无|1.65 / 0.11|
|6|镇妖台|15、21、25、30|有|1.76 / 0.12|

正式表沿用 `(难度 id, level) → fuben_id → (refresh_lib, idx) → refresh_id[] → 刷怪行`。副本带 scene、refresh_area、round_num 和 skill_drop_id。每行自带 mid、delay、interval、x/y、cnt、times、base_hp、base_atk、base_def、base_speed；同一 mid 的不同难度使用各自刷怪行。四项属性只乘本波 attr_rate 一次，血攻防四舍五入，血至少 1，移速留小数。技能攻速及单怪 kill_exp 不乘波次系数。原型的 `Rules.row` 先生成关卡基础值，`Battle.place` 再乘 `1 + 从零开始的波索引 × waveStep`，接正式表后不可将已换算值再乘一遍关卡系数。

模拟战前数值取 `Journey.setup`。默认出战陆离、苍龙印、灵狐、金刚套，人物 Lv.1、仓库空时墙上限 150，power=1.15，rate=1.10。白芷、玄龟、金刚套分别加墙 42、35、30，每次人物升级 +2，普通装备 +4、材料 +1。陆离、朱雀、烈阳套分别加 power 0.15、0.12、0.15，并加 `(累计攻击+4×稀有数+3×武器数)/100`。凌霜、灵狐、逐风套分别加 rate 0.15、0.10、0.12。三类倍率底数均按代码读取，墙基础为 120。正式环境由属性系统提供锁定快照。

### 6.2 战斗状态机和同帧顺序

|状态|可接受指令|迁移|
|---|---|---|
|READY|BattleBegin|初始化满墙、战斗 Lv.1、经验 0、武器 Lv.1、仅中央枪满弹、六空槽、自动瞄准，启动第 1 波|
|FIGHT|BattleInput、BattlePause(true)|按时间推进；需要选择时进入 CHOICE，发完箱卡进 CHEST，暂停进 PAUSE，满足条件进 WIN 或 LOSE|
|PAUSE|BattlePause(false)、BattleGiveUp|恢复 FIGHT 或结清放弃标记后返回机台|
|CHOICE|Choose|只接受当前 offerId 和 round，应用后继续处理待升级，再处理宝箱|
|CHEST|ChestAck|只关闭当前已发放的箱子，接下一个待办或回 FIGHT|
|WIN / LOSE / GIVE_UP|BattleResult、ResultAck|终态不可恢复射击。重试、新关都重新创建战斗|

权威服务建议固定 60 Hz。当前 `Battle.update` 每次最多接收 0.075 秒，拆为不超过 1/60 秒的小步，弹窗出现立即终止剩余推进。客户端渲染帧率不决定权威步数。C++ 固定步实现与原型比较时给两端相同输入序列和步长。

```text
每个 FIGHT 逻辑步
    按 inputSeq 应用已接受的输入，超出可回放窗口则拒绝并给校正
    推进总时钟和波时钟，衰减爆头、连杀、护体、剑雨等独立计时
    spawn() → track() → updateGuns(dt) → updateBullets(dt)
    updateSkills(dt) → updateFoes(dt) → track()
    若墙生命 ≤ 0 → 清空待选、未执行箱子及飞弹，记 LOSE，立即返回
    若 showRewards() 打开选择或箱子 → 立即返回
    若必清剩余为 0 且批次已出完
        原型累计清场时间满 0.42 秒
        若末波且指定首领已死 → 提交 WIN，否则开始下一波
```

命中在敌方蓄能到期检查之前，死亡和掉经验可能已进入本步队列，但墙归零仍优先。暂停、选择、宝箱停止刷怪、位移、飞弹、换弹、射速、持续伤害、技能、弱点和两个连击时钟。面板交互不耗战斗时间。恢复时保留剩余时间。场内结果清理未飞完的弹和追踪剑。

### 6.3 输入、独立弹匣和命中

- 固定站位，不提供角色移动指令。第一指按下只显示轮盘，当前拖动阈值为 7 个设计像素，盘半径 58、拇指行程 39。DRAG 传相邻触点差并转手动。夹取准星中心至 `x∈[10.8,529.2]、y∈[201.6,758.4]`，每步丢弃越界余量。松手收盘，手动保留最后方向。触摸按钮不创建轮盘。
- 手动自由为白准星，自动合法目标为青框。自动先取正在攻击、蓄力或弱点开放的目标，再比距墙距离，同距先生成优先。过滤死亡、生成未完成、不可打击、射程、高度和瞄准点越界对象。自动不会主动选油桶。
- TAP 优先红框弱点，再按有效命中区域选普通头部或主体，也可点召唤物和油桶。临时橙框覆盖自动锁，基础模式保持。点空不清锁。失锁后手动沿最后方向续射，自动重新选敌。切模式或拖动清除临时锁。无敌人也照射。
- 相机世界坐标 (0,2.25,12)，俯仰 −0.079 弧度，垂直视场 74°。输入重投影、目标合法性与 `Battle.project` 对齐。所有枪共用唯一准星，slot 顺序为中央、左一、右一、左二、右二。

|模拟主武器|品质|容量 / 换弹秒|间隔秒 / 攻击|Lv.1–6 单次弹数 K|穿透 / 速度 / 射程|
|---|---:|---|---|---|---|
|苍龙印|4|24 / 0.95|0.165 / 44|1、1、2、2、3、3|0 / 72 / 32|
|赤焰铳|5|30 / 1.12|0.29 / 32|2、2、3、4、4、5|0 / 64 / 31|
|破军弩|6|12 / 1.24|0.42 / 114|1、1、1、2、2、2|2 / 107 / 38|

逐枪先恢复计时，再取本枪当前 K。余弹≥K 时完整扣 K、生成 K 个不同 shotId 并设置冷却，打空后马上换弹。余量不足 K 也直接换弹，原余量保留到补满，不发残组。换弹完按最新 K 重算。新增枪不改旧枪状态；升级影响现有和后续枪。一次穿透不追加扣币或弹药。弹丸保存生成时攻击、倍率、方向、来源及可命中高度，射手退场后仍独立存活到射程、寿命或穿透耗尽，以 shotId + foeId 去重。

模拟伤害先取 `D=max(1,发射快照伤害−目标当次防御)`，普通头部乘 1.5 后四舍五入，身体乘 1，先盾后血。破盾时短暂失衡。爆头按有效头部命中计次，未击杀也刷新 2 秒；玩家击杀怪物刷新 4 秒连杀。各自超时单独归零。油桶爆炸造成的击杀按被杀实例计，油桶本身不给经验。

客户端动作对齐时，攻墙距离和目标合法性沿用原判定。靠近城墙的主动移动按墙面深度截止，收招时停止主动迈步。失衡、死亡会清除攻墙前摇和收招姿态。战斗快照可选记录失衡起始战斗秒数 staggerAt，用于恢复动作进度，缺省按剩余 stun 恢复。表现不产生额外伤害事件。

首领主要机制约 12 秒一轮，余 3 秒只显示一个可破坏红框，无数字倒计时。每次开放时部位生命为 `ceil(主体本局最大生命×0.12)`。命中沿用主体防御，只扣部位，不同时扣主体或另乘头部倍率。部位归零撤锁、撤框、取消蓄能攻击并失衡，原型 2.1 秒。到期尚存则执行攻击。首领在场时顶栏改显示首领名、血与细盾条，后台继续结算经验。召唤受数量上限约束，治疗源死亡立即断线。

### 6.4 升级、发卡与宝箱

1. 按死亡实例唯一入账。当前山魈、幽火、破城先锋、披甲鬼将、引魂使、赤角鬼王、小妖、油桶的经验依次为 20、18、28、85、75、180、6、0。每级需求依次为 100、135、160、185、205、220、235、250、270、300、330、360、400、450、500、550、600、650、700。循环扣门槛并增加 pendingLevels，满级需求 0 时终止。局内经验与机台人物经验分开。
2. 先消耗 pendingLevels。每次机会 round 加一，生成合法候选，再填指定卡位，余位按权重无放回补足。1 或 2 种只显示实际项，0 种静默消耗轮次。多轮在前轮应用后生成。模拟第 1 轮第 1 格优先适配新技能，失败换其他合法新技能；第 2 轮第 2 格增枪，失败换武器升级；第 4 轮第 1 格升级已学技能，失败取合法池。
3. 武器等级卡和增枪卡独立审核，均不占技能格。品质白绿蓝紫橙红对应技能等级上限 2/3/4/5/5/6。战斗技能升 6 级视作觉醒，至多两个，武器等级单独计。可选键为 `swords, rain, chain, blast, frost, fire, storm, meteor, poison, guard, heal, thorns, wind, lance, orb, talisman, vortex`。按已得技能顺序填 6 槽，新获只给 1 级。满格只允许已有技能升级、武器升级或增枪。Ban 只过滤战斗技能。
4. 客户端提交 offerId + round + slot + cardKey，服务端查原选项并复验当前等级、上限、Ban 和槽位，原子标记本轮已选并应用。完全相同的重报返回原响应；同轮改选拒绝，不能泄漏到下一轮。停表期间不得凭重连重新抽候选。
5. 击杀精英或首领时按 rank、可选 mid、可选波次取交集，仅最高优先级掷一次万分比，随后按 1–5 张权重确定排队数量。模拟首领优先级 30，必掉，权重 [0,0,5,3,2]；披甲鬼将优先级 20，必掉，[6,3,1,0,0]；其他精英优先级 10，4800/10000，[8,2,0,0,0]。
6. 待升级全部完成后按击杀先后处理 pendingBoxes。每发一张先应用再重建仅战斗技能的合法池，可连续升同一技能。空池停止，实发 0 张跳过。发卡、保存结果与置 CHEST 同一提交。ChestAck 只关闭结果，不增加 round，不再次调用抽卡。断线恢复同一结果。

### 6.5 存档和结算事务

战斗日志保存 battleId、战前快照、规则版本、权威帧、最近 inputSeq、随机状态、当前波与每行余批和下次刷怪时刻、敌人唯一号及 AI、弱点/召唤/治疗/持续伤害、准星与锁定部位、墙、各枪弹量与计时、空中弹丸和飞剑、技能顺序与冷却、双连击、经验、轮次、待发机会、待选原卡、宝箱队列和已到账未关闭结果。当前 `Battle.snapshot` 为 version=2 的本地 JSON，`restore` 将 FIGHT 恢复成 PAUSE，CHOICE 和 CHEST 回到原面板。联机服务端应有独立的服务器快照版本，支持恢复活动局与查询终局，不信任客户端整局 JSON。

```text
终局(battleId, outcome)
    锁角色、活动局和该关首通记录
    已有 battle_result → 返回原结果
    校验活动局匹配，核对关卡及权威终局条件
    若 WIN
        确认已无待升级、待结算宝箱和未关闭选择
        唯一插入首通，发放关卡奖励
        若章末且章奖励未领 → 唯一插入章末记录并发放
        currentStage += 1，末关完成时置 completed
    若 LOSE 或 GIVE_UP → 不推进、不发首通、清空本局成长
    保存结果、奖励分录、清除活动局指针、写可靠日志并提交
    向客户端推送同一 resultId
```

当前联调首通发 20 战币，章末另 +40 战币、+10 钻石。第 3 关胜利后 currentStage=4，下一关跳到第 2 章地图，需再次点击挑战。第 30 关完成仅返回机台。失败只允许免费重试同关或返回，重试重新读取局外配置、满墙和一把枪，另分配 battleId。暂停放弃直接返回，不显示首通结果。

## 7. 错误码建议

以下为**待登记**的业务码，实际接入前按公共错误表查重及补齐 ServerNoticeData 多语言文案。普通业务成功 200，重连另按 result=0。网络故障、版本冲突和拒绝是三类不同结果。

|拟定码|含义|客户端动作|
|---|---|---|
|74101 / 74102|会话失效 / 租约已被新连接替换|停止写入，重连或重新鉴权|
|74103 / 74104|协议版本不支持 / 配置版本不可恢复|提示更新或拉取对应配置，禁止重新抽旧局|
|74105 / 74106|requestId 内容冲突 / 版本或游标断档|前者记录错误，后者 Sync 或 Replay|
|74107 / 74108|命令处理中 / 限流或服务忙|按原号查询，退避后重试|
|74201 / 74202|库存为零 / 非法倍率|刷新库存及可用倍率，不预扣|
|74203 / 74204|组间隔未到或仍转档 / 收尾中|等 nextAllowedFrame 或 Drained|
|74205 / 74206|机台 epoch 过期 / 发射、入库序号不连续|回原盘查旧回执，或按 nextExpectedSeq 补齐|
|74207 / 74208|实体不属于当前机台 / 过网或入库核验不符|不发奖，返回权威纠正并记审计|
|74209 / 74210|尚未收尾 / 悬赏或补给条件不足|留在当前页，展示剩余动作或可领时间|
|74301 / 74302|关卡已通过 / 后续关未开放或全通|拉取当前地图，不创建局|
|74303 / 74304|配装或 Ban 非法 / 已存在活动局|重选配装或恢复原局|
|74305 / 74306|战斗状态不允许 / 输入序号缺失|按 BattleView 纠正，补发原输入|
|74307 / 74308|选卡轮次、卡位或卡键失效 / 宝箱结果过期|恢复当前待办，不能自动改选|
|74309 / 74310|结果尚未就绪 / 非法重试或跳关|查询原局结果或回当前关|

已结算实体重报、同一选择重试、同一胜利重复确认应返回原成功回执，不按非法操作处理。发生权威状态矛盾时停止该局经济写入，保留原始日志与快照再恢复。

## 8. 可直接对拍的样例

### 8.1 倍率、出膛与重连

设初始库存 150、reserve 0、lane=4、累计出膛 2，当前步 600。以下只列业务字段，线上须加公共头和权限检查。

```json
{"machineId":"m01","groupSeq":"17","requested":5,"observedFrame":"600"}
```

```json
{"group":{"groupId":"g17","groupSeq":"17","debitId":"d17","acceptedFrame":"600","size":5,"lane":4,"direction":1,"quality":1,"configId":"qa1","entityIds":["c31","c32","c33","c34","c35"],"launched":1,"nextGroupFrame":"701"},"coins":145,"reserve":"0","nextAllowedFrame":"701","permitted":[1,2,3]}
```

预期在 600、623、646、669、692 步依次出膛。第 646 步累计第 5 枚，产生 10 枚补给。第 623 步后切页，必须完成余下 3 枚再收尾；此时强退则保留相同币号和各自事件进度。重试组请求库存仍是 145，下一组最早 701 步按最高 ×3 开组。若塔在 623 步仍存、645 步已倒，进度已封顶时第 646 步应触发新塔。

### 8.2 入库、双倍、跨期

模拟铜币品质升至三品，基础经验 20。双倍窗口 [500,1220)，两个期次 A、B 分别每枚 +1、+2。第 630 步网心 +105，一枚从上方落下，交点 X=60 刚好压线，入库时两期均有效。首次收到时刻落在两期内。

```json
{"entityId":"c91","seq":"46","frame":"630","firstReceivedMs":"1800000000000","baseXp":20,"xpFactor":2,"xp":40,"netHit":true,"items":[],"growth":[],"scores":[{"periodId":"A","scoreId":"armory","added":1,"total":"9","ledgerId":"a91"},{"periodId":"B","scoreId":"research","added":2,"total":"6","ledgerId":"b91"}],"ledgerId":"credit91","profileVersion":"57","source":"gift","quality":3}
```

再次发送同币，回执包括 firstReceivedMs、两个原积分与余额版本完全一致。若首收恰逢 A 结束则 A 不得分，B 仍按有效期核验。若在 1220 步入库且未刷新双倍，人物经验为 20。钻石入库不享双倍，不得活动积分。

### 8.3 选卡、宝箱与首通

```json
{"battleId":"b03","round":2,"offerId":"offer-b03-2","slot":2,"cardKey":"guns"}
```

预期中央枪余量及冷却不变，新生成 slot=1 的满弹左一，继承武器等级。相同请求同时到达两份只增加一次；旧轮请求换成新 requestId 也不得继续加枪。若从 Lv.1 已有 90 经验一次获得 150，按 100 和 135 扣除，结果为 Lv.3 余 5，排两轮升级。若同次击杀还触发箱子，依次为两轮选择、按最新池发箱、关闭箱子、满足清场条件后提交首通。第 3 关合计战币 +60、钻石 +10，章末奖励和关卡奖励两条流水，断线后不得再发。

## 9. 联调与验收清单

|批次|场景|通过标准|
|---|---|---|
|线路|空正文、合包、旧掩码、错误长度、未知 ID、非零尾标志、64 位序号、推送与响应乱序|已知包双端解码一致，畸形包拒绝，推送不解除请求等待，错误对应源请求|
|登录恢复|双端登录、旧 lease 发包、快照缺片、游标缺口、重连后原请求重发|单写，按版本重放，库存和实体无重复|
|倍率|49/50、99/100、149/150、0、长按连点混合、开组后升阶|档位分别正确，组内朝向与币品固定，低库存下组降档|
|十事件|空投前 30 枚、第 31 枚、第 55 枚，大小雨同中，币塔排队/成形/倒塌，双倍刷新|第 31 枚才首抽、55 保底；塔锁期间累积不抽；小雨不点灯，双倍最多 ×2|
|动作与恢复|夹击+扫币+磁铁、超级空投第三震前强退、已扣未出膛、B 收尾时重复 Leave|互斥顺序正确，冲击与保护续时，原号补齐，台币保留，快照一次生效|
|入库与活动|同帧多物、先发后到、重复、压线、重叠活动、跨截止点、榜单消费者重试|逐物唯一，普通奖励与积分同流水，按首收时间记各榜，榜单最终等于明细求和|
|成长|单次过节点和多级、领奖重放、满库存发首通|各节点只加一次，溢出经验与 reserve 守恒|
|手动/自动|边缘和角落反向拖动、点空、点弱点、跟踪目标离场、无敌续射|受限准星唯一，手动留向，自动重选，点空保锁，临时集火优先|
|多枪|左一 K=2、余 1、容量 6，中央枪可射；增至五把，重试|左一补满后射 2 余 4，其他枪不停，穿透不多扣，五把无增枪候选，重试仅中央枪|
|敌方|两难度同怪、三召唤、破盾、普通爆头、弱点最后一帧击破、射手退场|属性仅乘一次，召唤共 18 经验，双连击分别到期，部位独立扣血且中断，已发弹仍有效|
|构筑|引导槽非法、全禁适配、六格满、已觉醒两个、候选只剩 0/1/2 种、箱内同技能连升|按备用选择、轮次不前移、卡数正确、上限不越界、箱内逐张生效|
|战果|墙与末敌同帧归零、胜利前连升加箱、未关箱断线、章末断线、重试和已通关请求|同帧失败优先，恢复原待办，首次奖励仅一次，已通关不重开，末关只可返回|

**数据对账**。按 uid、机台 epoch、groupId、entityId、eventId、battleId、round、chestId、ledgerId 串联日志。验证累计授权枚数等于已出膛库存币数加已扣待发数；每个实体最多一条入库流水；各期积分等于该期有效入网明细之和；首通与章末分录分别唯一。记录组授权耗时、收尾时长、入库待确认数、快照重放差异、战斗输入滞后和榜单积压，金额和物品对账以账本为准。

**上线前待定**。服务端协议号与错误码分配、鉴权网关和会话续期、跨语言机台物理复核精度、配置版本保留期、正式掉落库与悬赏阶映射、初始库存和外部补充、人物节点数值、大雨及双倍参数、小雨数量、磁铁叠加和活动日历均需确认。现阶段请用模拟表和隔离测试账号。单机测试可在项目根目录执行 `node --test tools/tata/tata.test.cjs tools/tata/machine.test.cjs`；跨进程协议、断线恢复、事务和真实榜单须在后端落地后另做集成验收。

## 附录  ·  Lua 与 C++ 对拍参考

以下片段是第 4–6 节的参考实现，便于服务端同事为现有宿主写单测。示例纯函数不访问数据库。数据库事务、角色串行队列、会话租约和 RNG 由宿主提供。

### Lua 模块 · 组授权与单项事件

将战币概率在装载时转为百万分之一单位。由宿主按配置版本、机台、币号和事件键取得可重放的整数随机样本。只给已经过资格校验且处于概率区间的事件取样。重复上报必须先查业务流水，命中旧流水直接返回原回执。

```lua
local M = {}
local thresholds = {{5, 150}, {3, 100}, {2, 50}, {1, 1}}

function M.planGroup(stock, requested, frame)
    if requested ~= 1 and requested ~= 2 and requested ~= 3 and requested ~= 5 then
        return nil, "INVALID_MULTIPLIER"
    end
    for _, pair in ipairs(thresholds) do
        local n, minimum = pair[1], pair[2]
        if requested >= n and stock >= minimum then
            return {
                size = n, debit = n, start = frame,
                nextStart = frame + math.max(30, (n - 1) * 23 + 9)
            }
        end
    end
    return nil, "NO_STOCK"
end

function M.advance(previous, rule, eligible, draw)
    local n = math.min(previous + 1, rule.h)
    if not eligible or n <= rule.c then
        return n, false
    end
    if n == rule.h or draw() < rule.ppm then
        return 0, true
    end
    return n, false
end

local function noDraw() error("unexpected random draw") end
local a = M.planGroup(150, 5, 20)
assert(a.size == 5 and a.nextStart == 121)
assert(M.planGroup(145, 5, 121).size == 3)
local tower = { c = 45, h = 170, ppm = 7000 }
local n, hit = M.advance(169, tower, false, noDraw)
assert(n == 170 and not hit)
n, hit = M.advance(n, tower, true, noDraw)
assert(n == 0 and hit)
return M
```

上例中的两个错误字符串是模块内部返回值，网关应映射到第 7 节的正式分配结果。授权时先验角色状态与最早开组步，再调用计划函数。将扣币、补入 reserve、分配实体、生成发射计划和保存回执置于同一事务。每次提交出膛时，按固定事件顺序对十份计数分别调用 `advance`。写入中奖记录和待执行动作后才能下发。

### C++17 · 同帧终局优先级

在本帧碰撞、死亡去重和经验结算之后调用。只判断下一阶段，避免多个系统分别触发终局。展示中的卡牌与已到账的宝箱在断线重连时优先使用原记录。

```cpp
#include <cstdint>

enum class Phase { Fight, Lose, Draw, Chest, Win };

struct Settlement {
    std::int64_t wall;
    std::uint32_t offers;
    std::uint32_t chests;
    std::uint32_t requiredAlive;
    bool spawnsDone;
    bool bossConditionMet;  // 无指定首领时为 true
};

constexpr Phase nextPhase(const Settlement& s) {
    if (s.wall <= 0) return Phase::Lose;
    if (s.offers > 0) return Phase::Draw;
    if (s.chests > 0) return Phase::Chest;
    if (s.spawnsDone && s.requiredAlive == 0 && s.bossConditionMet)
        return Phase::Win;
    return Phase::Fight;
}

static_assert(nextPhase({0, 1, 1, 0, true, true}) == Phase::Lose);
static_assert(nextPhase({1, 1, 1, 0, true, true}) == Phase::Draw);
static_assert(nextPhase({1, 0, 1, 0, true, true}) == Phase::Chest);
static_assert(nextPhase({1, 0, 0, 0, true, true}) == Phase::Win);
```

空候选轮次、零实发宝箱和已关闭的结果由业务层在同一个结算步移出队列，再次调用 `nextPhase`。只有进入 `Fight` 才推进下一帧。进入 `Win` 时使用战斗 ID 和关卡进度版本提交首通与章末账本。
