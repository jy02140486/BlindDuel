# 项目上下文（Project Context）
## 0. 前置工作
- 读andrej-karpathy-skills-CLAUDE.MD，所有的工作都要遵守里面的规则
## 1. 项目概况
- 项目名：`GeminiPrototype-BlindBattle`
- 当前目标：构建 2D 角色在 Babylon 中的战斗 + 探索双模式原型（动画播放 + 碰撞盒可视化 + 帧同步 + NPC 交互 + 场景探索）
- 当前阶段：原型验证阶段（先保证"看得见、对得上、能迭代"）

## 2. 技术与运行环境
- 核心语言：`HTML / CSS / JavaScript`
- 渲染引擎：`Babylon.js`（CDN）
- 资源制作：`LibreSprite 1.1-dev`
- 本地运行方式：必须走本地 HTTP 服务（不能直接双击 html）

推荐启动命令：
```powershell
cd .\
py -m http.server 9000 --bind 127.0.0.1
```
不使用json缓存:
```powershell
py .\.serve.ps1
```   
访问：`http://127.0.0.1:9000/babylon_demo.html`

itch 视口模拟（固定尺寸 iframe 嵌入，复现部署版 16:9 视口，相机边界/布局类 bug 本地验证用）：
```
http://127.0.0.1:9000/itch_view.html
```

## 3. 当前目录与关键文件
- 演示入口：`index.html` / `babylon_demo.html`
- 角色演示主逻辑：`character_demo.js`
- 资源清单：`scripts/AssetManifest.js`
- 资源加载器：`scripts/DataLoader.js`
- 场景主类：`scripts/Scene.js`
- 基础实体类：`scripts/Enties/CharacterBase.js`
- 战斗角色类：`scripts/Enties/CombatCharacter.js`
- NPC 实体类：`scripts/Enties/NpcCharacter.js`
- 道具实体：`scripts/Enties/PropEntity.js`（过场动画用，hold/loop 双模式，不进 NpcController）
- 场景视觉系统：`scripts/Enties/SceneVisualSystem.js`
- AABB 触发器：`scripts/Enties/AABBTrigger.js`
- 行走区域：`scripts/Enties/WalkArea.js`
- 动画组件：`scripts/Components/FrameAnimationComponent.js`
- NPC 帧动画组件：`scripts/Components/NpcFrameComponent.js`（支持多帧 tag 循环播放）
- 动画瓦片组件：`scripts/Components/AnimatedTileComponent.js`
- 碰撞组件：`scripts/Components/CollisionComponent.js`
- 时间控制组件：`scripts/Components/TimeControlComponent.js`
- 状态图定义：`Data/StateGraphDef/LongSwordMan.json`
- Rabble Stick 状态图：`Data/StateGraphDef/RabbleStick.json`
- Merchant 状态图：`Data/StateGraphDef/Merchant.json`
- 战斗接触解析：`scripts/Systems/ContactResolver.js`（三阶段判定：hitbox→weaponbox 武器侧判定→shield 判定与破盾路径；guardType="shield" 时 heavy slash → shieldBroken 触发 stunned 硬直，其他攻击被挡；Phase 1 attack-vs-attack clash 判定（拼刀）由 AI Clash Seeker 决策层主动触发——AI 选 heavy 攻击 intercept opp.startup，规则层按 weight 比较出 clash_tie / clash_lose。debug 日志统一走 `this.#trace()` 受 `debugTrace` 开关（默认 false）控制，不裸奔）
- 战斗系统编排：`scripts/Systems/CombatSystem.js`（合并驱动 ContactResolver + ProjectileContactResolver 两条管道；耐力系统消费点：#dispatchOutcomes 处 attacker outcome 追加扣费 + defender 防御成功回补，均经 CombatCharacter 统一入口；P2-hit 命中时 `debugTrace` 门控下发 `debugHitFreeze` effect（两盒世界空间几何快照），`_spawnDebugHitFreeze` 生成白描边冻结快照（2s 自动销毁、随 X 键显隐），用于诊断判定与视觉不一致）
- 战斗调参配置：`Data/CombatTuning.js`（全局战斗数值，含 `hit.damageByWeight` 轻重击兑底伤害表——招式级 `attackDamage` 在 StateGraphDef 攻击态覆盖（如 nachschlag = 3；reverse_quart 无覆写按 light 兑底，26.11.25 D4 最终修正）+ `stamina` 配置块：enabled 总开关 / maxStamina / 基础与 outcome 消耗表 / 恢复速率 / 减速上限 / dodgeScaleFloor / successRefunds 回补表 / attackGate 攻击资格门开关 / fatigueReaction 疲劳反应延迟（defense commit pending 锁存，26.11.26）；耐力系统规则详见 `docs/战斗规则说明.MD` §十，计划见 `plans/26.11.6 疲劳度计划.MD` 与 `plans/26.11.9 AI进攻决策引入耐力计划.MD`）
- AI 系统（四层分离架构 + Phase 5 统一预测层 `predictedOpponentEvents[]`，events 驱动 attack/defense/positioning 评分，含投掷物防御 reactive + preemptive 双路径与进攻性 throw 候选 #scoreThrow；positioning 锚点 `#getIdealEffReach` 中位数替代 maxEffReach 缩窄 hold 区间，holdScore 封顶 attackMultiplier，holdTimeout 强制打破 opp idle 防御型角色无限 hold 僵局；26.11.2 修复计划落地：防御可达性门（物理射程口径 `(maxReach+前冲位移+bodyReachAllowance)×1.05` 远端 + minR 近端死区 + 自身 closure 闭合法则）、committedScoreThreshold 仲裁（committed 候选过阈值才留池，运行时按角色 attack.baseWeight 量纲归一化）、holdTimeout 周期化（超时同时重置计时 + minHoldPeriodMs 下限）、近距 attack 衰减 + retreat 中间档 + 失败驱动脱离（#attackFailBudget 预算制 + 锁存 + posture.attackMultiplier 插值退离线）、dodge i-frame 资格门（escapeLatency vs timeUntilHit），详见 `docs/AI系统说明.MD` 与 `plans/26.11.2 AI问题修复计划.MD`）：
  - 主决策器：`scripts/Systems/AI/AIController.js`（#scoreAttack/#scoreDefense/#scorePositioning + #evaluateProjectileDefense/#findBestSlashForProjectile/#scoreCutForProjectile/#scoreDodgeForProjectile/#computeTimingAlignment + #getIdealEffReach/#getMaxHoldMs hold 超时机制 + #attackFailBudget 失败驱动脱离 + dodge i-frame 资格门 + #getFatigueReactionDelayMs 疲劳反应延迟 + #pendingDefense defense commit 锁存（26.11.26）+ #updateFatigueCycle 低耐力恢复倾向 _fatiguePosBias（hold/retreat bias + holdTimeout 恢复期豁免，26.11.27）+ #scoreAttack thresholdRelief 锚点错位补偿（26.11.27））
  - 武器 knowledge 扫描：`scripts/Systems/AI/AIKnowledgeRegistry.js`（#getProfile/#getMaxReach/#getClosestMinReach；throw state 扫描含 flight 弹道射程——含手部释放高度的落地方程 ×rangeConservatism；校验 projectileType vs ProjectileDefs；#boxHalfProjX 修复 weaponbox angle 忽略 bug — v6 schema）
  - Layer 0 纯数据：`scripts/Systems/AI/CombatMemory.js`（pressure/outcomes/getAdaptation）
  - Layer 1 慢变量姿态：`scripts/Systems/AI/CombatPosture.js`（attackMult/defenseMult/low-pass smoothing）
