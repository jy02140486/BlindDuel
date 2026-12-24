import { IS_RELEASE } from "./ReleaseFlag.js";
import { WorldState, INITIAL_SCENE_ID } from "./WorldState.js";
import { QuestManager } from "./Systems/QuestManager.js";
import { InventoryManager } from "./Systems/InventoryManager.js";
import { Scene } from "./Scene.js";
import { SCENARIO } from "../Data/ScenarioMilestones.js";
import { BATTLE_DEFS } from "./SceneDefs.js";
import { resolveSceneDef } from "./SceneDefRegistry.js";
import { InputSystem } from "./Systems/InputSystem.js";
import { PlayerController } from "./Systems/PlayerController.js";
import { CombatSystem } from "./Systems/CombatSystem.js";
import { CombatTuning } from "../Data/CombatTuning.js";
import { DuelCameraRig } from "./DuelCameraRig.js";
import { ExploreCameraRig } from "./ExploreCameraRig.js";
import { ScriptedCameraRig } from "./ScriptedCameraRig.js";
import { CameraManager } from "./Systems/CameraManager.js";
import { GameModeManager } from "./Systems/GameModeManager.js";
import { BattleMode } from "./Systems/Modes/BattleMode.js";
import { ExploreMode } from "./Systems/Modes/ExploreMode.js";
import { SceneSequencer } from "./Systems/SceneSequencer.js";
import { InventoryBar } from "./UI/InventoryBar.js";
import { BuffBar } from "./UI/BuffBar.js";
import { HpBar } from "./UI/HpBar.js";
import { DialogueBubble } from "./UI/DialogueBubble.js";
import { ASSET_MANIFEST } from "./AssetManifest.js";
import { loadDataAssets } from "./DataLoader.js";
import { AudioManager } from "./Systems/AudioManager.js";
import { GameplayEventBus } from "./Systems/GameplayEventBus.js";
import { AnimationEventBus } from "./Systems/AnimationEventBus.js";
import { AIKnowledgeRegistry } from "./Systems/AI/AIKnowledgeRegistry.js";
import { GameFlowManager } from "./Systems/GameFlowManager.js";

const CHECKPOINT_STORAGE_KEY = "blinduel_checkpoint_v1";
const CHECKPOINT_VERSION = 1;

const DEFAULT_DUEL_CAMERA = {
    zoomMinDistance: 3.2, zoomMaxDistance: 6.4,
    orthoMinWidth: 16, orthoMaxWidth: 32,
    perspMinDistance: 15, perspMaxDistance: 35,
    minCameraHeight: 3.2, maxCameraHeight: 5.2,
    targetAspect: 16 / 9,
};

export class Game {
    constructor(engine, canvas) {
        this.engine = engine;
        this.canvas = canvas;
        this.clock = null;
        this.worldState = new WorldState();
        this.inventoryManager = new InventoryManager();
        this.questManager = new QuestManager(this.worldState, this.inventoryManager);
        this.questManager.onStateChange = () => {
            const sceneDef = this.scene?.sharedContext?.sceneDef;
            if (sceneDef) {
                const spawnId = this.worldState.currentSpawnId
                    ?? Object.keys(sceneDef.spawns)[0]
                    ?? "house_door";
                // 任务推进场景：hero 位置安全（不在 battle trigger 内），存 heroPos 供重置时恢复
                this.saveCheckpoint(sceneDef.id, spawnId, { useHeroPos: true });
            }
        };
        this.scene = new Scene(engine, canvas, {
            worldState: this.worldState,
            questManager: this.questManager,
            inventoryManager: this.inventoryManager,
            game: this,
        });
        this._checkpoint = this._loadCheckpointFromDisk();
        this._flowReady = false;
        this.gameFlowManager = null;

        // 影子稳定对象（B1）：创建但不接入 Scene，Scene 仍用私有实例
        this.cameraManager = null;
        this.inputSystem = null;
        this.playerController = null;
        this.combatSystem = null;
        this.cameraRig = null;
        this.exploreCameraRig = null;
        this.scriptedCameraRig = null;
        this.gameModeManager = null;
        this.sceneSequencer = null;
        this.inventoryBar = null;
        this.buffBar = null;
        this.hpBar = null;
        this.dialogueBubble = null;
        this.sharedContext = null;
        this.assets = null;
        this.audioManager = null;
        this.gameplayEvents = null;
        this.animationEventBus = null;
    }

