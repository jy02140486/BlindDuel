/**
 * SceneDefs — 工厂函数与 BattleDef（SceneDef 已外部化到 Data/SceneDefs/*.json）
 *
 * 职责：
 * - ARCHETYPE_FACTORY / createEntityFromDef：根据 archetype 调用对应工厂函数创建实体（代码逻辑，非数据）
 * - BATTLE_DEFS：战斗定义（因 enterSequence/exitSequence 含函数，暂无法 JSON 化）
 *
 * SceneDef 加载走 SceneDefRegistry.resolveSceneDef(id) → Data/SceneDefs/{id}.json
 */

import {
    createHeroCharacter,
    createRabbleStickCharacter,
    createManatarmsCharacter,
    createNpcCharacter,
    createMerchantNpc,
    createCustomerNpc,
    createCustomer2Npc,
    createBardNpc,
    createTavernHostNpc,
    createCompanionNpc,
    createPropEntity,
    createPickable,
} from "./CharacterFactory.js";
import { SCENARIO } from "../Data/ScenarioMilestones.js";

// ---------------------------------------------------------------------------
// 工厂映射：archetype → factory(assets) → entity
// ---------------------------------------------------------------------------

const ARCHETYPE_FACTORY = {
    hero_longsword: (scene, assets) => createHeroCharacter(scene, assets),
    rabble_stick: (scene, assets) => createRabbleStickCharacter(scene, assets),
    manatarms_sword: (scene, assets) => createManatarmsCharacter(scene, assets),
    npc_traveller: (scene, assets) => createNpcCharacter(scene, assets),
    npc_merchant: (scene, assets) => createMerchantNpc(scene, assets),
    npc_customer: (scene, assets) => createCustomerNpc(scene, assets),
    npc_customer2: (scene, assets) => createCustomer2Npc(scene, assets),
    npc_bard: (scene, assets) => createBardNpc(scene, assets),
    npc_tavernhost: (scene, assets) => createTavernHostNpc(scene, assets),
    npc_companion: (scene, assets) => createCompanionNpc(scene, assets),
    prop: (scene, assets, entityDef) => createPropEntity(scene, assets, entityDef),
    pickable: createPickable,
};

/**
 * 根据 entityDef 创建实体实例
 * @param {BABYLON.Scene} scene
 * @param {Object} assets - 已加载的资源
 * @param {Object} entityDef - { archetype, id, pos: [x, y], controller, kind, ... }
 * @returns {CharacterBase}
 */
export function createEntityFromDef(scene, assets, entityDef) {
    const factory = ARCHETYPE_FACTORY[entityDef.archetype];
    if (!factory) {
        throw new Error(`[SceneDefs] Unknown archetype: ${entityDef.archetype}`);
    }
    const entity = factory(scene, assets, entityDef);

    // 实例级初始状态：构造后 enterState 覆盖，不改共享 stateGraph
    if (entityDef.initialState && typeof entity.enterState === "function") {
        entity.enterState(entityDef.initialState);
        if (entityDef.initialStatePaused && entity.animation?.pause) {
            entity.animation.pause();
        }
    }

    // 覆盖 id / name（工厂函数内部设了 name，这里按 def 覆盖）
    entity.id = entityDef.id ?? entityDef.name ?? entity.id;
    if (entityDef.name) {
        entity.name = entityDef.name;
    }
    if (entityDef.kind) {
        entity.kind = entityDef.kind;
    }

    // 设置位置
    if (entityDef.pos) {
        entity.root.position.x = entityDef.pos[0];
        entity.root.position.y = entityDef.pos[1] ?? 0;
        entity.root.position.z = 0;
    }

    entity.debugTrace = false;

    return entity;
}

// ---------------------------------------------------------------------------
// BattleDef：战斗定义
// ---------------------------------------------------------------------------