- 投掷物静态定义：`Data/ProjectileDefs.js`（speed, cuttable, damage, getProjectileDef 工具函数）
- 投掷物运行时：`scripts/Systems/ProjectileManager.js`（spawn/update/destroy projectile entities）
- 投掷组件：`scripts/Components/ThrowComponent.js`（BattleMode 初始化，CombatCharacter 持有引用；原子 ammo/inventory sync；DEBUG_INFINITE_AMMO 正式环境必须 false）
- 刀光组件：`scripts/Components/TrailRenderer.js`（CombatCharacter 每角色一个复用实例；marker 采样 → 世界空间 ribbon，peek-ahead 最后 marker 帧显示、取样帧结束触发消散；颜色表 `Data/TrailColors.js` 按 attackTrajectory 取色；DEBUG_POINTS 采样点开关 + X 键联动）
  - 结束效果（26.11.1 计划已落地）：逐顶点 alpha（`VertexData.colors` A 通道，只借 alpha 不动色相）= 基础渐变 BASE_ALPHA_ROOT/TIP × 整体系数 GLOBAL_ALPHA × 消散因子；`hide()` 内部改为启动消散——分界线从起点向终点扫除（DISSOLVE_MS=120 / DISSOLVE_FEATHER=0.18，smoothstep 羽化），`CombatCharacter.fixedUpdate` 无条件 `trailRenderer.tick(dtMs)` 推进（非消散直接 return）；新攻击采到 marker 即终止消散清场（E5）
  - 呼吸粒子组件：`scripts/Components/BreathVfxComponent.js`（疲劳 diegetic VFX，计划 `plans/26.12.14 vfx表示疲劳计划.MD`；外观归 NPE 图 `Data/ParticleSystems/Breath.json`——尺寸/寿命 = 图内 Lerp(fatigue)，y 速度延迟渐入 = 图内 Gradient(age)，代码逐帧只写 fatigue + breathDir 水平朝向；`CombatTuning.stamina.breath` 仅存玩法语义字段 fullThreshold/cycle/burst/smoothingAlpha（外观参数已归图）；⚠ NPE 重导出丢 texture url 且覆盖手写块，重导后需检查）
- AI 弹药/装配：`BattleDef.combatantConfig[id].throwAmmo`（战斗实例配置，缺省/0 不装配；projectileType 从 stateGraph 首个 throwActive state 派生）；玩家弹药走背包
- AI 实例级配置注入：`Scene._buildInstanceAiTuning(entityDef)` 深拷贝全局 AITuning → 深合并 `entityDef.aiTuningOverrides`（叶子键含 defense.bodyReachAllowance/activeBase/reflexMaxMs/retreat.normalThreat、attack.clashSeeker.baseBonus 等；activationThreshold/startupTooLateBase 已于 26.11.2 Step 0 删除，ep1_tavern_hall_night.json 中残留的 `startupTooLateBase` 键已无人读取，可顺手清理）→ 挂载 `entityDef.aiProfile`；`AIController.#extractPostureOverrides` 从实例 tuning 提取 Posture 层 5 attackPreferences/throwPreference/repetitionCostRate/**clashSeekerWeight**/**fatigueAwareness**（疲劳感知：统一疲劳意识周期档位，同时控制攻击资格门与 guard 压制——0=全盲 / 0.5=掷骰周期 / 1.0=全量生效，缺省 1.0；26.11.9 落地）全部走实例 profile 优先 → StateGraph profile 兕底兜底
- 投掷物结算：`scripts/Systems/ProjectileContactResolver.js`（独立管道，两阶段 Cut First → Hit Second，与 ContactResolver 并行由 CombatSystem 驱动）
- NPC 控制器：`scripts/Systems/NpcController.js`
- NPC 行为基类：`scripts/Systems/NpcBehaviors/NpcBehavior.js`（策略模式）
- 跟随行为：`scripts/Systems/NpcBehaviors/FollowingBehavior.js`（同伴跟随）
- 帧时钟（权威时间源）：`scripts/Systems/FrameClock.js`（全游戏唯一时钟，Hybrid 模型 fixedTime + accumulator，详见 `plans/archived/统一时间源与 Render 采样架构设计.MD`）
- 时间控制系统：`scripts/Systems/TimeControlSystem.js`
- 战斗会话抽象：`scripts/Systems/BattleSession.js`（`createBattleSession` 严格 1v1 校验 + 每场独立 session 对象；绑定 playerId/opponentId/battleDef/enterSequence/exitSequence/retryCheckpointSpawnId）
- 顶层流程管理器：`scripts/Systems/GameFlowManager.js`（Game-scoped，跨 Scene 存活；MENU/PLAYING/ENDING 三态，纯事件驱动不进主循环；主菜单显隐 + HUD DOM 显隐 `_setHudVisible` + `_suspendWorld/_resumeWorld` 冻结/恢复；通关 ending 时序见 `plans/26.11.11 主菜单和通关逻辑.MD`）
- 游戏模式管理器：`scripts/Systems/GameModeManager.js`（持有 ExploreMode / BattleMode 实例，负责模式切换 + 序列播放 + pending/active session 转移；Scene-scoped，每次 Scene.init 重建，只服务场景内玩法模式）
  - ⚠ 约束：`Game.teardownGameplay()`（restoreCheckpoint / unloadScene / 回主菜单共用）调完 `currentMode.exit()` 后必须将 `currentMode` 摘回 explore（或 null）——exit 只清数据不动 currentMode，若不摘除，旧场景 dispose 前每帧仍跑旧 mode 的 updateRender，把败北时刻残值写回 sharedContext，导致下一轮入战 blend 结束后 DuelCameraRig 读到脏 basePosition/fighterDistance、镜头多缩放一次。若后续改 GameModeManager 切换语义或新增跳过 exit 的 teardown 路径，需重新评估此约束。
