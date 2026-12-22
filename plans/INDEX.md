# 计划索引（Plan Index）
> 本文件跟踪当前计划入口、待办入口与最近归档。项目上下文、技术栈与协作约定见 `PROJECT_CONTEXT.md`。
> 当前进行中：**斜置盒 OBB 角度符号修复（假阳性命中根因）+ trailmarker `.scancache` 读写闭环修复 26.12.22 已落地**（longswordman 5 个攻击 clip 缓存仍空建议顺手重扫，见下方 Update Log）；呼吸粒子外观参数迁入 NPE 图 26.12.16 已落地（尺寸/寿命 Lerp(fatigue) 与 y 速度延迟渐入全在 Breath.json 图内，代码逐帧只写 fatigue+朝向，见下方 Update Log）；相机边界 Y 轴修复 + itch 视口模拟器 26.11.30 已落地（ExploreCameraRig 边界区间不足改冻结边界中心 + itch_view.html 本地 16:9 iframe 测试页，见下方 Update Log）；疲劳感知导致AI行为退化修复 26.11.27 已实施并验收通过（P1.2 releaseFloor RELEASE 物理底线 / P1.1 低耐力恢复倾向 fatiguePosBias + retreat 后乘平加修正 + holdTimeout 恢复期豁免 / P2-A thresholdRelief 0.03→0.04 + rabble attackPreferences.dash=1.5 岔路口决策，见 `plans/26.11.27 疲劳感知导致AI行为退化修复计划.MD`）；通关后清档禁用 Continue + 读档初始动画冻结修复 26.11.27 已落地（Continue 死档根因 = ending advanceTo 经 onStateChange 同步写通关后存档；manatarms CS_to_arms 冻结从 intro 演出迁至 SceneDef initialStatePaused，见下方 Update Log）；AI 基于疲劳的反应延迟 26.11.26 已完成关闭（defense commit pending 锁存 + sigmoid 疲劳延迟，delayMaxMs=100 实测调参，见 `plans/26.11.26 AI基于疲劳的反应延迟计划.MD` §6~§8）；**构建-发布管线 26.11.26 已全部落地（Phase 0~E：main/dev 分支、ReleaseFlag 环境旗标隔离 7 处 debug 入口、build_release.ps1 白名单构建+完整性校验、docs/Release.MD，详见 plans/26.11.26 构建-发布管线计划.MD 与 docs/Release.MD）；**通关流程解耦 26.11.14 已落地并全链路回归通过（战斗结束 → explore → cutsceneInvokers 播 ending → 通关画面 → 主菜单，取代 26.11.11 的 BattleMode ending 接力，见 `plans/26.11.14 通关流程调整计划.MD`）；主菜单与通关逻辑 26.11.11 已落地（步骤 1~5，剩步骤 6 战败路径回归，见 `plans/26.11.11 主菜单和通关逻辑.MD` §十落地记录）；**疲劳度计划大块二核心（Step 2.1~2.3）已落地并三档实战验证，剩 Step 2.5 对照 playtest 待新场景**（`plans/26.11.6 疲劳度计划.MD`）；攻击耐力计划 26.11.9 已落地开闸（`plans/26.11.9 AI进攻决策引入耐力计划.MD`，已知问题见其 §6）；quart trailmarker 已重扫修复；**AI 识别招式伤害差异计划 26.11.25 已完成关闭**（目标 A 快照口径 + 目标 B 伤害次级评价全部落地，D4 最终修正：reverse_quart 无 attackDamage 覆写，见 `plans/26.11.24 AI识别招式伤害差异计划.MD`）；clash trailmarker 资产待画（主人公/rabble 各一，画完跑同款扫描命令）；刀光 Phase ④（渐变贴图/横向羽化/发光）待启动。AI 问题修复计划 26.11.2 已完成关闭（四类问题 + 计划外三项全部落地：防御可达性门 / committedScoreThreshold 仲裁 / holdTimeout 周期化 / 近距衰减与失败驱动脱离 / dodge i-frame 资格门；Step 6 guard 早开豁免转观察项）。投掷物斩落判定修复 26.10.30 落地（distanceAlignment 带状判据，minReach 贴脸死区）；防御型角色无限 hold 修复 26.10.26 落地（idealEffReach 中位数锚点 + hold 封顶 attackMultiplier + holdTimeout 强制打破 + posPlan/throw_windup hold bonus 资格门控）。Backlog B7 已关闭（根因 closestMinReach 退化修复 + positioning 距离模型重构）。

## Update Log (2026-12-22)
- **斜置盒 OBB 角度符号修复（"视觉未接触却判定命中"根因）**：
  - 现象：manatarms smash vs zornhut P2-hit，debugHitFreeze 快照显示两盒明显分离仍判命中
  - 根因：资产 `angle` 为像素空间（y 向下）约定，SAT 直接用原始角度 → 判定盒相对渲染盒镜像翻转；斜置盒（smash weaponbox -89.8° / zornhut hitbox_6 -66.7°）角部产生假阳性重叠，轴对齐盒不受影响
  - 修复：`ContactResolver` / `ProjectileContactResolver` 各两处 SAT 角度取负，与渲染层 `rotation.z = -angle` 同口径；AIKnowledgeRegistry 投影用 abs(cos/sin) 符号无关不用改
  - 附带：`distX/sumHalfX` 诊断日志用原始 half 未做旋转投影，斜盒（|angle|>30°）数字仅供参考
- **debugHitFreeze P2-hit 冻结快照 debug 可视化（新增）**：
  - 链路：ContactResolver P2-hit `debugTrace` 门控下发 effect（两盒世界空间 center/half/angle）→ BattleMode worldContext 补传 scene → CombatSystem `_spawnDebugHitFreeze` 生成白描边快照盒（红=weaponbox / 黄=hitbox，renderingGroupId 3，2s 自动销毁）；effect 无 targetId，消费分支必须置于 character-targeted 段之前（否则被 `!target continue` 吞掉）
  - 修复 `mat.isDisposed is not a function`（StandardMaterial 无此方法，改 `mesh.dispose(false, true)` 连带销毁材质）；随 X 键显隐（`Scene._applyDebugVisible` → `CombatSystem.setDebugHitFreezeVisible`，X 关闭期间新快照以隐藏态创建）
- **trailmarker `.scancache` 读写闭环修复 + rabble_stick 重扫**：
  - 根因：extract_collision_boxes.ps1 缓存模式下 trailmarker 扫描帧从未写入缓存 + 缓存读回无 trailmarker 分支 → 缓存模式重扫产出 `trailMarkers: []` 投毒 collider.json，rabble_stick 三招刀光丢失（"缓存写入方与读取方不对称"，今后给可选 mask 加新类型须验收读写闭环）
  - 修复：对齐 pushbox 的读写闭环；`-TrailMarkerPng` 显式重扫 rabble_stick swing/thrust/dash 恢复数据并重建缓存
  - 遗留：longswordman 5 个攻击 clip 的 trailmarker 缓存同为空（当前刀光正常系未触发缓存模式重扫），建议顺手重扫
- **TrailColors 调色**：slash `#3b5fff` / thrust `#FF4545`；⚠ hex 必须 6 位 `#RRGGBB`——8 位 `#RRGGBBAA` 走 `Color3.FromHexString` 会静默返回黑色（透明度走顶点色 alpha 管道，不归颜色表）
- **涉及文件**：`scripts/Systems/ContactResolver.js` + `scripts/Systems/ProjectileContactResolver.js` + `scripts/Systems/CombatSystem.js` + `scripts/Systems/Modes/BattleMode.js` + `scripts/Scene.js` + `scripts/tools/extract_collision_boxes.ps1` + `Data/TrailColors.js` + `Data/CollisionMask/rabble_stick/*.collider.json`（重扫）+ `PROJECT_CONTEXT.md`（§3/§5/§6）

## Update Log (2026-12-18)
- **sceneSwitch 箭头常驻显示改造（idleVisible 数据驱动）**：
  - 行为：trigger 箭头默认"玩家进入范围才显示+播 4 帧循环"；arrow 配置加 `idleVisible: true` 后改为常驻静止显示（不 tick 停第 0 帧），玩家进入后才开始播动画——提升出口可见性，交互键触发语义不变
  - 实现：`ArrowIndicator` 零改动（idle 只 setVisible 不 tick）；`AABBTrigger.setupArrow` 读 `idleVisible ?? false`，新增 `isHintIdleVisible()`（`_enabled && !triggered && _hintIdleVisible`，禁用 trigger 自动隐藏）+ `getHintAnchor()`；`ExploreMode.#updateHintArrows` 三态分支（进入播动画 / idle 常驻 / 隐藏），`isHintIdleVisible?.()` 保护使 NPC/pickable 走原逻辑；sequencerBusy 强制隐藏对 idle 常驻同样生效
  - 数据：6 个 SceneDef 共 7 处 sceneSwitch trigger 的 arrow 块加 `"idleVisible": true`（ep1_tavern / ep1_tavern_hall×2 / ep1_tavern_hall_night / ep1_tavern_night / ep1_tavern_room / prologue）
- **涉及文件**：`scripts/Enties/AABBTrigger.js` + `scripts/Systems/Modes/ExploreMode.js` + `Data/SceneDefs/*.json`（6 文件 7 处）+ `PROJECT_CONTEXT.md`（§6.10）

## Update Log (2026-12-16)
- **呼吸粒子外观参数迁入 NPE 图（架构对齐 UE Niagara「参数跟资产走」）**：
  - 动机：CombatTuning 堆外观映射（size/lifetime/velocity）在第二种呼吸出现时会膨胀，违反「配置描述资源，代码描述行为」
  - 图内新增 userdefine：fatigue(0)/sizeBase(0.16)/sizeMax(0.32)/lifetimeBase(0.4s)/lifetimeMin(0.16s)/velX(0.4) + breathUp Vector3(0,0.8,0)；尺寸链 Lerp(sizeBase,sizeMax,fatigue)→UpdateSize.size；寿命链 Lerp(lifetimeBase,lifetimeMin,fatigue)→CreateParticle.lifeTime；y 延迟链 Age gradient→Gradient（3 档 GradientValue ref 0/0.35/1，值零向量/零向量/breathUp）→Add(breathDir)→UpdateDirection——出生先平飞，寿命 35% 后 y 速度线性渐入
  - 组件瘦身：逐帧只写 fatigue + breathDir=(face×velX,0,0)（velX 从图块读），删 size/lifetime 插值；CombatTuning 六个外观字段迁图验证通过后已删除（旧值见 commits_detailed/26.12.16）
  - bug 修复：中途曾用第二个 UpdatePosition 把 Gradient 输出当位置逐帧累加（无 dt，每帧整份加且随年龄增大），y 二次起飞冲天；改回 UpdateDirection 方向通道（自带 dt 积分）修复——渐入速度必须走方向通道，不能直接加位置
  - ⚠ 坑：NPE 重导出丢 texture url（已知）且会覆盖手写块（UpdateDirection/velX 为手写 JSON，重导前先在编辑器确认链路）；Gradient 输出类型由 value 决定，必须先接满 value 再连下游
- **涉及文件**：`Data/ParticleSystems/Breath.json` + `scripts/Components/BreathVfxComponent.js` + `Data/CombatTuning.js` + `plans/26.12.14 vfx表示疲劳计划.MD` + `plans/HandOff.MD`

## Update Log (2026-11-30)
- **探索相机 Y 轴边界修复（itch 部署版 tavern hall Y 方向 cameraBoundaries 不生效）**：
  - 根因：clamp 数学用 `window.innerWidth/innerHeight` 算视口高度——itch iframe 为 16:9（日志 viewsize=14.625 = 26÷(16/9)），视口高 14.625 > tavern hall 边界 Y 跨度 12.48（minY -6.16 / maxY 6.32）→ clamp 区间为空走"跳过"分支，Y 轴完全放开。本地窗口比 2.083 宽扁所以复现不了，是视口几何差异而非资源延迟
  - 修复：`ExploreCameraRig.js` `#computeClamped` 与 `#clampCameraPositionHard` 两处同步——区间不足不再跳过，改为该轴冻结在边界中心（对称溢出，与 26.8.13 设计文档"轴冻结"意图对齐，原实现与设计脱节）；警告日志追加 `window=宽x高` 便于部署环境确认视口
  - 配套：新 `itch_view.html` 本地 itch 视口模拟器（固定尺寸 iframe 嵌 babylon_demo.html，预设 1280×720 等档位 + CSS transform 缩放适配不改逻辑视口 + orthoHeight 实时显示），本地可复现视口相关 bug；白名单构建天然排除，不入部署包
  - 顺手发现：`Data/Sequences/ep1_outro.json` 源与 dist 均为 0 字节空文件（JSON.parse 报 unexpected end of data，良性噪音），已记 backlog
- **涉及文件**：`scripts/ExploreCameraRig.js`（+ 同步 dist）+ `itch_view.html`（新）+ `PROJECT_CONTEXT.md`（§2/§3/§6）+ `plans/BACKLOG.md`

## Update Log (2026-11-27)
- **疲劳感知导致AI行为退化修复（P1.2 / P1.1 / P2-A 全部落地并验收通过）**：
  - P1.2 RELEASE 底线：`CombatTuning.stamina.attackGate.releaseFloor=0.02`，机会攻击（preemptive/clashSeeker）projected ≥2% 才 RELEASE——manatarms 局验收：6 条 proj=0% + 资格组合（修复前必 RELEASE 的破产场景）全部 →BLOCK 零漏网；正面路径（proj≥2% 放行）待补证据（非阻塞）
  - P1.1 低耐力恢复倾向：`AITuning.fatigueRetreatLine=0.50 / fatiguePositioningBias=0.15`（复测调参：0.35/0.12），`#updateFatigueCycle` 计算 `_fatiguePosBias`，hold（带内）与 retreat（retMult 后平加，修稀释 bug）加权 + `fatiguePosBias` 上升沿日志；疲劳恢复期 holdTimeout 跳过归零（修周期性抽搐）。验收：恢复期连续 retreat 无闪烁 / 36~50 thrust spam 断流 / ratio 过 0.50 干净退出 approach 接管
  - P2-A 锚点错位补偿：`AITuning.thresholdRelief=0.04`（复测调参：0.03），effR < idealEffReach 攻击候选乘性阶段后平加；岔路口决策（观察项 1 关闭）：argmax 层竞争失败不走全局评分改动，`AI_PROFILE_NORMAL`（rabble）新增 `attackPreferences.dash=1.5`（2.6~2.8m 带开窗，thrust 2.9m+ 带不动，仅 Normal 风味）
  - 遗留：P3（manatarms holdAnchorBias）未动；backlog +2（全过滤 fallback 0 分 approach / throw 远程 spam 观察）
- **通关后清档禁用 Continue + 读档初始动画冻结修复**：
  - 通关死档修复：`ending_on_black` 黑屏回调 `advanceTo` 后调 `game.clearCheckpoint()`（新增公开方法，清内存 `_checkpoint` + 删 localStorage），抵消 `questManager.onStateChange` 在 advanceTo 内同步写入的通关后存档——否则回主菜单后 Continue 仍可选，读档进"终局世界状态"（scenario 到底、flags 全消费，spawnIf/trigger 全不满足），主角可走但无事件可触发。清档时机选黑屏判定点而非通关画面消失：覆盖"通关画面停留期间刷新"边界（黑屏前刷新 → 正常存档保留；黑屏后任意时刻刷新 → 已清）
  - 初始动画冻结修复（BACKLOG"tavern night 打完刷新再 continue manatarms 动画直接放了"）：Continue 路径 `restoreCheckpoint` → `_loadSceneInternal` 走 `skipTransition` 跳过 intro，intro 里的 command+pause（冻结 CS_to_arms）不会执行 → 动画 spawn 时自由播完定格末帧，战斗 enterSequence 的 `resumeAnimation` 解冻无效。修复：冻结从演出语义迁到 spawn 语义——`createEntityFromDef` 新增 `initialStatePaused` 字段支持（`enterState` 后立即 `animation.pause()`，顺序保证不被 enterState 的 play() 重置冲掉），ep1_tavern_night manatarms 启用；正常路径 intro 不播也一致，且 battle enterSequence 无需改动
  - 数据收敛：`ep1_cs_tavern_night_intro.json` 移除 enemy_2 的 command+pause 轨（职责已被 initialStatePaused 替代，避免双源维护同一状态——command handler 先 play 后 pause 的顺序耦合属脆弱实现），intro 只剩 fadein
  - 文档同步：`docs/TimelineSequencer User Guide.md` §5.1 +警告段（command+pause 只用于 sequence 内部时序控制；跨 sequence 初始冻结走 SceneDef `initialState`+`initialStatePaused`，含失败模式说明）/ §5.17 +initialStatePaused 解冻配合说明（同一 `_paused` 标志，resumeAnimation 可解）
- **涉及文件**：`scripts/Game.js`（clearCheckpoint）+ `scripts/Systems/Modes/ExploreMode.js`（ending 回调清档）+ `scripts/SceneDefs.js`（initialStatePaused）+ `Data/SceneDefs/ep1_tavern_night.json` + `Data/Sequences/ep1_cs_tavern_night_intro.json` + `docs/TimelineSequencer User Guide.md`
- **AI 基于疲劳的反应延迟落地（按 `plans/26.11.26 AI基于疲劳的反应延迟计划.MD`，Step 0~5 全部完成关闭）**：
  - 机制：`AIController.#getFatigueReactionDelayMs()` sigmoid（`delayMaxMs / (1+e^((0.5-F)×steepness))`，steepness=10）+ `#pendingDefense` defense commit 锁存——候选过全部门控后锁存 readyAt，逐 tick 扣减 decisionIntervalMs，到点一次性提交不重试；attack/throw/positioning 提交取消 pending（防御可弃，攻击优先）；评分层不可见 T_fatigue
  - 配置：`CombatTuning.stamina.fatigueReaction`（enabled / delayMaxMs / steepness）；实现偏差：计划幂函数 curvePower → sigmoid steepness；delayMaxMs 150→100 实测调参（100ms 决策 tick 锁存 ceil 取整，150 档低耐力最坏 2 tick 锁存 + 1 tick 检测 = 300ms 过慢；100 档最坏 200ms）
  - Step 0 实测：迟到 guard 物理有效（5/5，guard 盒第 0 帧生效，quart active 窗口内晚到 commit 仍 blocked）→ 行为基线 = "迟到的防御"；reactive 投掷物 dodge 经统一 dodge commit 池免费覆盖
  - 已知问题（存量）：重锁存循环（到点提交被 gate 拒绝 → 下 tick 重锁存，每轮多付 1 tick，26.11.9 gate 口径差同源）；P1 hitDedupe 理论缺口（无样本，观察项）
