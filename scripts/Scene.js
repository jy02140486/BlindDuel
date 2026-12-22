import { IS_RELEASE } from "./ReleaseFlag.js";
import { DummyController } from "./Systems/DummyController.js";
import { TestController } from "./Systems/TestController.js";
import { NpcController } from "./Systems/NpcController.js";
import { AIController } from "./Systems/AI/AIController.js";
import { AITuning } from "../Data/AITuning.js";
import { createEntityFromDef } from "./SceneDefs.js";
import { SceneVisualSystem, DEFAULT_ENVIRONMENT_CONFIG } from "./Enties/SceneVisualSystem.js";
import { AABBTrigger } from "./Enties/AABBTrigger.js";
import { WalkArea } from "./Enties/WalkArea.js";
import { StageBoundary } from "./Systems/StageBoundary.js";
import { PushboxResolver } from "./Systems/PushboxResolver.js";
import { SurfaceQuery } from "./Systems/SurfaceQuery.js";
import { BattleMode } from "./Systems/Modes/BattleMode.js";
import { ExploreMode } from "./Systems/Modes/ExploreMode.js";
import { InventoryManager } from "./Systems/InventoryManager.js";
import { getNpcDef } from "../Data/NpcDefs.js";

const FIXED_DT = 1000 / 60;

export class Scene {
    constructor(engine, canvas, gameContext = {}) {
        this.engine = engine;
        this.canvas = canvas;
        this.clock = null;
        this.worldState = gameContext.worldState ?? null;
        this.questManager = gameContext.questManager ?? null;
        this.inventoryManager = gameContext.inventoryManager ?? new InventoryManager();
        this._game = gameContext.game ?? null;
        this.scene = null;
        this.rabbleController = null;
        this.sceneVisualSystem = null;
        this.battleMode = null;
        this.exploreMode = null;
        this._onKeyDown = null;
        this.paused = false;
        this._loading = true;
        this.tickCount = 0;
        this.entityPool = [];
        this._pendingSpawns = [];
        this._unsubscribeWorldState = null;
        this._actorRegistry = null;
        this._entityById = null;
        this._sceneAssets = null;
        this._sceneDef = null;
        // 多敌人同场景时，通用别名 rabbleStick/"enemy" 冲突 warning 只报一次
        this._enemyAliasWarned = false;
        this._debugVisible = !IS_RELEASE;
    }