- 探索模式：`scripts/Systems/Modes/ExploreMode.js`（驱动场景探索、多 trigger 重叠取最近、写入 pendingBattleSession、入场前应用本场 duelCamera + 播放入场序列；sequence trigger type=sequence 支持非战斗过场；cutsceneInvokers 世界状态自动触发过场，ending 语义：黑屏回调 advanceScenario + 通关画面 → 主菜单——26.11.14 解耦后 ending 归 SceneDef invoker，BattleDef.onVictory.ending 已移除）
- 战斗模式：`scripts/Systems/Modes/BattleMode.js`（`enter({session})` 保存 activeSession，player/opponent/CombatSystem/ProjectileManager 全从 session 取，不再按数组位置猜身份；exit 清理 active+pending+本场投掷物；stageBounds 在场内应用）
- 场景序列器：`scripts/Systems/SceneSequencer.js`（支持 `STEP_TYPE` 整数枚举 step）
- 时间轴序列器：`scripts/Systems/TimelineSequencer.js`（多 track + clip + callback handler，文档见 `docs/TimelineSequencer.md`）
- 过场序列文件：`Data/Sequences/*.json`（prologue_intro / prologue_outro / prologue_cs_rabble_flee / ep1_cs_tavern_night_intro / ep1_ending——后者 26.11.14 起由 ep1_tavern_night.json 的 cutsceneInvokers 世界状态触发，不再由 BattleMode 接力播放）
- TimelineSequencer 用户文档：`docs/TimelineSequencer User Guide.md`
- 相机管理器：`scripts/Systems/CameraManager.js`
- 决斗相机：`scripts/DuelCameraRig.js`
- 探索相机：`scripts/ExploreCameraRig.js`（cameraBoundaries 正交视窗 clamp：轴区间不足时该轴冻结在边界中心对称溢出；视口尺寸读 `window.innerWidth/innerHeight`，宽高比敏感，本地测试建议走 `itch_view.html` 对齐 itch iframe 16:9）
- 演出相机：`scripts/ScriptedCameraRig.js`（正交固定画幅，sequence 专用）
- 舞台边界：`scripts/Systems/StageBoundary.js`
- 推盒解析器：`scripts/Systems/PushboxResolver.js`
- 探索碰撞系统：`scripts/Systems/ExploreCollisionSystem.js`
- 角色工厂：`scripts/CharacterFactory.js`（四条装配路径：hero / rabble / traveller / merchant）
- 场景/战斗定义：`scripts/SceneDefs.js`（SceneDef + BattleDef 硬编码数据 + `createEntityFromDef` 工厂；BattleDef 支持 `enterSequence` / `exitSequence` override 覆盖 SceneDef 默认；`onVictory.checkpoint = {spawnId}` 显式进度 checkpoint 策略，与入场前 `trigger.checkpointSpawn` 的失败 retry checkpoint 语义分离）
- 场景定义注册表：`scripts/SceneDefRegistry.js`（硬编码 SceneDef 注册 + 异步 fetch JSON 缓存 + 同步查表 fallback）
- Prologue 场景定义：`Data/SceneDefs/prologue.json`（首个外部化 SceneDef，三层视差环境）
- 场景里程碑定义：`Data/ScenarioMilestones.js`（scenario 枚举常量）
- 世界状态：`scripts/WorldState.js`（scenario / flags / quests / sceneStates）
- 任务管理器：`scripts/Systems/QuestManager.js`（WorldState 唯一写入入口）
- 背包管理器：`scripts/Systems/InventoryManager.js`
- 玩家控制器：`scripts/Systems/PlayerController.js`（输入 → 移动 + 指令队列 + buff 管理）
- 可拾取实体：`scripts/Enties/PickableEntity.js`（轻量实体，不继承 CharacterBase）
- UI 组件：`scripts/UI/InventoryBar.js`、`scripts/UI/BuffBar.js`、`scripts/UI/HpBar.js`、`scripts/UI/StaminaBar.js`
  - HpBar：♥ 文本渲染，两个实例——`#hp-bar`（左上角，玩家）+ `#hp-bar-right`（右上角，对手，BattleMode.updateRender 同步、exit 清空防残留）；右锚定容器宽度收缩，爱心减少自然从左端发生（格斗游戏镜像布局，零翻转逻辑）；右上角容器 z-index 0 低于 fade 黑屏（1）——对手战败时 hp>0，用 20 会浮在黑屏上
  - StaminaBar：玩家头顶耐力条（世界坐标投影锚定，BattleMode 懒创建、enabled=false 不渲染）+ 对手镜像条（右锚定填充、从左向右减少，`stamina-bar-fill--mirrored`：float right + 渐变翻转 + background-position right top；必须用 `background-image` 属性而非 `background` 简写，否则重置基础类 `background-size: 168px 100%` 导致光谱色标失效）；`#syncStaminaBar` 按实体对象身份比对（`bar.character !== character` 不一致即 dispose 重建），修复复活/场景重建后旧条残留绑定已销毁实体导致条消失（且零日志）；`.stamina-bar-track` z-index 0，fade 黑屏可覆盖
