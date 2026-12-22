import { BaseMode } from "./BaseMode.js";
import { FACING_MODE } from "../../Enties/CharacterBase.js";
import { STEP_TYPE } from "../SceneSequencer.js";
import { ProjectileManager } from "../ProjectileManager.js";
import { ThrowComponent } from "../../Components/ThrowComponent.js";
import { getProjectileDef } from "../../../Data/ProjectileDefs.js";
import { StaminaBar } from "../../UI/StaminaBar.js";
import { CombatTuning } from "../../../Data/CombatTuning.js";


export class BattleMode extends BaseMode {
    constructor(context) {
        super("battle", context);
        // BattleSession 生命周期槽位（active）：enter({ session }) 时设置，exit 时置 null
        this._activeSession = null;
        // 耐力条归 X 键 debug 链路（Scene._applyDebugVisible 下发）
        this._debugVisible = true;
    }

    setDebugVisible(visible) {
        this._debugVisible = !!visible;
        this._staminaBar?.setVisible(this._debugVisible);
        this._oppStaminaBar?.setVisible(this._debugVisible);
    }

    enter(payload) {
        const { cameraManager, actorRegistry } = this.context;
        // 战斗结束只处理一次（#checkBattleEnd 每帧调用）
        this._battleEndHandled = false;

        // active session：优先 switchMode clip 注入的 payload.session（ExploreMode 第 3 步），
        // 兜底 sharedContext.pendingBattleSession。本场 player/opponent 只从 session 身份获取，
        // 不再依赖 combatants 数组位置或全局敌人别名（多战斗重构 §4.5）。
        const session = payload?.session ?? this.context.pendingBattleSession ?? null;
        this._activeSession = session;

        if (typeof payload?.fighterDistance === "number") {
            this.context.smoothedFighterDistance = payload.fighterDistance;
        }

        if (session) {
            this._battleDef = session.battleDef;
            this._combatantEntries = [
                { id: session.playerId, entity: session.player },
                { id: session.opponentId, entity: session.opponent },
            ];
            this._combatants = [session.player, session.opponent];
        } else {
            // 无 session 直入路径（主流程不再产生）：保留旧式解析并告警，避免直接崩溃
            const battleDef = payload?.battleDef;
            console.warn("[BattleMode] enter without BattleSession — falling back to battleDef.combatants array order");
            this._battleDef = battleDef ?? null;
            this._combatantEntries = (battleDef?.combatants ?? [])
                .map(id => ({ id, entity: actorRegistry?.get(id) }))
                .filter(e => e.entity);
            this._combatants = this._combatantEntries.map(e => e.entity);
        }

        // 设计规范（见 plans/统一时间源与 Render 采样架构设计.MD §6.5）：
        // sequence 期间 rig 切换由 cameraBlend clip 的 endBlend 全权负责，mode.enter 不重复切 rig，
        // 避免 enter 的 switchRig 与 blend 的 switchRig 互相覆盖。非 sequence 直接进战斗时照常 switchRig。
        if (this.context.sceneSequencer?.isBusy?.()) {
            console.log(`[BattleMode] enter during sequence — skip switchRig (cameraBlend clip owns rig switch)`);
        } else {
            cameraManager?.switchRig("duel");
        }

        const { stageBoundary } = this.context;
        if (stageBoundary && this._battleDef?.stageBounds) {
            stageBoundary.setBounds(this._battleDef.stageBounds);
        }

        const stageBounds = this._battleDef?.stageBounds;
        for (const combatant of this._combatants ?? []) {
            if (combatant?.setFacingMode) {
                combatant.setFacingMode(FACING_MODE.LOCKED);
            }
            if (stageBounds && combatant) {
                combatant._battleYMin = stageBounds.minY ?? null;
                combatant._battleYMax = stageBounds.maxY ?? null;
            }
            if (combatant) {
                combatant.activeSpeedMode = "move";
            }
        }

        // ProjectileManager lifecycle — owned by BattleMode since projectiles are battle-scope.
        // Scene provides Babylon scene + entityPool for render interpolation.
        this._projectileManager = new ProjectileManager({
            scene: this.context.scene?.scene ?? null,
            entityPool: this.context.scene?.entityPool ?? null
        });

        // ThrowComponent 装配（战斗 scope，exit 时统一置 null）
        // - player：初始弹药从背包同步 dagger 数量（路径不变）
        // - 非 player：读 BattleDef.combatantConfig[id].throwAmmo，正数才装配；缺省/0 = 无投掷能力
        // 装配 key 用 BattleDef combatants 的 id（与 actorRegistry 成对遍历，不用实体自身 id）
        const { inventoryManager } = this.context;
        // 按 session 身份条目装配（id 用于查 combatantConfig，entity 是本场 live 实体）
        for (const { id, entity: c } of this._combatantEntries ?? []) {
            if (!c) continue;

            // maxHp override：BattleDef.combatantConfig[id].maxHp > 0 时覆盖 archetype 默认值
            const overrideMaxHp = this._battleDef?.combatantConfig?.[id]?.maxHp;
            if (overrideMaxHp && overrideMaxHp > 0) {
                c.combat.maxHp = overrideMaxHp;
                c.combat.hp = overrideMaxHp;  // 满血入场
            }

            // 耐力满值入场（每场重置当前值；maxStamina 已在构造时按 combatProfile 确定）
            c.combat.stamina = c.combat.maxStamina;

            if (c.kind === "player" && inventoryManager) {
                const ammo = inventoryManager.getThrowables().filter(it => it.id === "dagger").length;
                c.throwComponent = new ThrowComponent({ ammo });
            } else {
                const throwAmmo = this._battleDef?.combatantConfig?.[id]?.throwAmmo;
                if (throwAmmo > 0) {
                    c.throwComponent = new ThrowComponent({ ammo: throwAmmo });
                }
            }

            // projectileType 单一真相源在 throw state（StateGraph）：取首个 throwActive state，
            // 与 AIKnowledgeRegistry 扫描口径天然一致；无 throw state 时安全跳过（运行时默认 dagger）
            const throwStateDef = Object.values(c.stateGraph?.states ?? {})
                .find(s => s.throwActive === true);
            if (c.throwComponent && throwStateDef?.projectileType) {
                c.throwComponent.setProjectileType(throwStateDef.projectileType);
            }
        }

        // 给 AI Controller 注入 ProjectileManager（Phase 3 Step 5）
        // AIController 在 Scene 初始化时已构造好，BattleMode.enter() 才创建 ProjectileManager
        // 所以延迟注入：遍历 combatants 找 controller.setProjectileManager 方法
        for (const c of this._combatants ?? []) {
            const ctrl = c?.controller;
            if (ctrl?.setProjectileManager) {
                ctrl.setProjectileManager(this._projectileManager);
            }
        }

        // Subscribe to throw animation events — Phase 3b wireup.
        // throw_draw (frame 1): create carried sprite (dagger in hand)
        // throw_release (frame 2): dispose carried sprite + spawn real projectile
        this._carriedSprites = new Map();  // throwerId → { plane, texture, material }
        const bus = this.context.animationEventBus;
        if (bus) {
            this._throwDrawHandler = (payload) => this.#onThrowDraw(payload);
            this._throwReleaseHandler = (payload) => this.#onThrowRelease(payload);
            bus.subscribe("throw_draw", this._throwDrawHandler);
            bus.subscribe("throw_release", this._throwReleaseHandler);
        }
    }