export const BATTLE_TAVERN_NIGHT_RABBLE = {
    id: "battle_tavern_night_rabble",
    combatants: ["hero", "enemy_1"],
    // 每战斗人员配置：AI throwAmmo 缺省/0 = 无投掷能力（不装配 ThrowComponent）；player 弹药走背包
    combatantConfig: {
        enemy_1: { throwAmmo: 5, maxHp: 10 },
    },
    stageBounds: { minX: -19, maxX: -7   , minY: -0.85, maxY: -0.65 },
    battleYBaseline: -0.76,
    onVictory: {
        flags: ["battle_tavern_night_rabble"],
        // 胜利后推进进度 checkpoint（ep1_tavern 首个安全 spawn）；未声明则保留入场前 retry checkpoint
        checkpoint: { spawnId: "house_door" },
    },
    duelCamera: {
        zoomMinDistance: 3.2,
        zoomMaxDistance: 6.4,
        orthoMinWidth: 16,
        orthoMaxWidth: 26,
        perspMinDistance: 15,
        perspMaxDistance: 35,
        minCameraHeight: 3.2,
        maxCameraHeight: 5.2,
        targetAspect: 16 / 9,
    },
    enterSequence: (battleDef) => ({
        id: "enter_battle",
        durationMs: 3000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "inputLock", atMs: 0, locked: true },
                    { type: "command", atMs: 0, command: "draw" },
                    { type: "inputLock", atMs: 3000, locked: false }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "duel" },
                channel: "blend",
                clips: [
                    { type: "setCameraFollow", atMs: 0, actorId: "hero", offsetX: 0, offsetY: 0, offsetZ: 0, lerp: 0.12, height: 2, orthoWidth: 20 },
                   { type: "cameraBlend", startMs: 0, durationMs: 500, to: "scripted" },
                   
                   { type: "cameraBlend", startMs: 500, durationMs: 1800, to: "duel" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 3000, modeId: "battle", payload: { battleDef } }
                ]
            }
        ]
    }),
    exitSequence: {
        id: "exit_battle",
        durationMs: 6000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "inputLock", atMs: 0, locked: true },
                    { type: "command", atMs: 2500, command: "sheath" },
                    { type: "inputLock", atMs: 6000, locked: false }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "explore" },
                channel: "blend",
                clips: [
                    { type: "setCameraFollow", atMs: 0, actorId: "hero", offsetX: 0, offsetY: 0, offset : 0, lerp: 0.12, height: 2, orthoWidth: 20 },
                   { type: "cameraBlend", startMs: 0, durationMs: 500, to: "scripted" },
                   
                   { type: "cameraBlend", startMs: 500, durationMs: 5500, to: "explore" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 6000, modeId: "explore" }
                ]
            }
        ]
    },
};

// ---------------------------------------------------------------------------
// tavern night 第二场战斗（manatarms，配置抄 ep1_tavern_hall_night）
// ---------------------------------------------------------------------------
export const BATTLE_TAVERN_NIGHT_MANATARMS = {
    id: "battle_tavern_night_manatarms",
    combatants: ["hero", "enemy_2"],     // enemy_2 对应 ep1_tavern_night.json 里的实体 id
    combatantConfig: {
        enemy_2: { throwAmmo: 0, maxHp: 10 },
    },
    stageBounds: { minX: -14, maxX: 2.2, minY: -0.85, maxY: -0.65 },
    battleYBaseline: -0.76,
    onVictory: {
        scenario: SCENARIO.EP1_TAVERN_NIGHT_VICTORY,
        flags: ["battle_tavern_night_manatarms"],
        checkpoint: { spawnId: "house_door" },
    },
    duelCamera: BATTLE_TAVERN_NIGHT_RABBLE.duelCamera,
    enterSequence: (battleDef) => ({
        id: "enter_battle",
        durationMs: 2000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "inputLock", atMs: 0, locked: true },
                    { type: "command", atMs: 0, command: "draw" },
                    { type: "inputLock", atMs: 2000, locked: false }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "duel" },
                channel: "blend",
                clips: [
                    { type: "cameraBlend", startMs: 0, durationMs: 1800, to: "duel" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 1800, modeId: "battle", payload: { battleDef } }
                ]
            },
            {
                id: "enemy_2",
                kind: "actor",
                binding: { actorId: "enemy_2" },    
                clips: [
                    { type: "resumeAnimation","atMs": 50 },
                    { type: "playAudio", "atMs": 50, id: "cloak_swirl" },
                    { type: "command",       "atMs": 1500, command: "idle" }
                ]
            }
        ]
    }),
    exitSequence: {
        id: "exit_battle",
        durationMs: 8000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "inputLock", atMs: 0, locked: true },
                    { type: "command", atMs: 2500, command: "sheath" },
                    { type: "inputLock", atMs: 8000, locked: false }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "explore" },
                channel: "blend",
                clips: [
                    { type: "setCameraFollow", atMs: 0, actorId: "hero", offsetX: 0, offsetY: 0, offset : 0, lerp: 0.12, height: 2, orthoWidth: 20 },
                   { type: "cameraBlend", startMs: 0, durationMs: 2500, to: "scripted" },
                   
                   { type: "cameraBlend", startMs: 2500, durationMs: 5500, to: "explore" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 8000, modeId: "explore" }
                ]
            }
        ]
    },
};