- 音频系统入口：`scripts/Systems/AudioManager.js`（Game 持有，Scene 通过 `this._game.audioManager` 访问）
- 音频数据库：`scripts/Systems/Audio/AudioDatabase.js`（AudioId → Clip Definition）
- 音频池：`scripts/Systems/Audio/AudioPool.js`（基于 `BABYLON.Sound` 的缓存与复用）
- 音频播放器：`scripts/Systems/Audio/AudioPlayer.js`（随机 Clip + 音量 + Pitch + 频率限制）
- 音效语义翻译层：`scripts/Systems/Audio/SfxResolver.js`（事件 type → audioId 表驱动映射；mode: direct/surface/impact；map 未收录的 type 静默忽略）
- 地表查询：`scripts/Systems/SurfaceQuery.js`（按世界坐标查 SurfaceType，矩形区域 + defaultSurfaceType，逆序后命中优先）
- 音乐播放器：`scripts/Systems/Audio/MusicPlayer.js`（BGM 管理 + crossfade/cut 状态机，lazy load + onload pending play）
- 环境音播放器：`scripts/Systems/Audio/AmbientPlayer.js`（多轨 ambient 管理，lazy load + pending play，与 MusicPlayer 模式对称）
- 音频配置：`Data/Audio/audio_clips.json`（audioId→clip 资源映射，每条 def 含 `bus` 字段作为资源属性）+ `Data/Audio/audio_buses.json`（5 条总线 master/music/sfx/ui/ambient）+ `Data/Audio/music_clips.json`（BGM 定义）+ `Data/Audio/sfx_map.json`（语义事件→audioId 映射：footstep 走 surface 模式，combat_impact 走 impact 条件规则集模式）
- 音频设计稿（已归档）：`plans/archived/AudioSystemDesign.MD`（v0.2，Step 1-5 全部落地；§8「与 Animation 集成」由 AnimationEventSystemDesign 接管）
- 动画事件系统设计稿（已归档）：`plans/archived/AnimationEventSystemDesign.MD`（v0.1，三层架构 Animation → AnimationEvent → Presentation Systems；Step 6a/6b 已落地，Step 6c 后置）
- 动画事件资源目录：`Data/AnimationEvents/<char>/*.events.json`（sidecar 模式，与 atlas 对齐；战斗角色每 clip 一文件，NPC 一文件含所有 clip）
- 音频工具用户文档：`docs/Audio Tools User Guide.MD`
- 游戏入口：`scripts/Game.js`（WorldState / QuestManager / InventoryManager / AudioManager / Scene 的顶层组装；`_setupDebugConsole` 提供 debug.press/forceHit/forceState/probeHit/probeGuard/cancelProbe/trace 验证钩子 + `_runDebugProbes` 帧对齐探针调度器，确定性复现输入缓冲竞态见 `plans/26.12.23 输入缓冲策略调整.MD` §6.5；整套控制台与探针受 `IS_RELEASE` 门控，release 构建经 `scripts/tools/build_release.ps1` 覆写 ReleaseFlag.js 剥离）
- AI 系统说明：`docs/AI系统说明.MD`（四层架构 + 配置位置 + 调参索引 + aiProfile 指南）
- AI Profile 档位：`Data/AIProfiles.js`（tutorial / normal / elite / boss 四档 knob：baseDefense/decayAlpha/distanceAppetite/retreatDesire + Posture 层 5 个姿态旋钮 + attack 偏好分等）
- 计划文档：`plans/` 目录（已完成计划归档在 `plans/archived/`）

资源：
- 动画图集：`Art/Sprite/longswordman/`、`Art/Sprite/rabble_stick/`、`Art/Sprite/manatarms_sword/`、`Art/Sprite/NPCs/`
- 碰撞蒙版图集：`Data/CollisionMask/longswordman/`、`Data/CollisionMask/rabble_stick/`、`Data/CollisionMask/manatarms_sword/`
- 根运动数据：`Data/RootMotion/longswordman/`、`Data/RootMotion/rabble_stick/`、`Data/RootMotion/manatarms_sword/`、`Data/RootMotion/NPCs/`
- NPC 占用盒数据：`Data/RootMotion/NPCs/*.occupancy.json`
- 碰撞扫描输出：`Data/CollisionMask/**/*.collider.json`
- 推盒扫描源：`Data/PushBox/<char>/*.png`（pushbox mask atlas，`extract_collision_boxes.ps1 -PushBoxPng` 参数传入生成）
- 刀光 marker 扫描源：`Data/TrailMarker/<char>/*.png`（#00FFFF 点位 mask atlas，`extract_collision_boxes.ps1 -TrailMarkerPng` 生成 `frames[].trailMarkers`；点位独立 PNG，不复用 CollisionMask，D9）
- 音频原始合包：`Audio/sfx/_raw/*.wav` + `sliceinfo.txt`（不入 AssetManifest）
- 音频切片中间产物：`Audio/sfx/<合包名>/slice_NN.wav`（仍为源格式）
- 音乐资源：`Audio/music/*.wav`（待定）
- 运行时 sfx 资源：`Audio/sfx/combat/*.wav`、`Audio/sfx/<分类>/`（入 AssetManifest `audio.sfx` 分组）

离线工具：
- 碰撞扫描脚本：`scripts/tools/extract_collision_boxes.ps1`（支持 `-TrailMarkerPng` / `-PushBoxPng` 可选输入；可选 mask 采用 `.scancache` 就地缓存机制——传参则重扫并写缓存，漏传则按上次产物 provenance 或目录约定反查读缓存，PNG 新于缓存自动重扫，无缓存自动扫描建缓存，均不静默丢数据；产物 `source.pushboxSource`/`trailMarkerSource` 记录 scan/cache/none；详见 `COLLIDER_UPDATE_SKILL.md`）
- NPC 占用盒提取脚本：`scripts/tools/extract_rootmotion_occupancy.ps1`
- 音频切片脚本：`scripts/tools/slice_audio_pack.ps1`（Mode: Scan / Slice / EvenSplit / EvenSplitBatch）
- 音频格式转换脚本：`scripts/tools/convert_audio_format.ps1`（采样率/位深/声道转换）
- 注意：旧路径 `scripts/extract_collision_boxes.ps1` 可能仍存在（文件锁），后续可再清理

## 4. 动态状态
> 当前进行中的计划、已完成事项与最近归档（含 Update Log）统一见 [plans/INDEX.md](plans/INDEX.md)，不再在此重复维护，避免双份不同步。

## 5. 当前碰撞数据与约定
1. 扫描颜色约定：
   - `#FFFF00`：`hitbox`
   - `#FF0000`：`weaponbox` + `subtype = strong_blade`（强剑身/防御侧，刀背；Manatarms 的 strong_blade 同时也是常驻 shield box）
   - `#E37800`：`weaponbox` + `subtype = weak_blade`（弱剑身/攻击侧，刀刃）
   - `#7082C1`：`root`
   - `#FF00FF`：`hand` 锚点（与 root 同扫 RootMotion PNG）
   - `#CC00FF`：breath 锚点（嘴部，与 root/hand 同扫 RootMotion PNG，连通域只取质心，单帧 1 个超过有 WARNING；未画点的 clip 该帧为 null）
   - pushbox 扫描颜色：查 `extract_collision_boxes.ps1` 脚本内 `PushBoxColor` 变量
   - `#00FFFF`：trailmarker（刀光点位，非盒——连通域只输出质心不拟合 OBB，`minPixels=2`，单帧最多 2 个，超过有 WARNING）