    exit() {
        for (const combatant of this._combatants ?? []) {
            if (combatant) {
                combatant._battleYMin = null;
                combatant._battleYMax = null;
                combatant.activeSpeedMode = "walk";
                combatant.throwComponent = null;  // 清理 ThrowComponent — 战斗 scope，不跨战斗
            }
        }
        // 清理 BattleMode 独占的相机上下文，避免跨场景/跨战斗残留：
        // 下一轮 enterBattleSequence 的 2000~3000ms 窗口期（blend 已结束、mode 尚未 switchTo battle）
        // DuelCameraRig.compute 会读 sharedContext，若 fighterDistance/basePosition 为上次战斗残值，
        // 安全网（!basePosition || !target || fighterDistance==null）失效，镜头会朝主人公漂移缩放。
        // 触发路径：战败 defeatSequence → restoreCheckpoint 显式调 currentMode.exit()（见 Game.restoreCheckpoint）
        this.context.basePosition = null;
        this.context.target = null;
        this.context.fighterDistance = null;
        this.context.pendingBattleDef = null;
        // BattleSession 生命周期收尾：active 与 pending 均不得跨战斗/跨场景残留
        this._activeSession = null;
        this.context.pendingBattleSession = null;

        // Clean up all projectiles when battle ends — avoid Babylon resource leaks
        // and prevent projectiles from carrying over to explore mode.
        if (this._projectileManager) {
            this._projectileManager.clearAll();
            this._projectileManager = null;
        }

        // Unsubscribe throw handlers + cleanup any lingering carried sprites
        const bus = this.context.animationEventBus;
        if (bus && this._throwDrawHandler) {
            bus.unsubscribe("throw_draw", this._throwDrawHandler);
            this._throwDrawHandler = null;
        }
        if (bus && this._throwReleaseHandler) {
            bus.unsubscribe("throw_release", this._throwReleaseHandler);
            this._throwReleaseHandler = null;
        }
        this.#disposeAllCarriedSprites();

        if (this._staminaBar) {
            this._staminaBar.dispose();
            this._staminaBar = null;
        }
        if (this._oppStaminaBar) {
            this._oppStaminaBar.dispose();
            this._oppStaminaBar = null;
        }
        // 战斗结束清空右上角对手 HP，避免残留到探索模式
        this.context.oppHpBar?.dispose?.();
    }