    async init(sceneDef, battleDefs = {}) {
        this._battleDefs = battleDefs;
        this.entityPool = [];
        this.scene = new BABYLON.Scene(this.engine);
        this.scene.clearColor = new BABYLON.Color4(0.08, 0.08, 0.1, 1);
        this._game?.audioManager?.attachScene(this.scene);

        // 添加调试层（按Ctrl+Shift+I打开）——release 不加载 inspector
        if (!IS_RELEASE) {
            await this.scene.debugLayer.show({
                overlay: true,
                globalRoot: document.getElementById("canvas") || undefined
            });
        }

        const light = new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), this.scene);
        light.intensity = 1.0;

        // 初始化视觉系统（替换原有的地面创建）
        this.sceneVisualSystem = new SceneVisualSystem(this.scene);
        await this.sceneVisualSystem.init(sceneDef.environment ?? DEFAULT_ENVIRONMENT_CONFIG);

        const assets = this._game?.assets;
        console.log("[Scene] assets from game.assets, keys=", Object.keys(assets ?? {}).length);

        // --- 加载 StageMask 数据并创建深度遮罩 ---
        let stageMaskData = null;
        if (sceneDef.stageMask && assets.stageMasks?.[sceneDef.stageMask]) {
            stageMaskData = assets.stageMasks[sceneDef.stageMask];
            this.sceneVisualSystem.createDepthMasks(stageMaskData);
        }

        // --- 从 SceneDef 创建实体 ---
        this._sceneDef = sceneDef;
        this._sceneAssets = assets;
        this._entityById = new Map();
        this._pendingSpawns = [];
        for (const entityDef of sceneDef.entities) {
            if (!this._evaluateCondition(entityDef.spawnIf, this.worldState)) {
                if (entityDef.spawnIf) {
                    this._pendingSpawns.push(entityDef);
                }
                continue;
            }
            // 跳过已拾取的物品
            if (entityDef.kind === "pickable" && this.worldState) {
                const collected = this.worldState.sceneStates?.[sceneDef.id]?.pickables?.[entityDef.id];
                if (collected) continue;
            }
            this._spawnEntity(entityDef);
        }
        // 为有 arrow 配置的实体创建 ArrowIndicator（由各实体类自己决定默认值）
        for (let i = 0; i < this._sceneDef.entities.length; i++) {
            const entityDef = this._sceneDef.entities[i];
            if (!entityDef.arrow?.enabled) continue;
            const entity = this._entityById.get(entityDef.id);
            if (!entity) continue;
            if (typeof entity.setupHintArrow === "function") {
                entity.setupHintArrow(this.scene, {
                    ...entityDef.arrow,
                    id: entityDef.id,
                    atlasUrl: entityDef.arrow.atlasUrl ?? "./Art/Sprite/UI/arrow.png",
                });
            }
        }
        const character = this._entityById.get("hero");
        // 兼容别名：取第一个 kind=enemy 实体（controller 已在 _spawnEntity 中按各自 entityDef 独立创建）。
        // 多敌人场景主路径必须用显式 id（BattleSession / actorRegistry），不得依赖此别名。
        const rabbleStick = this.entityPool.find(e => e.kind === "enemy") ?? null;

        if (!rabbleStick) {
            console.warn("[Scene] no enemy entity found — running in single-entity debug mode");
        }

        // --- 从 SceneDef 创建触发器 ---
        this.triggers = new Map();
        for (const triggerDef of sceneDef.triggers) {
            const trigger = new AABBTrigger(
                this.scene,
                new BABYLON.Vector3(triggerDef.pos[0], triggerDef.pos[1], triggerDef.pos[2] ?? 0),
                { width: triggerDef.size[0], height: triggerDef.size[1], depth: triggerDef.size[2] },
                {
                    name: triggerDef.id,
                    debugColor: new BABYLON.Color3(...(triggerDef.debugColor ?? [0, 1, 0])),
                    debugVisible: triggerDef.debugVisible ?? false,
                }
            );
            if (triggerDef.arrow) {
                trigger.setupArrow({
                    ...triggerDef.arrow,
                    id: triggerDef.id,
                    atlasUrl: triggerDef.arrow.atlasUrl ?? "./Art/Sprite/UI/arrow.png"
                });
            }
            this.triggers.set(triggerDef.id, trigger);
        }
        // 向后兼容：scriptedCameraTrigger 仍硬编码（后续可改为遍历）
        this.scriptedCameraTrigger = this.triggers.get("sc_test_1");

        // --- 控制器 ---
        this.inputSystem = this._game.inputSystem;
        this._game.playerController.setCharacter(character);
        this._game.playerController.inputSystem = this._game.inputSystem;
        this._game.playerController.enabled = true;
        character.controller = this._game.playerController;
        console.log("[Scene] B8: using game.inputSystem + game.playerController");
        character.buffsProvider = this._game.playerController;
        // 敌人 controller 已在 _spawnEntity 阶段为每个 enemy 独立创建（含实例级
        // aiProfile / aiTuningOverrides 注入）；此处只同步「第一个敌人」兼容别名，
        // 供旧序列与 BattleMode 使用（阶段 A 后续步骤逐步摘除对别名的依赖）
        this.rabbleController = rabbleStick?.controller ?? null;
        this.rabbleStick = rabbleStick;

        // NPC 控制器：NpcController + setupDebugVisual + applyInitialState
        // 已在 _spawnEntity 内部完成，此处无需重复创建。
        // applyInitialState 的“正确 hero 位置”版本由 applyNpcInitialStates 在
        // _loadSceneInternal 应用 spawnPoint 后再调一次覆盖（初始 spawn 路径）；
        // 动态 spawn 路径则直接用 _spawnEntity 里的那次调用。

        // --- 战斗系统与边界 ---
        // combatSystem/cameraRig 等 Game 稳定对象直接经 this._game 访问，不再存别名。
        // 安全默认：不再从「第一个 battle trigger」推断全局 stageBounds/duelCamera（多战斗重构 §4.4）——
        // duelCamera 在 trigger 命中后的 pending 阶段按本场 BattleDef 应用；
        // stageBounds 在 BattleMode.enter 按本场 BattleDef 应用（StageBoundary 仅战斗期间参与 clamp）。
        const DEFAULT_DUEL_CAMERA = {
            zoomMinDistance: 3.2, zoomMaxDistance: 6.4,
            orthoMinWidth: 16, orthoMaxWidth: 32,
            perspMinDistance: 15, perspMaxDistance: 35,
            minCameraHeight: 3.2, maxCameraHeight: 5.2,
            targetAspect: 16 / 9,
        };
        const DEFAULT_STAGE_BOUNDS = { minX: -8, maxX: 8, minY: -0.05, maxY: 0.05 };
        this.stageBoundary = new StageBoundary(this.scene, DEFAULT_STAGE_BOUNDS);
        // WalkArea：构建 _walkAreas 有序数组（stageMask 优先 > walkAreas 数组 > walkArea 单对象），调 _applyWalkArea() 评估首个命中
        this._walkAreas = [];
        if (stageMaskData?.walkArea) {
            this._walkAreas.push({
                if: {},
                minX: stageMaskData.walkArea.x,
                maxX: stageMaskData.walkArea.x + stageMaskData.walkArea.w,
                minY: stageMaskData.walkArea.y,
                maxY: stageMaskData.walkArea.y + stageMaskData.walkArea.h,
            });
        }
        if (Array.isArray(sceneDef.walkAreas)) {
            this._walkAreas.push(...sceneDef.walkAreas);
        }
        if (!stageMaskData?.walkArea && sceneDef.walkArea) {
            this._walkAreas.push({ if: {}, ...sceneDef.walkArea });
        }
        this._applyWalkArea();
        // 地表材质查询：脚步声等按落脚点解析 SurfaceType（AudioManager 经 SfxResolver 查询）
        this._surfaceQuery = new SurfaceQuery(sceneDef.defaultSurfaceType, sceneDef.surfaceRegions);
        this._game.audioManager?.setSurfaceProvider(this._surfaceQuery);
        this.pushboxResolver = new PushboxResolver();

        // --- 相机 rigs（复用 game 的，duelRig 用场景配置更新）---
        const cameraRig = this._game.cameraRig;
        const exploreCameraRig = this._game.exploreCameraRig;
        const scriptedCameraRig = this._game.scriptedCameraRig;
        // 场景加载只复位为安全默认；本场镜头参数改由 pending 阶段 applyRigConfig("duel", battleDef.duelCamera) 应用
        cameraRig.applyConfig(DEFAULT_DUEL_CAMERA);

        // --- explore rig 场景级参数（无声明则用默认）---
        exploreCameraRig.resetConfig();
        const exploreCfg = sceneDef.exploreCamera;
        if (exploreCfg) {
            Object.assign(exploreCameraRig.config, exploreCfg);
        }

        // --- explore 相机边界（无声明则无约束）---
        this._cameraBoundaryDefs = Array.isArray(sceneDef.cameraBoundaries)
            ? sceneDef.cameraBoundaries : [];
        this._applyCameraBoundary();

        // 复用 Vector3 避免每帧创建对象
        this._cameraBasePosition = this._game.sharedContext.cameraBasePosition;
        this._cameraTarget = this._game.sharedContext.cameraTarget;
        this._smoothedFighterDistance = rabbleStick
            ? Math.abs(rabbleStick.root.position.x - character.root.position.x)
            : 0;

        const actorRegistry = new Map();
        this._actorRegistry = actorRegistry;
        for (const entity of this.entityPool) {
            if (entity.id) actorRegistry.set(entity.id, entity);
            if (entity.name) actorRegistry.set(entity.name, entity);
        }
        actorRegistry.set("hero", character);
        if (rabbleStick) actorRegistry.set("enemy", rabbleStick);

        const controllerRegistry = new Map();
        controllerRegistry.set("hero", this._game.playerController);

        const sharedContext = this._game.sharedContext;
        sharedContext.scene = this;
        sharedContext.babylonScene = this.scene;
        sharedContext.rabbleController = this.rabbleController;
        sharedContext.actorRegistry = actorRegistry;
        sharedContext.entityRegistry = actorRegistry;
        sharedContext.controllerRegistry = controllerRegistry;
        sharedContext.character = character;
        sharedContext.rabbleStick = rabbleStick || null;
        sharedContext.pushboxResolver = this.pushboxResolver;
        sharedContext.stageBoundary = this.stageBoundary;
        sharedContext.walkArea = this.walkArea;
        sharedContext.sceneVisualSystem = this.sceneVisualSystem;
        sharedContext.entityPool = this.entityPool;
        sharedContext.assets = this._sceneAssets;
        sharedContext.cameraBasePosition = this._cameraBasePosition;
        sharedContext.cameraTarget = this._cameraTarget;
        sharedContext.smoothedFighterDistance = this._smoothedFighterDistance;
        sharedContext.sceneDef = sceneDef;
        sharedContext.battleDefs = battleDefs;
        sharedContext.stageMaskData = stageMaskData;
        sharedContext.worldState = this.worldState;
        this.camera = new BABYLON.UniversalCamera(
            "main_camera",
            new BABYLON.Vector3(0, 8, -25),
            this.scene
        );
        this.camera.mode = BABYLON.Camera.PERSPECTIVE_CAMERA;
        this.camera.fov = 0.8;
        this.camera.minZ = 0.1;
        this.camera.maxZ = 1000;
        this.camera.inputs.clear();
        this.scene.activeCamera = this.camera;

        const cameraManager = this._game.cameraManager;
        cameraManager.rebind(this.scene, this.camera);
        sharedContext.camera = this.camera;
        this._game.combatSystem.cameraManager = cameraManager;
        console.log("[Scene] B8: using game stable objects (combatSystem/rigs/sharedContext)");

        sharedContext.inventoryManager = this.inventoryManager;
        sharedContext.questManager = this.questManager;

        this.sharedContext = sharedContext;

        // init 阶段已 spawn 的首个 enemy 此时 sharedContext 才就绪，补同步 rabbleController/rabbleStick 兼容别名
        if (this.rabbleController) sharedContext.rabbleController = this.rabbleController;
        if (this.rabbleStick) sharedContext.rabbleStick = this.rabbleStick;

        const gameModeManager = this._game.gameModeManager;
        this.battleMode = gameModeManager.modes.get("battle");
        this.exploreMode = gameModeManager.modes.get("explore");
        if (!this.battleMode || !this.exploreMode) {
            this.battleMode = new BattleMode(sharedContext);
            this.exploreMode = new ExploreMode(sharedContext);
            gameModeManager.registerMode(this.battleMode);
            gameModeManager.registerMode(this.exploreMode);
        }
        gameModeManager.start("explore");
        console.log("[Scene] B8: using game UI + sceneSequencer + gameModeManager");

        this._onKeyDown = (e) => {
            if (e.key.toLowerCase() === "x" && !IS_RELEASE) {
                this._debugVisible = !this._debugVisible;
                this._applyDebugVisible();
            }
        };
        window.addEventListener("keydown", this._onKeyDown);

        // 订阅 WorldState 变化，驱动动态 spawn
        if (this.worldState && typeof this.worldState.onChange === "function") {
            this._unsubscribeWorldState = this.worldState.onChange(() => this._onWorldStateChange());
        } else {
            console.warn(`[Scene] WorldState subscription skipped: worldState=${!!this.worldState}, onChange=${typeof this.worldState?.onChange}`);
        }

        // 读取 SceneDef.music（含条件写法）→ switchMusic
        this._applySceneMusic(sceneDef);
        // 读取 SceneDef.ambient（含条件写法，支持多轨）→ switchAmbient
        this._applySceneAmbient(sceneDef);
        // 初始应用全局 debug 可见性（统一所有 debug 元素开关）
        this._applyDebugVisible();
    }

    _applyDebugVisible() {
        const v = this._debugVisible;
        for (const entity of this.entityPool) {
            if (typeof entity.setCollisionVisible === "function") {
                entity.setCollisionVisible(v);
            }
            if (entity.npcController) {
                entity.npcController.setDebugVisible(v);
            }
        }
        this.stageBoundary?.setVisible(v);
        if (this.walkArea) {
            this.walkArea.setVisible(v);
        }
        this._game?.combatSystem?.setDebugHitFreezeVisible?.(v);
        this._game?.exploreCameraRig?.setDebugVisible?.(v);
        this._game?.cameraRig?.setDebugVisible?.(v);
        this._game?.inputSystem?.setDebugVisible?.(v);
        if (this.triggers) {
            for (const trigger of this.triggers.values()) {
                trigger.setDebugVisible(v);
            }
        }
        this.exploreMode?._collisionSystem?.setDebugVisible?.(v);
        // 每个敌人独立 controller 的调试可视化（如 AIController 三色环），统一受 X 键控制
        if (this.entityPool) {
            for (const entity of this.entityPool) {
                if (entity.kind === "enemy" && typeof entity.controller?.setDebugVisible === "function") {
                    entity.controller.setDebugVisible(v);
                }
            }
        }
        this.sceneVisualSystem?.setDebugVisible?.(v);
        // 耐力条（BattleMode 持有的头顶条）同受 X 键控制：疲劳表达已归呼吸粒子，耐力条降级为 debug 可视化
        this.battleMode?.setDebugVisible?.(v);
    }

    _applySceneAmbient(sceneDef) {
        const audioManager = this._game?.audioManager;
        if (!audioManager) return;
        const ids = this._resolveAmbientConfig(sceneDef.ambient);
        console.log('[Ambient sfx] _applySceneAmbient, sceneId=', sceneDef.id, 'ambientField=', sceneDef.ambient, 'resolvedIds=', ids);
        audioManager.switchAmbient(ids);
    }

    _resolveAmbientConfig(ambientField) {
        if (ambientField === null || ambientField === undefined) return [];
        if (typeof ambientField === "string") return [ambientField];
        if (Array.isArray(ambientField)) {
            if (ambientField.length > 0 && typeof ambientField[0] === "string") {
                return ambientField.filter(e => typeof e === "string");
            }
            for (const entry of ambientField) {
                if (entry && typeof entry === "object" && this._evaluateCondition(entry.if, this.worldState)) {
                    return Array.isArray(entry.ids) ? entry.ids : [];
                }
            }
            return [];
        }
        return [];
    }

    _applySceneMusic(sceneDef) {
        const audioManager = this._game?.audioManager;
        if (!audioManager) return;
        const config = this._resolveMusicConfig(sceneDef.music);
        const transition = sceneDef.musicTransition === "cut" ? "cut" : "crossfade";
        if (config && config.id) {
            audioManager.switchMusic(config.id, transition, config.options ?? {});
        } else {
            audioManager.switchMusic(null, transition);
        }
    }

    _resolveMusicConfig(musicField) {
        if (musicField === null || musicField === undefined) return null;
        if (typeof musicField === "string") {
            return { id: musicField };
        }
        if (Array.isArray(musicField)) {
            for (const entry of musicField) {
                if (!entry || typeof entry !== "object") continue;
                if (this._evaluateCondition(entry.if, this.worldState)) {
                    return { id: entry.id, options: { volume: entry.volume } };
                }
            }
            return null;
        }
        if (typeof musicField === "object") {
            if (this._evaluateCondition(musicField.if, this.worldState)) {
                return { id: musicField.id, options: { volume: musicField.volume } };
            }
            return null;
        }
        return null;
    }

    togglePause() {
        this.paused = !this.paused;
        // 呼吸粒子由 Babylon scene.render 推进，fixedUpdate 早退拦不住它 → 显式下发暂停冻结
        for (const entity of this.entityPool) entity.breathVfx?.setPaused(this.paused);
        console.log(this.paused ? "Paused" : "Resumed");
    }

    toggleCameraProjection() {
        this._game.cameraManager?.toggleProjection();
    }

    onResize() {
        this._game.cameraManager?.onResize();
    }

    fixedUpdate(clock) {
        this.clock = clock;
        if (this.sharedContext) this.sharedContext.clock = clock;
        const dtMs = clock.fixedDeltaMs;
        const tickCount = clock.tick;
        this.tickCount = tickCount;

        if (this.paused) return;

        const sceneSequencer = this._game.sceneSequencer;
        if (this._loading) {
            if (sceneSequencer) sceneSequencer.fixedUpdate(clock);
            // sequencer 播放 outro/intro 期间需要推进 entity.fixedUpdate，否则
            // moveActorTo 写了位置但 animation.fixedUpdate 不跑 → 单帧平移
            // newScene.init 期间 sequencer 不 busy，跳过避免访问已 dispose 的旧 entity
            if (sceneSequencer?.isBusy() && this._game?.gameModeManager) {
                this._restoreEntityPositions();
                this._game.gameModeManager.fixedUpdate(dtMs, tickCount);
                this._snapshotEntityPositions();
            }
            return;
        }

        if (!sceneSequencer) return;
        sceneSequencer.fixedUpdate(clock);
        this._restoreEntityPositions();
        this._game.gameModeManager.fixedUpdate(dtMs, tickCount);
        this._snapshotEntityPositions();
    }

    _restoreEntityPositions() {
        if (!this.entityPool) return;
        for (const entity of this.entityPool) {
            if (!entity?.renderTransform || entity.supportsRenderSampling) continue;
            entity.restoreRenderTransform?.();
        }
    }

    _snapshotEntityPositions() {
        if (!this.entityPool) return;
        for (const entity of this.entityPool) {
            if (!entity?.renderTransform || entity.supportsRenderSampling) continue;
            entity.snapshotRenderTransform?.();
        }
    }

    _interpolateEntities(renderAlpha) {
        if (!this.entityPool) return;
        for (const entity of this.entityPool) {
            if (!entity?.renderTransform || entity.supportsRenderSampling) continue;
            if (!entity._renderTransformSynced) continue;
            const prev = entity.renderTransform.previous;
            const curr = entity.renderTransform.current;
            entity.root.position.x = prev.x + (curr.x - prev.x) * renderAlpha;
            entity.root.position.y = prev.y + (curr.y - prev.y) * renderAlpha;
        }
    }

    updateRender(clock) {
        this.clock = clock;
        if (this.sharedContext) this.sharedContext.clock = clock;
        const dtMs = clock.realDtMs;
        const cameraManager = this._game.cameraManager;
        const sceneSequencer = this._game.sceneSequencer;
        if (this._loading) {
            if (sceneSequencer) sceneSequencer.sample(clock.renderTime);
            if (cameraManager) cameraManager.update(dtMs, this.sharedContext);
            if (sceneSequencer) sceneSequencer.updateRender(dtMs);
            return;
        }
        if (!sceneSequencer) return;
        sceneSequencer.sample(clock.renderTime);
        this._interpolateEntities(clock.renderAlpha);
        this._game.gameModeManager.updateRender(dtMs);
        sceneSequencer.updateRender(dtMs);
        if (cameraManager) {
            cameraManager.update(dtMs, this.sharedContext);
        }
        this._smoothedFighterDistance = this.battleMode.context.smoothedFighterDistance;
        this._game?.audioManager?.update(dtMs);
    }

    render() {
        if (!this.scene || !this.scene.activeCamera) return;
        this.scene.render();
    }

    dispose() {
        if (this._unsubscribeWorldState) {
            this._unsubscribeWorldState();
            this._unsubscribeWorldState = null;
        }
        if (this.entityPool) {
            for (const entity of this.entityPool) {
                if (entity._hintArrow) {
                    entity._hintArrow.dispose();
                    entity._hintArrow = null;
                }
                if (entity.dispose) entity.dispose();
            }
        }
        if (this.scene) {
            this._game?.audioManager?.setSurfaceProvider(null);
            this._game?.audioManager?.detachScene();
            this.scene.debugLayer.hide();
            this.scene.dispose();
        }
        if (this._onKeyDown) {
            window.removeEventListener("keydown", this._onKeyDown);
            this._onKeyDown = null;
        }
        if (this.sceneVisualSystem) {
            this.sceneVisualSystem.dispose();
            this.sceneVisualSystem = null;
        }
        if (this.stageBoundary) {
            this.stageBoundary.dispose();
            this.stageBoundary = null;
        }
        if (this.triggers) {
            for (const trigger of this.triggers.values()) {
                trigger.dispose();
            }
            this.triggers.clear();
            this.triggers = null;
        }
        this.battleTrigger = null;
        this.scriptedCameraTrigger = null;
        this.entityPool = null;
    }

    // 应用所有 NPC 的初始 behavior state。
    // 必须在 hero 位置确定后调用（_loadSceneInternal 设置 spawnPoint 后），
    // 否则 following 状态下 teleport 会用到错误的 hero 位置。
    applyNpcInitialStates(worldState, hero) {
        if (!this.entityPool) return;
        for (const entity of this.entityPool) {
            if (entity.npcController) {
                entity.npcController.applyInitialState(entity, worldState, hero);
            }
        }
    }

    _spawnEntity(entityDef) {
        // 跳过已拾取的物品
        if (entityDef.kind === "pickable" && this.worldState) {
            const collected = this.worldState.sceneStates?.[this._sceneDef.id]?.pickables?.[entityDef.id];
            if (collected) return null;
        }
        const entity = createEntityFromDef(this.scene, this._sceneAssets, entityDef);
        if (!entity) return null;
        entity.gameplayEvents = this._game?.sharedContext?.gameplayEvents ?? null;
        entity.animationEventBus = this._game?.sharedContext?.animationEventBus ?? null;
        this.entityPool.push(entity);
        this._entityById.set(entity.id, entity);
        if (entity.name) this._entityById.set(entity.name, entity);
        if (this._actorRegistry) {
            if (entity.id) this._actorRegistry.set(entity.id, entity);
            if (entity.name) this._actorRegistry.set(entity.name, entity);
        }

        // 敌人 controller：每个 kind=enemy 实体按自己的 entityDef 独立创建（多战斗重构 §4.1）
        if (entityDef.kind === "enemy") {
            const controller = this._initEnemyController(
                entityDef, entity, this._entityById.get("hero")
            );
            // 同步 root disc + CollisionComponent boxes 与全局 _debugVisible；
            // AIController 三色环已在 _initEnemyController 构造时通过 debugVisible 选项同步
            if (typeof entity.setCollisionVisible === "function") {
                entity.setCollisionVisible(this._debugVisible);
            }

            // 兼容别名 rabbleStick/rabbleController/"enemy"：只绑定第一个敌人。
            // 多敌人同场景时 BattleDef 与新 sequence 必须使用显式 id（如 rabble_tutor/rabble_react）
            if (!this.rabbleController) {
                this.rabbleController = controller;
                this.rabbleStick = entity;
                // sharedContext 在 init 阶段还未赋值，延迟到 init 末尾统一同步
                if (this.sharedContext) {
                    this.sharedContext.rabbleController = controller;
                    this.sharedContext.rabbleStick = entity;
                }
                if (this._actorRegistry) this._actorRegistry.set("enemy", entity);
            } else if (this.rabbleStick && this.rabbleStick !== entity && !this._enemyAliasWarned) {
                this._enemyAliasWarned = true;
                console.warn(
                    `[Scene] multiple enemies present: generic alias "enemy"/rabbleStick/rabbleController `
                    + `stays bound to "${this.rabbleStick.id}"; BattleDefs and sequences must reference explicit ids`
                );
            }
        }

        // NPC controller
        if (entityDef.controller === "npc") {
            const npcDef = getNpcDef(entityDef.id);
            entity.npcController = new NpcController(this.worldState, npcDef);
            entity.npcController.setupDebugVisual(this.scene, entity.root, this._debugVisible);
            // 传 hero：following 状态下将 NPC 初始位置设到 hero 旁
            const hero = this._entityById.get("hero");
            entity.npcController.applyInitialState(entity, this.worldState, hero);
        }

        // 通知 ExploreMode 重建 indices（如果在运行中）
        if (this.exploreMode?._buildIndices) {
            this.exploreMode._buildIndices();
        }

        this._applyStateMap(entity);

        return entity;
    }

    /**
     * 为单个 enemy 实体创建独立 controller（多战斗重构 §4.1）。
     * controller 归属实体自身（entity.controller），Scene 不再维护场景级 controller 单例；
     * 场景上的 rabbleController 仅是「第一个敌人」兼容别名。
     * AI 类型时通过 _buildInstanceAiTuning 注入实例专属 tuning，禁止污染全局 AITuning。
     */
    _initEnemyController(entityDef, enemy, hero = null) {
        const controllerType = entityDef?.controller ?? "dummy";
        let controller;
        if (controllerType === "test") {
            const archetype = entityDef?.archetype ?? "";
            const defaultScriptKey = archetype === "manatarms_sword" ? "manatarmsBasicSequence" : "rabbleBasicSequence";
            const scriptKey = entityDef?.testScript ?? defaultScriptKey;
            const scriptConfig = this._sceneAssets?.testScripts?.[scriptKey] ?? {};
            controller = new TestController(enemy, scriptConfig);
        } else if (controllerType === "ai") {
            const aiTuning = this._buildInstanceAiTuning(entityDef);
            controller = new AIController(enemy, {
                opponent: hero,
                debugVisible: this._debugVisible,
                aiTuning,
            });
        } else {
            controller = new DummyController(enemy);
        }
        enemy.controller = controller;
        return controller;
    }

    /**
     * 构建实例专属 AI tuning（多战斗重构 §4.1 / §5.2）。
     * - 无 aiProfile 且无 aiTuningOverrides：直接返回全局 AITuning（行为零差异、零额外分配）。
     * - 否则深拷贝全局 AITuning → 深合并 aiTuningOverrides（嵌套叶子如 attack.preemptiveBonus、
     *   defense.reflexMaxMs）→ 挂载 entityDef.aiProfile（7 个性格 knob，同时供 Posture/Utility 两层读取）。
     * 严禁原地修改全局 AITuning 单例。
     */
    _buildInstanceAiTuning(entityDef) {
        const profile = entityDef?.aiProfile;
        const overrides = entityDef?.aiTuningOverrides;
        const hasProfile = !!(profile && typeof profile === "object");
        const hasOverrides = !!(overrides && typeof overrides === "object");
        if (!hasProfile && !hasOverrides) return AITuning;

        const tuning = JSON.parse(JSON.stringify(AITuning));
        if (hasOverrides) this._deepMergePlain(tuning, overrides);
        if (hasProfile) tuning.aiProfile = { ...profile };
        return tuning;
    }

    // 嵌套 plain object 深合并：仅覆盖 overrides 显式声明的叶子字段（数组按整体替换）
    _deepMergePlain(target, overrides) {
        for (const key of Object.keys(overrides)) {
            const ov = overrides[key];
            const tv = target[key];
            if (ov && typeof ov === "object" && !Array.isArray(ov)
                && tv && typeof tv === "object" && !Array.isArray(tv)) {
                this._deepMergePlain(tv, ov);
            } else {
                target[key] = ov;
            }
        }
        return target;
    }

    _onWorldStateChange() {
        if (this._pendingSpawns?.length) {
            for (let i = this._pendingSpawns.length - 1; i >= 0; i--) {
                const def = this._pendingSpawns[i];
                if (this._evaluateCondition(def.spawnIf, this.worldState)) {
                    this._spawnEntity(def);
                    this._pendingSpawns.splice(i, 1);
                    console.log(`[Scene] dynamic spawn: ${def.id} (spawnIf satisfied)`);
                }
            }
        }

        for (const entity of this.entityPool) {
            if (entity?.stateMap?.length && !entity.isDisposed) {
                this._applyStateMap(entity);
            }
        }

        this._applyWalkArea();
        this._applyCameraBoundary();
    }

    _evaluateCondition(cond, worldState) {
        if (!cond || Object.keys(cond).length === 0) return true;
        if (cond.flag !== undefined && !worldState.flags[cond.flag]) return false;
        if (cond.flagNot !== undefined && worldState.flags[cond.flagNot]) return false;
        if (cond.scenario !== undefined && worldState.scenario !== cond.scenario) return false;
        if (cond.scenarioMin !== undefined && worldState.scenario < cond.scenarioMin) return false;
        if (cond.scenarioMax !== undefined && worldState.scenario > cond.scenarioMax) return false;
        if (cond.quest !== undefined) {
            const q = worldState.getQuest(cond.quest);
            if (cond.stage !== undefined && q.stage !== cond.stage) return false;
            if (cond.completed !== undefined && q.completed !== cond.completed) return false;
        }
        return true;
    }


    _applyStateMap(entity) {
        if (!entity?.stateMap?.length) return;
        if (entity.isDisposed) return;

        for (const entry of entity.stateMap) {
            if (this._evaluateCondition(entry.if, this.worldState)) {
                if (entity.currentStateName !== entry.clip) {
                    entity.enterState(entry.clip);
                }
                return;
            }
        }

        const fallback = entity._initialClip ?? Object.keys(entity.clips)[0];
        if (fallback && entity.currentStateName !== fallback) {
            entity.enterState(fallback);
        }
    }

    _applyWalkArea() {
        if (!this._walkAreas?.length) return;

        for (const def of this._walkAreas) {
            if (this._evaluateCondition(def.if, this.worldState)) {
                const current = this.walkArea;
                if (!current ||
                    current.minX !== def.minX || current.maxX !== def.maxX ||
                    current.minY !== def.minY || current.maxY !== def.maxY) {
                    if (current) current.dispose();
                    this.walkArea = new WalkArea(this.scene, {
                        minX: def.minX, maxX: def.maxX,
                        minY: def.minY, maxY: def.maxY,
                        obstacles: def.obstacles ?? [],
                        visible: this._debugVisible
                    });
                    if (this.sharedContext) {
                        this.sharedContext.walkArea = this.walkArea;
                    }
                }
                return;
            }
        }
    }

    _applyCameraBoundary() {
        const rig = this._game?.exploreCameraRig;
        if (!rig) return;
        if (!this._cameraBoundaryDefs?.length) {
            rig.setBoundary(null);
            return;
        }
        for (const def of this._cameraBoundaryDefs) {
            if (this._evaluateCondition(def.if, this.worldState)) {
                rig.setBoundary(def);
                return;
            }
        }
        rig.setBoundary(null);
    }
}