2. 每帧可有多个矩形，导出为 OBB：`cx, cy, w, h, angle`。⚠ `angle` 为像素空间约定（y 向下），任何世界空间消费（SAT 判定 / 渲染 rotation.z / 投影计算）必须取负，否则斜置盒被镜像（26.12.22 假阳性命中根因）
3. 跨帧 `id` 采用跟踪分配（位置连续性优先，尺寸变化允许）。
4. 碰撞盒厚度约定：`40`（2D 数据无厚度，先固定）。
5. 当前扫描脚本会将 `CollisionMask` 与 `RootMotion` 汇总导出为单个 `.collider.json`。
6. `.collider.json` 中约定：
   - `frames[].boxes[]`：碰撞盒
   - `frames[].anchors.root`：root 锚点（另有 hand / breath 锚点，同结构 `{cx, cy}`，同扫 RootMotion PNG）
   - `frames[].trailMarkers`：刀光 marker 质心 `[{cx, cy}, ...]`（cx 升序；1 点 = 采样点收尖，2 点 = 连线中点为采样点、连线长度为宽度、连线方向为刃向截面）
   - `source.pushboxSource` / `source.trailMarkerSource`：可选 mask 数据来源溯源（scan=本次实扫 / cache=读 `.scancache` / none=无数据）
   - 可选 mask 缓存文件 `*.scancache`（与 mask PNG 同目录同名）：记录上次扫描结果 + 源 PNG 时间戳 + 帧名单，不入版本库（`.gitignore` 已忽略）
7. 当前 `pushbox` 已实现：`scripts/tools/extract_collision_boxes.ps1` 支持 `-PushBoxPng` 参数扫描 pushbox 颜色（运行时为 `type="pushbox"`），`scripts/Systems/PushboxResolver.js` 从 snapshot.boxes 过滤 type==="pushbox" 做角色间分离，防止角色穿模。
8. 当前 `weaponbox` 采用 `type = weaponbox` + `subtype = strong_blade / weak_blade`，不新增独立顶层 type。
9. NPC 使用独立的轻量碰撞数据格式（`rootMotionOccupancyData`），由 `scripts/tools/extract_rootmotion_occupancy.ps1` 生成，仅含每帧 `anchors.root` + 固定尺寸 `occupancy.aabb`，不依赖 `.collider.json`。脚本必须扫 `Data/RootMotion/.../*.png`（root motion mask 专用 PNG，不是 `Art/Sprite` 复合 atlas——后者角色像素会覆盖 root 标记导致帧间扫描不一致）；`$OCCUPANCY_H` 固定为 `16`（不是 24），避免 AABB 中心在 root、高度过大下延导致碰撞范围虚大。

## 6. 当前已知限制与注意点
1. LibreSprite 1.1-dev 不便直接写文本标签，当前主要走"颜色 + 几何扫描 + 外置 JSON"方案。
2. 若同帧多个矩形相互接触/重叠，会在连通域阶段被合并，需要绘制时留间隔。
3. 直接执行 `.ps1` 可能被本机 PowerShell `ExecutionPolicy` 拦截；必要时可通过 `powershell -ExecutionPolicy Bypass -File ...` 运行离线扫描脚本。
4. `weaponbox` 的 debug 显示由 `CollisionComponent` 负责；`root` 点的 debug 显示由 `Character` 负责，二者统一跟随 `X` 键显隐（`Scene._applyDebugVisible` 统一下发，刀光 debug 采样点、P2-hit 冻结快照（`CombatSystem.setDebugHitFreezeVisible`）同链路联动）。
5. 当前项目尚未在 sprite 资源中增加额外"方向数据"字段；阶段性约定建议以运行时 `facing` 为主，默认资源原始朝向视为"面向右"，左向优先通过镜像获得。
6. PowerShell 脚本需兼容 Windows 自带的 PowerShell 5.x：
   - 不支持 `?.` null 条件运算符（PS7+ 语法），需用 `if ($x) { ... $x.Prop }` 等价实现
   - 不支持 `::new()` 直接调用（部分场景），优先用 `New-Object`
   - UTF-8 无 BOM 的中文注释会被 PS5 按 GBK 解码导致乱码，跨版本脚本统一用英文注释
   - 运行指令：`powershell -ExecutionPolicy Bypass -File xxx.ps1 [args]`
