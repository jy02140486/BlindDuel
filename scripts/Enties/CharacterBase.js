export const FACING_MODE = Object.freeze({
    AUTO_FROM_MOVE: "autoFromMove",
    LOCKED: "locked",
    SCRIPTED: "scripted"
});

export class CharacterBase {
    constructor(scene, config) {
        this.scene = scene;
        this.config = config;
        this.id = config.id || config.name || `character_${Date.now()}`;
        this.kind = config.kind ?? "unknown";
        this.blocksMovement = config.blocksMovement ?? false;
        this.interactable = config.interactable ?? false;
        this.root = new BABYLON.TransformNode(config.name || "character_root", scene);

        this.pxToWorld = config.pxToWorld ?? 0.02;
        this.thicknessPx = config.collisionThicknessPx ?? 40;
        this.showCollision = config.showCollision ?? true;
        this.stateGraph = config.stateGraph ?? null;
        this.currentStateName = null;
        this.currentStateDef = null;
        this.pendingCommands = [];
        this.moveIntent = { x: 0, y: 0 };
        this.controlledBySequence = false;
        this.supportsRenderSampling = false;
        this.renderTransform = {
            previous: new BABYLON.Vector3(0, 0, 0),
            current: new BABYLON.Vector3(0, 0, 0)
        };
        this._renderTransformSynced = false;
        this.inputLocked = false;
        this.rootDebugVisible = this.showCollision;
        this.moveDeadzone = config.moveDeadzone ?? 0.2;
        this.baseWalkSpeed = config.walkSpeed ?? 2.4;
        this.baseMoveSpeed = config.moveSpeed ?? this.baseWalkSpeed;
        this.activeSpeedMode = "walk";
        this.buffsProvider = null;
        this.currentSpeed = 0;
        this.facing = 1;
        this.facingMode = FACING_MODE.LOCKED;
        this.stateEntrySerial = 0;
        this.stateTags = new Set();
        this.timedTags = new Map();
        this._pendingPostDefenseMobility = null;
        this._pendingPostDefenseCounter = null;
        this.stateEnterTick = 0;
        this.debugTrace = config.debugTrace ?? false;
        this.gameplayEvents = null;
        this.animationEventBus = null;

        this.animation = config._animation;
        this.collision = config._collision ?? null;

        this.animation.onAnimationEvent = (payload) => {
            if (!this.animationEventBus) return;
            this.animationEventBus.dispatch({ ...payload, source: this });
        };

        this.texturesByClip = this.#buildTextures(scene, config.clips);
        this.texture = null;

        const initialState = this.stateGraph?.initialState ?? Object.keys(config.clips)[0];
        this.enterState(initialState);

        const current = this.animation.currentFrame;
        this.baseFrameWidthPx = current.w;
        this.baseFrameHeightPx = current.h;
        const planeW = current.w * this.pxToWorld;
        const planeH = current.h * this.pxToWorld;
        this.spritePlane = BABYLON.MeshBuilder.CreatePlane(`${config.name || "character"}_plane`, {
            width: planeW,
            height: planeH
        }, scene);
        this.spritePlane.parent = this.root;
        this.spritePlane.position.z = -0.02;

        this.material = new BABYLON.StandardMaterial(`${config.name || "character"}_mat`, scene);
        this.material.emissiveColor = new BABYLON.Color3(1, 1, 1);
        this.material.backFaceCulling = false;
        this.material.useAlphaFromDiffuseTexture = true;
        this.material.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
        this.material.disableLighting = true;
        this.material.disableDepthWrite = true;
        this.spritePlane.material = this.material;
        this.spritePlane.renderingGroupId = config.renderingGroupId ?? 1;
        this.spritePlane.alphaIndex = 0;

        // stencil 遮挡由 ExploreMode.updateRender() 统一在最后一帧角色绘制后关闭
        // 不在此处关闭，避免多角色时第一个角色画完 stencil 就失效

        this.rootDebugNode = new BABYLON.TransformNode(`${config.name || "character"}_root_debug`, scene);
        this.rootDebugNode.parent = this.root;
        this.rootDebugMesh = BABYLON.MeshBuilder.CreateDisc(`${config.name || "character"}_root_disc`, {
            radius: 3 * this.pxToWorld,
            tessellation: 20
        }, scene);
        this.rootDebugMesh.parent = this.rootDebugNode;
        this.rootDebugMesh.rotation.x = 0;
        this.rootDebugMesh.rotation.y = 0;
        this.rootDebugMesh.rotation.z = 0;
        this.rootDebugMesh.position.z = 0.03;

        this.rootDebugMaterial = new BABYLON.StandardMaterial(`${config.name || "character"}_root_debug_mat`, scene);
        this.rootDebugMaterial.emissiveColor = new BABYLON.Color3(0.439, 0.51, 0.757);
        this.rootDebugMaterial.diffuseColor = new BABYLON.Color3(0.439, 0.51, 0.757);
        this.rootDebugMaterial.alpha = 0.9;
        this.rootDebugMaterial.backFaceCulling = false;
        this.rootDebugMaterial.disableLighting = true;
        this.rootDebugMesh.material = this.rootDebugMaterial;
        this.rootDebugMesh.setEnabled(this.rootDebugVisible);

        this.debugPanel = this.#createDebugPanel();

        this.#applyCurrentClipTexture();
        this._applyFrame(this.animation.currentFrameIndex);
        const initialAnchor = this._getCurrentRootAnchor(this.animation.currentFrameIndex);
        this._applyRootAlignment(current.w, current.h, initialAnchor);
        this._syncRootDebug(initialAnchor);
        this.collision?.syncToFrame(this.animation.currentFrameIndex, current.w, current.h, initialAnchor);

        this.currentSpd = 0;
        this._moveSpeedBonus = 1.0;

        // [JITTER_DEBUG] 抖动检测相关字段初始化
        this._prevRootPos = new BABYLON.Vector3(0, 0, 0);
        this._jitterLogCount = 0;
        this._jitterLogInterval = 3000; // 每3秒最多记录一次
        this._lastJitterLogTime = 0;
        this._jitterThreshold = 0.2; // 超过这个距离认为是抖动
        this._posHistory = [];
        this._posHistoryMaxLen = 5;
        this._oscillationThreshold = 2; // 5帧内方向反转超过2次认为是振荡

        this.capabilities = config.capabilities ?? { combat: true, interaction: false };
        this.tickCount = 0;
    }