// SceneDefs 已外部化到 Data/SceneDefs/*.json，通过 SceneDefRegistry 加载

// ---------------------------------------------------------------------------
// 第二场战斗定义
// ---------------------------------------------------------------------------

export const BATTLE_FIELD_2 = {
    id: "battle_field_2",
    combatants: ["hero", "enemy_1"],
    combatantConfig: {
        enemy_1: { throwAmmo: 0, maxHp: 8 },
    },
    stageBounds: { minX: -6, maxX: 12, minY: -4.85, maxY: -4.75 },
    battleYBaseline: -4.8,
    onVictory: {
        scenario: SCENARIO.BATTLE_1_COMPLETED,
        flags: ["battle_field_2"],
        questStages: [{ id: "music_sheet", stage: 2 }],
        // 胜利后推进进度 checkpoint（ep1_tavern_hall 首个安全 spawn）
        checkpoint: { spawnId: "house_door" },
    },
    duelCamera: {
        zoomMinDistance: 2.4,
        zoomMaxDistance: 12,
        orthoMinWidth: 12,
        orthoMaxWidth: 24,
        perspMinDistance: 12,
        perspMaxDistance: 28,
        minCameraHeight: 2.8,
        maxCameraHeight: 4.5,
        targetAspect: 16 / 9,
    },
    enterSequence: (battleDef) => ({
        id: "enter_battle",
        durationMs: 2000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "command", atMs: 0, command: "draw" }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "duel" },
                channel: "blend",
                clips: [
                    { type: "cameraBlend", startMs: 0, durationMs: 1800, to: "duel" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 1800, modeId: "battle", payload: { battleDef } }
                ]
            }
        ]
    }),
    exitSequence: {
        id: "exit_battle",
        durationMs: 8000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "command", atMs: 2500, command: "sheath" }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "explore" },
                channel: "blend",
                clips: [
                    { type: "cameraBlend", startMs: 1000, durationMs: 5500, to: "explore" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 6500, modeId: "explore" }
                ]
            }
        ]
    },
};

// ---------------------------------------------------------------------------
// Prologue 专用 BattleDef（序章战斗）
// ---------------------------------------------------------------------------

export const PROLOGUE_BATTLE = {
    id: "prologue_battle",
    combatants: ["hero", "rabble_react"],
    combatantConfig: {
        rabble_react: { throwAmmo: 0, maxHp: 5 },
    },
    stageBounds: { minX: -8, maxX: 4, minY: -0.05, maxY: 0.05 },
    battleYBaseline: 0,
    onVictory: {
        scenario: SCENARIO.BATTLE_1_COMPLETED,
        flags: ["prologue_battle"],
        // 胜利后推进进度 checkpoint（prologue 首个安全 spawn；战败仍回 trigger 的 battle_checkpoint）
        checkpoint: { spawnId: "house_door" },
    },
    duelCamera: BATTLE_TAVERN_NIGHT_RABBLE.duelCamera,
    // enter/exit sequence 不 override——走 SceneDef 默认 enterBattleSequence
    // （含 companion.retreat 轨道，prologue 主线需要 Charlotte 向左撤退）
};

// ---------------------------------------------------------------------------
// Prologue 左侧 tutor 教学战（必选，弱 AI 预测、swing 偏好，引导 guard）
// 与 prologue_battle 独立：各打一次，顺序任选；tutor 胜利仅置位 flag，不推进主线 scenario
// ---------------------------------------------------------------------------
export const PROLOGUE_BATTLE_TUTOR = {
    id: "prologue_battle_tutor",
    combatants: ["hero", "rabble_tutor"],
    combatantConfig: {
        rabble_tutor: { throwAmmo: 0, maxHp: 5 }, // 教学战不启用投掷能力，聚焦近身 guard 引导
    },
    stageBounds: { minX: -32, maxX: -19, minY: -0.05, maxY: 0.05 },
    battleYBaseline: 0,
    onVictory: {
        scenario: 102,  // 进入 tutor→react 之间的 Charlotte 就位中间剧情段
        flags: ["prologue_battle_tutor"],
        // 不推进 checkpoint；两场必选，最终由 react 胜利 checkpoint 推进
    },
    duelCamera: BATTLE_TAVERN_NIGHT_RABBLE.duelCamera,
    // 序章只有 enterBattleSequence 内联于 prologue.json（含 Charlotte 撤退轨道），
    // 它绑定 hero+companion——tutor 左侧入场无需 companion 表演，直接走 BattleDef fallback
    // （ExploreMode.resolveEnterSequence 已在 SceneDef 内联优先级之后找 BattleDef.enterSequence，
    // 此键留空即走代码默认 fallback，不影响 ExploreMode 原路径）
};

