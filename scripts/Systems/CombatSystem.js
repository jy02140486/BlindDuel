import { ContactResolver } from "./ContactResolver.js";
import { ProjectileContactResolver } from "./ProjectileContactResolver.js";
import { CombatTuning } from "../../Data/CombatTuning.js";

export class CombatSystem {
    constructor(options = {}) {
        this.tuning = options.combatTuning ?? CombatTuning;
        // ContactResolver 接收同一 combatTuning 对象，保证 resolve 阶段和 effect 处理阶段使用同一套手感参数
        this.resolver = options.resolver ?? new ContactResolver({ ...options, combatTuning: this.tuning });
        this.projectileResolver = options.projectileResolver ?? new ProjectileContactResolver({ debugTrace: options.debugTrace });
        this.debugTrace = options.debugTrace ?? false;
        this._debugHitFreezeMeshes = [];
        this._debugHitFreezeVisible = true;
        this.cameraManager = options.cameraManager ?? null;
        // 战斗结果事件总线（Game 在 animationEventBus 创建后回填）：CombatSystem 只报告
        // 实际战斗结果（combat_* 语义事件），由音频系统经 SfxResolver 翻译成音效
        this.animationEventBus = options.animationEventBus ?? null;
    }

    fixedUpdate(characters = [], tickCount = null, worldContext = {}) {
        const combatants = characters.filter((c) => c?.has?.("combat"));
        const projectiles = worldContext.projectiles ?? [];

        // 1. Character↔character resolve (completely untouched — existing pipeline)
        const characterResult = this.resolver.resolve(combatants, { tickCount });

        // 2. Projectile↔character resolve (new — cut-first, hit-second)
        const projectileResult = this.projectileResolver
            ? this.projectileResolver.resolve(projectiles, combatants)
            : { effects: [] };

        // 3. Merge effects — process both streams in one loop
        const allEffects = [...characterResult.effects, ...projectileResult.effects];

        // Feedback Memory: 收集本帧产生的 combat result
        // outcomeMap[attackerId] → attacker-perspective outcome
        // defenderOutcomeMap[defenderId] → defender-perspective outcome
        const outcomeMap = new Map();
        const defenderOutcomeMap = new Map();
        const projectileManager = worldContext.projectileManager ?? null;

        for (const effect of allEffects) {
            // --- Projectile-only effects (no character target lookup) ---
            if (effect.type === "projectile_destroy") {
                if (projectileManager && effect.targetId) {
                    projectileManager.requestDestroy(effect.targetId);
                }
                continue;
            }

            if (effect.type === "projectile_cut") {
                // v1: informational only — Future: camera flash / audio cue
                this._dispatchCombatImpact("projectile_cut", "weapon", null, effect.context);
                continue;
            }

            if (effect.type === "projectile_deflect") {
                // Resolver 已经决定让 projectile 进入弹飞状态，
                // 不立即销毁，让 ProjectileManager.initiateDeflect 切换状态后继续飞
                this._dispatchCombatImpact("projectile_deflect", "weapon", null, effect.context);
                if (projectileManager && effect.targetId && effect.context?.deflectConfig) {
                    projectileManager.initiateDeflect(effect.targetId, effect.context.deflectConfig);
                }
                continue;  // projectile_deflect 不需要 character target lookup
            }

            if (effect.type === "debugHitFreeze") {
                this._spawnDebugHitFreeze(effect, worldContext?.scene ?? null);
                continue;
            }

            // --- Character-targeted effects (existing pipeline) ---
            const target = characters.find((character) => character?.id === effect.targetId);

            if (!target) {
                continue;
            }

            // attacker 视角 outcome（hit/miss/parried/guard_blocked/clash/interrupted）
            this.#collectOutcomeFromEffect(effect, outcomeMap);
            // defender 视角 outcome（self:hit/guard:success/guard:broken/dodge:success/dodge:fail）
            this.#collectDefenderOutcomeFromEffect(effect, target, defenderOutcomeMap);

            if (effect.type === "clash") {
                const hitState = effect.context?.hitState ?? "clash";
                const knockbackX = effect.context?.knockbackX ?? 0;
                // 当帧立即击退（和 blockstun 时机同步，避免攻方击退延迟）
                if (knockbackX !== 0) target.root.position.x += knockbackX;
                if (typeof target.freezeImpact === "function") {
                    target.freezeImpact(effect.context?.freezeImpactFrames ?? this.tuning.hit.freezeImpactFrames, {
                        nextState: target.hasState(hitState) ? hitState : null,
                        knockbackX: 0  // 已当帧施加，避免解冻时重复推
                    });
                }
                this._fxShake(0.18, 120);
                // 有 contactType 的才是真实拼刀（weapon vs weapon）；parry/guard_block
                // 复用 clash effect 中止攻方动画，不发声（防守方 blockstun 已发 shield_block impact）
                if (effect.context?.contactType) {
                    this._dispatchCombatImpact("weapon_clash", "weapon", target, effect.context);
                }
                continue;
            }

            if (effect.type === "shield_broken") {
                // shield 被 heavy slash 破盾
                if (target.hasState("stunned")) {
                    const kb = effect.context?.knockbackX ?? 0;
                    const freezeFrames = effect.context?.freezeImpactFrames ?? 0;
                    // 击退当帧立即施加
                    if (kb !== 0) target.root.position.x += kb;
                    // 先切 stunned 动画（重置到 stunned frame 0），再在 stunned 姿势上冻结
                    target.enterState("stunned");
                    if (freezeFrames > 0 && typeof target.freezeImpact === "function") {
                        target.freezeImpact(freezeFrames);  // nextState=null：解冻时动画从 stunned frame 0 继续播
                    }
                    // 攻方处理：击退 + freezeImpact（破盾也有阻力，但不进 clash 状态）
                    const offenseId = effect.context?.attackerId;
                    const offFreeze = effect.context?.offenseFreezeImpactFrames ?? 0;
                    const offKb = effect.context?.offenseKnockbackX ?? 0;
                    if (offenseId && (offFreeze > 0 || offKb !== 0)) {
                        const offense = characters.find(c => c?.id === offenseId);
                        if (offense) {
                            if (offKb !== 0) offense.root.position.x += offKb;
                            if (offFreeze > 0 && typeof offense.freezeImpact === "function") {
                                offense.freezeImpact(offFreeze);  // nextState=null：解冻后攻击动画继续播
                            }
                        }
                    }
                }
                this._fxShake(0.15, 120);
                this._dispatchCombatImpact("shield_broken", "weapon", target, effect.context);
                continue;
            }

            if (effect.type === "hitstop") {
                if (typeof target.applyHitstop === "function") {
                    target.applyHitstop(effect.durationFrames);
                }
                continue;
            }

            if (effect.type === "blockstun") {
                if (typeof target.applyBlockstun === "function") {
                    target.applyBlockstun(effect.durationFrames);
                }
                const kb = effect.context?.knockbackX ?? 0;
                if (kb !== 0) target.root.position.x += kb;
                this._fxShake(0.12, 100);
                this._dispatchCombatImpact("shield_block", "weapon", target, effect.context);
                continue;
            }

            if (effect.type === "defenseSuccess") {
                const source = effect.context?.source;
                const traits = target.stateGraph?.characterTraits || {};
                for (const [traitName, traitConfig] of Object.entries(traits)) {
                    if (!traitConfig.enabled) continue;
                    if (!traitConfig.triggers?.includes(source)) continue;
                    const durationFrames = Math.round((traitConfig.durationMs ?? 500) / (1000 / 60));
                    if (traitName === "postDefenseMobility") {
                        if (typeof target.markPostDefenseMobilityPending === "function") {
                            target.markPostDefenseMobilityPending(durationFrames);
                        }
                    } else if (traitName === "postDefenseCounter") {
                        if (typeof target.markPostDefenseCounterPending === "function") {
                            target.markPostDefenseCounterPending(durationFrames);
                        }
                    }
                }
                continue;
            }

            if (effect.type === "hit") {
                const attackerId = effect.context?.attackerId;
                let finalKnockbackX = effect.context?.knockbackX ?? 0;
                // 武器命中 vs 投掷物命中走不同 interaction（ContactResolver / ProjectileContactResolver 各自的 contactType）
                const isProjectileHit = effect.context?.contactType === "projectile_vs_hitbox";
                this._dispatchCombatImpact(
                    isProjectileHit ? "projectile_hit" : "body_hit",
                    isProjectileHit ? "projectile" : "weapon",
                    target,
                    effect.context
                );

                // === hitstop — 从 effect.context 读 override ===
                const hitstopFrames = effect.context?.attackHitstopFrames ?? this.tuning.hit.hitstopFrames ?? 0;
                if (hitstopFrames > 0 && typeof target.applyHitstop === "function") {
                    target.applyHitstop(hitstopFrames);
                }
                if (attackerId && hitstopFrames > 0) {
                    const attacker = characters.find(c => c?.id === attackerId);
                    if (attacker && typeof attacker.applyHitstop === "function") {
                        attacker.applyHitstop(hitstopFrames);
                    }

                    // === Pushback v2：逐帧反推（仅边界场景） ===
                    // 触判条件同时满足：
                    // 1. 有 boundary
                    // 2. victim 被推方向有边界
                    // 3. victim 到该边界的距离 < PUSHBACK_TRIGGER_THRESHOLD
                    const boundary = worldContext?.boundary;
                    const PUSHBACK_TRIGGER_THRESHOLD = this.tuning.hit.pushbackTriggerThreshold ?? 1.0;
                    if (attacker && boundary && finalKnockbackX !== 0) {
                        const pushDir = Math.sign(finalKnockbackX); // victim 被推的方向
                        const victimX = target.root.position.x;
                        // victim 被推方向到该侧边界的距离
                        const victimAvailable = pushDir > 0
                            ? boundary.maxX - victimX  // 往右推 → 看右边界
                            : victimX - boundary.minX;  // 往左推 → 看左边界
                        const isNearBoundary = victimAvailable < PUSHBACK_TRIGGER_THRESHOLD;
                        if (isNearBoundary) {
                            const dir = Math.sign(target.root.position.x - attacker.root.position.x);
                            const PUSHBACK_KNOCKBACK_SCALE = this.tuning.hit.pushbackKnockbackScale ?? 2;
                            const attackerPushX = -dir * Math.abs(finalKnockbackX) * PUSHBACK_KNOCKBACK_SCALE;
                            const slipFrames = Math.max(1, hitstopFrames);
                            const perFrame = attackerPushX / slipFrames;
                            const tc = attacker.timeControl;
                            tc.hitstopPushbackFrames = slipFrames;
                            tc.hitstopPushbackPerFrame = perFrame;
                            attacker._suppressFrameSpeeds = true;
                            const curFrameIdx = attacker.animation.currentFrameIndex;
                            const totalFrames = attacker.animation.frameCount;
                            const isLastFrame = curFrameIdx >= totalFrames - 1;
                            tc.hitstopPushbackPending = !isLastFrame;
                            tc.hitstopPushbackStartFrameIndex = curFrameIdx;
                        }
                    }
                }
                // Feedback Memory: 通知攻击者自己的攻击命中了
                const attackerChar = attackerId ? characters.find(c => c?.id === attackerId) : null;
                if (attackerChar && typeof attackerChar.markAttackHit === "function") {
                    attackerChar.markAttackHit();
                }
                // Feedback Memory: 若被击中者在 committed attack 且尚未 resolved → 产生 interrupted outcome
                // 必须在 takeDamage 之前检测，此时 target.currentStateName 还是攻击状态
                if (target.currentStateDef?.attackActive === true
                    && typeof target.isCurrentAttackResolved === "function"
                    && !target.isCurrentAttackResolved()
                    && !outcomeMap.has(target.id)) {
                    outcomeMap.set(target.id, {
                        outcome: "interrupted",
                        attackInstanceId: target._currentAttackInstanceId,
                        targetState: target.currentStateName,
                        counteredBy: attackerId
                    });
                }
                if (typeof target.takeDamage === "function") {
                    const modifiedCtx = { ...effect.context, knockbackX: finalKnockbackX };
                    target.takeDamage(modifiedCtx);
                }
                this._fxShake(0.25, 180);
                this._fxFlash(80);
                continue;
            }

            // 兜底：未知 effect.type 仍尝试 takeDamage（兼容未来扩展）
            if (typeof target.takeDamage === "function") {
                target.takeDamage(effect.context);
            }
            this._fxShake(0.25, 180);
            this._fxFlash(80);
        }

        // Feedback Memory: 统一回传 outcome
        this.#dispatchOutcomes(outcomeMap, characters);
        this.#dispatchDefenderOutcomes(defenderOutcomeMap, characters);

        return { effects: allEffects, frameContacts: characterResult.frameContacts };
    }

