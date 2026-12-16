/**
 * CombatTuning — 系统级战斗手感参数
 *
 * 回答：这个战斗系统默认表现得怎样？
 * 设计者调这些来改变 hitstop 时长、击退距离、判定阈值等手感。
 *
 * 边界：
 *   这里放的是「战斗结果/表现」的参数 — 改了它们改变的是手感
 *   战斗规则（evaluateInteraction 里的克制关系）属于 Combat Rules，不在这里
 */
export const CombatTuning = {
    hit: {
        /** Phase 2 命中缺省伤害（按 attackWeight 兜底；招式级 override 走 StateGraph attackDamage 字段） */
        damageByWeight: { light: 1, heavy: 2 },
        /** 受击方的击退位移（Phase 2 weapon vs hitbox） */
        victimKnockbackX: 0.32,
        /** 普通 hit 双方 hitstop 帧（双方各停这么多帧） */
        hitstopFrames: 16,
        /** hit / clash 的 freezeImpact 默认帧数（CombatSystem.js effect 处理） */
        freezeImpactFrames: 24,
        /** 边界 pushback：attacker 反推距离 = victimKnockback × 此系数 */
        pushbackKnockbackScale: 2,
        /** 边界 pushback：victim 到边界距离小于此阈值时才触发（米） */
        pushbackTriggerThreshold: 1.0,
    },
    block: {
        /** guard / clash 击退（双方互相推开的位移） */
        knockbackX: 0.3,
        /** guard_block 双方 hitstop 帧 */
        hitstopFrames: 8,
        /** guard_block 防守方状态机锁定帧（动画继续播，防止 guard→idle 过早） */
        defenseLockFrames: 16,
        /** guard_block 攻击方 freezeImpact 帧（解冻后自动切 clash 状态） */
        offenseFreezeImpactFrames: 16,
    },
    shield: {
        // === shield 正常挡下（light slash / thrust） ===
        /** shield 正常挡时双方击退 */
        knockbackX: 0.4,
        /** shield 正常挡时双方 hitstop */
        hitstopFrames: 8,
        /** shield 正常挡时防守方状态机锁定帧 */
        defenseLockFrames: 16,
        /** shield 正常挡时攻击方 freezeImpact 帧 */
        offenseFreezeImpactFrames: 16,
        // === shield_broken（heavy slash 击穿盾） ===
        /** 破盾时防守方被击飞距离 */
        brokenDefenseKnockbackX: 0.6,
        /** 破盾时攻击方轻微后退距离 */
        brokenOffenseKnockbackX: 0.2,
        /** 破盾时防守方 freezeImpact 帧（先切 stunned 动画再冻在此姿势，解冻后动画继续播） */
        brokenDefenseFreezeImpactFrames: 16,
        /** 破盾时攻击方 freezeImpact 帧（破盾也有阻力，冻此帧数后攻击动画继续播，不进 clash 状态） */
        brokenOffenseFreezeImpactFrames: 20,
    },
    parry: {
        /** parry 双方 hitstop 帧 */
        hitstopFrames: 8,
        /** Just Guard 判定阈值：preemptive tickDiff <= 此值 */
        preemptiveTickDiffMax: 32,
    },
    clash: {
        /** clash_tie 双方 hitstop 帧 */
        tieHitstopFrames: 8,
        /** clash_lose 弱方 hitstop 帧 */
        loseLoserHitstopFrames: 16,
        /** clash_lose 强方 hitstop 帧 */
        loseWinnerHitstopFrames: 12,
    },
    action: {
        /** committed state 退出回 idle 后的公共动作冷却（ms）— 硬拦截层 */
        globalCooldownMs: 400,
    },
    stamina: {
        /** 总开关：false 时扣费/恢复/减速全部短路，用于对照 playtest */
        enabled: true,
        /** 最大耐力 */
        maxStamina: 100,
        /** 每秒恢复量（低强度状态下） */
        regenPerSecond: 10,
        /** 动作基础消耗（commit 时扣） */
        costs: {
            attackLight: 15,
            attackHeavy: 25,
            guard: 10,
            dodge: 20,
            throw: 0,
        },
        /** 结果追加消耗（CombatSystem outcome 时扣） */
        outcomeCosts: {
            miss: 10,
            parried: 5,
            guardBlocked: 5,
            clash: 5,
            hit: 0,
        },
        /** 防御成功回补（键 = defender outcome 枚举：成功打折、失败全额 → 防守交换更经济） */
        successRefunds: {
            "guard:success": 25,
            "dodge:success": 25,
        },
        /** 空耐力时攻击类状态减速上限（0.4 = 最多慢 40%） */
        slowdownMax: 0.4,
        /** 空耐力 dodge 位移缩放下限（0.5 = 位移减半） */
        dodgeScaleFloor: 0.5,
        /** 26.11.9 攻击耐力计划：攻击族疲劳资格 Gate 总开关（D8）
         *  false/缺省 = 影子模式（仅诊断日志，不过滤候选）；true = 实际过滤（Step 3 起） */
        attackGate: {
            enabled: true,
            /** 26.11.27 P1.2 机会释放物理底线：released 候选至少需留有此比例残量
             *  （调查 §8.4：stamina=0/proj=0% 时 smash 仍 →RELEASE 的破产漏洞）
             *  设 0 = 回滚为无条件释放 */
            releaseFloor: 0.02,
        },
        /** 26.11.26 AI基于疲劳的反应延迟计划：AI 防御 commit 感知延迟
         *  delay = delayMaxMs × sigmoid(F; 中心0.5, 斜率steepness)，F = 1 - staminaRatio
         *  enabled=false = 影子模式（仅诊断日志观察延迟分布，commit 不延迟） */
        fatigueReaction: {
            enabled: true,
            delayMaxMs: 100,
            steepness: 10,
        },
        /** 26.12.14 VFX 表示疲劳计划：呼吸粒子（BreathVfxComponent 消费）
         *  f = 1 - staminaRatio，全块参数随平滑后 fatigue 0→1 插值，无档位跳变
         *  粒子外观归 Data/ParticleSystems/Breath.json，本块只描述疲劳→行为映射 */
        breath: {
            enabled: true,
            /** fatigue ≤ 0.3（满状态）不发射；70/30 等视觉阈值留在曲线内部不出接口 */
            fullThreshold: 0.3,
            /** 呼吸周期（呼气+停顿）：f=0 时 cycleBaseMs → f=1 时 cycleMinMs */
            cycleBaseMs: 700,
            cycleMinMs: 400,
            /** 每次呼气粒子数：f=0 时 1 → f=1 时 3 */
            burstMin: 1,
            burstMax: 3,
            /** setFatigue 输入的组件内低通系数（参照 CombatPosture decayAlpha，逐 fixedUpdate tick）
             *  扣费是阶跃（heavy 一次跳 0.25），不平滑会导致喘息一顿一顿 */
            smoothingAlpha: 0.1,
        },
    },
};