    async bootstrap() {
        console.log("[Game.bootstrap] B1: creating shadow stable objects");

        console.log("[Game.bootstrap] B2: loading assets once");
        this.assets = await loadDataAssets(ASSET_MANIFEST);
        console.log("[Game.bootstrap] B2 done — assets loaded, keys=", Object.keys(this.assets).length);

        this.inputSystem = new InputSystem({ debugEnabled: !IS_RELEASE });
        this.combatSystem = new CombatSystem({ combatTuning: CombatTuning, debugTrace: !IS_RELEASE });
        this.playerController = new PlayerController(this.inputSystem, null);

        this.cameraRig = new DuelCameraRig(DEFAULT_DUEL_CAMERA);
        this.exploreCameraRig = new ExploreCameraRig();
        this.scriptedCameraRig = new ScriptedCameraRig();

        this.inventoryBar = new InventoryBar(document.getElementById("inventory-bar"));
        this.buffBar = new BuffBar(document.getElementById("buff-bar"));
        this.hpBar = new HpBar(document.getElementById("hp-bar"));
        this.oppHpBar = new HpBar(document.getElementById("hp-bar-right"));
        this.dialogueBubble = new DialogueBubble(document.getElementById("dialogue-bubble-container"));

        // 影子 sharedContext（Scene 不读它，仅为后续切换准备结构）
        this.sharedContext = {
            game: this,
            worldState: this.worldState,
            questManager: this.questManager,
            inventoryManager: this.inventoryManager,
            inputSystem: this.inputSystem,
            playerController: this.playerController,
            combatSystem: this.combatSystem,
            cameraRig: this.cameraRig,
            exploreCameraRig: this.exploreCameraRig,
            scriptedCameraRig: this.scriptedCameraRig,
            inventoryBar: this.inventoryBar,
            buffBar: this.buffBar,
            hpBar: this.hpBar,
            oppHpBar: this.oppHpBar,
            dialogueBubble: this.dialogueBubble,
            sequenceHandlers: new Map(),
            cameraBasePosition: new BABYLON.Vector3(0, 8, -25),
            cameraTarget: new BABYLON.Vector3(0, 0, 0),
            smoothedFighterDistance: 0,
            // BattleSession 生命周期槽位（pending）：ExploreMode trigger 命中后写入，BattleMode.exit 清理
            pendingBattleSession: null,
        };

        this.cameraManager = new CameraManager(this.sharedContext);
        this.cameraManager.registerRig("duel", this.cameraRig);
        this.cameraManager.registerRig("explore", this.exploreCameraRig);
        this.cameraManager.registerRig("scripted", this.scriptedCameraRig);
        this.cameraManager.state.aspect = this.canvas.width / this.canvas.height;
        this.cameraManager._createOverlay(this.canvas);
        this.sharedContext.cameraManager = this.cameraManager;

        this.gameModeManager = new GameModeManager();
        this.sharedContext.gameModeManager = this.gameModeManager;
        this.sceneSequencer = new SceneSequencer(this.sharedContext);
        this.sharedContext.sceneSequencer = this.sceneSequencer;

        this.audioManager = new AudioManager(this.assets.audio ?? {});
        this.sharedContext.audioManager = this.audioManager;
        this._audioScene = new BABYLON.Scene(this.engine);
        this.audioManager.attachMusicScene(this._audioScene);

        this.gameplayEvents = new GameplayEventBus();
        this.sharedContext.gameplayEvents = this.gameplayEvents;
        this.audioManager.wireGameplayEvents(this.gameplayEvents);

        this.animationEventBus = new AnimationEventBus();
        this.sharedContext.animationEventBus = this.animationEventBus;
        this.audioManager.wireAnimationEventBus(this.animationEventBus);
        // CombatSystem 构造早于 bus 创建，此处回填引用（战斗结果 → combat_* 事件）
        this.combatSystem.animationEventBus = this.animationEventBus;

        console.log("[Game.bootstrap] B1 done — shadow objects created (not wired into Scene)");
        console.log("[Game.bootstrap] cameraManager=", !!this.cameraManager,
            "inputSystem=", !!this.inputSystem,
            "combatSystem=", !!this.combatSystem,
            "rigs=", this.cameraManager.rigs.size,
            "ui=", !!this.inventoryBar && !!this.buffBar && !!this.hpBar,
            "gameModeManager=", !!this.gameModeManager,
            "sceneSequencer=", !!this.sceneSequencer,
            "audioManager=", !!this.audioManager,
            "assets=", !!this.assets);

        this.gameFlowManager = new GameFlowManager(this);

        if (!IS_RELEASE) this._setupDebugConsole();
    }

    async init() {
        const sceneId = this.worldState.currentSceneId;
        const sceneDef = await resolveSceneDef(sceneId);
        // 二次进入（ending 回主菜单后再 New Game）：旧 Scene 已承载实体/订阅，走完整替换避免泄漏；
        // 冷启动（首次）scene 为空壳，直接复用
        if (this._flowReady) {
            this.scene.dispose();
            this.scene = new Scene(this.engine, this.canvas, {
                worldState: this.worldState,
                questManager: this.questManager,
                inventoryManager: this.inventoryManager,
                game: this,
            });
        }
        this.scene._loading = true;
        this.cameraManager.setFadeImmediate("black", 1);
        this._executeOnEnterDirectives(sceneDef);
        await this.scene.init(sceneDef, BATTLE_DEFS);

        // hero 初始位置设置：与 _loadSceneInternal 保持一致
        const hero = this.scene.entityPool.find(e => e.id === "hero");
        const spawnId = this.worldState.currentSpawnId
            ?? Object.keys(sceneDef.spawns ?? {})[0]
            ?? null;
        const spawnPoint = sceneDef.spawns?.[spawnId];
        if (spawnPoint && hero) {
            hero.root.position.set(spawnPoint[0], spawnPoint[1], spawnPoint[2] ?? 0);
        }

        // hero 位置确定后，重新应用 NPC 初始 behavior state
        this.scene.applyNpcInitialStates(this.worldState, hero);

        // 先发起 intro（即使 fetch 是异步的，_loading 继续阻止 fixedUpdate）
        this._playIntro(sceneDef);
        this.scene._loading = false;
        this._flowReady = true;
    }