    /**
     * 从单个 effect 中提取 combat result，写入 outcomeMap
     * 优先级：同帧内同一 attackerId 只保留第一个 outcome（先处理的为准）
     */
    #collectOutcomeFromEffect(effect, outcomeMap) {
        const type = effect.type;
        const ctx = effect.context ?? {};

        // hit → outcome="hit" 给 attacker
        if (type === "hit") {
            const attackerId = ctx.attackerId;
            if (attackerId && !outcomeMap.has(attackerId)) {
                outcomeMap.set(attackerId, {
                    outcome: "hit",
                    attackInstanceId: ctx.attackInstanceId ?? null,
                    counteredBy: effect.targetId
                });
            }
            return;
        }

        // clash → 区分 parry（无 contactType）vs 普通拼刀（有 contactType）
        if (type === "clash") {
            // parry 专用 clash：ContactResolver 手动 push 的，context 只有 { attackerId, knockbackX }
            // 没有 contactType 字段 → 判定为 parry
            const isParryClash = ctx.attackerId && !ctx.contactType;
            // 普通 clash：buildClashEffect 生成的，有 contactType + attackerId
            const isNormalClash = ctx.attackerId && ctx.contactType;

            if (isParryClash) {
                const attackerId = effect.targetId;  // clash effect 的 targetId 是被 parry 的攻击方
                if (attackerId && !outcomeMap.has(attackerId)) {
                    outcomeMap.set(attackerId, {
                        outcome: "parried",
                        attackInstanceId: ctx.attackInstanceId ?? null,
                        counteredBy: ctx.attackerId  // 防守方（parry 来源）
                    });
                }
            } else if (isNormalClash) {
                // contactType="clash_tie" 或 "clash_lose" 都是输方
                const loserId = effect.targetId;
                if (loserId && !outcomeMap.has(loserId)) {
                    outcomeMap.set(loserId, {
                        outcome: "clash",
                        attackInstanceId: ctx.attackInstanceId ?? null,
                        counteredBy: ctx.attackerId  // 赢方
                    });
                }
            }
            return;
        }