6. `ContactResolver` / `ProjectileContactResolver` 碰撞判定为 2D OBB SAT（含旋转角）。⚠ 角度换算必须取负（资产像素空间 y 向下 → 世界空间 y 向上），与渲染层 `rotation.z = -angle` 同口径——曾因镜像倾角导致斜置盒假阳性命中（"视觉未接触却判定命中"，26.12.22 修复）。另：`distX/sumHalfX` 诊断日志用原始 half 未做旋转投影，斜盒（|angle|>30°）数字仅供参考
7. 攻击结束当前按"当前帧是否仍存在 `attackInstanceId`"隐式判断；若后续出现"中间空帧再出刀"动作，需要改为更显式的生命周期机制。
8. `ImpactContext` 已增加生命周期守卫（`expectedStateAtResolve` + `stateEntrySerialAtCreate`），用于避免过期 `nextState` 在 `impact` 结束时误跳转。
9. `ContactResolver` 当前采用"同一攻击实例对同一目标只取首次结果"的规则：若该 `attackInstanceId|targetId` 已产生 `hit`，后续 guard/parry 不再覆盖该结果。
10. 场景切换触发器（sceneSwitch）需要玩家按交互键（E/J/手柄X）才能触发，防止室内外双向 trigger 重叠导致的死循环切换；trigger 箭头提示默认"进入范围才显示并播帧动画"，arrow 配置加 `idleVisible: true` 后改为常驻静止显示（不 tick 停在第 0 帧），玩家进入后才开始播动画（`AABBTrigger.isHintIdleVisible` + `ExploreMode.#updateHintArrows` 三态分支，当前 6 个 SceneDef 的 7 处 sceneSwitch trigger 均已启用）
11. AABBTrigger debug 网格使用 `renderingGroupId = 3` 确保渲染在最上层，不被场景元素遮挡。
12. `pickable` 的 sceneStates 持久化（`markPickableCollected`）已就绪，拾取时写入 + 加载时 spawnIf 过滤均已实现。
13. Scene 不再持有稳定对象别名字段（cameraManager/cameraRig/playerController 等），业务方法统一通过 `this._game.xxx` 或 `this.sharedContext.xxx` 访问；稳定对象生命周期归 Game。
14. CharacterBase 有 `controlledBySequence` 标记：sequencer 的 moveActorTo 期间设 true，阻止 controller 覆盖 moveIntent 和 transition 评估，同时 `_applyMovement` 开头加守卫跳过 frameSpeeds/stateSpeed/moveIntent 三个位移分支，确保 sequencer 期间 position 写入来源唯一（只有 moveActorTo 的绝对设置），消除位置双写。`ExploreCollisionSystem.resolveMovement` 也加同样守卫，sequencer 期间跳过 staticBlockers 推开 + walkArea clamp（避免 moveActorTo 走到 walkArea 边界外被钳回）。NpcCharacter/PropEntity 不需要该标记（无 transition 覆盖问题），但 NpcCharacter 的 idle/following 行为由 IdleBehavior/FollowingBehavior 数据驱动（idle clip 配置在 NpcDef）。
15. sequencer 期间 ExploreMode 子系统门控：`sceneSequencer.isBusy()` 期间，①`NpcController.update` 的 idle→greeting 转换跳过（避免气泡误触）②`ExploreMode.#updateDialogueBubble` 跳过（避免把 sequencer 显式 show 的气泡误 hide）③`moveActorTo` 的 `controlledBySequence` 标记让 ExploreCollisionSystem 早退。气泡的显隐完全由 `dialogueBubble` clip 控制（见 TimelineSequencer 文档 §5.12），位置更新照常跑（视锥剔除正常生效，NPC 出相机视野时气泡自动隐藏）。
16. **Mode 切换 clip 位置规范**（设计文档 §6.5）：涉及 mode 变化的 sequence，`switchMode` clip 必须放在末尾（`atMs == durationMs`），禁止放中间。配套机制：① sequence 期间 `BattleMode.enter` 不调 `switchRig`（由 `cameraBlend` clip 的 endBlend 负责）；② `DuelCameraRig.compute` 在 `fighterDistance==null`（mode 未 enter）时 return prevState hold。三者配套，缺一不可。窗口期（blend.endMs → switchMode.atMs）相机定格在 blend 终值，属 cinematic 定格语义。
17. **统一时间源架构**（设计文档 §7 阶段 1-3 已落地）：全游戏唯一 `FrameClock` 实例（`scripts/Systems/FrameClock.js`），主循环走 `advance/stepFixed/refreshRender`；TimelineSequencer 与 CameraManager 改造为采样化（`sample(renderTime)` 纯函数求值），moveActorTo/cameraBlend handler 改为 `onEnter/sample/onExit` 三段式。TimeControlSystem 与 FrameClock 正交（参数注入 `clock.fixedDelta`，不读 clock 内部状态）。
18. **Render 插值架构**（设计文档 §7 阶段 3 已落地）：Simulation Driven 实体（玩家走位、普通 NPC）走 `lerp(previous, current, renderAlpha)` 插值路径；Sampleable 实体（sequencer 控制的 actor、cameraBlend）走 `sample(renderTime)` 直采路径不插值。分流标志为 `supportsRenderSampling`（默认 false），在 `moveActorTo`/`moveActorByDirection` 的 start/end 与 Phase 2 的 `controlledBySequence` 配套设/重置（前者控渲染采样路径，后者控 fixedUpdate 行为，sequencer 期间两者同设 true、结束同设 false）。**实现偏差**：设计稿 §8.7 原写「`CharacterBase.fixedUpdate` 末尾快照」，实际将 snapshot/restore 移到 `Scene.fixedUpdate` 边界（`gameModeManager.fixedUpdate` 前后配对调用），原因是要覆盖 `ExploreCollisionSystem.resolveMovement` 的 walkArea clamp 与 `PushboxResolver.resolve` 的 pushback 这些 `character.fixedUpdate()` 返回之后才执行的后置 position 写入。`_renderTransformSynced` 状态位用于处理两个边界：首次 snapshot 时同步 previous=current=root.position 避免 (0,0,0)→spawn 闪烁；sequencer end 时重置避免从过期快照 lerp 跳变。`Scene.updateRender` 重排为 `sample → _interpolateEntities(renderAlpha) → mode.updateRender → camera.update`，保证相机 target 读到插值后位置（设计文档 §7 阶段 3 要求）。
19. **Companion 碰撞与避障**（设计文档 `plans/archived/Companion 碰撞与避障设计.MD`，Step 1-4 已落地）：本游戏是 beat'em up 风格 2.5D（XY 二维移动，Y 是远近不是跳跃，无跳跃机制，walkArea 通常狭长矩形）。① Charlotte 同时进 `dynamicActors` + `staticBlockers`（`ExploreMode._buildIndices` 用 `if` 非 `else if` 允许双重身份，勿加 `!isCompanion` 排除）；② `NpcCharacter.isBlockingNow()` 基于 `_isFollowing` 标志（非 currentBehavior getter）：`blocksMovement && !_isFollowing` 才阻挡，`setFollowing` 由 `NpcController.startFollow`/`stop` 维护；③ `ExploreCollisionSystem.resolveMovement` 循环 blockers 必须 self-exclusion（`if (blocker === entity) continue;`），否则 companion 会阻挡自己，sequence 期间把她移到 walkArea 边界时会被挤出；④ `FollowingBehavior` 双轴 (X+Y) 跟随 + Y 轴 Separation：X 用 `followStart/Stop`，Y 用 `followDeadbandY/StopY`（player.y+区间停，不抠死同 y），Separation 的 `_sepDirY` 带 hysteresis（enter 时锁定 sign 避免穿越玩家时正负翻转抖动）；⑤ `ExploreCollisionSystem` debug mesh 必须挂 `entity.root` 作 parent（local position 按 AABB 中心偏移），否则 debug 框不跟随移动会误判碰撞范围虚大；⑥ `dynamicActors` 解算顺序固定 player → companion（player 先 push、先解算），companion 跟的是 player 本帧最新位置，避免同帧互相参考振荡。遗留 §10.3「Charlotte following 移动中被玩家挡」未实现（player 未进 blockers）。
20. **Animation pause/resume 设计约定**（TimelineSequencer 新增 clip）：`pauseAnimation` / `resumeAnimation` 只在 `FrameAnimationComponent` 层冻结帧推进，不改 CharacterBase 上层逻辑。`_consumeTransition` 正常执行但 `normalizedTime` 不变，依赖动画进度的 transition 条件自然 freeze。`enterState` 内部 `animation.play()` 会重置 `_paused = false`，所以 pause 期间发生状态切换会自动解除暂停，不会残留脏状态。详见 TimelineSequencer User Guide §5.16 / §5.17。
21. **cameraBlend 静态快照缺陷与三者对齐规则**（26.11.14 定性，修复性价比低暂接受）：`cameraBlend` 的 `toState` 是 startBlend 时的一次性快照，blend 期间目标位移积攒到 endBlend 归还瞬间释放成镜头跳变（实测 5.5s blend 攒 2.1 单位 target 瞬移）。设计规则：退场类 sequence 的**最后一段 `cameraBlend.endMs`、`switchMode.atMs`、`durationMs` 三者对齐**，归还/切模式/序列结束同帧完成无冻结窗口——只对齐 switchMode 和 durationMs、blend end 留前是不够的。诊断特征与修复尝试记录见 TimelineSequencer User Guide §9.4 规范 2 / 规范 4。
22. **视口宽高比敏感性**：相机 clamp（ExploreCameraRig/DuelCameraRig）与正交尺寸依赖 `window.innerWidth/innerHeight`；itch 部署页嵌在固定 16:9 iframe 里，本地宽扁窗口下行为可能不同（26.11.30 tavern hall Y 轴边界跳过 bug 即此因）。本地复现部署视口用 `itch_view.html`，不要用改窗口大小的方式验证相机边界。
23. **dodge 无敌语义的两套消费口径**：近战 `ContactResolver` 判定 snapshot 顶层 `dodgeActive` 字段（Phase 2 dodge 全免疫）；投掷物 `ProjectileContactResolver` 判定 per-box `invincible` 标志（`getCombatSnapshot` 对 `invincible || dodgeActive` 的 hitbox 统一打标）。两条管道结果一致（dodge 免疫），但检查位置不同——任何绕过 Resolver 直接调 `takeDamage` 的代码（如调试探针/脚本）必须用近战口径 `snapshot.dodgeActive` 判定命中资格，否则会复现出真实战斗中不存在的"dodge 中被命中"（per-box `invincible` 近战管道不消费，且 dodge 帧 collider 无 hitbox 盒会导致检查短路失效）；guard 态同理：真实路径是 guard_block 不换状态，直接 takeDamage 会把人从 guard 拽进 hit。另注意输入缓冲相关：`pendingCommands` 的真实滞留窗口来自消费侧 `canAct()` 冷却推迟消费（`CombatTuning.action.globalCooldownMs`，仅 committed 态攻击/guard/hit 退出回 idle 时触发，dodge→idle 不触发）——同帧"push vs hit"竞态不成立（BattleMode.fixedUpdate 内 push 先于 CombatSystem 命中）。