    _playIntro(sceneDef) {
        const url = sceneDef?.introSequenceUrl;
        const flagKey = `intro_played_${sceneDef.id}`;
        const fadeInMs = sceneDef?.transition?.fadeInMs ?? 600;

        const fallbackFadeIn = () => {
            this.cameraManager.enqueueEffect({
                type: "fade",
                durationMs: fadeInMs,
                params: { from: 1, to: 0, color: "black" }
            });
        };

        if (!url || this.worldState.flags[flagKey]) {
            fallbackFadeIn();
            return;
        }
        fetch(url, { cache: "no-cache" })
            .then(r => r.json())
            .then(seq => {
                console.log("[Game] intro sequence loaded", seq.id, "tracks=", seq.tracks?.length);
                this.sceneSequencer.play(seq, {});
                this.worldState.flags[flagKey] = true;
            })
            .catch(err => {
                console.warn("[Game] intro sequence load failed", url, err);
                fallbackFadeIn();
            });
    }

    fixedUpdate(clock) {
        this.clock = clock;
        this._runDebugProbes(clock);
        if (!this._flowReady) return;
        this.scene.fixedUpdate(clock);
    }

    _runDebugProbes(clock) {
        if (IS_RELEASE || !this._debugProbes?.length) return;
        const remaining = [];
        for (const p of this._debugProbes) {
            const due = p.poll ? !!p.poll() : p.tick <= clock.tick;
            if (due) {
                try { p.fn(); } catch (err) { console.error("[debug] probe failed", err); }
            } else {
                remaining.push(p);
            }
        }
        this._debugProbes = remaining;
    }

    updateRender(clock) {
        this.clock = clock;
        if (!this._flowReady) return;
        this.scene.updateRender(clock);
    }

    render() {
        if (!this._flowReady) return;
        this.scene.render();
    }

    onResize() {
        if (!this._flowReady) return;
        this.scene.onResize();
    }

    dispose() {
        this._flowReady = false;
        this.scene?.dispose();
        this.cameraManager?.dispose();
        this.inputSystem?.dispose();
        this.cameraRig?.dispose?.();
        this.exploreCameraRig?.dispose?.();
        this.scriptedCameraRig?.dispose?.();
        this.inventoryBar?.hide?.();
        this.buffBar?.hide?.();
        this.hpBar?.hide?.();
        this.oppHpBar?.dispose?.();
        this.dialogueBubble?.dispose?.();
        this.gameFlowManager?.dispose?.();
        this.gameModeManager = null;
        this.sceneSequencer = null;
        this.combatSystem = null;
        this.playerController = null;
        this.audioManager?.dispose();
        this.audioManager = null;
        this.gameplayEvents?.clear();
        this.gameplayEvents = null;
        this.animationEventBus?.clear();
        this.animationEventBus = null;
    }

    resetWorldState() {
        this.worldState.scenario = SCENARIO.CHAPTER_1_START;
        this.worldState.flags = {};
        this.worldState.quests = {};
        this.worldState.sceneStates = {};
        // 对齐 WorldState 构造器的真实初始值（原 prologue 为历史遗留不一致，
        // 会导致 New Game 进错场景；ep1_tavern_night 有 house_door spawn，restoreCheckpoint 无档 fallback 兼容）
        this.worldState.currentSceneId = INITIAL_SCENE_ID;
        this.worldState.currentSpawnId = null;
        console.log('[Game] WorldState reset to scenario', this.worldState.scenario);
    }

    // New Game：清 _checkpoint + Inventory（计划 §5.4 方案 A），同步清磁盘档（单存档槽语义）
    prepareNewRun() {
        this.resetWorldState();
        this._checkpoint = null;
        this._clearCheckpointFromDisk();
        this.inventoryManager.items = [];
    }

    saveCheckpoint(sceneId, spawnId, opts = {}) {
        const hero = this.scene?.entityPool?.find(e => e.id === "hero");
        // 默认不存 heroPos：战斗 trigger 内的位置不安全，重置后会立即再触发。
        // 仅任务推进等安全场景传 useHeroPos:true 存实时位置。
        const useHeroPos = opts.useHeroPos ?? false;
        const heroPos = useHeroPos && hero
            ? [hero.root.position.x, hero.root.position.y, hero.root.position.z]
            : null;
        this._checkpoint = {
            sceneId,
            spawnId,
            scenario: this.worldState.scenario,
            flags: JSON.parse(JSON.stringify(this.worldState.flags)),
            quests: JSON.parse(JSON.stringify(this.worldState.quests)),
            sceneStates: JSON.parse(JSON.stringify(this.worldState.sceneStates)),
            hp: hero?.hp ?? 3,
            maxHp: hero?.maxHp ?? 3,
            heroPos,
            inventory: JSON.parse(JSON.stringify(this.inventoryManager.items)),
            buffs: JSON.parse(JSON.stringify(this.scene?.playerController?.buffs ?? [])),
        };
        console.log('[Checkpoint] saved', { sceneId, spawnId, scenario: this._checkpoint.scenario, hp: this._checkpoint.hp, heroPos, items: this._checkpoint.inventory.length, buffs: this._checkpoint.buffs.length });
        this._writeCheckpointToDisk();
    }