    #syncStaminaBar(slot, bar, character, mirrored) {
        // 修复：复活/场景重建后实体是新对象，旧条可能残留绑定已销毁的实体（每帧静默 update、
        // 投影在旧位置，表现为“耐力条消失”）。按对象身份比对，不一致则销毁重建，无论漏清路径为何都能自愈。
        if (bar && bar.character !== character) {
            bar.dispose();
            bar = null;
        }
        if (bar) {
            if (character?.isDead || !character?.combat) {
                bar.dispose();
                return null;
            }
            bar.update();
            return bar;
        }
        if (!character || !character.combat || character.isDead) return null;
        if (CombatTuning.stamina.enabled === false) return null;
        bar = new StaminaBar(character, { mirrored });
        bar.setVisible(this._debugVisible);
        return bar;
    }

    fixedUpdate(dtMs, tickCount) {
        const {
            inputSystem,
            playerController,
            pushboxResolver,
            stageBoundary,
            combatSystem,
            sceneSequencer
        } = this.context;

        const combatants = this._combatants ?? [];
        const character = combatants[0];
        const opponent = combatants[1];

        inputSystem.fixedUpdate(tickCount);
        playerController.fixedUpdate(dtMs, tickCount);
        // 只驱动本场 session 的对手 controller；其它敌人在 ExploreMode 下仅推进自身动画（§4.5）
        opponent?.controller?.fixedUpdate?.(dtMs, tickCount);

        for (const c of combatants) {
            c.fixedUpdate(dtMs, tickCount);
        }

        // Sync carried sprites (daggers in hand) — AFTER character update so hand anchors are fresh
        this.#updateCarriedSprites();

        pushboxResolver.resolve(combatants);

        for (const c of combatants) {
            stageBoundary.clampCharacter(c, dtMs);
        }

        // Projectile motion integration — AFTER character movement/clamp so projectiles
        // start at correct positions, BEFORE combat resolve so resolvers see updated positions.
        this._projectileManager?.fixedUpdate(dtMs, tickCount);

        const activeProjectiles = this._projectileManager?.getActiveProjectiles() ?? [];
        combatSystem.fixedUpdate(combatants, tickCount, {
            boundary: stageBoundary,
            projectiles: activeProjectiles,
            projectileManager: this._projectileManager,
            scene: this.context.scene?.scene ?? null
        });

        // post-combat clamp — 保险，防止 knockback / freezeImpact 后任何漏网位移推出边界
        for (const c of combatants) {
            stageBoundary.clampCharacter(c, dtMs);
        }

        // Flush destroyed projectiles AFTER all resolve + post-clamp, so CombatSystem effects
        // (hit/projectile_destroy) can still reference them.
        this._projectileManager?.flushDestroyed();

        this.#checkBattleEnd(sceneSequencer);
    }

    /**
     * Handle throw_draw animation event — create a carried sprite (dagger in hand) on frame 1.
     * Pure visual — no physics, no collision. Follows hand anchor each frame.
     */
    #onThrowDraw(payload) {
        const thrower = payload?.source;
        if (!thrower || !this._projectileManager) return;
        if ((this._combatants ?? []).includes(thrower) === false) return;
        if (this._carriedSprites.has(thrower.id)) return;

        const scene = this.context.scene?.scene;
        if (!scene) return;

        // Build matching Projectile sprite pattern:
        // root TransformNode (world space) → plane (local offset, bottom-anchored)
        // 贴图/尺寸与实际投掷物同源（ProjectileDefs），不硬编码 dagger
        const pxToWorld = thrower.pxToWorld;
        const projDef = getProjectileDef(thrower.throwComponent?.projectileTypeId ?? "dagger");
        if (!projDef) {
            console.warn("[BattleMode] throw_draw but unknown projectileType — no carried sprite");
            return;
        }
        const frameW = projDef.frame?.w ?? 32, frameH = projDef.frame?.h ?? 6;
        const planeW = frameW * pxToWorld;
        const planeH = frameH * pxToWorld;

        const root = new BABYLON.TransformNode(`carried_${thrower.id}_root`, scene);

        const plane = BABYLON.MeshBuilder.CreatePlane(
            `carried_${thrower.id}_plane`,
            { width: planeW, height: planeH },
            scene
        );
        plane.parent = root;
        plane.position.y = planeH / 2;  // anchor at bottom of plane (same as Projectile)
        plane.position.z = -0.02;
        plane.renderingGroupId = 1;
        // alphaIndex = 9000: renders AFTER all props/characters (alphaIndex=0)
        // but BEFORE depthMask (alphaIndex=10000) so stencil occlusion still works.
        // This ensures carried sprite always appears on top of furniture.
        plane.alphaIndex = 9000;

        const material = new BABYLON.StandardMaterial(`carried_${thrower.id}_mat`, scene);
        material.emissiveColor = new BABYLON.Color3(1, 1, 1);
        material.backFaceCulling = false;
        material.useAlphaFromDiffuseTexture = true;
        material.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
        material.disableLighting = true;
        material.disableDepthWrite = true;
        plane.material = material;

        const texture = new BABYLON.Texture(
            projDef.spriteUrl, scene,
            false, false, BABYLON.Texture.NEAREST_SAMPLINGMODE
        );
        texture.hasAlpha = true;
        material.diffuseTexture = texture;

        // Store
        this._carriedSprites.set(thrower.id, { root, plane, material, texture, thrower });

        // Initial position
        const hand = thrower.getHandAnchorWorld();
            if (hand) {
                // Force carried root.z slightly in front of thrower — avoids occlussion
                // by scene props at same depth layer (table, etc.)
                const frontZ = thrower.root.position.z + 0.05;
                root.position.set(hand.x, hand.y, frontZ);
            } else {
            console.warn("[BattleMode] throw_draw but no hand anchor on frame",
                thrower.animation.currentFrameIndex, "— root at origin");
        }
    }

    /**
     * Sync all carried sprite positions to their thrower's current hand anchor.
     * Called once per fixedUpdate AFTER character.fixedUpdate so hand anchors are fresh.
     */
    #updateCarriedSprites() {
        for (const [id, entry] of this._carriedSprites) {
            const thrower = entry.thrower;
            if (!thrower || thrower.isDisposed || !thrower.root || !entry.root) {
                this.#disposeCarriedSprite(id);
                continue;
            }
            // 打断守卫：thrower 已离开 throwActive 状态（投掷前摇被命中/动画播完等），
            // throw_release 不会再触发 → carried sprite 会定在屏幕上，主动清理。
            // 幂等检查覆盖所有打断路径，比订阅状态切换事件更稳。
            const stateDef = thrower.stateGraph?.states?.[thrower.currentStateName];
            if (stateDef?.throwActive !== true) {
                this.#disposeCarriedSprite(id);
                continue;
            }
            const hand = thrower.getHandAnchorWorld();
            if (hand) {
                // Keep carried sprite slightly in front of thrower to avoid prop occlusion
                const frontZ = thrower.root.position.z + 0.05;
                entry.root.position.set(hand.x, hand.y, frontZ);
            }
        }
    }

    #disposeCarriedSprite(throwerId) {
        const entry = this._carriedSprites.get(throwerId);
        if (!entry) return;
        try {
            entry.texture?.dispose?.();
            entry.material?.dispose?.();
            entry.plane?.dispose?.();
            entry.root?.dispose?.();
        } catch (e) {
            console.warn("[BattleMode] dispose carried sprite error", e);
        }
        this._carriedSprites.delete(throwerId);
    }

    #disposeAllCarriedSprites() {
        for (const id of Array.from(this._carriedSprites.keys())) {
            this.#disposeCarriedSprite(id);
        }
    }

    /**
     * Handle throw_release animation event — 路由到 ThrowComponent.release()。
     * BattleMode 负责：carry sprite 视觉、opponent→dirX 计算、Inventory 同步。
     * ThrowComponent 负责：handAnchor 检查、Projectile spawn、ammo 消耗（原子性）。
     * Payload: { type: "throw_release", clipName, frame, source: CombatCharacter, ... }
     */
    #onThrowRelease(payload) {
        const thrower = payload?.source;
        if (!thrower || !this._projectileManager) return;

        // Only handle throw_release from combatants in THIS battle
        const combatants = this._combatants ?? [];
        if (!combatants.includes(thrower)) return;

        // Dispose carried sprite FIRST — dagger leaves hand regardless of release success
        this.#disposeCarriedSprite(thrower.id);

        // 路由到 ThrowComponent — 没装配的角色（没投掷能力）直接跳过
        const tc = thrower.throwComponent;
        if (!tc) {
            console.warn("[BattleMode] throw_release but no ThrowComponent on", thrower.id);
            return;
        }

        // Find opponent to determine throw direction
        const opponent = combatants.find(c => c !== thrower);
        const dirX = opponent
            ? Math.sign(opponent.root.position.x - thrower.root.position.x)
            : 1;

        const success = tc.release({
            projectileManager: this._projectileManager,
            dirX,
            thrower
        });

        // 同步背包 — 玩家扔成功才减，AI 不走 Inventory
        if (success && thrower.kind === "player" && !ThrowComponent.DEBUG_INFINITE_AMMO) {
            const inv = this.context.inventoryManager;
            if (inv) {
                inv.removeItem("dagger");
                // 刷新 InventoryBar UI
                const game = this.context.scene?._game;
                game?.inventoryBar?.update(inv.items);
            }
        }
    }

    #checkBattleEnd(sceneSequencer) {
        if (this._battleEndHandled) return;
        if (!sceneSequencer || sceneSequencer.isBusy()) return;

        const combatants = this._combatants ?? [];
        if (combatants.length < 2) return;

        // 身份来自 BattleSession（enter 时按 [player, opponent] 装配），不靠数组位置猜
        const [player, opponent] = combatants;

        if (!player.isDead && !opponent.isDead) return;

        if (player.isDead) {
            this._battleEndHandled = true;
            this.#handleDefeat(sceneSequencer);
            return;
        }

        // 退场序列：session 在 trigger 命中时已按「SceneDef 内联 → BattleDef」解析并深拷贝；
        // 无 session 的兼容路径再现场解析，最后统一代码 fallback。
        const inlineExitSeq = this.context.sceneDef?.exitBattleSequence;
        const exitBattleSequence = this._activeSession?.exitSequence
            ?? (inlineExitSeq ? JSON.parse(JSON.stringify(inlineExitSeq)) : null)
            ?? this._battleDef?.exitSequence
            ?? {
                id: "exit_battle_fallback",
                durationMs: 1000,
                tracks: [
                    {
                        id: "camera",
                        kind: "camera",
                        binding: { cameraId: "explore" },
                        channel: "blend",
                        clips: [
                            { type: "cameraBlend", startMs: 0, durationMs: 800, to: "explore" }
                        ]
                    },
                    {
                        id: "mode",
                        kind: "mode",
                        clips: [
                            { type: "switchMode", atMs: 800, modeId: "explore" }
                        ]
                    }
                ]
            };

        const { questManager } = this.context;
        if (questManager && this._battleDef?.onVictory) {
            const v = this._battleDef.onVictory;
            if (v.scenario) questManager.advanceTo(v.scenario);
            for (const flag of v.flags ?? []) {
                questManager.setFlag(flag, true);
            }
            for (const q of v.questStages ?? []) {
                questManager.setQuestStage(q.id, q.stage);
            }
        }

        // 进度 checkpoint（§4.6）：仅当 BattleDef.onVictory.checkpoint 显式声明时更新。
        // 未声明（如可选战斗）时保留入场前由 trigger.checkpointSpawn 保存的失败重试 checkpoint，
        // 不再默认用 Object.keys(sceneDef.spawns)[0] 把全局复活点推到战斗位置附近。
        const cpPolicy = this._battleDef?.onVictory?.checkpoint;
        const { game, sceneDef } = this.context;
        if (cpPolicy?.spawnId && game) {
            // 战场实时位置不安全，默认不存 heroPos；仅策略显式 useHeroPos:true 时存实时位置
            game.saveCheckpoint(sceneDef.id, cpPolicy.spawnId, {
                useHeroPos: cpPolicy.useHeroPos === true,
            });
        } else {
            console.log(
                `[BattleMode] battle "${this._battleDef?.id}" won without onVictory.checkpoint policy `
                + `— keep current (retry) checkpoint`
            );
        }

        sceneSequencer.play(exitBattleSequence);
    }

    #handleDefeat(sceneSequencer) {
        const defeatSequence = {
            id: "defeat",
            steps: [
                { type: STEP_TYPE.LOCK_INPUT, actorId: "hero" },
                { type: STEP_TYPE.WAIT, durationMs: 1000 },
                { type: STEP_TYPE.CAMERA_EFFECT, effect: "fade", durationMs: 800, color: "black", from: 0, to: 1 },
                { type: STEP_TYPE.WAIT, durationMs: 2000 },
                // 注意：CALLBACK step 不 await async fn（见 SceneSequencer._startCurrentStep）。
                // restoreCheckpoint 是 fire-and-forget，必须作为 sequence 最后一步，
                // 否则后续 step 会在 await requestSceneSwitch 期间执行（old scene 正在 dispose）。
                { type: STEP_TYPE.CALLBACK, fn: (ctx) => {
                    const p = ctx.game?.restoreCheckpoint({ fadeInAfter: true });
                    if (p && typeof p.catch === "function") {
                        p.catch(err => console.error("[BattleMode] restoreCheckpoint failed", err));
                    }
                } },
            ]
        };
        sceneSequencer.play(defeatSequence);
    }

    updateRender(dtMs) {
        const {
            cameraManager,
            sceneVisualSystem,
            cameraBasePosition,
            cameraTarget,
            hpBar,
            oppHpBar
        } = this.context;
        const cameraRig = cameraManager?.activeRig;
        if (!cameraRig) {
            if (!this._warnedNoRig) {
                this._warnedNoRig = true;
                console.warn("[BattleMode] updateRender: activeRig missing — stamina/HP sync skipped");
            }
            return;
        }
        this._warnedNoRig = false;

        const combatants = this._combatants ?? [];
        if (combatants.length < 2) return;

        // 同步左上角 HP overlay（与 ExploreMode.updateRender 对称）
        const player = combatants[0];
        if (hpBar && player?.hp !== undefined) {
            hpBar.update(player.hp, player.maxHp);
        }
        // 对手 HP 同步到右上角（#hp-bar-right，右锚定）：
        // 容器 absolute right 定位宽度收缩、爱心贴右缘聚拢，减少自然从左端发生（格斗游戏血条镜像布局）
        const opponent = combatants[1];
        if (oppHpBar && opponent?.hp !== undefined) {
            oppHpBar.update(opponent.hp, opponent.maxHp);
        }

        // 玩家/对手头顶耐力条（Step 1.7）：懒创建、每帧跟随投影；enabled=false 不渲染
        // 对手条为镜像模式：填充右锚定，从左向右减少（传统格斗游戏血条布局）
        this._staminaBar = this.#syncStaminaBar("player", this._staminaBar, player, false);
        this._oppStaminaBar = this.#syncStaminaBar("opponent", this._oppStaminaBar, combatants[1], true);

        const heroPos = combatants[0].root.position;
        const opponentPos = combatants[1].root.position;
        const centerX = (heroPos.x + opponentPos.x) * 0.5;
        const centerZ = (heroPos.z + opponentPos.z) * 0.5;
        const targetHeight = this._battleDef?.battleYBaseline ?? 0;

        const rawDistance = Math.abs(opponentPos.x - heroPos.x);
        const distanceBlend = 1 - Math.exp((-cameraRig.smoothing * dtMs) / 1000);
        const smoothBlend = distanceBlend * distanceBlend * (3 - 2 * distanceBlend);
        this.context.smoothedFighterDistance +=
            (rawDistance - this.context.smoothedFighterDistance) * smoothBlend;

        cameraBasePosition.x = centerX;
        cameraBasePosition.y = targetHeight + 8;
        cameraBasePosition.z = centerZ - 25;
        cameraTarget.x = centerX;
        cameraTarget.y = targetHeight;
        cameraTarget.z = centerZ;

        this.context.basePosition = cameraBasePosition;
        this.context.target = cameraTarget;
        this.context.fighterDistance = this.context.smoothedFighterDistance;

        const cam = cameraManager?.getCamera();
        if (!cam) {
            return;
        }
        // console.log(`[BattleMode] cam pos=(${cam.position.x.toFixed(2)}, ${cam.position.y.toFixed(2)}, ${cam.position.z.toFixed(2)}) orthoL=${cam.orthoLeft?.toFixed(2)}`);

        if (sceneVisualSystem) {
            sceneVisualSystem.update(dtMs, { camera: cam });
        }
    }
}