- **涉及文件**：`scripts/Systems/AI/AIController.js`（延迟计算 + #pendingDefense 锁存 + 诊断日志）+ `Data/CombatTuning.js`（fatigueReaction 块）+ `plans/26.11.26 AI基于疲劳的反应延迟计划.MD`（验收回写）+ `docs/AI系统说明.MD` + `docs/战斗规则说明.MD` + `PROJECT_CONTEXT.md`（§3）

## Update Log (2026-11-26)
- **构建-发布管线落地（按 `plans/26.11.26 构建-发布管线计划.MD`，Phase 0~E 全部完成）**：
  - Git 分支：main（可发布基线）/ dev（日常开发），发布时 dev→main merge + tag
  - 环境隔离：新 `scripts/ReleaseFlag.js`（仓库恒 false，构建时 dist 内覆写 true），7 处 debug 入口全部接入门控——无限弹药（ThrowComponent 消费点 ×2）、刀光采样点（TrailRenderer ×2）、debugTrace + 输入面板（Game.js）、X 键显隐链路（Scene.js 初始值+handler）、C 键透视 + window.game/window.resetWorldState 暴露（character_demo.js）、Inspector debugLayer（Scene.js init）。源码 debug 开关永不手工关闭，发布干净由构建保证
  - 构建：新 `scripts/tools/build_release.ps1`——白名单复制（babylon_demo.html→dist/index.html；排除 RawAssets/_raw/sfx_converted/PushBox/TrailMarker/RootMotion PNG/*.scancache；TestScripts 经引用审计**保留**；docs 只带 Credits.MD+AudioLicensesInfo.MD 运行时 fetch）+ IS_RELEASE 覆写 + 完整性校验（引用按引用者目录与站点根双候选解析、区分大小写比对防 Linux 404、collider.json provenance 与盘符绝对路径跳过）+ Transcript 落盘 `build_release.log`（.gitignore 已加 dist/ 与该日志）
  - 数据修复：audio_clips.json 删 pickup_01.wav 占位引用（无对应文件，release 必炸）；`_converted/` 切片确认为运行时资源进包（构建排除清单曾误排，404 复现后修正）
  - 文档：新 `docs/Release.MD`（构建命令/隔离机制/发布步骤/排除项依据/已知注意点）
  - 经验沉淀：①排除决策必须先有引用证据，校验器不得把排除当公理静默跳过；②同文件多块 diff 曾连续错位损坏，改为全量重写兜底；③PowerShell `0..-1` 负区间回绕陷阱
- **涉及文件**：`scripts/ReleaseFlag.js`（新）+ `scripts/tools/build_release.ps1`（新）+ `docs/Release.MD`（新）+ `scripts/Scene.js` + `scripts/Game.js` + `scripts/Components/ThrowComponent.js` + `scripts/Components/TrailRenderer.js` + `character_demo.js` + `Data/Audio/audio_clips.json` + `.gitignore`

## Update Log (2026-11-25)
- **AI 识别招式伤害差异计划落地（目标 A 时序一致性 + 目标 B 伤害感知决策，26.11.24 计划全部完成关闭）**：
  - 目标 A：`enterState` 入场快照 `combat.stateEntryTimeScale`（P2 红线：不读 animation.getTimeScale，hitstop 置 0 脏数据）；`AIController.#getEffectiveTiming` 按状态分流——fatigable 态读快照 `1/snap`（对手 chainBonus 已被 clearTags 清空不可反推，快照是唯一正确口径；不除 stateDef.timeScale，KB timing 为 timeScale=1.0 口径），idle/guard 中预测候选招保持 26.11.9 实时疲劳口径。修复对手带 tag 加速连招（reverse_quart 1.5× / zornhut 1.2×）预测窗口系统性偏慢；fatigable 名单单一源头 = `CombatCharacter.isFatigableState` getter
  - 目标 B：AIKnowledgeRegistry v7 attack profile +`damage`（`attackDamage ?? damageByWeight[weight] ?? 1` 与结算同源，bump SCHEMA_VERSION 强制重扫）；`#scoreAttack` +有界乘性 damageFactor `clamp(1+0.08×(d-1)×(0.5+baseAggression), 0.85, 1.20)`，基座/罚项双跟踪器实现罚项保护（乘后原值扣减，d=1 逐位零漂移）；diag 候选行 +`d=` 字段；轻招零变化、heavy 竞争力随人格分化温和上升
  - D4 最终修正（需求复核）：`attackDamage:3` 原义为派生连招段伤害，因 D2 连招延期 reverse_quart 仅 idle 直出 → 不加覆写维持 light=1（ManatarmsSword.json 保持无此字段）；伤害差异生效范围 = light 1 / heavy 2（d=3 机制保留，现役 AI 候选池无 d=3 招）
- **涉及文件**：`scripts/Enties/CombatCharacter.js`（快照 + isFatigableState getter）+ `scripts/Systems/AI/AIController.js`（#getEffectiveTiming 分流 + DAMAGE_FACTOR_TUNING + #scoreAttack 接入 + diag）+ `scripts/Systems/AI/AIKnowledgeRegistry.js`（v7 damage 字段）+ `docs/战斗规则说明.MD`（§8.3 1.75 勘误）+ `docs/AI系统说明.MD`（快照口径/伤害次级评价两节）+ `PROJECT_CONTEXT.md`（§3 伤害示例勘误）+ `plans/26.11.24 AI识别招式伤害差异计划.MD`（验收回写）；详细 commit 见 `plans/commits_detailed/26.11.25 AI 识别招式伤害差异.MD`

## Update Log (2026-11-24)
  - 链路：CombatCharacter weaponbox 快照新增 `attackDamage` 透传（与 attackWeight 同模式，仅 active attack box 携带）→ ContactResolver Phase 2 `damage: w.attackDamage ?? 1`（原硬编码 1 移除）→ takeDamage ctx.damage（原已支持，未改）
  - 设计要点：attackWeight（拼刀胜负/耐力消耗维度）与 attackDamage（伤害量维度）解耦（⚠ 26.11.25 D4 修正：reverse_quart 最终未加覆写，维持 light+1 伤，派生高伤语义待 D2 连招落地时一并设计）；Phase 1 拼刀/格挡只看 weight 不看 damage，被挡/拼输的攻击进不了 Phase 2 无伤害泄漏；投掷物伤害走 ProjectileDefs.damage 独立管道不变
  - 平衡影响：maxHp 10 下 heavy（2 伤）两刀近半血；AI Clash Seeker 尚未感知高伤招式风险（拼输 nachschlag 代价 3 血），实测过烈再议纳入评分
- **涉及文件**：`Data/CombatTuning.js`（hit.damageByWeight）+ `scripts/Enties/CombatCharacter.js`（weaponbox 快照透传）+ `scripts/Systems/ContactResolver.js`（Phase 2 damage 读取）+ `Data/StateGraphDef/LongSwordMan.json`（attackDamage: 3；ManatarmsSword.json 曾加 reverse_quart 覆写，26.11.25 D4 修正已移除）+ `docs/战斗规则说明.MD`（§2.3/§三/§七/§八）+ `PROJECT_CONTEXT.md`（§3）

## Update Log (2026-11-24)
- **对手耐力条镜像 + 右上角对手 HP + 复活后耐力条消失修复**：
  - StaminaBar 镜像模式：`constructor(character, {mirrored})`，对手条右锚定填充、从左向右减少（格斗游戏血条对称布局）；CSS 注意点：镜像样式必须用 `background-image` + `background-position: right top`，`background` 简写会重置基础类 `background-size: 168px 100%` 导致光谱色标失效
  - 对手 HP 右上角：Game 第二个 HpBar 实例（`#hp-bar-right`，absolute right 定位天然右锚定，爱心减少从左端发生，零翻转逻辑）；BattleMode.updateRender 同步 combatants[1]、exit 清空防残留；右上角容器 z-index 0 低于 fade 黑屏（1）——对手战败时 hp>0，若用 20 会浮在黑屏上
  - 修复：复活/场景重建后 `BattleMode._oppStaminaBar` 残留绑定已销毁旧实体（每帧静默 update、投影在旧位置，表现为条消失且零日志）；`#syncStaminaBar` 加实体身份比对（`bar.character !== character`），不一致 dispose 重建自愈
  - 层级统一：`.stamina-bar-track` z-index 20→0，CameraManager fade（z-index 1）可覆盖所有头顶 UI
  - 诊断日志已清理，仅保留 REBIND 自愈逻辑（无日志）
- **涉及文件**：`scripts/UI/StaminaBar.js`（镜像模式）+ `scripts/UI/HpBar.js`（未改，双实例复用）+ `scripts/Systems/Modes/BattleMode.js`（对手条 + 对手 HP 同步 + 身份重绑）+ `scripts/Game.js`（oppHpBar 实例注入）+ `babylon_demo.html`（CSS+DOM）+ `index.html`（旧原型页引用不存在的 main.js，改为跳转 babylon_demo.html）

## Update Log (2026-11-14)
- **通关流程与战斗解耦落地（按 `plans/26.11.14 通关流程调整计划.MD`，Step 1+2 全部完成，全链路回归通过）**：
  - 架构变更：BattleDef.onVictory.ending 接力拆除（`_ending` 冻结 + `battle_on_ending_black` 接力链路移除）→ 胜利只推 scenario + flag + checkpoint → 照常播退场序列回 explore → ExploreMode 的 cutsceneInvokers 轮询命中 → 播 ep1_ending → 黑屏回调推 210 + 通关画面 → 主菜单。ending 职责从 BattleDef 迁至 SceneDef.cutsceneInvokers，与序章交 gem 触发 sequence 同构（解决战斗尾部相机抖动的模式/相机/序列三方耦合）
  - 数据：ScenarioMilestones +`EP1_TAVERN_NIGHT_VICTORY: 203`（胜利瞬间推进，单调性保证重入安全）；SceneDefs manatarms onVictory +scenario / switchMode 7500→8000（=durationMs）；ep1_tavern_night.json +cutsceneInvokers（scenarioMin 203 + flagNot 去重 + ending 语义字段 text/scenario）
  - ending 语义：ExploreMode `#updateCutsceneInvokers` 触发带 `ending` 字段的 invoker 时注册一次性 `ending_on_black` handler（自删防死引用，exit 兼容清理）：questManager.advanceTo(EP1_COMPLETED) + gameFlowManager.showEnding；ep1_ending.json +inputLock（explore 态玩家可动了）+ callback 改名
  - 跨 run 修复：ExploreMode 实例跨场景复用（Scene.js 守卫不重建），`enter()` 补重置 `_playedCutsceneIds` / `_cutsceneTimers`——原残留致第二轮通关 ending 不触发（诊断特征：一切条件满足但 armed 日志缺席，控制台 `game.gameModeManager.currentMode._playedCutsceneIds` 验证）
  - 相机跳变定性：退场 blend 归还瞬间的 `CAM_JITTER_TARGET` 2.1 单位瞬移系 cameraBlend 静态快照缺陷（blend 期间位移积攒一次性释放）；跟踪型修复尝试已回退（explore→duel 方向引入新跳变）；设计规则沉淀至 TimelineSequencer User Guide 规范 2（blend end / switchMode / durationMs 三者对齐）/ 规范 4（实测证据 + 诊断特征 + 修复记录）
- **涉及文件**：`scripts/Systems/Modes/BattleMode.js`（ending 接力拆除）+ `scripts/Systems/Modes/ExploreMode.js`（ending handler + enter 重置）+ `scripts/SceneDefs.js`（onVictory 调整）+ `Data/ScenarioMilestones.js` + `Data/SceneDefs/ep1_tavern_night.json` + `Data/Sequences/ep1_ending.json` + `docs/TimelineSequencer User Guide.md`（规范 2/4）+ `PROJECT_CONTEXT.md`（§3/§6）+ 计划文档

## Update Log (2026-11-12)
- **刀光 trailmarker 数据修复 + 扫描缓存机制（源起 `plans/HandOff.MD` 交接）**：
  - 根因：zornhut/quart/nachschlag/swing（+dash 验证）的 `.collider.json` 为过期产物（不带 `-TrailMarkerPng` 扫的），trailMarkers 全空；已全部重扫修复，游戏内刀光恢复
  - 工具升级：`extract_collision_boxes.ps1` 新增 `.scancache` 机制——可选 mask（pushbox/trailmarker）传参则重扫并写缓存（PNG 同目录同名 `.scancache`）；漏传则按上次产物 provenance 或目录约定反查读缓存（约定探测兼容 rabblestick 无下划线目录）；PNG 新于缓存自动重扫；无缓存自动扫描建缓存；均不静默丢数据；逐帧 `Write-Progress` 进度（纯 PS 扫描大 atlas 较慢，防误判卡死）
  - 产物新增 `source.pushboxSource` / `trailMarkerSource`（scan/cache/none）溯源字段；`.gitignore` +`*.scancache`（缓存为纯加速产物，可由 PNG+目录约定重建，不入库）
  - `COLLIDER_UPDATE_SKILL.md` 同步：命令模板补 `-PushBoxPng`/`-TrailMarkerPng`、缓存说明、颜色表修正（strong/weak_blade 原写反）、目录命名不一致注意事项
- **涉及文件**：`scripts/tools/extract_collision_boxes.ps1` + `COLLIDER_UPDATE_SKILL.md` + `.gitignore` + `Data/CollisionMask/` 5 个 collider.json 重扫（longswordman zornhut/quart/nachschlag + rabble_stick swing/dash）

## Update Log (2026-11-12)
- **主菜单与通关逻辑落地（按 `plans/26.11.11 主菜单和通关逻辑.MD`，步骤 1~5 完成，剩步骤 6 全链路回归）**：
  - `Game.teardownGameplay()`（收编 restoreCheckpoint 的 Mode.exit 补调清理，幂等）+ `unloadScene()`（通关回菜单前完整卸载场景，退回冷启动等效态：换新空壳 Scene + 清 sharedContext 场景级字段 + `_flowReady=false`）+ `prepareNewRun()`（resetWorldState + 清 checkpoint/Inventory）+ `_flowReady` 门卫（真延迟 init：bootstrap 后仅建菜单，`game.init()` 由 New Game/Continue 触发，主循环四入口在 init 前直接 return）
  - 新系统 `scripts/Systems/GameFlowManager.js`：MENU/PLAYING/ENDING 三态，纯事件驱动不进主循环；菜单期间 `_suspendWorld` 冻结 Scene（scene.paused，复用 P/Esc 暂停开关）+ 停残留时间轴与环境音 + HUD DOM 显隐收口（`_setHudVisible`，临时方案待 HUD 类收编）
  - 新 UI：`scripts/UI/MainMenuUI.js`（四按钮 + How to Play/Credits 二级子视图；Credits 运行时 fetch `docs/AudioLicensesInfo.MD` 逐行渲染）+ `scripts/UI/EndingOverlay.js`（黑屏+文案，任意键继续——fresh input edge 延迟武装 500ms 吞 sequence 残键；dispose 移除 window 监听）
  - BattleMode ending 分支：`battleEndHandled` 幂等 + 冻结战斗模拟（Scene.fixedUpdate 期间 Mode 层照常跑，故需显式冻结）+ **退场序列先播完**，尾部 `ending_hook` callback（atMs=durationMs−100，避开完成判定同帧竞态）→ fetch `Data/Sequences/ep1_ending.json`（黑屏淡出 + atMs 2500 callback）→ handler `battle_on_ending_black`（注册进 ctx.sequenceHandlers，一次性自删防跨局死引用）→ advanceTo(EP1_COMPLETED) + saveCheckpoint + showEnding → 任意键 unloadScene 回主菜单
  - 数据：ScenarioMilestones +`EP1_COMPLETED: 210`；SceneDefs `battle_tavern_night_manatarms.onVictory.ending`；audio_clips +`ui_button_click`（光剑占位）；resetWorldState 初始场景对齐 WorldState 构造器（ep1_tavern_night，原 prologue 为历史不一致 bug）并常量化 `INITIAL_SCENE_ID`
  - 顺手修复：CombatCharacter `_commitStaminaCost` guard/dodge 分支裸 `costs` ReferenceError（26.11.9 遗留，实战必炸）；EndingOverlay 补 dispose（防 Game.dispose 后已武装监听 re-entry）
- **涉及文件**：`scripts/Systems/GameFlowManager.js`（新）+ `scripts/UI/MainMenuUI.js`（新）+ `scripts/UI/EndingOverlay.js`（新）+ `scripts/Game.js` + `scripts/Systems/Modes/BattleMode.js` + `scripts/Enties/CombatCharacter.js` + `scripts/WorldState.js` + `character_demo.js`（真延迟 init + 菜单期快捷键屏蔽）+ `babylon_demo.html`（菜单/ending DOM+样式）+ `Data/ScenarioMilestones.js` + `scripts/SceneDefs.js` + `Data/Sequences/ep1_ending.json` + `Data/Audio/audio_clips.json` + 计划文档（§十）

## Update Log (2026-11-10)
- **攻击耐力计划 26.11.9 落地开闸（按 `plans/26.11.9 AI进攻决策引入耐力计划.MD`，Step 1~5 全部完成）**：
  - `AIController.#applyFatigueAttackGate`：逐 attack 候选耐力储备资格检查（评分后、仲裁前过滤，D1 位置约定）；`#updateFatigueCycle` 统一疲劳意识周期——attack gate 与 guard 压制共享同一锁存（R1），guard 物理风险线独立不受周期压制
  - R3 成本同源：`CombatCharacter.getAttackCommitCost` 公开查询口，AI 预测与实际扣费同源
  - 开闸：`CombatTuning.stamina.attackGate.enabled = true`（影子模式 → 正式过滤）；三档 awareness 验证通过
  - 诊断日志：`fatigueGate` / `fatigueCycle` / `[AI-Diag] COMBAT` 标签
  - 新增计划 §6 已知问题（26.11.10 会话诊断）：受击硬直连锁死亡死因链（时机窄窗 + attack commit 锁 + 状态图封闭三层叠加）；D8"dodge 接管"假设与状态封闭互相对消；两版 P1 修复已试已回退（dodge 晚交最优被 Zornhut 诱饵反例否决）；StateGraphDef hit/guard 态无 dodge 出口属层 3，待立项
  - 文档同步：`docs/AI系统说明.MD`（fatigueAwareness 语义修正为统一周期 + 攻击门机制节）+ `PROJECT_CONTEXT.md`（§3 两处）
- **涉及文件**：`scripts/Systems/AI/AIController.js`（gate + 周期 + 日志）+ `scripts/Enties/CombatCharacter.js`（getAttackCommitCost）+ `Data/CombatTuning.js`（attackGate 开闸）+ `plans/26.11.9 AI进攻决策引入耐力计划.MD`（含 §6）+ `docs/AI系统说明.MD` + `PROJECT_CONTEXT.md`

## Update Log (2026-11-09)
- **疲劳度计划大块二核心落地（Step 2.1~2.3，按 `plans/26.11.6 疲劳度计划.MD`）**：
  - Step 2.1 有效时序接线：`AIController.#getEffectiveTiming(timing, char)`（base × `staminaSlowdown`，单一倍率来源）——15 处绝对 ms 消费点统一接线：自招评分 / preemptive / clash seeker / predictedOpponentEvents（startup+active+total 同乘，比值类消费天然尺度不变故意不动）/ dodge i-frame 门 escapeLatency / projDodge 位移预测（读新公开口 `CombatCharacter.dodgeDisplacementScale`，D9 缩放）。实战验证：玩家疲劳 startup 770→1078ms 数学抽查全过；比值类（#computeStartupFactor、startupMs/totalMs 归一化）与 dodge timing（D9 不减速）明确不接，防过度换算
  - Step 2.2 fatigueAwareness knob：`aiProfile.fatigueAwareness` 缺省 1.0，经 `Scene._buildInstanceAiTuning` 场景 entityDef 通道注入（实测纠正：非 StateGraphDef，docs 已修正）；档位 rabble/教学=0.0 / 普通=0.5 / 精英/Boss=1.0；第一只配置：ep1_tavern_room enemy_1 实测保留 0.5
  - Step 2.3 guard 资格门 + 概率锁存：判定线与规则层同源（stamina < guard 耗费×costMultiplier）；掷骰放 `#makeDecision` tick 级（每拍一次，防多 guard 候选各掷虚高）；通过 → 锁存压制 guard 分支 2.5s，dodge 候选自然接管；aware≥1.0 确定性短路，aware≤0 短路放行
  - 三档实战验证（酒馆 rabble_stick）：0.0=风险区照举弱 guard 吃 clash_lose；0.5=SUPPRESS 触发（stamina=1<line=10）且本局弱 guard 0 次；1.0=风险区零 guard、dodge 接管。统计口径：一条 SUPPRESS ≈ 2.5s 锁存 ≈ 12 决策拍，犯蠢率 = 弱 guard : (弱 guard + SUPPRESS)
  - Playtest 证据入档（Step 2.4）：AI 疲劳期进攻零收敛（空耐力 ratio 0.00 连续进攻至死 7 次 self:hit）——GPT Phase 2（Utility 层 stamina 成本评分）提上议程的直接证据，验证后再议
  - 文档同步：`docs/AI系统说明.MD` 修正 aiProfile 配置通道（StateGraphDef → 场景 entityDef，原描述过时）+ knob 表 7→8 补 fatigueAwareness；疲劳计划 Step 2.1~2.3 标 ✅ + playtest 记录
  - 日志清理：`fatigueTiming` 诊断日志删除（验证使命完成）；`fatigueGuardGate` SUPPRESS 日志保留（低频正向观测点）
- **遗留**：Step 2.5 三档对照 playtest 待新场景（需普通兵 0.5 档载体）；Step 2.4 全部留观不变；`AIController - 副本.js` 备份待手动删除
- **涉及文件**：`scripts/Systems/AI/AIController.js`（getEffectiveTiming + 15 处接线 + 门控）+ `scripts/Enties/CombatCharacter.js`（staminaSlowdown getter + dodgeDisplacementScale 读取口）+ `Data/SceneDefs/ep1_tavern_room.json`（enemy_1 aiProfile）+ `docs/AI系统说明.MD` + `plans/26.11.6 疲劳度计划.MD`（状态标记）

## Update Log (2026-11-07)
- **疲劳度（Stamina）系统大块一全部落地（Step 1.1~1.7，按 `plans/26.11.6 疲劳度计划.MD`，决策 D1~D11）**：
  - 资源与配置：`Data/CombatTuning.js` 新增 `stamina` 配置块（enabled 总开关 / maxStamina 100 / 基础消耗表 / outcomeCosts / 恢复 10/s / 减速上限 0.4 / dodgeScaleFloor 0.5 / successRefunds 回补表）；四层配置分层（D10）：StateGraphDef.combatProfile 个体体能三键（maxStamina / recoveryMultiplier / costMultiplier），第一版全项目缺省 1.0 未启用个体值
  - 扣费：enterState commit 时刻基础费（light 15 / heavy 25 / guard 10 / dodge 20 / throw 0）+ outcome 追加费（miss 10 / parried 5 / guard_blocked 5 / clash 5 / hit 0），× costMultiplier、floor 0；defender 侧不扣；扣费/回补规则与 controller 反馈解耦（无 controller 角色同样生效）
  - 恢复：fixedUpdate 挂 `_regenStamina`（用 effectiveDeltaMs，hitstop 冻结自动暂停），黑名单 = attack/guard/dodge 状态 + throw/clash/hit/stunned 状态名，× recoveryMultiplier
  - 减速：`_getStateTimeScale` 复合 `1 + 0.4×(1-ratio)` 除法（attack 类 + throw + clash，guard/dodge 豁免），hitstop 解冻自动恢复疲劳倍率（验收项零额外代码满足）；dodge 位移缩放 `_dodgeFrameSpeedScale`（CharacterBase frameSpeeds 钩子，动画速度不变仅位移缩短，commit 时锁存）
  - guard→clash 路由：commit 时采集 `staminaInsufficientGuard` → ContactResolver Phase 1 blocked 分支路由：light → 防守方 clash_lose + 攻方攻击失效；heavy → clash_lose + 攻方攻击**不失效**（Phase 2 继续扣血，轻重梯度用户确认保留）；parry 对弱 guard 关闭；shield 不参与
  - 回补（实施新增 D11）：guard/dodge 成功 +refund（successRefunds 表 ×recoveryMultiplier）——消耗乘 costMultiplier、回补乘 recoveryMultiplier，体能差复利放大；弱 guard clash 路径不回补。实施中曾修复 successRefunds 键名双端不一致 bug（表键与 outcome 枚举字符串对齐）
  - UI：`scripts/UI/StaminaBar.js`（新）玩家头顶光谱渐变条（世界坐标投影锚定，168×24px，红→黄→绿左锚定收缩暴露状态色，HEAD_OFFSET_Y=3）+ debug overlay `ST:` 字段；BattleMode 懒创建/死亡 dispose/exit 清理
  - `[Stamina]` 验证 log 三入口已清除（数值经用户 playtest 确认）
- **遗留**：大块二 AI 识别疲劳未开始（Step 2.1 时序接线 → 2.2 fatigueAwareness knob → 2.3 概率锁存资格门）；P3（guard 中恢复与否）、P4（dodgeScaleFloor）待 playtest 定；StateGraphDef 尚无角色启用 combatProfile 个体值
- **涉及文件**：`Data/CombatTuning.js` + `scripts/Enties/CombatCharacter.js`（资源/扣费/恢复/减速/缩放/回补/overlay）+ `scripts/Enties/CharacterBase.js`（frameSpeeds 缩放钩子）+ `scripts/Systems/CombatSystem.js`（outcome 扣费 + 回补 dispatch）+ `scripts/Systems/ContactResolver.js`（insufficient-guard 路由）+ `scripts/Systems/Modes/BattleMode.js`（重置 + StaminaBar 接线）+ `babylon_demo.html`（条 CSS）+ `scripts/UI/StaminaBar.js`（新）+ `docs/战斗规则说明.MD`（§十耐力系统）+ `plans/26.11.6 疲劳度计划.MD`（全步骤 ✅）

## Update Log (2026-11-03)
- **声音材质映射细分落地（Step 1-3 全部实施并验证通过，按 `plans/26.11.3 声音材质映射细分计划.MD`）**：
  - 架构升级：7 个 `combat_*` 语义事件收敛为**统一 `combat_impact` Impact Event**——碰撞系统决定发生了什么，音频系统按条件规则集决定听起来是什么样（架构来源 plans/HandOff.MD，经项目数据核对修订）
  - 材质数据归属（用户决策：人物状态图即武器唯一确定）：招式撞击材质 `impactMaterial` 标注在状态图攻击态（LongSwordMan/Manatarms=steel，RabbleStick=wood）；防御接触面 `contactSurface` 标注在 guard 态 override（steel/wood）；角色整体 `bodySurface: "flesh"` 在状态图顶层（项目无独立 CharacterDef，状态图即角色静态定义）；投掷物 `material` 在 ProjectileDefs（dagger/spear=steel，rock=stone）
  - 链路透传：CombatCharacter 构建 combat box 时解析（impactMaterial 仅 attack box，contactSurface 所有 box）→ ContactResolver 5 处 effect context（hit/shield_broken/blockstun×2/clash）+ ProjectileContactResolver 3 处（cut/deflect/hit）携带 sourceMaterial/impactClass/targetSurface
  - 统一 Impact Event：CombatSystem `_dispatchCombatImpact(interaction, sourceKind, ...)`，context 五字段（interaction/sourceKind/sourceMaterial/impactClass/targetSurface）；targetSurface 统一取"守方呈现面"（guard override → clash 时对方武器材质 → bodySurface 兜底）；未命中无 combat 事件不变；parry/guard_block 仍靠 contactType 区分不发声
  - SfxResolver 新增 `mode: "impact"`：rules 顺序条件部分匹配（when 声明字段与 context 全等）→ fallbacks[interaction] → 静默；sfx_map 7 条 combat_* 直映射替换为 1 条规则集（7 fallback + 3 示范规则：stone 打肉体 / 木棍拼刀 / 钢剑拼木棍）；**新增声音组合 = 加一条 JSON 规则，零代码**
  - audio_clips 新增占位：combat_stone_hit / combat_wood_clash（光剑占位，累计 7 条）
  - Step 4 backlog 未启动：targetSurface 盔甲细分、impactClass 轻重规则、投掷物 impactClass、真素材变体
- **涉及文件**：`Data/StateGraphDef/{LongSwordMan,ManatarmsSword,RabbleStick}.json`（impactMaterial/contactSurface/bodySurface）+ `Data/ProjectileDefs.js`（material）+ `scripts/Enties/CombatCharacter.js`（box 解析）+ `scripts/Systems/ContactResolver.js`（context 透传 + impactClass）+ `scripts/Systems/ProjectileContactResolver.js`（context 透传）+ `scripts/Systems/CombatSystem.js`（统一 dispatch）+ `scripts/Systems/Audio/SfxResolver.js`（impact 模式）+ `Data/Audio/sfx_map.json`（规则集）+ `Data/Audio/audio_clips.json`（占位 ×2）+ 计划文档（含状态）+ PROJECT_CONTEXT.md（§3/§9.2）

## Update Log (2026-11-03)
- **声音系统事件驱动改造落地（Step 1-3 全部实施并验证通过，按 `plans/26.11.3 声音系统事件驱动改造计划.MD`）**：
  - 核心原则：动画事件报告动作时机，游戏逻辑报告实际结果，音频系统负责声音表现——动画事件与音频资源彻底解耦
  - Step 1 翻译层：`SfxResolver.js`（新，表驱动 type→audioId 映射，map 未收录 type 静默忽略）+ `Data/Audio/sfx_map.json`（新）+ `AssetManifest.js` 注册 sfxMap；顺手消除 throw_draw/throw_release 的 `unknown clip` warn 噪音
  - Step 2 地表脚步：`SurfaceQuery.js`（新，矩形区域+defaultSurfaceType 查询）+ SceneDef `defaultSurfaceType` 字段 + Scene.init 注入/dispose 置空 + SfxResolver `mode: "surface"` 分支；脚步声按用户要求简化为软硬两档——`footstep`=软表面原声，`footstep_hard`=硬表面（酒馆 4 场景 hard / prologue soft），后续加档只动数据不动代码
  - Step 3 战斗结果事件：ContactResolver 补 context 字段（hit 补 attackTrajectory/attackWeight；blockstun 补 attackerId/guardType）→ CombatSystem 消费 effect 时 dispatch `combat_*` 语义事件（hit/clash/guard_block/shield_broken/projectile_cut/projectile_deflect/projectile_hit，bus 引用由 Game 回填）→ 同一 SfxResolver 链路；**未命中无 combat 事件**（打空只有动画 swing 破空声）；parry/guard_block 复用 clash effect 但靠 contactType 区分不发声，防一声攻击响两下
  - 音频资产暂用 `Audio/sfx/47125__gyzhor__lightsaber3.mp3` 光剑占位（footstep_hard + combat_* 4 条共 5 条），真素材到位后仅替换 audio_clips.json 的 clips 路径并登记 docs/AudioLicensesInfo.MD
  - Step 4 backlog 未启动：轻重击变体、武器材质变体、intensity 分层、3D spatial、受击 VO
- **涉及文件**：`scripts/Systems/Audio/SfxResolver.js`（新）+ `scripts/Systems/SurfaceQuery.js`（新）+ `Data/Audio/sfx_map.json`（新）+ `scripts/Systems/AudioManager.js`（wireAnimationEventBus 改经翻译层 + setSurfaceProvider）+ `scripts/AssetManifest.js` + `scripts/Scene.js`（SurfaceQuery 接线）+ `scripts/Systems/ContactResolver.js`（context 补字段）+ `scripts/Systems/CombatSystem.js`（combat_* dispatch）+ `scripts/Game.js`（bus 回填）+ `Data/Audio/audio_clips.json` + `Data/SceneDefs/*.json`（defaultSurfaceType）+ `plans/26.11.3 声音系统事件驱动改造计划.MD`（含状态）+ PROJECT_CONTEXT.md（§3 新条目 / §9.2 链路重写）

## Update Log (2026-11-03)
- **AI 问题修复计划 26.11.2 全部完成并关闭（2026-11-02 起实施，按 `plans/26.11.2 AI问题修复计划.MD`）**：
  - Step 0 口径核对：删除死配置 activationThreshold / startupTooLateBase，修正 docs/AI系统说明.MD 三处描述漂移
  - Step 1/1b/1c 防御可达性门（问题一"远距离挥空也防御"）：物理口径 `(maxReach+前冲位移+bodyReachAllowance)×1.05` 远端 + `minR−allowance` 近端死区；bodyReachAllowance 经 Step 1c 复测重校准 0.45→0.7（尖端擦身实证）；新增自身闭合法则（closure=currentSpd×timeUntilActiveEnd，≤0.3m）+ `[AI-Diag] COMBAT` 命中事件日志 + `defenseGate REJECT` 观测
  - Step 2 committedScoreThreshold 仲裁（问题四"0 分 dodge 平局塌缩"）：committed 候选（attack/dodge/guard/throw）score ≥ 阈值才留池，positioning 不受约束，无达标候选 → 原地待机；新增 `[AI-Diag] commitArbitration:`
  - Step 3 holdTimeout 语义重构（问题三"永久超时"）：超时改为周期性（同时重置 holdCommitStart），`minHoldPeriodMs: 400` 下限兜底 baseAggression=1.0 合法边界
  - Step 4/4c/4d 近距带治理（问题二"近距只攻不退"）：4A 近距 attack rangeFactor 线性衰减（锚定单招射程带，`nearDecayFloor: 0.5`）；4B retreat 中间档（挂 closestMinReach×1.1）；4c 失败驱动脱离——`#attackFailBudget` 预算制（每近战招失败计数，全部达 attemptsPerAttack 才触发，"武器库轮一遍再拉开"）+ 4s 锁存 + boost 外缘线性衰减防抽搐 + 退离线由 posture.attackMultiplier 插值（不新增参数）；4d 仲裁阈值按角色 attack.baseWeight 量纲归一化（钳 [0.25,1.5]）——修复 manatarms（baseWeight=0.10）攻击候选池结构性为空导致的无限 hold
  - Step 5 dodge i-frame 资格门：`timeUntilHit < escapeLatency → dodge 0 分`（escapeLatency：idle→0 / 自身攻击→KB timing 剩余时长），`[AI-Diag] dodgeGate REJECT`
  - Step 6（6a 截击可行性门 / 6b guard 早开豁免）：经分析定性为防御时机门 reflexOffset 每 tick 重抽导致的随机反应分布（约 23% 开门概率），非缺陷——用户决定不修，转计划 §8 观察项（判据：COMBAT HIT 中 opp startup 期被打断的受伤频率）
- **涉及文件**：AIController.js（可达性门 + closure + 仲裁 + holdTimeout + 近距衰减 + 失败脱离 + dodge 资格门）+ CombatMemory.js（miss 计数 3s 衰减清零）+ AITuning.js（删 2 死配置 + bodyReachAllowance 0.7 + minHoldPeriodMs + nearDecayFloor + midTierAnchor）+ docs/AI系统说明.MD + plans/26.11.2 AI问题修复计划.MD（已关闭）

## Update Log (2026-11-01)
- **刀光结束效果落地（半透明 + 起点向终点渐隐消散，按 `plans/26.11.1 刀光结束效果计划.MD`，全部完成）**：
  - 材质路线（E1/E2）：逐顶点 alpha（`VertexData.colors` A 通道，RGB 占位 1 色相走 emissive）——emissive + diffuseColor=Black 下 A 通道实测生效（`mesh.hasVertexAlpha = true`），未触发 fallback；alpha 统一出口 `_applyVertexAlphas()` = 基础渐变（BASE_ALPHA_ROOT=0.0 / TIP=0.64）× 整体系数 GLOBAL_ALPHA × 消散因子
  - 消散状态机（E3/E4/E6）：`hide()` 改启动消散（幂等，D8 预留入口兑现）——透明分界线从起点向终点扫除（DISSOLVE_MS=120 / FEATHER=0.18，smoothstep 羽化），几何冻结原位；`CombatCharacter.fixedUpdate` 无条件 `trailRenderer.tick(dtMs)` 推进（isDead 早退之前，非消散直接 return）
  - **E5 决议修订（实施发现）**：消散终止守卫从"clip 变化"移至"update() 采到新 marker"——攻击结束进 idle 后 clip 必然变化，原方案会在消散第一帧就清场
  - 计划外新增：debug 采样点接入 X 键（`Scene._applyDebugVisible` → `setCollisionVisible` → `TrailRenderer.setDebugVisible`）；顺带修正 PROJECT_CONTEXT §6 既有偏差（debug 总开关实为 X 键，原文误写 C 键）
- **涉及文件**：`scripts/Components/TrailRenderer.js` + `scripts/Enties/CombatCharacter.js`（一行挂点）+ `scripts/Enties/CharacterBase.js`（一行转发）+ `plans/26.11.1 刀光结束效果计划.MD`（含落地记录 §10）+ PROJECT_CONTEXT.md（§3 刀光条目 / §6 debug 开关 / §9.2 采样链路）

## Update Log (2026-11-01)
- **刀光系统几何阶段落地（Step 0~5，按 `plans/26.10.31 刀光计划.MD`）**：
  - 渲染层：`scripts/Components/TrailRenderer.js`（新）——自建 VertexData ribbon（不用 TrailMesh，D1）+ Catmull-Rom 细分（SUBDIVISIONS_PER_SEGMENT=10）+ 双点连线刃向作截面方向 + TRAIL_COLORS 纯色；peek-ahead 进最后 marker 帧显示，取样帧结束即消失（v1 消失规则）
  - 采集层：`scripts/Enties/CombatCharacter.js`——每角色一个复用实例（D5），`_updateTrailRenderer` 按 §5.2 世界空间换算（采集时应用 facing，D4），enterState hide 兜底；debug 开关 `TrailRenderer.DEBUG_POINTS`（青色采样点，默认开）
  - 扫描管线：`scripts/tools/extract_collision_boxes.ps1` 加 `-TrailMarkerPng`（#00FFFF 连通域只出质心不做 OBB，minPixels=2，cx 升序，单帧 >2 警告）；collider.json 新增 `frames[].trailMarkers` 与 `source.trailMarkerPng`
  - 数据：`Data/TrailColors.js`（新，slash #FFE9A8 / thrust #FF7A45）；`Data/TrailMarker/longswordman/longswordman_zornhut.png` + 重扫验证（width 与像素距逐位吻合，trajector=slash 轨迹正确）
  - 语义修订（计划 §2.1/§5.2/§5.4/D8 已同步）：双点连线方向 = ribbon 截面方向（刃向，非轨迹法向）；消失规则由"离开 state 隐藏"改为"取样帧结束即消失"
- **遗留**：quart trailmarker 资产待画（画完按 zornhut 同款命令重扫）；下一任务 ③ 沿轨迹渐隐（顶点 uv.u 已预留 t∈[0,1]）
- **涉及文件**：`scripts/Components/TrailRenderer.js`（新）+ `scripts/Enties/CombatCharacter.js` + `scripts/tools/extract_collision_boxes.ps1` + `Data/TrailColors.js`（新）+ `Data/TrailMarker/longswordman/`（新）+ `character_demo.js`（TEMP 假数据清理）+ `plans/26.10.31 刀光计划.MD`

## Update Log (2026-10-30)
- **投掷物斩落判定修复（远距离 AI 判断偏差排查）**：
  - 现象：远距离投掷时 AI 假动作——挥 swing 斩不到弹道上的 dagger 反被砸中；dodge 在 tti 远超动作时长时仍提前 commit
  - 根因（日志实证）：`#scoreCutForProjectile` 的 distanceAlignment 用 `critDist ≤ maxReach` 判覆盖，假设"从身体到 maxReach 实心圆全覆盖"，忽略 weaponbox 实际只存在于 `[minReach(贴脸死区内缘), maxReach]` 外侧带。实证：swing minReach=1.45，AI 在 3.28m 决策，dagger 穿过剑带发生在 startup 期间（t≈115~305ms），weaponbox 激活（420ms）时刀已进死区（0.76m）→ distAlign 虚标 1.0、score 0.691 白挥挨打
  - 修复：distanceAlignment 改带状判据——窗口穿越带 `[distAtEnd, distAtStart]` 与覆盖带 `[minReach, maxReach]` 求交集（distAtStart < minReach → 0；distAtEnd > maxReach → 线性衰减；否则 1.0）。reactive 与 preemptive 共用此函数同时生效
  - 可斩窗口公式：commit 距离 ∈ [minReach + v·startup, maxReach + v·startup]（swing+dagger ≈ [4.0, 5.1]m）
  - 新增诊断日志：`[AI-Diag] projDodge:`（band/surplus）+ `[AI-Diag] projCut[reactive]:`（projBand vs boxBand）+ preemptive_gate 增强（releaseRemaining/distErr）+ `[ProjectileResolver] nearMiss`（逐帧挥空几何，debugTrace 门控）
  - Game.js CombatSystem debugTrace 临时 true（验证用，可回 false）
- **遗留待办（BACKLOG.md 同步）**：① reactive dodge 过早窗口（early-decay 段仍拿分，候选修法 dodgeTooEarlySpan 收窄或 hold 等待保底）② preemptive 距离预测未扣 releaseRemaining ③ #findBestSlashForProjectile 恒选列表第一个（tie-break 缺失）
- **涉及文件**：AIController.js（#scoreCutForProjectile 带状判据 + 三处诊断日志）+ ProjectileContactResolver.js（nearMiss）+ Game.js（debugTrace）+ docs/AI系统说明.MD + plans/BACKLOG.md

## Update Log (2026-10-26)
- **防御型角色无限 hold 修复全部落地**：按 `plans/26.10.25 防御偏好型人物无限hold问题修正计划.MD` v3 执行
- **根因定位（上轮 Step 2 失败复盘）**：
  - 距离模型用 maxEffReach(3.52) 作 hold 上界 → 覆盖几乎所有战斗距离
  - holdScore 固定 0.15 不乘 posture multiplier，而 attack 被 baseWeight(0.10) × attackMultiplier(0.60) 双重压制到 0.06~0.10
  - posPlan hold bonus (+0.08) 和 throw_windup hold 保底 (+0.05) **无条件叠加**——上轮收紧 hold 上界到 3.14 后，3.14~4.16 区间静态 hold 无资格但 posPlan 仍加 0.08 压制 attack 和 clash seeker（上轮 Step 2 失败的直接原因）
- **距离模型重构**：
  - 新增 `#getIdealEffReach()` 取所有攻击 per-attack 有效射程**中位数**（Manatarms ≈ 2.73）替代 maxEffReach 作 positioning 锚点
  - approach/hold 资格上界 → `idealEffReach × 1.15`（缩窄 hold 区间）
  - retreat 近距门槛 → `idealEffReach × 0.4`；closestMinReach 保留为物理贴脸绝对底线
  - holdScore = `Math.min(0.15, 0.15 × attackMultiplier)` —— Manatarms attackMult=0.60 → holdScore=0.09 ≈ attack 基础分 0.09，jitter 后偶尔 attack 赢；aggression 型封顶 0.15 不受影响
- **hold 超时强制打破机制**：
  - 新增私有字段 `#holdCommitStart` 追踪连续 hold commit 的时间戳，非 hold commit 自动重置
  - 新增 `#getMaxHoldMs()` = Σ attack.animation.totalMs × (1 - baseAggression)
    → aggression=0.25（Manatarms）≈ 1500ms；aggression=1（侵略型）= 0ms
  - 超时后 holdScore 强制归零，attack 或 approach 自然赢
- **上轮失败根因修复**：
  - posPlan hold bonus / throw_windup hold 保底 均加 `holdScore > 0` 资格门控
  - 静态 hold 无资格（holdScore=0）时不凭空加分 → clash seeker 恢复正常
- **已回退的尝试**：
  - smoothstep 曲线化 hold 分数：衰减过快，dist=2.00 时 holdFactor=0.448 → holdScore=0.067 < attack 基础分 0.090，AI 疯狂出招视防御型设定如无物，已回退为封顶设计
  - `#getMaxHoldMs()` 旧版残留（用 tuning.hold.maxHoldMs）导致 JS 语法错误 "getter and setter for private method should either be both static or non-static"，回退时必须彻底删旧代码
- **回归验证**：Rabble 侵略型 tavern room 无异常；hold 超时 1.5s 后自动归零
- **文档同步**：`docs/AI系统说明.MD`（头部时间戳 + #scorePositioning 公式代码块重写 + hold 封顶 + holdTimeout + 资格门控完整链路）+ `PROJECT_CONTEXT.md`（AI 系统条目补 idealEffReach 提及）
- **涉及文件**：AIController.js（#getIdealEffReach + #getMaxHoldMs + #holdCommitStart + #scorePositioning 重写 + #executeCommitted hold 追踪）+ `plans/26.10.25 防御偏好型人物无限hold问题修正计划.MD` v3 + `docs/AI系统说明.MD`

## Update Log (2026-10-25)
- **Clash Seeker（主动寻求拼刀）全部落地**：按 `plans/26.10.22 防御缺口补完计划.MD` Step 1-4 执行
- **系统级 tuning**：`Data/AITuning.js` 新增 `attack.clashSeeker = { baseBonus: 0.25 }`
- **AIController 改动**：
  - `#checkClashSeekerEligible`（6 项资格检查）+ `#computeClashSeekerBonus`（urgency×baseBonus×knob → 加分）两个独立私有方法
  - 硬门控阶段（`distance > maxRange → return 0`）提前做 clash 资格检查 → 合格候选**放行** + 诊断输出；不合格候选原路径 return 0
  - 加分在 preemptive/threat/vuln/feedback/repetition/startup 所有常规因子**之后**追加，独立于 rangeFactor 衰减
  - oppAtkWindow 变量提前到硬门槛之前（原在 preemptive bonus 分支内），让资格检查能使用
- **AI 行为**：Manatarms（`clashSeekerWeight=1.0`）在 opp 刚 startup 时主动选 smash（heavy）来 intercept 对手的 heavy attack（如 zornhut），触发 Phase 1 attack-vs-attack clash_tie → 双方 freezeImpact，Manatarms 不扣血
- **smash 资产级治理**（修复 clash 被 shield_broken 抢走的路径）：
  - StateGraph `attackActiveFrames: [1, 2]` → `[2]`（Frame 1 资产里没有 weak_blade，声明 active 是错的）
  - CollisionMask `manatarms_sword_smash.png` Frame 2（第三格 x=256~384）擦掉 hitbox（黄 #FFFF00）和 strong_blade（红 #FF0000）像素，只留 weak_blade（橙 #E37800）+ pushbox（绿）
  - **禁止直接手改 collider.json**（脚本生成物），必须用 `scripts/tools/extract_collision_boxes.ps1` 重新扫描
- **ContactResolver 调试日志治理**：
  - 6 处裸奔 `console.log`（P1-attack-vs-shield / P1-block-result×2 / P1-clash-check / P1-clash-tie / P2-hit）全部收归 `#trace()` 方法，受 `this.debugTrace` 开关（默认 false）统一控制
  - clash-check / clash-tie 原注释写"额外输出一份到 console.log 不受 debugTrace 限制"的重复行已删除（`#trace()` 版本已在）
- **Manatarms 个性化参数调整尝试（需求 1，backlog B7 根因未修）**：
  - 尝试 `baseAggression:0.25 / attack.baseWeight:0.10` → attack 分数 < holdScore(0.15) → AI 全程 hold 定住
  - 根因：`smash.minReach = 0.00` → `closestMinReach = 0` → positioning hold 区间覆盖 `(0, maxEffReach]` 全程，retreat 阈值退化为 `distance ≤ 0.3`（贴脸才退）
  - 结论：先修 B7 根因（closestMinReach 退化），再调个性化参数才有意义
- **Backlog B7 closestMinReach 退化**（`plans/BACKLOG.md` 新增条目）：
  - 候选方案 A：配置层给所有 attack 补合理 minReach（smash 0.5，quart/reverse_quart 保持 1.03+）
  - 候选方案 B：代码层 closestMinReach 排除"近距离 × 长 startup"攻击
  - 候选方案 C：新增 `AITuning.attack.nearStartupPenalty`——近距离时乘 startup ratio 扣分
- **文档同步**：`docs/AI系统说明.MD`（§1 时间戳 / §2 文件结构 / §5 #scoreAttack 链路加 clash seeker / §6 aiProfile knob 表加 clashSeekerWeight / §8 日志 grep 加 Resolver-Diag）+ `docs/战斗规则说明.MD`（§2.2 资产级治理路径 / §3 Phase 1 加 AI Clash Seeker 说明）+ `PROJECT_CONTEXT.md`（§3 ContactResolver + AI tuning 说明）
- **设计参考**：`plans/26.10.22 防御缺口补完计划.MD`、`plans/BACKLOG.md`
- **涉及文件**：Data/AITuning.js + AIController.js + Data/StateGraphDef/ManatarmsSword.json(attackActiveFrames) + Data/CollisionMask/manatarms_sword/manatarms_sword_smash.png + scripts/Systems/ContactResolver.js + Data/SceneDefs/ep1_tavern_hall_night.json(manatarms aiProfile) + docs/AI系统说明.MD + docs/战斗规则说明.MD

## Update Log (2026-10-21)
- **ManatarmsSword 角色接入 + 盾牌破盾机制 + AI 被动守卫识别全部落地**：按 `plans/26.10.20 ManAtArms人物接入计划.MD` 执行
- **战斗规则**：ContactResolver 新增三阶段判定 hitbox→weaponbox→shield。`guardType: "shield"` 可被 `trajectory=slash && weight=heavy` 打破（shieldBroken），同时触发 stunned 硬直；stunned 期间 shield 消失（状态级 `passiveShieldDisabled: true`），可被正常 hit 扣血
- **Character 状态级守卫开关**：CombatCharacter `passiveShieldDisabled: true` 配置字段——仅在指定状态下 config 级 guardType 不生效，其他状态保持原 shield 逻辑
- **AI 被动守卫 profile**：AIKnowledgeRegistry 扫描完成后，若角色无任何 guardActive 状态但 config 级声明 guardType，自动生成标记为 `passive:true` 的虚拟 guard profile。AIController 从该 profile 读取 guardType，通过 ContactResolver.evaluateInteraction 判定当前对手攻击是否可被自身盾牌格挡，对 threatPenalty 做条件减免（可格挡时减至 10%）并调整 retreat 阈值。Manatarms（config 级 `guardType:"shield"` 无原生 guard 状态）自动生效；LongSwordMan、RabbleStick 等其他角色行为完全不受影响
- **AIController 幻影射程 bug 修复**：`#getMeleeMaxEffReach()` 原公式 `maxReach + maxFwdBoost + rangeBuffer`（max 分离）错误，导致像 Manatarms（quart maxR=2.71 disp=-0.38，smash maxR=1.83 disp=-1.38）这样的角色 maxEffReach 被虚高到 4.29 world，AI 以为远在 maxEffReach 内而原地 hold 不动。正确公式：`Math.max(...attacks.map(a => a.maxReach + (-a.activeDisplacement))) + rangeBuffer`
- **consecutiveAttackUsage 跨 positioning 累积**：AIController 在 positioning commit（hold/approach/retreat）时不再 reset/null consecutiveAttackUsage counter，让 repitition 罚分能跨 positioning 持续累积。修复了 Manatarms 等角色在近距离狂出同一招不换招的反馈锁死——counter 只有在不同 attack stateName 时才自然重置。对 Rabble 无副作用（不同 stateName 自然重置）
- **资产与配置**：新增 ManatarmsSword StateGraph（quart/reverse_quart/smash/clash/stunned）+ clank/stunned 动画 atlas & collider；ep1_tavern_hall_night 场景 enemy 替换为 manatarms_sword + aiTuningOverrides instance 级调优（repetitionCostRate/Max、preemptiveBonus 等）
- **工具链**：extract_collision_boxes.ps1 新增 `-PushBoxPng` 参数支持 pushbox 扫描，PushboxResolver 从 snapshot.boxes 过滤 type=="pushbox" 做角色间分离
- **涉及文件**：ManatarmsStateGraph.json + AssetManifest.js + CharacterFactory.js + ContactResolver.js + CombatSystem.js + CombatCharacter.js（passiveShieldDisabled + getCombatSnapshot）+ AIKnowledgeRegistry.js（被动守卫 profile）+ AIController.js（selfGuardType + #getMeleeMaxEffReach + consecutiveAttackUsage）+ ep1_tavern_hall_night.json（instance override）
- **设计参考**：`plans/26.10.20 ManAtArms人物接入计划.MD`、`plans/commits_detailed/26.10.21 引入ManAtArms和盾牌机制及相关AI系统扩展.MD`

## Update Log (2026-10-18)
- **单场景多战斗重构（阶段 A+B）全部落地**：按 `plans/26.10.16 单场景多战斗重构计划.MD` 执行，prologue 场景正式拥有两场必选战斗（tutor 教学 + react 主线），无全局单例残留
- **阶段 A 核心交付**：新建 `scripts/Systems/BattleSession.js`（createBattleSession 严格 1v1 校验 + 每场独立 session 对象，绑定 playerId/opponentId/battleDef/enterSequence/exitSequence/retryCheckpointSpawnId）；Scene 初始化去除第一个 trigger 推断全局镜头参数（stageBounds 改 BattleMode.enter 时应用，duelCamera 改 ExploreMode 在入场前应用本场值）；Scene 去除 `_rabbleControllerBound` 全局锁 → 每敌人独立 controller（`Scene._initEnemyController` 替代旧 `_initRabbleController`）；`DuelCameraRig.applyConfig(cfg)` 只接受有限 number 键，Scene 与 BattleMode 间零参数污染
- **阶段 A 接线**：ExploreMode trigger 命中后经 `createBattleSession()` 构建，多 trigger 重叠取距离最近；写入 `context.pendingBattleSession`；TimelineSequencer duel blend 中心点/Y baseline/fighterDistance 改从 session 实时读取；BattleMode `enter({session})` 保存 `this._activeSession`，player/opponent/CombatSystem/ProjectileManager 全部从 session 取，不再按数组位置猜身份；exit 清理 active + pending + 本场投掷物
- **checkpoint 两类语义分离**：入场前 `trigger.checkpointSpawn` → retry checkpoint；胜利后**仅当** `onVictory.checkpoint = {spawnId, useHeroPos?}` 显式声明时 → 进度 checkpoint；隐式首键推进删除；为四场现有 BattleDef 补上与其旧隐式值完全相同的显式策略
- **阶段 B 核心交付**：prologue enemies `enemy_1` 拆为 `rabble_react`（主线，pos x=3）+ 新增 `rabble_tutor`（左侧教学，pos x=-20.5，无 scenarioMin 门槛开场即生）；SceneDef trigger 新增 `type=sequence`（`cs_charlotte_in_position`，pos x=-15，scenario 102~104 有效，播放 `prologue_charlotte_in_position` sequence 把 Charlotte moveActorTo 到 altar 附近并 idle 锚定）；新建 `Data/Sequences/prologue_charlotte_in_position.json`
- **BattleDef enterSequence 优先语义**：ExploreMode `#resolveEnterSequence` 改为 BattleDef.enterSequence → SceneDef 默认 enterBattleSequence → 代码 fallback 三级优先级；tutor 战斗在 BattleDef 上写简化 override（hero draw + camera blend + switchMode battle，跳过 companion.retreat 轨道）；react 主线回退 SceneDef 默认（含 Charlotte 向左撤退 2s 至 stageBounds minX 外）
- **AI 实例级配置通道**：`Scene._buildInstanceAiTuning(entityDef)` 深拷贝全局 AITuning → 深合并 `aiTuningOverrides`（叶子键含 defense.activationThreshold/activeBase/startupTooLateBase/reflexMaxMs/retreat.normalThreat、projectileDefense.dodgeBase/cutBase 等）→ 挂载 `aiProfile`；新建 `Data/AIProfiles.js`（tutorial / normal / elite / boss 四档 profile knob）；`AIController` 新增 `#extractPostureOverrides` 从实例 tuning 提取 Posture 层 5 个姿态旋钮；attackPreferences/throwPreference/repetitionCostRate 全部走实例 profile 优先 → StateGraph profile 兜底路径
- **tutor vs react 实际差异**：tutor `decisionIntervalMs:200`（反应更慢）+ `aiProfile:{baseDefense:0.25,decayAlpha:0.2,attack:swing×1.5,dash×0.3}` → 中距离 swing 显著偏好、dash 频率压低、防御意愿仅 react 一半；react 主线保持默认 100ms + normal 档 profile
- **生命周期清理**：ExploreMode `#checkSequenceTrigger` 修复重复调用（每帧一次）；companion.retreat 轨道旧硬编码目标点（x=-9）改为 `moveActorByDirection dir[-1,0.1] durationMs:2000`（场景级默认意图，任意战斗都合理，tutor 战斗通过 BattleDef override 跳过）；战败复活 retry checkpoint 由 `trigger.checkpointSpawn` 绑定本场 safe spawn（tutor 战斗 checkpointSpawn=tutor_checkpoint x=-27，复活在 trigger 左侧 1m，转身就回到战斗）
- **设计参考**：`plans/26.10.16 单场景多战斗重构计划.MD`、`plans/commits_detailed/26.10.17 单场景多战斗重构-session抽象.MD`、`plans/commits_detailed/26.10.18 单场景多战斗重构计划-prologue增加教学战，流程调整.MD`

## Update Log (2026-10-16)
- **AI 进攻性投掷（RabbleStick 扔石头）全部落地**：按 `plans/archived/26.10.14 AI-Rabblestick投掷能力计划.MD` Step 1-4 + §10 资产接线
- **决策层**：`#scoreThrow` 以 `kind:"throw"` 进统一 Utility 池（无距离硬编码分支）；距离三区间（近战圈 meleeZoneFactor=0.35 / 甜点 1.0 / 边缘线性衰减）+ 双独立风险（A 释放前被近战打断，最高 0.25；B release 后被斩落 `min(1,flight/cutReady)`，仅 cuttable）+ idle 机会分；终分 ×attackMultiplier×aiProfile.throwPreference；X 键诊断新增 `throws:` 行（gate 失败也输出原因）
- **知识层**：AIKnowledgeRegistry v5，throw profile 增 flight 块；射程用含手部释放高度的真实落地方程 `t=(vy+√(vy²+2gh))/g`（h 取 release 帧 collider root/hand 锚点），×rangeConservatism=0.85；旧 2vy/g 对称弧仅作无锚点兜底
- **装配/弹药**：BattleDef 新增 `combatantConfig[id].throwAmmo`（AI 弹药归属战斗实例），BattleMode 按 id 配对装配 ThrowComponent，projectileType 从首个 throwActive state 派生；持物阶段 sprite 贴图/尺寸改为从 ProjectileDefs 数据驱动（去除 dagger 硬编码）
- **节奏修复（实测驱动）**：throw 动画 ~1050ms 吞掉共享 500ms attackCooldown 导致站桩连扔 → 新增 `AITuning.throw.cooldownMs=3000` 独立阈值，仍共享 lastAttackTime：throw→throw / attack→throw 受限，throw→attack 不受限
- **资产**：RabbleStick StateGraph throw state（projectileType=rock，throwReleaseFrame=5）+ Factory clip + Manifest 三件套 + events(draw=1/release=4) + hand 锚点；ProjectileDefs 新增 rock；TestController 支持 SceneDef entity 级 `testScript` 覆盖
- **接线修正**：`#isCommitted()` 白名单补 throwActive；近战最远有效距离统一口径 `#getMeleeMaxEffReach()`（maxReach+maxFwdBoost+rangeBuffer）
- **当前状态**：DEBUG_INFINITE_AMMO 已置 false；机制代码保留，各战斗 combatantConfig.throwAmmo 暂全部移除，未来按需逐战斗开启

## Update Log (2026-10-12)
- **Phase 5 核心全部落地**：`predictedOpponentEvents[]` 统一预测层 + attack/defense/projectile 评分全迁移 + 攻击意图拆分（PROACTIVE/PREEMPTIVE/PUNISH 三条路径独立可调）
- **B1（opp 招式区分）**：`Situation.opp` 扩展 `{phase, stateName, attackProfile}`，`opp_attack_active_window` 事件带 trajectory 属性区分 slash/thrust
- **B4（近距离打断 throw）**：意外实现——common 基分在 throw_windup 时自然驱动 AI commit attack，hitstun 打断投掷
- **B5（events 驱动 positioning）**：`#buildPositioningPlan(sit)` 遍历 events 计算 moveSpeed=0.4 m/s 约束下（窗口内最多移动 ~15cm）的阈值跨越可行性，输出 recommend=retreat/approach/hold；`#scorePositioning` 根据 plan 微调三候选评分（retreat+0.15 避弹、approach+0.12 压线、hold+0.08+approach×0.5 压饿）；events 为空时完全退化到静态阈值逻辑（零回归）
- **B6（predictionAccuracy 旋钮）**：仍在 backlog，events 层已稳定，随时可接入噪声参数
- 物理边界：moveSpeed=0.4 m/s 下 opp startup 窗口（300-500ms）内 AI 只能移动 ~15cm，positioning 主要作用于阈值跨越（opp reach 边缘退弹 / PREEMPTIVE 边缘压线），不做大范围 reposition
- 涉及文件：`scripts/Systems/AI/AIController.js`（新增 `#buildPositioningPlan` + `#scorePositioning` 接入 plan 参数 + 调用点传 plan）
- 设计参考：`plans/26.10.9 预测能力通用化计划.MD` §4 Post-Phase 5

## Update Log (2026-10-08)
- **投掷物预测-拦截机制（reactive cut + preemptive cut）**：按计划 `plans/26.10.7 投掷物预测-拦截机制计划.MD` Step 1-4 全部落地，Step 5 文档同步完成
- **Step 1 预测链**：`AIController.#buildSituation` 新增 `predictedProjectileTTI` / `predictedProjectileCuttable` / `predictedProjectileDistance` / `throwRemainingMs` 四字段（公式：throwRemaining = startupMs - oppNormTime×totalMs；flightMs = distance/speed×1000；predictedTTI = throwRemaining + flightMs）
- **Step 2 evaluator 重构**：`#evaluateProjectileDefense` 加 `options.overrideTTI` 参数 + `effectiveThreat` 合成对象，无真实 projectile 时也能产出评分；`timingAlignment` 重构为二元判断（tti < activeStart → 0，否则 1.0）——物理语义：weaponbox 先激活就能斩到，不存在 too late；`distanceAlignment` 预测 weaponbox 激活时刻 projectile 距离而非当前距离
- **Step 3 决策接入 + 5 层 gate**：① opp.phase=throw_windup ② predictedTTI≠null ③ cuttable=true ④ flightMs≤820ms（≤4.92m）⑤ throwRemainingMs≤570ms（opp 在 weaponbox 结束前 release）；gate DEFER 时走 reactive path（等 projectile 发射后再斩）；gate VIABLE 时 preemptive cut 候选进 pool 竞争
- **Step 4 throw_windup suppress**：`#scorePositioning` 在 throw_windup + cuttable 时 approach ×0.1 + hold 保底 0.05，AI 原地站住等 reactive；preemptive evaluator 禁掉 dodge（isPreemptive 守卫），避免 commit dodge 锁 300ms 耽误 reactive 时机
- **Step 5 文档同步**：`docs/AI系统说明.MD` 补 projectile defense 全链路（§1 Situation 预测字段 / §2 ProjectileDefs + 6 个方法 / §5 timingAlignment 物理模型 + 5 层 gate / §8 日志关键词 / §10 B4-B6 新缺口）；`docs/战斗规则说明.MD` 新增 §4 投掷物结算（ProjectileContactResolver 管道 + Cut First/Hit Second 两阶段 + 防御有效性表）；`PROJECT_CONTEXT.md` §3 补 ProjectileDefs/ThrowComponent/ProjectileContactResolver 链路
- **迭代中修的 bug**：① 旧 timingAlignment 有 too-early 衰减（tti<activeStart 给折扣）→ 直接 0 ② 旧 distanceAlignment 用当前距离而非预测距离 → 预测 activeStart 时刻 ③ preemptive evaluator 早期产出 dodge → 加 isPreemptive 守卫 ④ gate cutoff=820ms 太宽导致早期瞎 commit swing 挥空 → 加第 ⑤ 层 throwRemainingMs ≤ 570ms 门控
- **物理边界结论**：reactive cut 在 distance 2.5m-6.5m 可靠工作（80%+ 成功率）；preemptive cut 只有 distance ≤ 2.5m 且 throwRemaining ≤ 100ms 才有 1-2 个决策 tick 窗口；极近距离（< 2.5m）reactive cut 物理不可能（flightMs < swing startupMs=420ms），需 BACKLOG B4 拦截 throw（直接打 opp 打断投掷）解决
- **能力 × 偏好 → 性格矩阵（未来统一预测架构方向）**：predictionAccuracy 旋钮（0.0→退化到老 AI 无 projectile 预测 / 1.0→完美 preemptive）+ cutBase / dodgeBase 偏好调性格
- 涉及文件：AIController.js（全部 4 个新方法 + #buildSituation + #makeDecision gate + #scoreCutForProjectile distanceAlignment + #scorePositioning suppress）
- 设计参考：`plans/26.10.7 投掷物预测-拦截机制计划.MD`
- 下一步：Phase 5 统一预测架构（predictedOpponentEvents[] + predictionAccuracy 旋钮）一次性解决 B1（opp 招式区分）/ B4（拦截 throw）/ B5（preemptive strafe）/ B6（预测能力调节）

## Update Log (2026-09-22)
- **AI 多层决策解耦 Phase 0-3 全部落地**：Memory → Posture → Situation → Utility 四层分离架构
- Phase 0（纯计算只 log 不接入）：新建 `CombatMemory.js`（Layer 0，outcomes/pressure/consecutiveMisses + per-state tracking getAdaptation）+ `CombatPosture.js`（Layer 1，1.0-centered multipliers + 500ms tick + low-pass smoothing）+ defender-perspective outcome 映射 + opp miss observer
- Phase 1（接入 Utility）：Posture multipliers 乘入 `#scoreAttack`/`#scoreDefense`；新增 defensiveReadiness 小分支（opp idle 2s+ + pressure>0 时 guard 有分）
- Phase 2（Positioning 升为正式候选）：`#scorePositioning` 返回 approach/hold/retreat 三分数进同一 pool 选最高分（删除 committedScoreThreshold 硬门控 + fallback positioning）；hold 边界对齐 attack effectiveRange（加 activeDisplacement 向前位移）；调平 positioning 基础分低于 attack.baseWeight 保证 attack 正常赢
- Phase 3（Feedback Memory 迁移）：`CombatMemory.onOutcome` 加可选 stateName 参数 → #perStateOutcomes Map per-state tracking → 新增 getAdaptation API；AIController.#scoreAttack 改调 combatMemory.getAdaptation；旧 #computeAdaptationFactor 标记 deprecated wrapper
- AI/ 子目录：AIController + AIKnowledgeRegistry + CombatMemory + CombatPosture 全部移入 `scripts/Systems/AI/`
- Bug 修复：pressure 时间衰减从每帧 ×0.995 改为 ×0.995^(dtMs/500)（half-life ≈ 135s）；oppIdleMs 初始值 performance.now() 确保首帧非 0；opp miss observer 加 `_selfJustHitByOpp` 守卫防误触发 pressure×0.7
- 新建文档：`docs/AI系统说明.MD`（四层架构 + 配置位置 + 调参索引 + aiProfile 指南 + 已知缺口）
- Backlog：`plans/BACKLOG.md` 追加 AI 系统 section（Rabble 草案 profile + B1 不区分 opp 招式 / B2 无 defensePreferences / B3 positioning 只有一维 三个表达缺口）
- 涉及文件：CombatMemory.js / CombatPosture.js / AIController.js（重写 Utility 评分 + #makeDecision pool 选择）/ CombatSystem.js（defender-perspective outcome）/ Game.js + Scene.js（import 路径）/ AITuning.js（保留为 neutral baseline）
- 设计参考：`plans/26.9.21 AI多层决策解耦计划.MD` + `commits_detailed/26.9.22 AI多层决策解耦.MD`
- 下一步：Phase 4 aiProfile 角色级配置落地（StateGraphDef JSON 加 aiProfile → AIKnowledgeRegistry 读取 → CombatPosture 构造时 override tuning），Rabble/教学/精英敌人示例

## Update Log (2026-09-18)
- **版边 Pushback 三轮迭代全部落地**：attacker 在 victim 被推至边界时反向被推离，仅边界场景触发（victim 到边界距离 < 1.0m），开阔地不推；pushback 距离从 victimKnockback × 系数计算（重招远于轻招），非固定值
- 核心链路：CombatSystem hit handler 触判门禁 + 设置 pushback 参数(per-frame + pending 同步) → CombatCharacter._consumePushbackIfReady 逐帧消费 → BattleMode post-combat clamp 兜底边界安全
- 参数外置：`CombatTuning.hit.pushbackKnockbackScale`(2) + `CombatTuning.hit.pushbackTriggerThreshold`(1.0)
- 废弃清理：ImpactMovementResolver 架构整套移除（原边界守恒方案，无条件触发 + momentumDisp 恒为 0，不可行）
- 涉及文件：CombatSystem.js / CombatCharacter.js / TimeControlComponent.js / Data/CombatTuning.js
- 设计参考：`plans/26.9.17 版边pushback momentum增强计划.MD` + `commits_detailed/26.9.18 版边攻击pushback.MD`

## Update Log (2026-09-16)
- **Bug 3 修复：AI 攻击被 hit 打断时无 outcome 回传**（Feedback Memory 闭环最后一环）
- 根因：CombatCharacter.fixedUpdate 先于 CombatSystem.fixedUpdate 执行，takeDamage() 直接触发 enterState("hit") 绕过了 miss 检测的 `oldAttackActive && !newAttackActive` 条件，AI committed attack 在 startup 阶段被 hit 打断时永远不产生 outcome
- 修复方案：CombatSystem hit effect 段、takeDamage 之前新增 target 中断检测（检查 attackActive + isCurrentAttackResolved()），写入 outcomeMap(outcome="interrupted") 并提前缓存 targetState（dispatch 时读实时值已是 "hit"）；dispatchOutcomes 解构补全 targetState 字段并优先读缓存
- 新增：CombatCharacter.isCurrentAttackResolved() 公开方法（排除已命中假阳性）；AIController.#FAIL_OUTCOMES 加 "interrupted"
- 实施期修复：Step 4 只改了 dispatch 调用行漏改解构行导致 targetState 字段缺失 + entry 变量未定义 → TypeError 被吞导致 outcome 不回传；本次一并补全
- 附带清理：AIController.js 8 处裸写 dbg console.log
- 设计参考：`plans/archived/26.9.11 AI模式化问题/26.9.16 攻击被中断结果回传设计.MD` + `commits_detailed/26.9.16 截击结果回传.MD`

## Update Log (2026-09-15)
- Feedback Memory Step 1-4 全链路调试 + bug 修复
- Bug 1：oppThreat 在 recovery 阶段未乘 rangeFactor 和 oppMaxReach，基值 0.1→0.4（AIController.js L250-290）
- Bug 2：attack threatPenalty 条件 `active` → `phase !== none`（AIController.js L483-488）
- activeDisplacement 多段非0修复：原逻辑取最后一段过渡为起点，漏算中间段（如 `[0,1,1,0,1,1]` 只加最后一段），改为累加所有非零段
- Repetition Cost 连续同招惩罚：2次-0.06 / 3次-0.12 / 4次及以上-0.18（封顶）；非攻击动作打断重置
- Success 累积封顶 `successMaxCount ?? 3`，防单次 hit 永久拉高分
- continuity/reactionVariance 降级：避免 AI 决策过于抖动
- 日志清理：统一前缀 `[dbg-ai-thrust-react]`
- 设计参考：`commits_detailed/26.9.16 AI重复出招问题,招数启动时间评分.MD` + `plans/archived/26.9.11 AI模式化问题/` 下四份 Feedback Memory 设计稿

## Update Log (2026-09-08)
- AI 距离重平衡落地：`AIController.js` 重构防御评分与定位逻辑
- 统一范围常量：新增 `this.rangeBuffer = 0.2`，替换三处硬编码（attack 有效阈值、positioning hold 边界、debug 蓝圈）；删除 `approachReachMargin`，**mobility boost 不再扩大 rangeBuffer**（原来 0.5 → 1.0 反效果），AI 冲得更近而非停得更远
- 注入距离模型：`#buildSituation()` 新增 `preferredCombatRange = selfMaxReach` 与 `distanceError` 字段
- 防御评分基数拉平：active 0.85/0.85、startup 0.65/0.65，消除 dodge 天生 +0.1 优势；parry +0.2、thrust guard -0.5 保留
- **Distance Consequence 评价**（核心新增）：`#scoreDefense()` 根据防御动作 displacement 预测 `predictedDistance = current + displacement`，计算 `errorNow → errorAfter` 变化，±0.25 限幅调整评分。效果：完美距离附近 guard 占优（dodge -0.18），贴脸过近时 dodge 合理胜出（dodge +0.12 拉回 preferred range）
- 遗留硬编码修复：`oppThreat` 的 `oppReach + 0.3`、`oppVulnerable` 的 `selfMaxReach + 0.3`、debug 蓝圈 `maxReach + 0.5` 全部统一为 `this.rangeBuffer`
- 设计参考：`plans/AI_Combat_Distance_Guideline.md` + `plans/AI Combat Distance Rebalance 实施计划.MD` + `commits_detailed/26.9.8 AI 距离重平衡.MD`
- 文档同步：无（改动全在 Decision 层，不产生新规则/概念）

## Update Log (2026-09-07)
- Rabble Stick Post-Defense Mobility trait 落地：首个 characterTraits 数据驱动防御后奖励的用例
- 架构：`StateGraph.characterTraits` → `ContactResolver defenseSuccess 事件`（parry/guard_block/dodge 均触发）→ `CombatSystem trait 分支` → `markPostDefenseMobilityPending()`（pending tag，过渡到非 restricted 状态时激活为 timed tag）→ `CharacterBase._collectSpeedModifiers()` 统一消费
- 参数：durationMs=500、speedMultiplier=1.5、无冷却、重复触发刷新；pending 机制解决 dodge 有 frameSpeeds 期间 mobility buff 无效的 timing 问题
- KB 版本 hash 新增 characterTraits 序列化，保证 trait 数据变化时自动重扫
- 实现期修复：CombatCharacter dodgeActive 状态改为保留 hitboxes 但标记 `invincible: true`（ContactResolver 能检测到 dodge 成功，同时保持无敌）
- 设计参考：`plans/archived/Rabble Stick Post-Defense Mobility 设计计划.MD` + `commits_detailed/26.9.7 Rabble Stick Post-Defense Mobility 实现.MD`
- 文档同步：`scripts/Systems/AIKnowledgeRegistry.js` KB schema 新增 characterTraits 扫描字段

## Update Log (2026-09-05)
- AI 决策系统从「距离分段 + 随机选招」升级为「局面感知 + Utility 评分 + Action Commitment」
- 三层分离落地：Knowledge（AIKnowledgeRegistry 扫描 StateGraph 构建 profile）、Rules（ContactResolver.evaluateInteraction 纯规则查询，AI 不硬编码克制）、Decision（AIController 评分选动作）
- 新增组件：`#buildSituation()`（局面采集 distance/oppPhase/oppThreat/oppVulnerable）、`#scoreAttack()`、`#scoreDefense()`、`#executeCommitted()`、`#executePositioning()`
- Action Commitment：攻击/防御动作完整执行后才重决策（不被对手反击窗口打断），每 100ms tick 触发
- KB 扩展：AIKnowledgeRegistry 新增 `dodges[]` / `guards[]` 扫描，攻击 profile 新增 `trajectory` / `weight` 克制字段
- 调试 API：`Game.kb(characterId)` / `kbAll()` 导出 AI 知识档案
- 设计参考：`commits_detailed/26.9.5 AI决策升级.MD` + `plans/archived/AI 战斗决策强化计划.MD`

## Update Log (2026-09-02)
- TimelineSequencer 新增 2 种动画帧控制 clip：`pauseAnimation` / `resumeAnimation`（event clip，纯 FrameAnimationComponent 层冻结帧推进）；command clip 新增可选 `pause` 字段（进态后立即 pause）；§5.15 setVisibility 已于此前落地（当前共 17 种 clip）
- `command+paused` 典型场景：sequence 专用一次性动画（状态图 `loop: false` + 空 `transitions`）在第一帧等待显式播放——`{ "type": "command", "atMs": 0, "command": "CS_turnaround", "pause": true }` 进态后停在首帧，后续 `resumeAnimation` 触发播放
- `pauseAnimation` / `resumeAnimation` 典型场景：动画已在播放中，临时冻结若干毫秒再继续——`{ command: sleep atMs:7400 } → pauseAnimation atMs:8400 → resumeAnimation atMs:9400` 让 sleep 第二帧停 1 秒；帧暂停期间 `timeInFrameMs` 不累积，resume 后从中断点继续计时
- FrameAnimationComponent 新增 `_paused` 字段 + `pause()` / `resume()` / `isPaused` getter；`fixedUpdate` 入口加 `if (this._paused) return` 早退；CharacterBase.fixedUpdate 不改——`animation.fixedUpdate` 已经自己负责跳过帧推进，CharacterBase 上层逻辑正常跑（_consumeTransition 也正常跑，但 normalizedTime 不变所以依赖它的 transition 条件自然 freeze）
- **关键设计决策**：pause 不改写 CharacterBase 层。`enterState` 内部调 `animation.play()` 会重置 `_paused = false`，所以 pause 期间如果发生状态切换，pause 自动解除——不会出现"某个状态还挂着 pause"的脏状态
- 浏览器缓存坑：新 handler 加入 ACTION_HANDLERS 后若页面不硬刷新，`_getHandler` 返回 null，handler.start 根本不会被调，表现为"clip 没生效"——排查第一步永远是 Ctrl+Shift+R
- 文档同步：`docs/TimelineSequencer User Guide.md` §5.1 command 补充 pause 字段 + §5.16 pauseAnimation + §5.17 resumeAnimation + §10 已知限制第 10/11 条 + §9.2 排查表加行

## Update Log (2026-08-15)
- Companion 目标采样落地：新建 `scripts/Systems/WalkAreaSampler.js`（静态 `sample(x,y,walkArea,blockers,{padding,agentX,agentY})`，三步算法：walkArea clamp + blocker 迭代推离 + 二次 clamp），对标 Unity `NavMesh.SamplePosition`。解决两个现象：①玩家紧贴障碍物左侧时 raw target 落在障碍物 AABB 内 → companion 走过去被 resolveMovement 推开 → 永远 `absDx > followStop` 卡在 walk 状态；②玩家走到 walkArea 右端时 raw target 超出 `walkArea.maxX` → companion 被 clamp 回边界 → 同样永远到不了 target。`FollowingBehavior.update` 在算 dx/dy 前对 raw target 走一次 sample；`ExploreMode.fixedUpdate` 把 `walkArea` 和 `staticBlockers` 塞进 controller context。player 不进 `staticBlockers`（不改 §10.3 物理推开行为），只在 sample 阶段临时拼进 `sampleBlockers` 软处理，避免 target 落在 player 身上。padding 取 npc 自身 AABB 半宽，保证到达 target 时 AABB 不重叠。实施期发现并修复震荡 bug：sample 推离时若某轴正负方向穿透距离并列（player 在 walkArea 右墙 + rawTargetY = player.y 居中），固定推到一侧会让 Charlotte 需穿越 player 走到另一侧，与 Separation 软避让冲突导致原地在 Y 方向踏步；修复方式是 sample 接受 `agentX/agentY` 参数，并列时按 agent 当前所在侧选推离方向。设计稿 `plans/Companion 目标采样（WalkAreaSampler）设计.MD`。遗留 §7.1 auto-braking（路径阻断卡死）、§7.2 双向跟随方向校验未做

## Update Log (2026-08-14)
- Companion 碰撞与避障设计归档：`plans/Companion 碰撞与避障设计.MD` → `plans/archived/Companion 碰撞与避障设计.MD`。Step 1-4 全部实现：Charlotte 同时进 `dynamicActors` + `staticBlockers`（`isBlockingNow()` 基于 `_isFollowing` 动态控制）、`resolveMovement` 加 self-exclusion 防自阻、`FollowingBehavior` 双轴 (X+Y) 跟随 + Y 轴 Separation（`sepDirY` 带 hysteresis）、debug mesh 挂 `entity.root` 跟随移动、occupancy `h` 由 24 调为 16 + `extract_rootmotion_occupancy.ps1` 加诊断日志并修正扫描路径为 `Data/RootMotion`。遗留 §10.3「Charlotte following 移动中被玩家挡」未实现（player 未进 blockers）。详见 `commits_detailed/26.8.14 companion避障行为.MD`

## Update Log (2026-07-31)
- Phase 3（Render 插值）落地：`CharacterBase` 新增 `renderTransform`（previous/current 双快照）+ `supportsRenderSampling` 标志 + `_renderTransformSynced` 状态位 + `snapshotRenderTransform`/`restoreRenderTransform` 方法；`Scene.fixedUpdate` 在 `gameModeManager.fixedUpdate` 前后调 restore/snapshot（覆盖 walkArea clamp + pushback 等后置 position 写入）；`Scene.updateRender` 重排为 `sample → _interpolateEntities(renderAlpha) → mode.updateRender → camera.update`（保证相机读到插值后位置）；`TimelineSequencer` 的 `moveActorTo`/`moveActorByDirection` start/end 配套设 `supportsRenderSampling` + end 重置 `_renderTransformSynced`（避免从 sequencer 前过期快照 lerp 跳变）；`_resetControlledActors` 同步重置两标志位。设计稿 `plans/统一时间源与 Render 采样架构设计.MD`，实现偏差见 `commits_detailed/26.7.31 统一时间源渲染系统接入.MD`
- 统一时间源与 Render 采样架构 Phase 1-2 落地：新增 `FrameClock.js`（全游戏唯一时钟，Hybrid 模型），主循环改用 `advance/stepFixed/refreshRender`；TimelineSequencer + CameraManager 采样化改造（`sample(renderTime)` 纯函数求值，moveActorTo/cameraBlend 改 onEnter/sample/onExit 三段式）；TimeControlSystem 与 FrameClock 正交（参数注入）。设计稿 `plans/统一时间源与 Render 采样架构设计.MD`
- 相机 Blend 时序 bug 修复：`TimelineSequencer.justCrossedEnd` 边界条件 `>` 改 `>=`，解决相邻 cameraBlend 端点相接（blend1.endMs == blend2.startMs）时 overlap 导致 blend2.sample 失效的问题（prologue enter_battle 第二个 blend 不执行、flee 序列下移有概率丢失的根因）
- Mode 切换设计规范落地（设计稿 §6.5）：`switchMode` clip 必须放 sequence 末尾；`BattleMode.enter` 在 sequence 期间跳过 `switchRig`（由 cameraBlend clip 的 endBlend 独占）；`DuelCameraRig.compute` 在 `fighterDistance==null` 时 return prevState hold（窗口期防 drift）
- 文档同步：`docs/TimelineSequencer User Guide.md` §5.3/§5.9 更新时序约定与 switchMode 规范；`PROJECT_CONTEXT.md` §3 加 FrameClock.js、§6 加规范第 16/17 条、§9.2 主循环链路更新
- Phase 3（Render 插值）已落地：Simulation Driven 实体走 `lerp(previous, current, renderAlpha)` 插值路径，Sampleable 实体（sequencer 控制）走 `sample(renderTime)` 直采路径不插值；`supportsRenderSampling` 与 Phase 2 的 `controlledBySequence` 配套（前者控渲染路径，后者控 fixedUpdate 行为，sequencer 期间两者同设/重置）

## Update Log (2026-07-26)
- Audio System 设计稿归档：`plans/AudioSystemDesign.MD` → `plans/archived/AudioSystemDesign.MD`。Step 1-5 全部实现（AudioManager/AudioDatabase/AudioPool/AudioPlayer/MusicPlayer/AmbientPlayer/AudioBus），无后续 Step；原 §8「与 Animation 集成」由新设计稿接管
- 新建设计稿 `plans/AnimationEventSystemDesign.MD`：将动画帧事件机制从 Audio 子系统独立为通用 AnimationEvent 系统，采用三层架构（Animation → AnimationEvent → Presentation Systems），Audio 作为第一阶段唯一消费者。决策点已确认：A1 资源组织（Data/AnimationEvents/<char>/*.events.json sidecar 模式，与 atlas 对齐覆盖单 clip 文件与多 clip 文件两种形态）；B1 新建 AnimationEventBus（与 GameplayEventBus 语义边界分离）；C1 字段名 `type`；D1 `id` 仅作 type 参数；E1 第一阶段 `type === audioId` 简化策略；F1 引入 bus；G1 独立文档；H1 Step 6 拆分为 6a（AnimationEvent 系统）+ 6b（Audio 消费接入）；I1 先 footstep + swing 验证。Schema 统一 `clips` 嵌套形态覆盖战斗角色单 clip 文件与 NPC 多 clip 文件；事件 payload 不携带消费者语义；不引入 `enableHitbox`/`disableHitbox` 类型避免与 `attackActiveFrames` 双源真相
- 文档同步：`PROJECT_CONTEXT.md` §3 音频设计稿路径更新为 `plans/archived/AudioSystemDesign.MD` + 新增 AnimationEventSystemDesign 引用 + 新增 AnimationEvents 资源目录索引；§9.2 链路说明加 AnimationEventBus 节点（待 Step 6a 实施落地）

## Update Log (2026-07-23)
- Audio System Step 3 完成：TimelineSequencer 新增 `playAudio` event clip（设计稿 §7），与 `dialogueBubble`/`moveActorTo` 同级注册到 ACTION_HANDLERS；字段 `id`（必填）/`volume?`/`pitch?`/`bus?`（默认 sfx，Step 5 生效）；默认 `stopOnInterrupt: true`，sequencer 被打断（stop/loop）时调 `audioManager.stop(id)` 停该 id 所有 clip URL；`_onComplete` 不调 end（自然完成不截断尾音）；sequencer 直接调 audioManager 不走 GameplayEventBus（编排层语义，非 gameplay 业务）
- Audio System Step 4 完成：新增 `MusicPlayer`（设计稿 §9），BGM 管理 + crossfade(800ms)/cut 状态机；`AudioManager` 填 `playMusic`/`stopMusic`/`switchMusic(id, transition, options)`/`hasMusic`/`update` 实现，attachScene/detachScene/dispose 转发；`Scene.init` 末尾 `_applySceneMusic` 读 `sceneDef.music`，`_resolveMusicConfig` 支持 null（静音）/string/array（条件写法，复用 `_evaluateCondition`）/object 四种写法；`AssetManifest.audio` 加 `music` 入口；`music_clips.json` 定义 BGM id→url/volume/loop
- Step 4 修复 music 首次播放静默：`BABYLON.Sound` 构造后 wav 异步加载，立即 play() 静默失败（同 Step 2 AudioPool pending plays 问题）；修复方式 `_getOrLoad` 用 onload 回调标 `isReady` + 挂 `_pendingPlay`，loaded 后 flush；`update` fade lerp 加 `isReady` 守卫；附修 `_fade` 漏存 `oldVolume` 字段（crossfade 时会 NaN）
- Audio System Step 5 完成：AudioBus 真正生效（设计稿 §11），`AudioManager._activeSounds: Map<Sound, meta>` 跟踪在播 Sound（`onEnded` 自动清理），`setBusVolume(name, value)` 遍历该 Map 实时重算 `finalVolume = baseVolume × busVolume × masterVolume`；bus 作为资源属性写入 `audio_clips.json` 的 def（符合「配置描述资源，代码描述行为」原则，调用方默认不感知 bus，`options.bus` 仅作例外覆盖）；localStorage 持久化 key=`blinduel_audio_bus_volumes`，构造时 load 覆盖配置默认值
- Step 5 新增 AmbientPlayer：多轨环境音管理（设计稿 §9.1 ambient 字段），lazy load + pending play（与 MusicPlayer 模式对称），`switchAmbient(ids)` 算差集停掉不在新列表里的、播放新增的、已在播的不动（避免重启）；`Scene.init` 末尾 `_applySceneAmbient` 读 `sceneDef.ambient`，`_resolveAmbientConfig` 支持 null/string/string[]/条件对象数组四种写法；`prologue.json` 配 `forest_ambient`（走 ambient bus）；`AssetManifest` 不改（ambient 复用 sfx 加载路径）
- AudioContext 解锁时机修复：`Scene.init` 时 ambient/music 在 suspended context 下 `sound.play()` 静默失败导致 source 丢失，后续 context resume 也不会自动补播；修复方式 `AudioManager._registerContextResumeListener` 监听 `pointerdown`/`keydown`/`audioEngine.onUnlock`，resume 后遍历 `_activeSounds` 对 `meta.loop === true` 的 sound 重新 `play()` 补播；用 `meta.loop` 判断而非 `sound.isLooping`（`BABYLON.Sound` 实例无此公开属性，Console 已证实返回 undefined）；只补播 loop sound（ambient/music），sfx 跳过避免已过期短音效被点出来；`_audioResumeDone` 标志防重复补播
- `convert_audio_format.ps1` bugfix：单文件输入时 `Resolve-Path` 对不存在的 OutputDir 失败导致走默认逻辑生成 `xxx.wav\_converted` 怪路径，且 rel 计算时 `Substring` 越界（startIndex 大于字符串长度）；修复方式 OutputDir 改用 `GetFullPath` 支持不存在目录，rel 计算用 `$inputBase`（单文件取文件所在目录，目录输入就是 inputAbs 本身）
- 文档同步：`docs/TimelineSequencer User Guide.md` §5.14 新增 playAudio 说明 + §9.2 排查表加两行；`PROJECT_CONTEXT.md` §3 补 MusicPlayer.js/music_clips.json，§9.2 更新 Step 4 状态
- 设计稿不改动（实现与 `plans/AudioSystemDesign.MD` §7/§9/§11 一致）；`docs/Audio Tools User Guide.MD` 不改动（离线工具文档，与运行时音频无关）

## 最近归档（2026-08-14）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/Companion 碰撞与避障设计.MD](archived/Companion%20碰撞与避障设计.MD) | Companion（Charlotte）碰撞与避障；其它 NPC 不受影响 | Step 1-4 全部落地：Charlotte 进 `dynamicActors` + `staticBlockers`（`isBlockingNow()` 基于 `_isFollowing` 动态控制）、`resolveMovement` 加 self-exclusion 避免自阻、`FollowingBehavior` 双轴跟随 + Y 轴 Separation（`sepDirY` hysteresis）、debug mesh 挂 `entity.root`、occupancy `h=16` + 工具诊断日志 + 扫描路径修正为 `Data/RootMotion`。Beat'em up 风格 2.5D，无跳跃，walkArea 通常狭长矩形。详见 `commits_detailed/26.8.14 companion避障行为.MD` |

## 最近归档（2026-07-31）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/统一时间源与 Render 采样架构设计.MD](archived/统一时间源与%20Render%20采样架构设计.MD) | 全游戏唯一时钟 + Render 采样架构（Phase 1-3） | Phase 1-3 全部落地：FrameClock（Hybrid fixedTime + accumulator + renderAlpha + renderTime）、主循环改 advance/stepFixed/refreshRender、TimelineSequencer + CameraManager 采样化（sample(renderTime)）、moveActorTo/cameraBlend 改 onEnter/sample/onExit 三段式、TimeControlSystem 与 FrameClock 正交、CharacterBase 加 renderTransform 双快照 + supportsRenderSampling、Scene.fixedUpdate 边界 snapshot/restore、Scene.updateRender 重排 sample→interpolate→mode→camera。Phase 4（完整曲线化）后置 backlog，等需求出现再演进。实施详情见 `commits_detailed/26.7.31 统一时间源渲染系统接入.MD` |
| [archived/AnimationEventSystemDesign.MD](archived/AnimationEventSystemDesign.MD) | 动画帧事件机制从 Audio 子系统独立为通用 AnimationEvent 系统 | Step 6a/6b 全部落地：AnimationEventBus + FrameAnimationComponent 事件表挂载 + 防重 + 重置 + 回调注入 + CharacterBase.onAnimationEvent 转发 + Game/Scene 持有 bus + AudioManager.wireAnimationEventBus 订阅 + CharacterBase 移除 `_footstepAccumMs`/`FOOTSTEP_INTERVAL_MS` 时间常量 + longswordman_walk/thrust + rabble_stick_swing/thrust events.json 资源。Step 6c（武器感知映射、VFX/Camera/Gameplay 消费者）后置 backlog |
| [archived/抖动问题诊断备忘录.MD](archived/抖动问题诊断备忘录.MD) | 26.7.19 抖动问题诊断与排查手册 | 根因已由 Phase 3 Render 插值根治（Simulation Driven 实体走 lerp(previous, current, renderAlpha) 消除 144Hz 屏阶梯感）。文档作为诊断手册归档保留，未来如抖动重现仍可参考其日志前缀规范与排查路径 |

## 最近归档（2026-07-26）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/AudioSystemDesign.MD](archived/AudioSystemDesign.MD) | 音频系统基础架构（5 bus + SFX/Music/Ambient + sequencer playAudio） | Step 1-5 全部实现：AudioManager + AudioDatabase + AudioPool + AudioPlayer + MusicPlayer（crossfade/cut 状态机 + lazy load + onload pending）+ AmbientPlayer（多轨差集算法）+ AudioBus（`_activeSounds` 实时回写 + localStorage 持久化）+ AudioContext 解锁修复 + TimelineSequencer `playAudio` clip + SceneDef `music`/`ambient` 字段。§8「与 Animation 集成」由 `plans/archived/AnimationEventSystemDesign.MD` 接管 |

## 最近归档（2026-07-15）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/Sequencer 期间门控修复（NPC 气泡 + walkArea clamp）.MD](archived/Sequencer%20期间门控修复（NPC%20气泡%20+%20walkArea%20clamp）.MD) | sequencer 期间 ExploreMode 子系统门控不一致 | ①`ExploreCollisionSystem.resolveMovement` 加 `controlledBySequence` 守卫跳过 walkArea clamp（含 `moveActorTo.startPos` 可选字段修补 fetch 空窗期 hero 被首帧 clamp 的问题）②`NpcController.update` 与 `ExploreMode.#updateDialogueBubble` 加 sequencer busy 守卫，避免 greeting 误触与气泡被 ExploreMode hide 误杀 ③新增通用 `dialogueBubble` clip 取代 `showCompanionBubble`/`hideCompanionBubble` 两个写死 Charlotte 的 callback；调试期发现并修复气泡 `left/top` 初始为空导致 CSS auto 偏移出屏幕的问题（handler show 分支立即调一次 `bubble.update` 算初始位置）；视锥剔除照常生效（NPC 出相机视野时气泡自然隐藏） |
| [archived/Prologue 内容与演出流程实施计划.MD](archived/Prologue%20内容与演出流程实施计划.MD) | Prologue 完整流程落地（intro→拾取→交任务→prop 演出→同伴跟随→战斗→outro） | Step 1-9 主体已全部落地，详录在 `commits_detailed/26.7.4 ~ 26.7.14` 各份提交文档；`dialogueBubble` clip 迁移在 Sequencer 期间门控修复归档中 |
| [archived/祭坛状态物件设计.MD](archived/祭坛状态物件设计.MD) | PropEntity 扩展为状态物件（可挡路 + 可遮挡 + scenario/flag 驱动切 clip），首个用例 prologue 祭坛 | 设计与实施一体，§1-§10 为设计参考；实施记录见 `commits_detailed/26.7.13 Altar added` 与 `26.7.14 Altar Quest`。落地内容：PropEntity 加 `blocker`/`depthMask`/`stateMap`/`initialClip` + 单文件多 tag clip 模式；Scene 加 `_applyStateMap`/`_applyWalkArea` + WorldState 变化重评估；ExploreMode `_buildIndices` 收 `kind==="prop"` 的 blocker；stencil occluder 工具函数抽取；Charlotte 收物链路 item 从 `dagger` 迁为 `altar_gem`（D1-D3 决策落地）；prologue.json 配 altar entity + walkAreas 动态扩展右侧区域 |

## 最近归档（2026-07-12）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [Prologue 收尾三项设计.MD](Prologue%20收尾三项设计.MD) | Prologue 剩余三块收尾 | ① cutscene 演员按需生成（prop_faller spawnIf 加 scenarioMin:105）② ScriptedCamera follow target 模式 + setCameraFollow clip + exit 清理 follow ③ NPC idle 解耦为 IdleBehavior（companion=observe / bard=Play 数据驱动）+ intro 改 callback + FollowingBehavior 停下朝向玩家；附修 moveActorTo 期间 position 双写根因（_applyMovement 加 controlledBySequence 守卫） |

## 最近归档（2026-07-08）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [commits_detailed/26.7.7 新增同伴和场景中rabblestick的flee cutscene.MD](commits_detailed/26.7.7%20新增同伴和场景中rabblestick的flee%20cutscene.MD) | Prologue Step 6：PropEntity + cutscene + companion | Charlotte 同伴 NPC + FollowingBehavior + PropEntity + cutsceneInvokers 数据驱动 + TimelineSequencer callback + QuestManager.executeDirectives |
| [commits_detailed/26.7.8 pologue 正式制作part2.MD](commits_detailed/26.7.8%20pologue%20正式制作part2.MD) | Prologue Step 7-8：战斗 + 动态 spawn | WorldState 观察者模式 + Scene 动态实体生成 + PROLOGUE_BATTLE + PropEntity dispose 三层防御 + outro 误用 bug 修复 |

## 最近归档（2026-06-29）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/Prologue 场景与数据流重构概要设计.MD](archived/Prologue%20场景与数据流重构概要设计.MD) | Prologue 场景落地 + 入口解耦 | Step 1-5 全部完成：WorldState 加 currentSceneId/currentSpawnId、SceneDefRegistry 模块、Game/character_demo 入口解耦、Scene.init 无 battle trigger 容错、prologue.json 三层视差环境；Step 6（BattleDef 外部化）留待战斗场景 |

---

## 最近归档（2026-06-25）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [DEFEAT_AND_CHECKPOINT_PLAN.md](DEFEAT_AND_CHECKPOINT_PLAN.md) | 战败与检查点系统 | 5 Step 全部完成：checkpoint save/restore、HP/buffs 恢复、战斗前/胜利后/任务变更后自动保存、战败检测 + defeatSequence、无检查点回退；附修 rabble controller 外部化、enabled 泄漏、场景切换守卫 |

## 最近归档（2026-06-24）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/WorldState-SceneSwitch 实现计划.md](archived/WorldState-SceneSwitch%20实现计划.md) | WorldState 扩展 + 场景切换 | Step 1-8 全部完成：ScenarioMilestones、sceneStates、战斗胜利回写、Entity spawnIf 过滤、Trigger condition 条件化、场景切换交互键触发、buff/inventory 跨场景保持 |
| [archived/SCENE_SWITCH_AND_BATTLE_EXTERNALIZE_PLAN.md](archived/SCENE_SWITCH_AND_BATTLE_EXTERNALIZE_PLAN.md) | 场景切换 + 战斗外部化方案 | Step A-E 全部完成：SceneDef/BattleDef 数据结构、Scene.init 重构、BattleMode 重构、场景切换落地、室内场景测试 |
| [archived/Quest&Pickables.MD](archived/Quest%26Pickables.MD) | RPG 世界状态架构（设计文档） | 核心架构落地：WorldState（scenario/flags/quests/sceneStates）、QuestManager、InventoryManager、NPC resolve、SceneBuilder 概念 |
| [archived/NPC-Quest-WorldState 概要设计.md](archived/NPC-Quest-WorldState%20概要设计.md) | NPC/Quest/WorldState 架构（设计文档） | 设计落地：NPC resolve、DialogueEntry 条件匹配、对白 action 触发、QuestManager 写入流程 |

---

## 进行中

无进行中计划。

## 最近归档（2026-10-16）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/26.10.14 AI-Rabblestick投掷能力计划.MD](archived/26.10.14%20AI-Rabblestick投掷能力计划.MD) | AI 获得进攻性投掷能力（rabble 扔 rock），与近战交替进行 | Step 1-4 + §10 全部落地：BattleDef throwAmmo 装配、KB v5 弹道射程（含释放高度）、#scoreThrow 同池候选（双风险/三区间/独立 3s 节奏冷却）、全套 rabble throw 资产（StateGraph/Factory/Manifest/events/hand/rock）、TestController 独立验证、端到端验收。实测修正两处：射程计入手高、throw 独立冷却防站桩连扔。详见上方 Update Log |

## 最近归档（2026-10-08）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [26.10.7 投掷物预测-拦截机制计划.MD](26.10.7%20投掷物预测-拦截机制计划.MD) | AI 看到 opp 抬手（throw_windup）就预测 projectile 轨迹，提前决策斩落或等 projectile 出来再反应 | Step 1-4 全部落地：预测链、evaluator 重构、决策接入 + 5 层 gate、throw_windup positioning suppress；Step 5 文档同步完成。物理边界：reactive cut 2.5m-6.5m 可靠，preemptive cut 仅极窄窗口（≤2.5m + throwRemaining≤100ms），极近距离 gap 留到 BACKLOG B4 拦截 throw 补。详见上方 Update Log

## 待办入口

| 文档 | 目标 | 备注 |
|------|------|------|
| [BACKLOG.md](BACKLOG.md) | 所有未完成事项的主 tracking 入口 | 涵盖战斗、探索、GameMode、相机、资源工具链等 |
| [TIMELINE_SEQUENCER_CONCURRENT_ACTION_PLAN.md](TIMELINE_SEQUENCER_CONCURRENT_ACTION_PLAN.md) | Timeline Sequencer 并发 action 重构方案 | 待评审，尚未实施 |
| [plans/backlogs_detailed/CLEANBEAT_2P5D_SLOPE_PLAN.md](backlogs_detailed/CLEANBEAT_2P5D_SLOPE_PLAN.md) | 2.5D 坡道与屏幕平行壁面方案 | 已转入详细 backlog，当前不优先实现 |

---

## 最近归档（2026-06-08）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/STAGE_MASK_PIPELINE_PLAN.md](archived/STAGE_MASK_PIPELINE_PLAN.md) | 舞台遮罩管线 | Step 0-6 全部完成：扫描脚本、分图层导出、加载管线、Stencil 三步法、pushbox/walkArea 消费、端到端验证 + 动态 mask 可见性修复 |

## 最近归档（2026-06-03）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [CAMERA_EFFECTS_PIPELINE_PLAN.md](CAMERA_EFFECTS_PIPELINE_PLAN.md) | 镜头效果管线 | Step 0-6 全部完成 |

## 最近归档（2026-06-01）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/SEQUENCE_CAMERA_AND_FACING_POLICY_PROPOSAL.md](archived/SEQUENCE_CAMERA_AND_FACING_POLICY_PROPOSAL.md) | Sequence 相机独立控制 + 角色 FacingPolicy 解耦方案 | Phase 1-2 全部实施：`ScriptedCameraRig`（正交固定画幅）、`FACING_MODE` 枚举、`SceneSequencer` step 类型枚举化、退出战斗 sequence 朝向控制 |
| [archived/FACING_POLICY_IMPLEMENTATION_STEPS.md](archived/FACING_POLICY_IMPLEMENTATION_STEPS.md) | FacingPolicy 实施步骤 | 三步全部落地：CharacterBase 改造、Mode 切换更新、SceneSequencer 支持 facing step |

## 最近归档（2026-05-30）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/COMBAT_HP_AND_DEATH_STATE.md](archived/COMBAT_HP_AND_DEATH_STATE.md) | CombatCharacter HP + 死亡状态 + 战斗切回探索 | Step 0-4 全部实施：collider 提取、资源接线、状态图、HP 核心、退出序列 |
| [archived/EXPLORE_MOVEMENT_DESIGN.md](archived/EXPLORE_MOVEMENT_DESIGN.md) | 探索阶段移动与相机设计 | walkArea、输入映射、ExploreCameraRig、SceneSequencer 适配 |
| [archived/CAMERAMANAGER_PHASE3_FINISHING_TODO.md](archived/CAMERAMANAGER_PHASE3_FINISHING_TODO.md) | CameraManager Phase 3 收尾 | 探索 walkArea、速度基线、Battle→Explore 过渡序列、CameraShake |

---

## 最近归档（2026-05-28）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/EXPLORE_MODE_DATA_AND_COLLISION_PLAN.md](archived/EXPLORE_MODE_DATA_AND_COLLISION_PLAN.md) | ExploreMode 数据索引与碰撞交互计划 | Phase 1-7 全部完成：实体池、索引、AABB、碰撞、交互、y-sort、Scene 清理 |
| [archived/EXPLORE_MODE_DATA_AND_COLLISION_IMPLEMENTATION.md](archived/EXPLORE_MODE_DATA_AND_COLLISION_IMPLEMENTATION.md) | 7 Phase 分步实施文档 | 已全部落地，ExploreMode 碰撞/交互/渲染体系就绪 |

---

## 最近归档（2026-05-27）

| 计划 | 目标 | 完成内容 |
|------|------|----------|
| [archived/CHARACTER_NPC_DECOUPLE_OVERVIEW.md](archived/CHARACTER_NPC_DECOUPLE_OVERVIEW.md) | Character 解耦概要设计 | Phase A-D 设计框架，Phase A-C 实现完毕 |
| [archived/CHARACTER_NPC_DECOUPLE_TASKLIST.md](archived/CHARACTER_NPC_DECOUPLE_TASKLIST.md) | Character 解耦任务清单 | Phase 1-6 完成：`CharacterBase/CombatCharacter/NpcCharacter` 拆分，`NpcFrameComponent + NpcController`，occupancy 锚点修复 |
| [archived/NPC_CONTROLLER_MINIMAL_GREETING_DESIGN.md](archived/NPC_CONTROLLER_MINIMAL_GREETING_DESIGN.md) | NPC `idle/greeting` 控制器设计 | 已实现并接入 `Scene/ExploreMode` |
| [archived/NPC_ROOTMOTION_OCCUPANCY_PIPELINE.md](archived/NPC_ROOTMOTION_OCCUPANCY_PIPELINE.md) | NPC RootMotion Occupancy 脚本设计 | `scripts/tools/extract_rootmotion_occupancy.ps1` 已实现并运行 |
| [archived/GAMEMODE_SCENE_SPLIT_PROPOSAL.md](archived/GAMEMODE_SCENE_SPLIT_PROPOSAL.md) | `Scene/GameMode` 拆分提案 | Phase 1-2 完成，Phase 3-5 已转入 backlog |
| [archived/GAMEMODE_OVERVIEW_DESIGN.md](archived/GAMEMODE_OVERVIEW_DESIGN.md) | `GameMode / CameraRig / SceneSequencer` 概要设计 | 设计已落地为代码，作为基准文档归档 |

---

## 更早归档

| 计划 | 目标 | 归档日期 |
|------|------|----------|
| [archived/TIMECONTROL_REFACTOR_GUIDE.md](archived/TIMECONTROL_REFACTOR_GUIDE.md) | TimeControl 三步重构 + 生命周期守卫 + Combat 规则收敛 | 2026-05-18 |
| [archived/FIXED_UPDATE_PLAN.md](archived/FIXED_UPDATE_PLAN.md) | 固定步 60fps、输入缓冲、Just Guard、Hitstop、ImpactContext | 2026-05-05 |
| [archived/COMBAT_RULES_REFINEMENT_PLAN.md](archived/COMBAT_RULES_REFINEMENT_PLAN.md) | thrust 帧级判定、dodge 无敌、格挡/重击规则修正 | 2026-05-04 |
| `plans/archived/` 目录 | 更早阶段的角色碰撞、移动、场景视觉、AI 等历史方案 | 见各文件头部 |

---

## 快速参考：当前开发状态
- **场景切换**：室内外双向切换已通，交互键触发（防死循环），hero HP/buffs/inventory 跨场景保持
- **WorldState**：scenario + flags + quests + sceneStates 体系完整，**观察者模式**（onChange/setScenario/setFlag）驱动动态 spawn
- **QuestManager**：唯一写入入口，支持 scenario 推进、flag 设置、quest 阶段管理、action 执行、**executeDirectives 批量指令**
- **动态实体生成**：Scene 维护 `_pendingSpawns`，WorldState 变更时检查条件并动态 spawn + 绑定 controller + 重建索引
- **Entity spawnIf 过滤**：实体按条件生成（scenarioMin/Max、flag、quest stage），init 时 + 运行时双重评估
- **Trigger condition 条件化**：触发器按条件启用/禁用，ExploreMode 每帧同步
- **PropEntity**：过场动画道具实体，hold/loop 双模式，不进 NpcController/staticBlockers/interactables
- **同伴 NPC**：Charlotte + FollowingBehavior，基于距离的动态速度调整，cutscene 末尾 callback 激活跟随
- **cutsceneInvokers**：SceneDef 数据驱动 cutscene 触发（condition + sequenceUrl + flagOnPlay），替代硬编码
- **统一时间源架构**：`FrameClock`（全游戏唯一时钟）+ TimelineSequencer/CameraManager 采样化（`sample(renderTime)`）；TimeControlSystem 正交（参数注入）。设计稿 `plans/统一时间源与 Render 采样架构设计.MD`，Phase 1-3 全部落地：Phase 3 Render 插值采用「Scene 层 snapshot/restore + updateRender 重排 + supportsRenderSampling 路径分流」架构（设计稿 §8.7 原写在 CharacterBase.fixedUpdate 末尾快照，实际移到 Scene.fixedUpdate 末尾以覆盖后置 position 写入）
- **Mode 切换规范**：`switchMode` clip 必须放 sequence 末尾；sequence 期间 mode.enter 不碰 rig（由 cameraBlend clip 负责）；rig.compute 在上下文未就绪时 hold（安全网）。设计稿 §6.5
- **TimelineSequencer**：多 track + 17 种 clip 类型（command+pause/moveActorTo/cameraBlend/setCameraFrame/setCameraFollow/cameraEffect/inputLock/faceWorldX/switchMode/callback/wait/dialogueBubble/moveActorByDirection/playAudio/setVisibility/pauseAnimation/resumeAnimation）+ callback handler（Map<String, Function>），文档见 `docs/TimelineSequencer User Guide.md`
- **sequencer 期间 ExploreMode 门控**：`isBusy()` 期间 NpcController greeting 不触发、`#updateDialogueBubble` 不接管气泡生命周期、`controlledBySequence` 标记让 ExploreCollisionSystem 跳过 walkArea clamp；气泡显隐完全由 `dialogueBubble` clip 控制
- `GameMode` 拆分已接入：`GameModeManager + BattleMode + ExploreMode`
- `Explore -> Battle` 主流程已通，`Battle -> Explore` 返回流程已通
- Character 解耦已完成：`CharacterBase / CombatCharacter / NpcCharacter`
- NPC 最小链路已通：`NpcFrameComponent + NpcController(idle/greeting/following) + occupancy`
- 战斗 HP 系统已完成：角色血量、死亡状态动画、战斗结束自动切回探索模式
- 当前下一阶段重点：待从 BACKLOG 中选取

## Update Log (2026-07-19)
- TimelineSequencer 新增第 13 种 clip 类型 `moveActorByDirection`：基于「归一化方向 + 时长」驱动的角色移动，与 `moveActorTo`（目标点驱动）对偶，覆盖「朝某方向走一段时间」场景
- clip 字段：`dir: [x, y]`（必填，内部再 normalize，非归一化输入也能用）+ `durationMs`（必填）+ `speed`（可选，覆盖 `actor.getEffectiveSpeed()`）；默认走角色自身速度，buff / `moveSpeedBonus` 自动生效，但距离不可预测
- 实现复用 `controlledBySequence` 标记的 4 处早退 + 3 处兜底清标记机制（stop / _onComplete / _onLoop），零新增早退点；`CharacterBase` / `ExploreCollisionSystem` / `BaseController` / `ExploreMode` 全不动
- 行为约定：不走碰撞（穿 staticBlockers / 超 walkArea 不 clamp，同 moveActorTo）；`end` 不切回 idle，动画状态切换由编排者负责；`dir=[0,0]` 时 warn 并 invalid
- CombatCharacter walk 动画靠 moveIntent 自动驱动，NpcCharacter / PropEntity 需额外配 `command: "walk"` clip（同 moveActorTo 约定）
- 文档同步：`docs/TimelineSequencer User Guide.md` §5 新增 §5.13（字段表 + 三段式行为 + 与 moveActorTo 对比表 + 示例 + 已知限制）、§9.2 常见问题表加 `moveActorByDirection 不动` 排查行；设计参考见 `plans/moveActorByDirection clip 设计.MD`

## Update Log (2026-07-15)
- 2 个计划文档完成并归档：`Sequencer 期间门控修复（NPC 气泡 + walkArea clamp）`、`Prologue 内容与演出流程实施计划`
- sequencer 期间 ExploreMode 子系统门控统一：`controlledBySequence` 标记让 ExploreCollisionSystem 跳过 walkArea clamp + blockers 推开；`sceneSequencer.isBusy()` 让 NpcController greeting 不触发、ExploreMode.#updateDialogueBubble 不接管气泡生命周期
- 新增 `dialogueBubble` clip（TimelineSequencer ACTION_HANDLERS）：支持 `actorId`/`text`/`content`/`action` 字段，取代写死 Charlotte 的 `showCompanionBubble`/`hideCompanionBubble` callback
- 调试期发现：`bubble.show(actor)` 后未调 `bubble.update` 算初始投影坐标，导致 DOM `left`/`top` 为空被 CSS auto + `translate(-50%,-100%)` 偏移出屏幕；修复方式是 handler show 分支立即调一次 `bubble.update`
- moveActorTo 新增可选 `startPos: [x, y]` 字段：start 时先写 position 再设 controlledBySequence，修补 sequencer 启动 fetch 空窗期 hero 被首帧 walkArea clamp 拉走的问题
- 文档同步：`docs/TimelineSequencer User Guide.md` §5 新增 dialogueBubble 类型说明、§5.10 callback 表删除旧气泡 callback、§8.1 示例改用 dialogueBubble、§10 已知限制更新；`PROJECT_CONTEXT.md` §3 修正文档名引用、§6.14 补充守卫说明、§6.15 新增 sequencer 期间 ExploreMode 子系统门控约定

## Update Log (2026-07-12)
- Prologue 收尾三项全部完成并归档：`Prologue 收尾三项设计.MD`
- 需求1 cutscene 按需生成：`prologue.json` 的 `prop_faller` spawnIf 加 `scenarioMin:105`，与 cutsceneInvoker condition 对齐，零代码改动复用 _pendingSpawns
- 需求2 ScriptedCamera 跟随：ScriptedCameraRig 加 follow target 模式（_followTarget/setFollowTarget/clearFollow，setFrame 隐式 clearFollow，enter/exit 重置 follow），compute 按 dtMs 归一化 lerp；TimelineSequencer 新增 setCameraFollow event clip；prologue_cs_rabble_flee.json 补 camera track 示范
- 需求2 附修：ScriptedCameraRig.exit 清理 follow target（防御性整洁，与 enter 对称）
- 需求2 根因修复：CharacterBase._applyMovement 加 controlledBySequence 守卫，消除 moveActorTo 期间 position 双写（moveActorTo 绝对值 + _applyMovement 增量叠加），moveIntent 退化为纯动画信号
- 需求3 NPC idle 解耦：新增 IdleBehavior（NpcBehavior 子类，enter 优先 enterState(clip) 保持 currentStateName 同步，失败才 animation.play fallback）；NpcController.enterIdle 走 _idleBehavior；NpcDefs companion/bard 加 idle.clip；prologue_intro command:observe → callback:enterCompanionIdle；ExploreMode 注册 handler
- 需求3 实施调整：following 停下播普通 idle 而非 observe（方案 A，observe 仅非跟随 idle 态常驻）；FollowingBehavior 停下朝向玩家（用 player.x-npc.x 算 facing）
- 附增资源：长剑兵 inspect 动画 + 环境祭坛 atlas + 碰撞盒更新 skill 文档

## Update Log (2026-07-08)
- Scene 生命周期回归清理完成：§2.1 别名冗余 + §2.2 rigs 幂等 + §2.3 dispose 死代码 + §2.4 sharedContext 重复赋值 + §2.6 sequencer/character 交互（B-1 `controlledBySequence` 标记方案）；§2.5 验证通过；§2.7 暂不修
- 附带修复：TimelineSequencer `_validateTimeline` 重叠检查 bug（Set→Map）+ switchMode handler ctx 路径遗漏
- Prologue Step 6-8 完成并归档：`commits_detailed/26.7.7` + `26.7.8 part1/part2`
- WorldState 观察者模式：`onChange/setScenario/setFlag/_notify`，状态变更派发通知
- Scene 动态实体生成系统：`_pendingSpawns + _spawnEntity + _onWorldStateChange`，支持条件延迟 spawn
- PropEntity 独立类：过场动画用，hold/loop 双模式，不进 NpcController/staticBlockers/interactables
- Charlotte 同伴 NPC + FollowingBehavior：基于距离的动态速度调整，滞后带防抖动
- cutsceneInvokers 数据驱动：SceneDef 配置触发条件 + sequence URL + flag，替代硬编码
- TimelineSequencer 扩展：callback action（Map<String, Function>）+ SEND_COMMAND fallback + 用户文档 `docs/TimelineSequencer.md`
- QuestManager.executeDirectives：批量指令执行（advanceScenario/setFlag/startQuest/removeItem 等）
- PROLOGUE_BATTLE BattleDef：enemy_1 + bt_prologue + onVictory 回写 scenario/flag
- PropEntity dispose 三层防御：isDisposed 守卫 + _buildIndices 过滤 + entityPool 清理
- Bug 修复：outro 误用 prologue（worldState.currentSceneId 未同步）

## Update Log (2026-06-29)
- Prologue 场景与数据流重构完成并归档：`Prologue 场景与数据流重构概要设计.MD` — Step 1-5 全部落地
- WorldState 扩展 `currentSceneId` / `currentSpawnId`，新游戏默认起点改为 `prologue`
- 新增 `scripts/SceneDefRegistry.js`：硬编码 SceneDef 注册 + 异步 fetch JSON 缓存 + 同步查表 fallback
- Game/character_demo 入口解耦：`game.init()` 无参，从 `worldState.currentSceneId` 读起点；`restoreCheckpoint` 用 `getSceneDefSync` 同步查表
- Scene.init 容错：无 battle trigger 时用默认 StageBoundary/DuelCameraRig 配置，不再强行查 `battleDefs["battle_field_1"]` 兜底
- 新增首个外部化 SceneDef：`Data/SceneDefs/prologue.json`（三层视差环境：BG_FAR skybase / MID AcientRuin layer1+2 / STAGE grassbase+grasstop+AcientRuin）
- 待办：Step 6 BattleDef 外部化 + 组件延迟创建，留待做战斗场景时再加

## Update Log (2026-06-25)
- 战败与检查点系统完成并归档：[DEFEAT_AND_CHECKPOINT_PLAN.md](DEFEAT_AND_CHECKPOINT_PLAN.md) — 5 Step 全部落地
- 附修：rabble controller 外部化（读 entity def 的 controller 字段）、playerController.enabled 泄漏修复、场景切换守卫

## Update Log (2026-06-24)
- 4 个计划文档完成并归档：`WorldState-SceneSwitch 实现计划`、`SCENE_SWITCH_AND_BATTLE_EXTERNALIZE_PLAN`、`Quest&Pickables`、`NPC-Quest-WorldState 概要设计`
- WorldState 体系完整：ScenarioMilestones、sceneStates、Entity spawnIf 过滤、Trigger condition 条件化、战斗胜利回写
- 场景切换落地：室内外双向切换、交互键触发（防死循环）、buff/inventory 跨场景保持
- PlayerController 生命周期修正：与 Scene 同生命周期，不在 dispose/init 中销毁重建
- AABBTrigger debug 渲染层级提升、sceneSwitch 颜色区分

## Update Log (2026-06-01)
- 2 个计划文档完成并归档：`SEQUENCE_CAMERA_AND_FACING_POLICY_PROPOSAL`、`FACING_POLICY_IMPLEMENTATION_STEPS`
- `ScriptedCameraRig` 已落地：正交固定画幅、aspect 统一用 `window.innerWidth / window.innerHeight`、blend 固定正交
- `FACING_MODE` 已落地：CharacterBase 枚举、`ExploreMode`/`BattleMode` 切换设置、`SceneSequencer` 支持 `setActorFacingMode`/`setActorFacing`
- `STEP_TYPE` 已落地：SceneSequencer step 类型整数枚举化，BattleMode/ExploreMode sequence 定义全部改用常量
- 新增待办入口：[TIMELINE_SEQUENCER_CONCURRENT_ACTION_PLAN.md](TIMELINE_SEQUENCER_CONCURRENT_ACTION_PLAN.md) — Timeline Sequencer 并发 action 重构方案，待评审

## Update Log (2026-05-30)
- 3 个计划文档完成并归档：`COMBAT_HP_AND_DEATH_STATE`、`EXPLORE_MOVEMENT_DESIGN`、`CAMERAMANAGER_PHASE3_FINISHING_TODO`
- HP 系统 5 步实施全部落地：collider 提取 → 资源接线 → 状态图 → HP 核心 → 退出序列
- `BACKLOG.md` 新增：序列中角色朝 -x 移动时不镜像问题；CameraManager Phase 3 / 探索移动 / HP 标记完成
- `INDEX.md` 进行中清空

## Update Log (2026-05-27)
- 6 个计划文档归档：`CHARACTER_NPC_DECOUPLE` x2、`NPC_CONTROLLER`、`NPC_ROOTMOTION_OCCUPANCY`、`GAMEMODE` x2
- `BACKLOG.md` 补充 GameMode 未完成事项：`CameraManager Phase 3`、`SceneSequencer` 收尾、Phase 5 内容扩展
- 剩余 Phase 全部移入 `BACKLOG`，`INDEX` 的"进行中"清空

## Update Log (2026-05-28)
- 探索模式实施完成并归档：`EXPLORE_MODE_DATA_AND_COLLISION_PLAN.md`、`EXPLORE_MODE_DATA_AND_COLLISION_IMPLEMENTATION.md`
- Phase 1-7 全部落地：实体池 → 索引 → AABB → 碰撞 → 交互(J/X) → y-sort → Scene 清理
- `INDEX.md` 进行中/待办已清空，下一重点待从 `BACKLOG.md` 选取

## Update Log (2026-05-28)
- 新增探索模式实现入口：[EXPLORE_MODE_DATA_AND_COLLISION_PLAN.md](EXPLORE_MODE_DATA_AND_COLLISION_PLAN.md)
- `backlogs_detailed/CLEANBEAT_2P5D_SLOPE_PLAN.md` 保留为坡道详细方案，不作为当前主线