    _writeCheckpointToDisk() {
        try {
            localStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify({
                version: CHECKPOINT_VERSION,
                savedAt: Date.now(),
                ...this._checkpoint,
            }));
        } catch (err) {
            console.warn("[Checkpoint] write to localStorage failed", err);
        }
    }

    _loadCheckpointFromDisk() {
        try {
            const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
            if (!raw) return null;
            const cp = JSON.parse(raw);
            if (cp?.version !== CHECKPOINT_VERSION || !cp.sceneId || !cp.spawnId) return null;
            return cp;
        } catch (err) {
            console.warn("[Checkpoint] load from localStorage failed", err);
            return null;
        }
    }

    _clearCheckpointFromDisk() {
        try {
            localStorage.removeItem(CHECKPOINT_STORAGE_KEY);
        } catch (_) { /* ignore */ }
    }

    clearCheckpoint() {
        this._checkpoint = null;
        this._clearCheckpointFromDisk();
    }

    // 战斗/剧情运行时统一清理入口（计划 §三）：
    //   - AudioManager 内部状态由 detachScene 自清（见 plans/commits_detailed/26.7.28 战败重置后 ambient 不响修复）
    //   - GameMode context 残留由此显式调 currentMode.exit() 清：
    //     start() 语义为首次启动、不调 prevMode.exit()（与 switchMode 不同），若不补调，
    //     上一场 BattleMode.exit 被跳过 → context.basePosition/target/fighterDistance 残留 →
    //     下一轮 enterBattleSequence blend 期间 DuelCameraRig.compute 读残值 → 镜头突跳。
    //   - 跳过 explore 的无意义 exit。
    // 幂等：BattleMode.exit 各段均有守卫，重复调用安全。
    // 供 restoreCheckpoint / GameFlowManager（回主菜单、New Game）共用。
    teardownGameplay() {
        const gm = this.gameModeManager;
        const currentMode = gm?.currentMode;
        if (currentMode && typeof currentMode.exit === "function" && currentMode.id !== "explore") {
            currentMode.exit();
            gm.currentMode = gm.modes.get("explore") ?? null;
        }
    }

    // 通关后卸载场景，退回冷启动等效态：之后 New Game（init 复用空壳）/
    // Continue（_loadSceneInternal 每次新建 Scene）都走既有路径，无需特殊分支
    unloadScene() {
        if (!this._flowReady) return;
        this.teardownGameplay();
        this.scene?.dispose();
        this.scene = new Scene(this.engine, this.canvas, {
            worldState: this.worldState,
            questManager: this.questManager,
            inventoryManager: this.inventoryManager,
            game: this,
        });
        // sharedContext 是长命对象，清掉场景级引用避免滞留已卸载场景的 JS 对象。
        // 注意 cameraBasePosition/cameraTarget 是 bootstrap 创建的复用 Vector3
        //（Scene.init 只读回不新建，见 Scene.js "复用 Vector3" 注释），不在清理之列
        for (const key of [
            "scene", "babylonScene", "entityPool", "actorRegistry", "entityRegistry",
            "controllerRegistry", "character", "rabbleController", "rabbleStick",
            "pushboxResolver", "stageBoundary", "walkArea", "sceneVisualSystem",
            "sceneDef", "battleDefs", "stageMaskData", "camera", "pendingBattleSession",
        ]) {
            this.sharedContext[key] = null;
        }
        this._flowReady = false;
    }

    async restoreCheckpoint(opts = {}) {
        const fadeInDurationMs = opts.fadeInDurationMs ?? 2000;
        this.teardownGameplay();
        const cp = this._checkpoint;
        if (!cp) {
            console.log('[Checkpoint] none saved, resetting to initial state');
            this.resetWorldState();
            this.inventoryManager.items = [];
            this._pendingRestore = { hp: 3, maxHp: 3, buffs: [], heroPos: null };
            await this.requestSceneSwitch(
                await resolveSceneDef(this.worldState.currentSceneId),
                this.worldState.currentSpawnId ?? "house_door",
                { skipTransition: true }
            );
            if (opts.fadeInAfter) {
                this._enqueueFadeIn(fadeInDurationMs, 'cp');
            }
            return;
        }

        this.worldState.scenario = cp.scenario;
        this.worldState.flags = JSON.parse(JSON.stringify(cp.flags));
        this.worldState.quests = JSON.parse(JSON.stringify(cp.quests));
        this.worldState.sceneStates = JSON.parse(JSON.stringify(cp.sceneStates));
        this.inventoryManager.items = JSON.parse(JSON.stringify(cp.inventory));

        this._pendingRestore = {
            hp: cp.hp,
            maxHp: cp.maxHp,
            buffs: JSON.parse(JSON.stringify(cp.buffs)),
            heroPos: cp.heroPos ? [...cp.heroPos] : null,
        };
        await this.requestSceneSwitch(await resolveSceneDef(cp.sceneId), cp.spawnId, { skipTransition: true });
        if (opts.fadeInAfter) {
            this._enqueueFadeIn(fadeInDurationMs, 'cp');
        }

        console.log('[Checkpoint] restored', { sceneId: cp.sceneId, spawnId: cp.spawnId, scenario: cp.scenario, hp: cp.hp });
    }

    _enqueueFadeIn(durationMs, tag) {
        console.log(`[Fade] restoreCheckpoint(${tag}) enqueue fade-in dur=${durationMs} t=${performance.now().toFixed(0)}`);
        this.cameraManager?.enqueueEffect({
            type: "fade",
            durationMs,
            params: { from: 1, to: 0, color: "black" }
        });
    }

    async requestSceneSwitch(sceneDef, spawnId, opts = {}) {
        console.log("[Game] B9: requestSceneSwitch", sceneDef?.id, "spawn=", spawnId);
        this.scene._loading = true;
        await this._loadSceneInternal(sceneDef, spawnId, opts);
    }

    _executeOnEnterDirectives(sceneDef) {
        if (Array.isArray(sceneDef?.onEnterDirectives)) {
            const before = this.worldState.scenario;
            console.log(`[Game] onEnterDirectives for ${sceneDef.id}:`, sceneDef.onEnterDirectives, `scenario BEFORE=${before}`);
            this.questManager.executeDirectives(sceneDef.onEnterDirectives);
            console.log(`[Game] onEnterDirectives done, scenario AFTER=${this.worldState.scenario}`);
        }
    }

    async _loadSceneInternal(sceneDef, spawnId, opts = {}) {
        const oldScene = this.scene;
        const oldSceneId = this.worldState.currentSceneId;
        const oldSceneDef = oldSceneId ? await resolveSceneDef(oldSceneId) : null;
        const hero = oldScene?.entityPool?.find(e => e.id === "hero");
        const savedHp = hero?.combat?.hp ?? 3;
        const restoreData = this._pendingRestore;
        this._pendingRestore = null;

        const newScene = new Scene(this.engine, this.canvas, {
            worldState: this.worldState,
            questManager: this.questManager,
            inventoryManager: this.inventoryManager,
            game: this,
        });
        newScene._debugVisible = oldScene?._debugVisible ?? this.scene?._debugVisible ?? true;
        newScene._loading = true;

        const transition = sceneDef.transition || {};
        const fadeOutMs = transition.fadeOutMs ?? 400;

        if (!opts.skipTransition) {
            console.log("[Game] _loadSceneInternal begin outro+fadeout, old=", oldSceneId, "new=", sceneDef.id);
            await this._playOutro(oldSceneDef, { fadeOutMs });
            await this._awaitOutroAndFadeComplete();
        }

        this.scene = newScene;
        console.log("[Game] _loadSceneInternal dispose old scene, savedHp=", savedHp);
        oldScene.dispose();

        this._executeOnEnterDirectives(sceneDef);
        await newScene.init(sceneDef, BATTLE_DEFS);

        const newHero = newScene.entityPool?.find(e => e.id === "hero");
        if (newHero) {
            newHero.combat.hp = restoreData?.hp ?? savedHp;
        }

        if (restoreData?.buffs && this.playerController) {
            this.playerController.buffs = restoreData.buffs;
        }

        if (this.inventoryBar) {
            this.inventoryBar.update(this.inventoryManager.items);
        }
        if (this.playerController && this.buffBar) {
            this.buffBar.update(this.playerController.buffs);
        }

        // 优先用存档的英雄位置（战败重置场景）；无存档时 fallback 到 spawnId 对应点
        const spawnPoint = restoreData?.heroPos ?? sceneDef.spawns?.[spawnId];
        if (spawnPoint && newHero) {
            newHero.root.position.set(spawnPoint[0], spawnPoint[1], spawnPoint[2] ?? 0);
        }

        // hero 位置确定后，应用所有 NPC 初始 behavior state。
        // following 状态的 NPC 会 teleport 到 hero 旁，避免从远处走过来。
        newScene.applyNpcInitialStates(this.worldState, newHero);

        if (!opts.skipTransition) {
            console.log("[Game] _loadSceneInternal intro, new=", sceneDef.id);
            this._playIntro(sceneDef);
        }

        newScene._loading = false;
        this.worldState.currentSceneId = sceneDef.id;
        this.worldState.currentSpawnId = spawnId;
        // Continue 路径（刷新后 restoreCheckpoint / 通关回主菜单后）不经过 init()，
        // 必须在此置回 true，否则 render/fixedUpdate/updateRender 全被门卫拦掉 → 黑屏
        this._flowReady = true;
        console.log("[Game] _loadSceneInternal done, new scene=", sceneDef.id);
    }

    async _playOutro(sceneDef, opts = {}) {
        if (!sceneDef?.outroSequenceUrl) {
            this.cameraManager.enqueueEffect({
                type: "fade",
                durationMs: opts.fadeOutMs ?? 400,
                params: { from: 0, to: 1, color: "black" }
            });
            return;
        }
        try {
            const seq = await fetch(sceneDef.outroSequenceUrl, { cache: "no-cache" }).then(r => r.json());
            console.log("[Game] outro sequence loaded", seq.id, "tracks=", seq.tracks?.length);
            this.sceneSequencer.play(seq, {});
        } catch (err) {
            console.warn("[Game] outro sequence load failed", sceneDef.outroSequenceUrl, err);
            this.cameraManager.enqueueEffect({
                type: "fade",
                durationMs: opts.fadeOutMs ?? 400,
                params: { from: 0, to: 1, color: "black" }
            });
        }
    }

    async _awaitOutroAndFadeComplete() {
        const seq = this.sceneSequencer;
        const cm = this.cameraManager;
        while (seq.isBusy() || cm.hasActiveEffects()) {
            await this._nextFrame();
        }
    }

    _nextFrame() {
        return new Promise(resolve => requestAnimationFrame(resolve));
    }

    hasCheckpoint() {
        return !!this._checkpoint;
    }

    togglePause() {
        const paused = !this.scene.paused;
        this.scene.togglePause();
        if (this.clock) this.clock.paused = paused;
        this.audioManager?.setPaused(paused);
    }

    toggleCameraProjection() {
        this.scene.toggleCameraProjection();
    }

    _setupDebugConsole() {
        const self = this;

        // 工具函数：获取当前场景所有 NPC
        function _getNpcEntities() {
            return self.scene?.entityPool?.filter(e => e.npcController) ?? [];
        }

        // 工具函数：按名称查找 NPC
        function _findNpc(name) {
            const entities = _getNpcEntities();
            return entities.find(e => e.root?.name === name || e.id === name);
        }

        // 工具函数：获取 NPC 状态摘要
        function _summarize(npc) {
            const ctrl = npc.npcController;
            const pos = npc.root?.position;
            const behaviorName = ctrl._behavior
                ? (ctrl._behavior === ctrl._followingBehavior ? "following" : ctrl._behavior.constructor?.name ?? "unknown")
                : null;
            const summary = {
                name: npc.root?.name ?? npc.id ?? "?",
                id: npc.id,
                state: ctrl.state,
                behavior: behaviorName,
                x: pos?.x?.toFixed(2),
                y: pos?.y?.toFixed(2),
                isCompanion: npc.isCompanion ?? false,
                blocksMovement: npc.blocksMovement ?? false,
                isBlocking: npc.isBlockingNow ? npc.isBlockingNow() : null,
            };
            // FollowingBehavior 附加力数据
            if (ctrl._followingBehavior?._debugData) {
                const d = ctrl._followingBehavior._debugData;
                summary.fx = d.followX;
                summary.fy = d.followY;
                summary.ix = d.ix;
                summary.iy = d.iy;
                summary.speed = d.speed;
                summary.dx = d.dx;
                summary.dy = d.dy;
            }
            return summary;
        }

        // 初始化移动管线分阶段调试标志
        // mode: 1=Phase1-only (采样直接传送), 2=Phase1+2 (采样+力), 3=全管线
        globalThis.__moveDebug = { mode: 3 };
        self._debugProbes = [];

        function _getHeroEntity() {
            return self.scene?.entityPool?.find(e => e.id === "hero") ?? null;
        }

        function _applySimulatedHit(damage) {
            const hero = _getHeroEntity();
            if (!hero) {
                console.warn("[debug] hero not found");
                return;
            }
            const snap = hero.getCombatSnapshot?.();
            if (snap?.dodgeActive === true) {
                console.log(`[debug] simulated hit skipped: dodgeActive (state=${hero.currentStateName}) — 与 ContactResolver Phase 2 判定一致，无 hit`);
                return;
            }
            if (snap?.boxes?.some(b => b.boxRole === "shield")) {
                console.log(`[debug] simulated hit skipped: shield active (state=${hero.currentStateName}) — 真实路径为 guard_block，不进入 hit`);
                return;
            }
            const ok = hero.takeDamage({ damage, knockbackX: 0.1 });
            console.log(`[debug] simulated hit landed: takeDamage=${ok} state=${hero.currentStateName} pending=${hero.pendingCommands?.length ?? "?"}`);
        }

        globalThis.debug = {
            /**
             * 列出当前场景所有 NPC
             * @returns {Array} NPC 摘要数组
             */
            listNpcs() {
                const entities = _getNpcEntities();
                const summaries = entities.map(_summarize);
                console.table(summaries);
                console.log(`[debug] ${entities.length} NPC(s) found`);
                return summaries;
            },

            /**
             * 按名称获取 NPC 实体
             * @param {string} name - NPC 名称（root.name 或 entity.id）
             * @returns {NpcCharacter|null}
             */
            getNpc(name) {
                const npc = _findNpc(name);
                if (!npc) {
                    console.warn(`[debug] NPC "${name}" not found. Available:`, _getNpcEntities().map(e => e.root?.name));
                    return null;
                }
                console.log(`[debug] Found NPC "${name}":`, _summarize(npc));
                return npc;
            },

            /**
             * 切换 NPC 的 behavior
             * @param {string} name - NPC 名称
             * @param {string} behavior - 目标 behavior: "idle" | "following"
             */
            setBehavior(name, behavior) {
                const npc = _findNpc(name);
                if (!npc) return;
                const ctrl = npc.npcController;

                if (behavior === "idle") {
                    ctrl.enterIdle(npc);
                    console.log(`[debug] "${name}" → idle`);
                } else if (behavior === "following") {
                    ctrl.enterFollowing(npc);
                    // 如果有 hero，自动 teleport 到 hero 旁
                    const hero = self.scene?.entityPool?.find(e => e.id === "hero");
                    if (hero) {
                        const offsetX = ctrl._followingBehavior?.options?.targetOffsetX ?? 1.0;
                        const heroPos = hero.root.position;
                        npc.root.position.set(heroPos.x + offsetX, heroPos.y, heroPos.z);
                    }
                    console.log(`[debug] "${name}" → following`);
                } else {
                    console.warn(`[debug] Unknown behavior "${behavior}". Use "idle" or "following".`);
                }
            },

            /**
             * 强制触发 NPC 的 greeting（对话气泡）
             * @param {string} name - NPC 名称
             */
            forceGreeting(name) {
                const npc = _findNpc(name);
                if (!npc) return;
                const ctrl = npc.npcController;
                ctrl.hasGreetedInRange = false;
                ctrl.enterGreeting(npc);
                console.log(`[debug] "${name}" → greeting (forced)`);
            },

            /**
             * 将 NPC 传送到指定位置
             * @param {string} name - NPC 名称
             * @param {number} x - 目标 X
             * @param {number} y - 目标 Y
             */
            teleport(name, x, y) {
                const npc = _findNpc(name);
                if (!npc) return;
                npc.root.position.set(x, y, 0);
                console.log(`[debug] "${name}" → (${x}, ${y})`);
            },

            /**
             * 立即刷新 NPC following 行为的目标采样
             * @param {string} name - NPC 名称
             */
            resample(name) {
                const npc = _findNpc(name);
                if (!npc) return;
                const ctrl = npc.npcController;
                if (ctrl._followingBehavior) {
                    ctrl._followingBehavior._lastSampled = null;
                    ctrl._followingBehavior._sepDirY = 0;
                    console.log(`[debug] "${name}" following target resampled`);
                } else {
                    console.warn(`[debug] "${name}" is not in following state`);
                }
            },

            /**
             * 调整 FollowingBehavior 参数（实时生效）
             * @param {string} name - NPC 名称
             * @param {Object} params - 要修改的参数，如 { targetOffsetX: 1.5, followGain: 3.0 }
             */
            tuneParams(name, params) {
                const npc = _findNpc(name);
                if (!npc) return;
                const ctrl = npc.npcController;
                const behavior = ctrl._followingBehavior;
                if (!behavior) {
                    console.warn(`[debug] "${name}" is not in following state`);
                    return;
                }
                Object.assign(behavior.options, params);
                console.log(`[debug] "${name}" params updated:`, params);
            },

            /**
             * 设置移动管线调试模式（分阶段隔离运行）
             * @param {number} mode - 1:Phase1-only | 2:Phase1+2 | 3:Full
             */
            setMoveMode(mode) {
                const modes = { 1: "Phase1-only (sampling→teleport)", 2: "Phase1+2 (sampling+force)", 3: "Full pipeline" };
                if (!modes[mode]) {
                    console.warn(`[debug] Invalid mode ${mode}. Use 1, 2, or 3.`);
                    return;
                }
                globalThis.__moveDebug.mode = mode;
                console.log(`[debug] Move pipeline mode → ${mode}: ${modes[mode]}`);
                if (mode === 1) {
                    console.log(`  NPC will teleport to WalkAreaSampler output each frame.
  Force synthesis (FollowingBehavior) and collision resolution are SKIPPED.`);
                } else if (mode === 2) {
                    console.log(`  Force synthesis runs normally.
  Collision resolution (MTV push) is SKIPPED (walkArea clamp still active).`);
                }
            },

            /**
             * 查询当前移动管线调试模式
             * @returns {{mode: number, label: string}}
             */
            getMoveMode() {
                const m = globalThis.__moveDebug?.mode ?? 3;
                const labels = { 1: "Phase1-only", 2: "Phase1+2", 3: "Full" };
                const info = { mode: m, label: labels[m] };
                console.log(`[debug] Move pipeline mode: ${m} (${labels[m]})`);
                return info;
            },

            /**
             * 导出所有 NPC 状态为 JSON
             * @returns {string} JSON 字符串
             */
            dumpStates() {
                const data = _getNpcEntities().map(npc => {
                    const s = _summarize(npc);
                    if (npc.npcController._followingBehavior?._debugData) {
                        s._debugData = { ...npc.npcController._followingBehavior._debugData };
                    }
                    return s;
                });
                const json = JSON.stringify(data, null, 2);
                console.log(json);
                return json;
            },

            /**
             * 导出指定角色的 AI 知识档案为 JSON
             * @param {string} characterId - entity id，如 "enemy_1", "hero"
             * @returns {string}
             */
            kb(characterId) {
                const entity = self.scene?.entityPool?.find(e => e.id === characterId);
                if (!entity) {
                    console.warn(`[debug] entity '${characterId}' not found. Available:`,
                        self.scene?.entityPool?.map(e => e.id) ?? []);
                    return;
                }
                const json = AIKnowledgeRegistry.exportProfile(entity);
                console.log(json);
                try { copy(json); } catch (_) { /* ignore */ }
                return json;
            },

            /**
             * 导出所有已缓存的 AI 知识档案
             * @returns {string}
             */
            kbAll() {
                const json = AIKnowledgeRegistry.exportAll();
                console.log(json);
                try { copy(json); } catch (_) { /* ignore */ }
                return json;
            },

            press(action) {
                const hero = _getHeroEntity();
                if (!hero?.controller) {
                    console.warn("[debug] hero/controller not found");
                    return;
                }
                hero.controller.queueCommand(action);
                console.log(`[debug] queued "${action}" -> hero.controller (tick ${self.clock?.tick ?? "?"})`);
            },

            forceHit(damage = 1) {
                const hero = _getHeroEntity();
                if (!hero) {
                    console.warn("[debug] hero not found");
                    return;
                }
                const ok = hero.takeDamage({ damage, knockbackX: 0.1 });
                console.log(`[debug] forceHit(damage=${damage}) takeDamage=${ok} state=${hero.currentStateName}`);
            },

            forceState(name) {
                const hero = _getHeroEntity();
                if (!hero) {
                    console.warn("[debug] hero not found");
                    return;
                }
                hero.enterState(name);
                console.log(`[debug] enterState("${name}") -> ${hero.currentStateName}`);
            },

            probeHit({ defense = null, offset = 0, damage = 1, pre = null } = {}) {
                if (!self.clock) {
                    console.warn("[debug] clock not ready");
                    return;
                }
                const t = self.clock.tick;
                if (pre) {
                    if (!defense) {
                        console.warn("[debug] probeHit: pre 需搭配 defense 使用");
                        return;
                    }
                    self._debugProbes.push({ tick: t + 1, fn: () => this.press(pre) });
                    self._debugProbes.push({
                        poll: () => {
                            const h = _getHeroEntity();
                            return h?.currentStateName === "idle" && h.canAct?.() === false;
                        },
                        fn: () => {
                            const h = _getHeroEntity();
                            h?.controller?.queueCommand(defense);
                            console.log(`[debug] probe: idle+冷却中 → press "${defense}"（消费被推迟，滞留窗口开启）@tick ${self.clock?.tick}`);
                        },
                    });
                    self._debugProbes.push({
                        poll: () => (_getHeroEntity()?.pendingCommands?.length ?? 0) > 0,
                        fn: () => {
                            console.log(`[debug] probe: 命令滞留确认 → 模拟命中 @tick ${self.clock?.tick}`);
                            _applySimulatedHit(damage);
                        },
                    });
                    console.log(`[debug] probe scheduled (冷却滞留竞态): pre="${pre}" → 等 idle+冷却 → press "${defense}" → 等滞留 → hit`);
                    return;
                }
                const pressTick = t + 1 + Math.max(0, -offset);
                const hitTick = t + 1 + Math.max(0, offset);
                if (defense) {
                    self._debugProbes.push({ tick: pressTick, fn: () => this.press(defense) });
                }
                self._debugProbes.push({ tick: hitTick, fn: () => _applySimulatedHit(damage) });
                self._debugProbes.sort((a, b) => a.tick - b.tick);
                console.log(`[debug] probe scheduled: press="${defense ?? "none"}" @tick ${defense ? pressTick : "-"}, hit @tick ${hitTick} (offset=${offset})`);
            },

            cancelProbe() {
                const n = self._debugProbes.length;
                self._debugProbes.length = 0;
                console.log(`[debug] cancelled ${n} scheduled probe(s)`);
            },

            probeGuard({ counter = false } = {}) {
                if (!self.clock) {
                    console.warn("[debug] clock not ready");
                    return;
                }
                self._debugProbes.push({ tick: self.clock.tick + 1, fn: () => this.press("guard") });
                self._debugProbes.push({
                    poll: () => _getHeroEntity()?.currentStateName === "guard",
                    fn: () => {
                        const h = _getHeroEntity();
                        if (counter) {
                            // 模拟 parry 后 pending 挂起（真实路径由 CombatSystem parry 结算设置）。
                            // 探针回调先于本 tick 的 controller push 与 fixedUpdate tag 提交执行，
                            // 接收门在此窗口评估 → pending 非空但 tag 未提交，正是 Fix 1 回归修复针对的一帧窗口
                            h._pendingPostDefenseCounter = 2;
                        }
                        h?.controller?.queueCommand("zornhut");
                        console.log(`[debug] probe: guard 态${counter ? " + pending counter 挂起（tag 未提交）" : "（无 counter 窗口）"} → press "zornhut" @tick ${self.clock?.tick}`);
                    },
                });
                console.log(`[debug] probeGuard scheduled: counter=${counter} — guard → ${counter ? "pending 挂起 + " : ""}press zornhut（观察接收门：true 应出 nachschlag，false 应拒收）`);
            },

            trace(on = true) {
                const pool = self.scene?.entityPool?.filter(e => "debugTrace" in e) ?? [];
                for (const c of pool) c.debugTrace = !!on;
                console.log(`[debug] debugTrace=${!!on} for ${pool.length} entities`);
            },
        };

        console.log("[debug] Console interface ready. Try:");
        console.log("  debug.listNpcs()           — list all NPCs");
        console.log("  debug.getNpc('companion')  — get NPC by name");
        console.log("  debug.setBehavior('companion', 'following') — switch behavior");
        console.log("  debug.setBehavior('companion', 'idle')      — back to idle");
        console.log("  debug.forceGreeting('merchant')  — trigger greeting");
        console.log("  debug.teleport('companion', 5, -0.5)  — teleport NPC");
        console.log("  debug.tuneParams('companion', { targetOffsetX: 1.5 }) — adjust follow params");
        console.log("  debug.resample('companion')  — force target resample");
        console.log("  debug.dumpStates()  — export all states as JSON");
        console.log("  debug.setMoveMode(1) — Phase1-only: sampling→teleport");
        console.log("  debug.setMoveMode(2) — Phase1+2: sampling+force, no collision");
        console.log("  debug.setMoveMode(3) — Full pipeline (default)");
        console.log("  debug.getMoveMode()  — query current mode");
        console.log("  debug.press('dodge')  — inject input via controller (real input path)");
        console.log("  debug.forceHit(1)  — raw takeDamage, bypasses dodge i-frame gate!");
        console.log("  debug.forceState('clash')  — force enterState");
        console.log("  debug.probeHit({defense:'dodge', offset:2, damage:1})  — frame-aligned auto repro");
        console.log("  debug.probeHit({pre:'thrust', defense:'dodge'})  — cooldown-deferral race repro (real Bug1 path)");
        console.log("  debug.cancelProbe()  — cancel scheduled probes");
    }
}