        // defenseSuccess + source="guard_block" → outcome="guard_blocked" 给 attacker
        // （parry 的 outcome 已经由 clash effect 覆盖了，这里跳过；dodge 暂不回传）
        if (type === "defenseSuccess") {
            if (ctx.source === "guard_block") {
                const attackerId = ctx.attackerId;
                if (attackerId && !outcomeMap.has(attackerId)) {
                    outcomeMap.set(attackerId, {
                        outcome: "guard_blocked",
                        attackInstanceId: ctx.attackInstanceId ?? null,
                        counteredBy: effect.targetId  // 防守方
                    });
                }
            }
            return;
        }
    }

    /**
     * 统一回传 outcome 给各 attacker 的 controller.onCombatResult
     * 同时通知 CombatCharacter.markAttackResolved（用于去重 miss 检测）
     */
    #dispatchOutcomes(outcomeMap, characters) {
        for (const [attackerId, { outcome, attackInstanceId, counteredBy, targetState }] of outcomeMap) {
            const attackerChar = characters.find(c => c?.id === attackerId);
            if (!attackerChar?.controller?.onCombatResult) continue;

            // 先标记该攻击实例已被 resolved（让 CombatCharacter 退出攻击状态时不会重复回传 miss）
            if (attackInstanceId && typeof attackerChar.markAttackResolved === "function") {
                attackerChar.markAttackResolved(attackInstanceId);
            }

            // Step 1.3：结果追加耐力消耗（miss 不在此路径，由 CombatCharacter 自行扣）
            if (typeof attackerChar.applyOutcomeStaminaCost === "function") {
                attackerChar.applyOutcomeStaminaCost(outcome);
            }

            const defenderChar = counteredBy ? characters.find(c => c?.id === counteredBy) : null;
            attackerChar.controller.onCombatResult({
                outcome,
                targetState: targetState ?? attackerChar.currentStateName,
                counteredBy: defenderChar?.currentStateName ?? null
            });
        }
    }

    /**
     * 从 effect 中提取 defender 视角的 outcome，写入 defenderOutcomeMap
     * defenderOutcomeMap[defenderId] = { outcome, attackerId }
     * 同帧同 defender 只保留第一个（先处理的为准）
     *
     * 映射规则（与计划文档 outcome 枚举对齐）：
     *   hit effect + defender 在 guard       → "guard:broken"
     *   hit effect + defender 在 dodge       → "dodge:fail"
     *   hit effect + defender 正常状态       → "self:hit"
     *   defenseSuccess source=guard_block    → "guard:success"
     *   defenseSuccess source=parry          → "guard:success"
     *   defenseSuccess source=dodge          → "dodge:success"
     */
    #collectDefenderOutcomeFromEffect(effect, defender, defenderOutcomeMap) {
        const type = effect.type;
        const ctx = effect.context ?? {};
        const defenderId = effect.targetId;
        if (!defenderId || defenderOutcomeMap.has(defenderId)) return;

        // hit effect → defender 被击中
        if (type === "hit") {
            const attackerId = ctx.attackerId ?? null;
            const defState = defender.currentStateDef;

            let outcome;
            if (defState?.guardActive === true) {
                outcome = "guard:broken";
            } else if (defState?.dodgeActive === true) {
                outcome = "dodge:fail";
            } else {
                outcome = "self:hit";
            }
            defenderOutcomeMap.set(defenderId, { outcome, attackerId });
            return;
        }

        // defenseSuccess effect → defender 成功防御
        if (type === "defenseSuccess") {
            const attackerId = ctx.attackerId ?? null;
            const source = ctx.source;

            let outcome;
            if (source === "dodge") {
                outcome = "dodge:success";
            } else {
                // guard_block / parry 都是 guard success
                outcome = "guard:success";
            }
            defenderOutcomeMap.set(defenderId, { outcome, attackerId });
            return;
        }
    }

    /**
     * 将 defender 视角的 outcome 回传给 defender 的 controller.onCombatResult
     * （与 attacker 视角分开 dispatch，因为 outcome 枚举和方向不同）
     */
    #dispatchDefenderOutcomes(defenderOutcomeMap, characters) {
        for (const [defenderId, { outcome, attackerId }] of defenderOutcomeMap) {
            const defenderChar = characters.find(c => c?.id === defenderId);
            if (!defenderChar) continue;

            // 防御成功耐力回补：规则性扣补，不依赖 controller 装配（guard:success 含 parry）
            if (typeof defenderChar.applyDefenseSuccessRefund === "function") {
                defenderChar.applyDefenseSuccessRefund(outcome);
            }

            if (!defenderChar?.controller?.onCombatResult) continue;

            const attackerChar = attackerId ? characters.find(c => c?.id === attackerId) : null;
            defenderChar.controller.onCombatResult({
                outcome,
                targetState: defenderChar.currentStateName,
                counteredBy: attackerChar?.currentStateName ?? null,
                perspective: "defender"
            });
        }
    }

    // debugHitFreeze：把 P2 命中时刻的 weaponbox/hitbox OBB 在世界空间冻结成快照网格，
    // 白描边 + 原类型色淡填充，durationMs 后自动销毁。纯 debug，release 下 effect 不下发。
    _spawnDebugHitFreeze(effect, scene) {
        if (!scene) return;
        const makeSnapshot = (boxData, name, fillColor) => {
            const mat = new BABYLON.StandardMaterial(`${name}_mat`, scene);
            mat.diffuseColor = fillColor;
            mat.emissiveColor = fillColor;
            mat.alpha = 0.12;
            mat.disableLighting = true;
            const mesh = BABYLON.MeshBuilder.CreateBox(name, {
                width: boxData.half.x * 2,
                height: boxData.half.y * 2,
                depth: boxData.half.z * 2
            }, scene);
            mesh.position.set(boxData.center.x, boxData.center.y, boxData.center.z);
            mesh.rotation.z = -boxData.angle * Math.PI / 180;
            mesh.material = mat;
            mesh.renderingGroupId = 3;
            mesh.isPickable = false;
            mesh.enableEdgesRendering();
            mesh.edgesWidth = 2;
            mesh.edgesColor = new BABYLON.Color4(1, 1, 1, 1);
            this._debugHitFreezeMeshes.push(mesh);
            mesh.setEnabled(this._debugHitFreezeVisible);
            const durationMs = effect.durationMs ?? 2000;
            setTimeout(() => {
                if (!mesh.isDisposed()) mesh.dispose(false, true);
                const idx = this._debugHitFreezeMeshes.indexOf(mesh);
                if (idx >= 0) this._debugHitFreezeMeshes.splice(idx, 1);
            }, durationMs);
            return mesh;
        };
        makeSnapshot(effect.weapon, `debugHitFreeze_weapon_${effect.weapon.id}`, new BABYLON.Color3(1, 0.3, 0.3));
        makeSnapshot(effect.hitbox, `debugHitFreeze_hitbox_${effect.hitbox.id}`, new BABYLON.Color3(1, 1, 0));
    }

    setDebugHitFreezeVisible(value) {
        this._debugHitFreezeVisible = value;
        for (const mesh of this._debugHitFreezeMeshes) {
            mesh.setEnabled(value);
        }
    }

    // 战斗结果 → 统一 Impact Event（combat_impact）：context 携带结构化碰撞描述
    // （interaction/sourceKind/sourceMaterial/impactClass/targetSurface），音频侧
    // SfxResolver 按条件规则集解析 audioId（plans/26.11.3 声音材质映射细分计划 §2）。
    // 碰撞系统决定发生了什么，音频系统决定听起来是什么样。
    _dispatchCombatImpact(interaction, sourceKind, source, effectContext) {
        this.animationEventBus?.dispatch({
            type: "combat_impact",
            source: source ?? null,
            context: {
                interaction,
                sourceKind,
                sourceMaterial: effectContext?.sourceMaterial ?? null,
                impactClass: effectContext?.attackWeight ?? null,
                targetSurface: effectContext?.targetSurface ?? null
            }
        });
    }

    _fxShake(amplitude, durationMs) {
        this.cameraManager?.enqueueEffect({
            type: "shake",
            durationMs,
            params: { amplitude, frequency: 35 }
        });
    }

    _fxFlash(durationMs) {
        this.cameraManager?.enqueueEffect({
            type: "flash",
            durationMs,
            params: { color: "white", maxAlpha: 1.0 }
        });
    }
}