// ---------------------------------------------------------------------------
// tavern room 专用 BattleDef
// --
export const BATTLE_FIELD_EP1_TAVERN_ROOM = {
    id: "battle_field_tavern_room_post_charlotte_kidnapped",
    combatants: ["hero", "enemy_1"],     // ← 这个 enemy 要跟 sceneDef 里的 entity id 对上
    combatantConfig: {
        enemy_1: { throwAmmo: 0, maxHp: 7 },
    },
    stageBounds: { minX: -4.85, maxX: 4.63, minY: -3.02, maxY: -2.92 },
    battleYBaseline: -2.97,
    onVictory: {
        scenario: 202,
        flags: ["battle_field_tavern_room_post_charlotte_kidnapped"],
        checkpoint: { spawnId: "room_left" },
    },
     duelCamera: {
        zoomMinDistance: 2.4,
        zoomMaxDistance: 5.0,
        orthoMinWidth: 12,
        orthoMaxWidth: 20,
        perspMinDistance: 12,
        perspMaxDistance: 28,
        minCameraHeight: 1.2,
        maxCameraHeight: 3.2,
        targetAspect: 16 / 9,
    },
     enterSequence: (battleDef) => ({
        id: "enter_battle",
        durationMs: 2000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "command", atMs: 0, command: "draw" }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "duel" },
                channel: "blend",
                clips: [
                    { type: "cameraBlend", startMs: 0, durationMs: 1800, to: "duel" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 1800, modeId: "battle", payload: { battleDef } }
                ]
            }
        ]
    }),
    exitSequence: {
        id: "exit_battle",
        durationMs: 6000,
        tracks: [
            {
                id: "hero.command",
                kind: "actor",
                binding: { actorId: "hero" },
                channel: "command",
                clips: [
                    { type: "inputLock", atMs: 0, locked: true },
                    { type: "command", atMs: 2500, command: "sheath" },
                    { type: "inputLock", atMs: 3000, locked: false }
                ]
            },
            {
                id: "camera",
                kind: "camera",
                binding: { cameraId: "explore" },
                channel: "blend",
                clips: [
                    { type: "setCameraFollow", atMs: 0, actorId: "hero", offsetX: 0, offsetY: 0, offset : 0, lerp: 0.12, height: 1  , orthoWidth: 20 },
                   { type: "cameraBlend", startMs: 0, durationMs: 500, to: "scripted" },
                   
                   { type: "cameraBlend", startMs: 500, durationMs: 5500, to: "explore" }
                ]
            },
            {
                id: "mode",
                kind: "mode",
                clips: [
                    { type: "switchMode", atMs: 6000, modeId: "explore" }
                ]
            }
        ]
    }               // 收刀 + switchMode explore
};
// ---------------------------------------------------------------------------
// BattleDef 索引（按 id 快速查找）
// ---------------------------------------------------------------------------

export const BATTLE_DEFS = {
    [BATTLE_TAVERN_NIGHT_RABBLE.id]: BATTLE_TAVERN_NIGHT_RABBLE,
    [BATTLE_TAVERN_NIGHT_MANATARMS.id]: BATTLE_TAVERN_NIGHT_MANATARMS,
    [BATTLE_FIELD_2.id]: BATTLE_FIELD_2,
    [PROLOGUE_BATTLE.id]: PROLOGUE_BATTLE,
    [PROLOGUE_BATTLE_TUTOR.id]: PROLOGUE_BATTLE_TUTOR,
    [BATTLE_FIELD_EP1_TAVERN_ROOM.id]: BATTLE_FIELD_EP1_TAVERN_ROOM,
};