## 7. 当前文件结构
> 文件清单见 §3「当前目录与关键文件」（含职责说明），不再单独维护树形结构，避免双份不同步。



## 8. 协作约定（给后续 AI/开发）
1. 先保证可运行与可验证，再做结构优化。
2. 优先保持数据驱动：动画和碰撞都以外部 JSON 为准。
3. 计划文档统一组织在 `plans/` 目录，已完成文档归档到 `plans/archived/`。
4. 涉及大改（状态机/架构）先出方案再改代码。
5. 与用户沟通默认使用中文，给其它 AI 的交接文档也用中文，编码统一 UTF-8。

## 9. 关键路径索引（调用链 → 源文件）

### 9.1 顶层编排
```
Game (scripts/Game.js)
  -> WorldState (scripts/WorldState.js)
  -> QuestManager (scripts/Systems/QuestManager.js)
  -> InventoryManager (scripts/Systems/InventoryManager.js)
  -> AudioManager (scripts/Systems/AudioManager.js)
     -> AudioDatabase (scripts/Systems/Audio/AudioDatabase.js)
     -> AudioPool (scripts/Systems/Audio/AudioPool.js)
     -> AudioPlayer (scripts/Systems/Audio/AudioPlayer.js)
     -> MusicPlayer (scripts/Systems/Audio/MusicPlayer.js)
     -> AmbientPlayer (scripts/Systems/Audio/AmbientPlayer.js)
  -> Scene (scripts/Scene.js)
     -> GameModeManager (scripts/Systems/GameModeManager.js)
        -> ExploreMode (scripts/Systems/Modes/ExploreMode.js)
        -> BattleMode (scripts/Systems/Modes/BattleMode.js)
     -> SceneSequencer (scripts/Systems/SceneSequencer.js)
        -> TimelineSequencer (scripts/Systems/TimelineSequencer.js)
     -> CameraManager (scripts/Systems/CameraManager.js)
        -> DuelCameraRig (scripts/DuelCameraRig.js)
        -> ExploreCameraRig (scripts/ExploreCameraRig.js)
        -> ScriptedCameraRig (scripts/ScriptedCameraRig.js)
     -> CombatSystem (scripts/Systems/CombatSystem.js)
        -> ContactResolver (scripts/Systems/ContactResolver.js)
        -> PushboxResolver (scripts/Systems/PushboxResolver.js)
        -> StageBoundary (scripts/Systems/StageBoundary.js)
     -> SceneVisualSystem (scripts/Enties/SceneVisualSystem.js)
     -> QuestManager (scripts/Systems/QuestManager.js)
     -> InventoryManager (scripts/Systems/InventoryManager.js)
```