    has(capabilityName) {
        return this.capabilities?.[capabilityName] === true;
    }

    get(capabilityName) {
        return this.capabilities?.[capabilityName];
    }

    getBlockerAabb() {
        return null;
    }

    addTag(tag) {
        this.stateTags.add(tag);
    }

    markPostDefenseMobilityPending(durationFrames) {
        this._pendingPostDefenseMobility = durationFrames;
    }

    markPostDefenseCounterPending(durationFrames) {
        this._pendingPostDefenseCounter = durationFrames;
    }

    addTimedTag(tag, durationFrames) {
        this.stateTags.add(tag);
        this.timedTags.set(tag, this.tickCount + durationFrames);
    }

    hasTag(tag) {
        return this.stateTags.has(tag);
    }

    removeTag(tag) {
        this.stateTags.delete(tag);
        this.timedTags.delete(tag);
    }

    clearTags() {
        for (const tag of this.stateTags) {
            if (!this.timedTags.has(tag)) {
                this.stateTags.delete(tag);
            }
        }
    }

    clearAllTags() {
        this.stateTags.clear();
        this.timedTags.clear();
    }

    #buildTextures(scene, clips) {
        const textures = {};
        for (const [clipName, clipDef] of Object.entries(clips)) {
            const texture = new BABYLON.Texture(
                clipDef.spriteSheetUrl,
                scene,
                false,
                false,
                BABYLON.Texture.NEAREST_SAMPLINGMODE
            );
            texture.hasAlpha = true;
            texture.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
            texture.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
            textures[clipName] = texture;
        }
        return textures;
    }

    #applyCurrentClipTexture() {
        this.texture = this.texturesByClip[this.animation.currentClipName];
        if (this.material) {
            this.material.diffuseTexture = this.texture;
        }
    }

    _applyFrame(frameIndex) {
        const frame = this.animation.frames[frameIndex];
        const atlasData = this.animation.currentClip.atlasData;
        const atlasW = atlasData.meta.size.w;
        const atlasH = atlasData.meta.size.h;

        this.texture.uScale = frame.w / atlasW;
        this.texture.uOffset = frame.x / atlasW;

        this.texture.vScale = -(frame.h / atlasH);
        this.texture.vOffset = 1 - (frame.y / atlasH);

        const baseScaleX = frame.w / this.baseFrameWidthPx;
        this.spritePlane.scaling.x = baseScaleX * this.facing;
        this.spritePlane.scaling.y = frame.h / this.baseFrameHeightPx;
    }

    _getCurrentRootAnchor(frameIndex) {
        return null;
    }

    _applyRootAlignment(frameWidth, frameHeight, anchor) {
        if (!this.spritePlane) {
            return;
        }

        const anchorOffsetX = anchor ? (anchor.cx - frameWidth / 2) * this.pxToWorld : 0;
        const anchorOffsetY = anchor ? (frameHeight / 2 - anchor.cy) * this.pxToWorld : 0;

        this.spritePlane.position.x = -anchorOffsetX * this.facing;
        this.spritePlane.position.y = -anchorOffsetY;
        this.spritePlane.position.z = -0.02;
    }

    _syncSpriteFacing() {
        if (!this.spritePlane) {
            return;
        }
        const currentScaleX = Math.abs(this.spritePlane.scaling.x);
        this.spritePlane.scaling.x = currentScaleX * this.facing;
        this.spritePlane.position.x = -this.spritePlane.position.x;
    }

    setFacingMode(mode) {
        if (!Object.values(FACING_MODE).includes(mode)) {
            console.warn(`[CharacterBase] unknown facing mode: ${mode}`);
            return;
        }
        this.facingMode = mode;
    }

    setFacing(facing) {
        const nextFacing = facing >= 0 ? 1 : -1;
        if (nextFacing === this.facing) return;
        this.facing = nextFacing;
        this._syncSpriteFacing();
    }

    _syncRootDebug(anchor) {
        if (!anchor) {
            this.rootDebugMesh.setEnabled(false);
            return;
        }

        this.rootDebugMesh.position.x = 0;
        this.rootDebugMesh.position.y = 0;
        this.rootDebugMesh.setEnabled(this.rootDebugVisible);
    }

    #createDebugPanel() {
        const panel = document.createElement("div");
        panel.style.position = "absolute";
        panel.style.pointerEvents = "none";
        panel.style.background = "rgba(0, 0, 0, 0.7)";
        panel.style.color = "#d8e7ff";
        panel.style.font = "12px/1.2 Consolas, monospace";
        panel.style.padding = "4px 8px";
        panel.style.borderRadius = "4px";
        panel.style.border = "1px solid rgba(255, 255, 255, 0.3)";
        panel.style.whiteSpace = "nowrap";
        panel.style.zIndex = "1000";
        panel.style.display = "none";
        document.body.appendChild(panel);
        return panel;
    }

    _updateDebugPanel() {
        if (!this.debugPanel) return;
        if (!this.rootDebugVisible) {
            this.debugPanel.style.display = "none";
            return;
        }

        const canvas = this.scene.getEngine().getRenderingCanvas();
        if (!canvas) return;

        const worldPos = this.root.position.clone();
        worldPos.y -= 0.3;

        const projected = BABYLON.Vector3.Project(
            worldPos,
            BABYLON.Matrix.Identity(),
            this.scene.getTransformMatrix(),
            this.scene.activeCamera.viewport.toGlobal(canvas.width, canvas.height)
        );

        if (projected.z > 0 && projected.z < 1) {
            this.debugPanel.style.display = "block";
            this.debugPanel.style.left = `${projected.x - this.debugPanel.offsetWidth / 2}px`;
            this.debugPanel.style.top = `${projected.y}px`;
        } else {
            this.debugPanel.style.display = "none";
        }

        const moveSpeed = this.currentSpd;

        this.debugPanel.textContent = `y:${this.root.position.y.toFixed(2)} z:${this.root.position.z.toFixed(2)} alpha:${this.spritePlane.alphaIndex.toFixed(1)} | Speed: ${moveSpeed.toFixed(2)}`;
    }

    #compareValues(actualValue, op, expectedValue) {
        switch (op) {
        case ">=":
            return actualValue >= expectedValue;
        case ">":
            return actualValue > expectedValue;
        case "<=":
            return actualValue <= expectedValue;
        case "<":
            return actualValue < expectedValue;
        case "==":
            return actualValue === expectedValue;
        default:
            return false;
        }
    }

    #getTransitionParameterValue(parameterName) {
        if (parameterName === "moveMagnitude") {
            const x = Number(this.moveIntent?.x ?? 0);
            const y = Number(this.moveIntent?.y ?? 0);
            return Math.hypot(x, y);
        }

        return undefined;
    }

    _applyMovement(dtMs) {
        if (this.controlledBySequence) {
            this.currentSpd = 0;
            return;
        }

        // inputLocked 时阻止状态自带的移动（如攻击动作的 frameSpeeds）
        // 但允许通过 moveIntent 控制的移动（如 sequencer 的 moveActorTo）
        const stateSpeed = (this.inputLocked || this._suppressFrameSpeeds) ? null : this.currentStateDef?.speed;
        const frameSpeeds = (this.inputLocked || this._suppressFrameSpeeds) ? null : this.currentStateDef?.frameSpeeds;

        if (frameSpeeds && frameSpeeds.length > 0) {
            const frameIndex = this.animation.currentFrameIndex;
            const frameSpeed = frameSpeeds[frameIndex % frameSpeeds.length];

            if (frameSpeed !== undefined) {
                const dtSec = dtMs / 1000;
                const scaledSpeed = frameSpeed * (this._dodgeFrameSpeedScale ?? 1.0);

                this.root.position.x += scaledSpeed * dtSec;
                this.currentSpd = Math.abs(scaledSpeed);
                return;
            }
        }

        if (stateSpeed !== undefined) {
            const dtSec = dtMs / 1000;

            this.root.position.x += stateSpeed * dtSec;
            this.currentSpd = Math.abs(stateSpeed);
            return;
        }

        if (this.currentStateDef?.allowMoveInput === false) {
            this.currentSpd = 0;
            return;
        }

        const x = Number(this.moveIntent?.x ?? 0);
        const y = Number(this.moveIntent?.y ?? 0);
        const magnitude = Math.hypot(x, y);

        if (magnitude <= this.moveDeadzone) {
            this.currentSpd = 0;
            return;
        }

        const dtSec = dtMs / 1000;
        const nx = x / magnitude;
        const ny = y / magnitude;

        if (this.facingMode === FACING_MODE.AUTO_FROM_MOVE && Math.abs(nx) > 0.1) {
            this.setFacing(nx > 0 ? 1 : -1);
        }

        const effectiveSpeed = this.getEffectiveSpeed();
        this.root.position.x += nx * effectiveSpeed * dtSec;
        this.root.position.y += ny * effectiveSpeed * dtSec;
        this.currentSpd = Math.hypot(nx * effectiveSpeed, ny * effectiveSpeed);
    }

    getEffectiveSpeed() {
        let speed = this.activeSpeedMode === "move"
            ? this.baseMoveSpeed
            : this.baseWalkSpeed;

        // 统一查询 speed modifiers（替换原来的两条硬编码 tag 特判）
        const modifiers = this._collectSpeedModifiers();
        for (const m of modifiers) {
            speed *= m.multiplier;
        }

        // buffsProvider 保持不变（PlayerController 的 buff 系统）
        if (this.buffsProvider && typeof this.buffsProvider.getSpeedMultiplier === "function") {
            speed *= this.buffsProvider.getSpeedMultiplier();
        }
        return speed;
    }

    /**
     * 从 tag → trait 配置收集移动速度 modifier
     * 新的速度影响只要加 tag + trait 定义即可，不需要改这里
     */
    _collectSpeedModifiers() {
        const modifiers = [];
        const traits = this.stateGraph?.characterTraits || {};

        // 1. chainBonus
        if (this.hasTag("chainBonus")) {
            modifiers.push({ source: "chainBonus", multiplier: this._moveSpeedBonus });
        }

        // 2. postDefenseMobility
        if (this.hasTag("postDefenseMobilityActive")) {
            const trait = traits.postDefenseMobility;
            if (trait?.speedMultiplier) {
                modifiers.push({ source: "postDefenseMobility", multiplier: trait.speedMultiplier });
            }
        }

        return modifiers;
    }

    _matchesTransitionCondition(condition) {
        if (condition.command) {
            const hasCmd = this.pendingCommands.includes(condition.command);
            return hasCmd;
        }

        if (condition.time === "normalized") {
            return this.#compareValues(this.animation.normalizedTime, condition.op, condition.value);
        }

        if (condition.parameter) {
            const parameterValue = this.#getTransitionParameterValue(condition.parameter);
            if (typeof parameterValue === "undefined") {
                return false;
            }
            return this.#compareValues(parameterValue, condition.op, condition.value);
        }

        if (condition.hasTag) {
            const hasIt = this.stateTags.has(condition.hasTag);
            return hasIt;
        }

        return false;
    }

    _consumeTransition() {
        const transitions = this.currentStateDef?.transitions ?? [];
        for (const transition of transitions) {
            const conditions = transition.when ?? [];
            const matched = conditions.every((condition) => this._matchesTransitionCondition(condition));
            if (matched) {
                for (const condition of conditions) {
                    if (condition.command) {
                        const index = this.pendingCommands.indexOf(condition.command);
                        if (index >= 0) {
                            this.pendingCommands.splice(index, 1);
                        }
                    }
                }
                return transition.to;
            }
        }
        return null;
    }

    _getStateTimeScale(stateDef) {
        return stateDef.timeScale ?? 1.0;
    }

    emitGameplayEvent(event) {
        if (!this.gameplayEvents || !event || typeof event.type !== "string") return;
        try {
            this.gameplayEvents.emit(event);
        } catch (err) {
            console.warn(`[CharacterBase] emitGameplayEvent failed for "${event.type}"`, err);
        }
    }

    enterState(stateName, tickCount = null, overrides = {}) {
        const stateDef = this.stateGraph?.states?.[stateName];
        if (!stateDef) {
            throw new Error(`Unknown character state: ${stateName}`);
        }

        const prevStateName = this.currentStateName;
        this.stateEntrySerial += 1;
        this.currentStateName = stateName;
        this.currentStateDef = stateDef;
        this.stateEnterTick = tickCount ?? this.stateEnterTick;

        // 状态切换时清除边界补偿的 frameSpeed 抑制标志
        this._suppressFrameSpeeds = false;

        const timeScale = this._getStateTimeScale(stateDef);
        this.clearTags();
        for (const tag of (stateDef.stateTags ?? [])) {
            this.addTag(tag);
        }
        this._moveSpeedBonus = stateDef.moveSpeedBonus ?? 1.0;

        this.animation.setTimeScale(timeScale);

        const reverse = overrides.reverse ?? false;
        this.animation.play(stateDef.clip, { restart: true, reverse });
        this.collision?.setClip(stateDef.clip);
        this.#applyCurrentClipTexture();
        if (this.spritePlane) {
            this._applyFrame(this.animation.currentFrameIndex);
            const current = this.animation.currentFrame;
            const anchor = this._getCurrentRootAnchor(this.animation.currentFrameIndex);
            this._applyRootAlignment(current.w, current.h, anchor);
            this._syncRootDebug(anchor);
        }

        // 延迟触发 postDefenseMobility：defenseSuccess 事件到 defense 动作结束（转 idle/move）才开始计时
        if (this._pendingPostDefenseMobility !== null) {
            const restricted = (stateDef.frameSpeeds && stateDef.frameSpeeds.length > 0) || stateDef.allowMoveInput === false;
            if (!restricted) {
                const durationFrames = this._pendingPostDefenseMobility;
                this._pendingPostDefenseMobility = null;
                this.addTimedTag("postDefenseMobilityActive", durationFrames);
            }
        }

        // 延迟触发 postDefenseCounter：freezeImpact 跳过，从进入 clash（parry 结果）或后续状态时开始计时
        if (this._pendingPostDefenseCounter !== null) {
            if (stateName !== "guard") {
                const durationFrames = this._pendingPostDefenseCounter;
                this._pendingPostDefenseCounter = null;
                this.addTimedTag("postDefenseCounterActive", durationFrames);
            }
        }

    }

    #commandRejectLogAt = new Map();

    pushCommand(command) {
        if (!this.#canAcceptCommand(command)) {
            // 拒收不覆盖单槽；AI 每帧重排队场景靠 debugTrace 门 + 同键节流防刷屏
            if (this.debugTrace) {
                const now = performance.now();
                const key = `${this.currentStateName}:${command}`;
                if (now - (this.#commandRejectLogAt.get(key) ?? 0) > 1000) {
                    this.#commandRejectLogAt.set(key, now);
                    console.log(`[Input] "${command}" rejected at "${this.currentStateName}" (接收门: 同组静态条件不满足)`);
                }
            }
            return false;
        }
        this.pendingCommands.length = 0;
        this.pendingCommands.push(command);
        return true;
    }

    #canAcceptCommand(command) {
        const transitions = this.currentStateDef?.transitions ?? [];
        for (const transition of transitions) {
            const conditions = transition.when ?? [];
            for (const condition of conditions) {
                if (condition.command !== command) {
                    continue;
                }
                // 接收门收紧：同组 when 中静态条件（hasTag/parameter）须满足才接收；
                // time 条件随动画推进在消费侧自然满足，不参与；canAct/throw 门保留在消费侧不重复
                const gateSatisfied = conditions.every((c) => {
                    if (c === condition || c.command || c.time) {
                        return true;
                    }
                    return this.#matchesStaticCondition(c);
                });
                if (gateSatisfied) {
                    return true;
                }
            }
        }
        return false;
    }

    #matchesStaticCondition(condition) {
        if (condition.parameter) {
            const parameterValue = this.#getTransitionParameterValue(condition.parameter);
            if (typeof parameterValue === "undefined") {
                return false;
            }
            return this.#compareValues(parameterValue, condition.op, condition.value);
        }
        if (condition.hasTag) {
            return this.stateTags.has(condition.hasTag) || this.#pendingTagWillCommit(condition.hasTag);
        }
        return false;
    }

    // postDefenseCounter 的 pending 在解冻后的 fixedUpdate 提交（CombatCharacter 补提交路径，
    // 刻意排除 guard 进入时机以免冻结期吃掉窗口），但提交运行在 controller push 之后、consume 之前——
    // 接收门若只看 stateTags，会把 guard 第一帧的合法预输入拒掉。pending 非空即承诺 tag
    // 必在任何一次消费前就位（冻结期消费被 canAct 挡住，解冻 tick 提交先于消费），视为条件已满足。
    #pendingTagWillCommit(tag) {
        return tag === "postDefenseCounterActive" && this._pendingPostDefenseCounter !== null;
    }

    hasState(stateName) {
        return Boolean(this.stateGraph?.states?.[stateName]);
    }

    setMoveIntent(intent) {
        this.moveIntent = { ...intent };
    }

    _handleTimedTags(tickCount) {
        for (const [tag, expireTick] of this.timedTags) {
            if (tickCount >= expireTick) {
                this.stateTags.delete(tag);
                this.timedTags.delete(tag);
            }
        }
    }

    fixedUpdate(dtMs, tickCount) {
        this.tickCount = tickCount;

        this._handleTimedTags(tickCount);

        const nextState = this._consumeTransition();
        if (nextState) {
            this.enterState(nextState, tickCount);
        }

        const oldFrame = this.animation.currentFrameIndex;
        this.animation.fixedUpdate(dtMs);
        const newFrame = this.animation.currentFrameIndex;

        if (newFrame !== oldFrame) {
            this._applyFrame(newFrame);
        }

        const current = this.animation.currentFrame;
        const anchor = this._getCurrentRootAnchor(newFrame);
        this._applyRootAlignment(current.w, current.h, anchor);
        this._syncRootDebug(anchor);
        this.collision?.syncToFrame(newFrame, current.w, current.h, anchor);

        this._applyMovement(dtMs);
        this._updateDebugPanel();
    }

    snapshotRenderTransform() {
        if (!this.renderTransform) return;
        if (!this._renderTransformSynced) {
            this.renderTransform.previous.copyFrom(this.root.position);
            this.renderTransform.current.copyFrom(this.root.position);
            this._renderTransformSynced = true;
            return;
        }
        this.renderTransform.previous.copyFrom(this.renderTransform.current);
        this.renderTransform.current.copyFrom(this.root.position);
    }

    restoreRenderTransform() {
        if (!this.renderTransform || !this._renderTransformSynced) return;
        this.root.position.copyFrom(this.renderTransform.current);
    }

    // [JITTER_DEBUG] 检测位置突变（抖动）和振荡
    _checkJitter(tickCount) {
        const now = performance.now();

        const dx = this.root.position.x - this._prevRootPos.x;
        const dy = this.root.position.y - this._prevRootPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // 保存当前位置用于下一帧对比（始终执行，包括提前返回路径）
        this._prevRootPos.copyFrom(this.root.position);

        // [JITTER_DEBUG] sequencer 控制期间的大位置变化是预期的，跳过 delta 检测
        // 但仍检测振荡（来回抖动），因为 sequencer 也不应该产生振荡
        const isSeqControlled = this.controlledBySequence;
        const effectiveThreshold = isSeqControlled ? this._jitterThreshold * 5 : this._jitterThreshold;

        // 振荡检测：记录位置变化方向
        const dirX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
        const dirY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
        this._posHistory.push({ dx, dy, dirX, dirY });
        if (this._posHistory.length > this._posHistoryMaxLen) {
            this._posHistory.shift();
        }

        // 检测方向反转次数
        let reversals = 0;
        for (let i = 1; i < this._posHistory.length; i++) {
            const prev = this._posHistory[i - 1];
            const curr = this._posHistory[i];
            if (prev.dirX !== 0 && prev.dirX !== curr.dirX) reversals++;
            if (prev.dirY !== 0 && prev.dirY !== curr.dirY) reversals++;
        }

        const hasOscillation = reversals >= this._oscillationThreshold;

        // delta 检测：非 sequencer 期间且超过阈值
        // 振荡检测：始终检测（sequencer 也不应该来回抖动）
        const shouldLogDelta = !isSeqControlled && dist > effectiveThreshold;
        const shouldLogOscillation = hasOscillation;

        if ((shouldLogDelta || shouldLogOscillation) && now - this._lastJitterLogTime >= this._jitterLogInterval) {
            this._lastJitterLogTime = now;
            this._jitterLogCount++;

            const ctx = this.scene?.getEngine?.()?.getRenderingCanvas?.() ? this.scene : null;
            const camPos = ctx?.activeCamera?.position;
            const camTarget = ctx?.activeCamera?.target;

            console.warn(
                `[JITTER_DETECTED] actor=${this.id ?? this.name} tick=${tickCount} ` +
                `type=${hasOscillation ? 'OSCILLATION' : 'DELTA'} ` +
                `posDelta=(${dx.toFixed(4)},${dy.toFixed(4)}) dist=${dist.toFixed(4)} ` +
                `controlledBySequence=${this.controlledBySequence} ` +
                `state=${this.currentStateName} moveIntent=(${this.moveIntent.x.toFixed(2)},${this.moveIntent.y.toFixed(2)}) ` +
                `speedMode=${this.activeSpeedMode} currentSpd=${this.currentSpd.toFixed(2)} ` +
                `reversals=${reversals}`
            );
            console.warn(
                `[JITTER_CONTEXT] prevPos=(${this._prevRootPos.x.toFixed(4)},${this._prevRootPos.y.toFixed(4)}) ` +
                `currPos=(${this.root.position.x.toFixed(4)},${this.root.position.y.toFixed(4)}) ` +
                `camPos=${camPos ? `(${camPos.x.toFixed(2)},${camPos.y.toFixed(2)},${camPos.z.toFixed(2)})` : 'N/A'} ` +
                `camTarget=${camTarget ? `(${camTarget.x.toFixed(2)},${camTarget.y.toFixed(2)},${camTarget.z.toFixed(2)})` : 'N/A'}`
            );

            // 打印位置历史用于分析
            if (hasOscillation) {
                const histStr = this._posHistory.map((h, i) => 
                    `[${i}] dx=${h.dx.toFixed(4)} dy=${h.dy.toFixed(4)}`
                ).join(' | ');
                console.warn(`[JITTER_HISTORY] ${histStr}`);
            }
        }
    }

    dispose() {
        if (this.debugPanel) {
            this.debugPanel.remove();
            this.debugPanel = null;
        }
        if (this.spritePlane) {
            this.spritePlane.dispose();
        }
        if (this.root) {
            this.root.dispose();
        }
    }

    setCollisionVisible(value) {
        this.rootDebugVisible = value;
        this.rootDebugMesh.setEnabled(value);
        this.collision?.setVisible(value);
        this.trailRenderer?.setDebugVisible?.(value);   // 刀光 debug 采样点随 C 键联动
        this.breathVfx?.setDebugVisible?.(value);   // 呼吸锚点 debug 点位（X 键全局链路；粒子本身不受控）
    }

    queryHint(playerPos) {
        return null;
    }
}