### 9.2 主循环
```
character_demo.js (主循环: clock.advance → while(stepFixed) fixedUpdate → refreshRender → updateRender)
  -> Scene.fixedUpdate(clock)
     -> SceneSequencer.fixedUpdate(clock)   // 内部 TimelineSequencer 读 clock.fixedTime 推进
     -> GameModeManager.fixedUpdate(dtMs, tickCount)   // surgical: Scene 从 clock 提取后转传
        -> ExploreMode/BattleMode.fixedUpdate()
           -> InputSystem (scripts/Systems/InputSystem.js)
           -> PlayerController / AIController / NpcController
           -> CombatSystem.fixedUpdate()
  -> Scene.updateRender(clock)
     -> SceneSequencer.sample(clock.renderTime)   // 采样型 clip 求值（cameraBlend/moveActorTo）
     -> _interpolateEntities(clock.renderAlpha)   // Phase 3：Simulation Driven 实体走 lerp(previous, current, renderAlpha)，supportsRenderSampling=true 的实体跳过
     -> GameModeManager.updateRender()
        -> ExploreMode/BattleMode.updateRender()
           -> 写 context.target / basePosition   // 读插值后位置（Phase 3 重排保证）
           -> SceneVisualSystem.update()
     -> CameraManager.update()
        -> activeRig.compute()  // 或 _blend.sampleDriven 路径（timeline 采样）
        -> _applyToBabylonCamera()
     -> audioManager.update(deltaTime)  // Game 持有，Scene 调用；第一阶段空实现（设计稿 C1）

> **Phase 3 snapshot/restore 配对**（Scene.fixedUpdate 边界）：
> ```
> Scene.fixedUpdate(clock)
>   -> _restoreEntityPositions()         // 将 root.position 还原为上一帧 snapshot.current（清除上一帧 updateRender 的 lerp 残留）
>   -> GameModeManager.fixedUpdate()     // _applyMovement + walkArea clamp + pushback 等所有 position 写入
>   -> _snapshotEntityPositions()        // previous ← current, current ← root.position（supportsRenderSampling=true 的实体跳过）
> ```
> snapshot/restore 不放在 CharacterBase.fixedUpdate 末尾的原因：walkArea clamp 与 pushback 在 character.fixedUpdate() 返回之后才执行，必须延后到 Scene.fixedUpdate 末尾才能捕获完整 position。详见规范第 18 条。
```
> AudioManager 由 `Game` 持有，`Scene.updateRender(deltaTime)` 调用 `audioManager.update(deltaTime)`。当前处于 Step 5 完成：`play`/`stop`/`playMusic`/`stopMusic`/`switchMusic`/`update`/`setPaused`/`attachScene`/`detachScene`/`setBusVolume`/`switchAmbient`/`stopAllAmbient` 已实现；TimelineSequencer `playAudio` clip 已接入（Step 3，默认 `stopOnInterrupt: true`，`bus` 字段已生效）；SceneDef `music`/`ambient` 字段已读入（Step 4/5，支持 null/string/array/object 含条件写法）；AudioBus 真正生效（`_activeSounds` Map 跟踪在播 Sound，`setBusVolume` 实时回写 `finalVolume = baseVolume × busVolume × masterVolume`，localStorage 持久化 `blinduel_audio_bus_volumes`）；AudioContext 解锁修复（监听 pointerdown/keydown/onUnlock 补播 loop sound，用 `meta.loop` 判断因 `BABYLON.Sound` 无 `isLooping` 公开属性）。详见 `plans/archived/AudioSystemDesign.MD` §7/§9/§11。
>
> AnimationEvent 链路（事件驱动音频改造已落地，plans/26.11.3 声音系统事件驱动改造计划.MD）：动作时机类：`FrameAnimationComponent.fixedUpdate()` 帧推进命中事件帧 → `onAnimationEvent` 回调 → `AnimationEventBus.dispatch(payload)` → AudioManager.wireAnimationEventBus 订阅 → **SfxResolver 查 sfx_map 翻译** → `audioManager.play(audioId)`（map 未收录的 type 静默忽略，如 throw_draw/throw_release）。战斗结果类：ContactResolver/ProjectileContactResolver 产出 effects（context 携带 sourceMaterial/impactClass/targetSurface 材质字段）→ CombatSystem 消费分支 dispatch **统一 `combat_impact` Impact Event**（context 五字段：interaction/sourceKind/sourceMaterial/impactClass/targetSurface，bus 引用由 Game 回填）→ SfxResolver impact 模式：rules 条件部分匹配 → fallbacks[interaction] → 静默。interaction 取值：body_hit/weapon_clash/shield_block/shield_broken/projectile_cut/projectile_deflect/projectile_hit；**未命中无 combat 事件**（打空只有动画 swing 破空声）；parry/guard_block 复用 clash effect 靠 contactType 区分不发声。材质数据归属：招式撞击材质 `impactMaterial` 在状态图攻击态、防御接触面 `contactSurface` 在 guard/shield 态（override 状态图顶层 `bodySurface` 兜底）、投掷物 `material` 在 ProjectileDefs——CombatCharacter 构建 box 时解析（impactMaterial 仅 attack box；contactSurface 所有 box），两个 Resolver 透传进 effect context。地表脚步：SceneDef `defaultSurfaceType`（目前软硬两档 soft/hard）→ Scene.init 构建 SurfaceQuery 注入 AudioManager（dispose 置空）→ footstep 按 `payload.source.root.position` 查 SurfaceType：hard → `footstep_hard`，其余回退 `footstep`（软）。后置 backlog（计划 §3 Step 4）：轻重击变体、武器材质变体、intensity 分层、3D spatial、受击 VO。
>
> 刀光采样链路（几何阶段已落地）：`CombatCharacter._updateTrailRenderer()`（动画帧推进 + root 位移之后调用；hitstop/impact 冻结路径提前 return → 采样自动停摆，D6）→ `TrailRenderer.update(ctx)`：读当前帧 `trailMarkers` 换算世界空间采样（采集时应用 facing，D4），peek-ahead 进最后 marker 帧建 ribbon 上色（`getTrailColor(attackTrajectory)`），帧推进越过取样窗口即启动消散（enterState hide 兜底；`CombatCharacter.fixedUpdate` 无条件 `trailRenderer.tick(dtMs)` 推进消散）。设计详见 `plans/26.10.31 刀光计划.MD` + `plans/26.11.1 刀光结束效果计划.MD`。

### 9.3 进入战斗
```
ExploreMode.#checkBattleTrigger()
  -> sceneSequencer.play(enterBattleSequence)
     -> TimelineSequencer 驱动 cameraBlend / waitUntil / moveActorTo 等 step
  -> switchMode("battle")
  -> BattleMode.enter()
     -> CameraManager.switchRig("duel")
     -> CombatSystem 激活
```

### 9.4 相机更新
```
BattleMode / ExploreMode.updateRender()
  -> 写入 context.target / basePosition（角色连线中点 / 主角位置）
  -> CameraManager.update()
     -> activeRig.compute(context)
     -> _applyToBabylonCamera()（平滑插值写入 Babylon Camera）
```

### 9.5 控制器链路
```
InputSystem (scripts/Systems/InputSystem.js)
  -> PlayerController (scripts/Systems/PlayerController.js)
  -> AIController (scripts/Systems/AI/AIController.js)
     -> CombatMemory (scripts/Systems/AI/CombatMemory.js)     // Layer 0
     -> CombatPosture (scripts/Systems/AI/CombatPosture.js)   // Layer 1
     -> AIKnowledgeRegistry (scripts/Systems/AI/AIKnowledgeRegistry.js)
     -> ProjectileDefs (Data/ProjectileDefs.js)               // 投掷物 static def
     -> ProjectileManager (scripts/Systems/ProjectileManager.js) // BattleMode 注入
  -> NpcController (scripts/Systems/NpcController.js)
  -> TestController (scripts/Systems/TestController.js)
  -> DummyController (scripts/Systems/DummyController.js)
```

### 9.6 WorldState / QuestManager 写入链路
```
BattleMode.onVictory → questManager.advanceTo(scenario) / setFlag()
NpcController.action  → questManager.executeAction(actionName) / executeDirectives()
ExploreMode.pickup    → questManager.markPickableCollected() / setQuestStage()
      ↓
  QuestManager → world.setScenario() / world.setFlag()（触发 _notify）
      ↓
  WorldState (scenario / flags / quests / sceneStates) — 观察者模式
      ↓
  Scene._onWorldStateChange() → 遍历 _pendingSpawns → _spawnEntity()
      ↓
Scene.init() 查询 → Entity spawnIf 过滤 + Trigger condition 启用/禁用
（运行时 spawnIf 满足 → 动态 spawn + controller 绑定 + ExploreMode 重建索引）
```

### 9.7 场景切换链路
```
ExploreMode.#updateSceneSwitchTrigger()
  → 检测 hero 与 sceneSwitch trigger 重叠
  → 交互键按下 → scene._pendingSceneLoad = { sceneDef, spawnId }
  → Scene.fixedUpdate() 消费 _pendingSceneLoad
  → Scene._loadScene() → dispose() → init() → hero 放置到 spawn 点
```
