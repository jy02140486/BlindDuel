// BreathVfxComponent — 呼吸粒子组件（plans/26.12.14 vfx表示疲劳计划.MD）
// 外观归 Data/ParticleSystems/Breath.json（NPE 导出图，资源=外观），行为归本组件（代码=行为）：
// 耐力 → fatigue 低通 → 曲线插值（周期/burst/lifetime/size）→ 按名写 userdefine 块 + manualEmitCount 相位触发
import { CombatTuning } from "../../Data/CombatTuning.js";

const FIXED_DELTA_MS = 1000 / 60;
const BREATH_SYSTEM_URL = "./Data/ParticleSystems/Breath.json";
const BREATH_SYSTEM_DIR = "./Data/ParticleSystems/";

export class BreathVfxComponent {
    constructor(babylonScene, character) {
        this.scene = babylonScene;
        this.character = character;
        this.tuning = CombatTuning.stamina.breath;

        this._system = null;
        this._set = null;
        this._blocks = {};            // 按名索引的 NPE userdefine 写点块
        this._baseUpdateSpeed = 0.01; // 构造时从图捕获，之后每帧按 effectiveDeltaMs 缩放
        this._dirVec = null;          // breathDir 复用实例（避免每帧分配）

        this._paused = false;         // GameFlowManager._suspendWorld 门控（updateSpeed=0 粒子冻结）
        this._emissionEnabled = true; // defeated 时关发射，存量粒子自然走完生命周期
        this._fatigueTarget = 0;
        this._fatigueSmoothed = 0;
        this._phaseAccumMs = 0;
        this._ready = false;
        this._lastAnchorMissClip = null;   // 锚点缺失日志节流（同一 clip 只报一次）
        this._lastFatigueLog = 0;          // 疲劳状态日志节流（500ms 一次）

        this._emitter = new BABYLON.TransformNode("breathEmitter", babylonScene);
        if (character?.root) this._emitter.parent = character.root;

        this._debugDisc = BABYLON.MeshBuilder.CreateDisc("breathDebugPoint", { radius: 0.08, tessellation: 12 }, babylonScene);
        this._debugDisc.parent = this._emitter;
        this._debugDisc.position.z = -0.05;
        this._debugDisc.material = new BABYLON.StandardMaterial("breathDebugMat", babylonScene);
        this._debugDisc.material.emissiveColor = BABYLON.Color3.FromHexString("#CC00FF");
        this._debugDisc.material.disableLighting = true;
        this._debugDisc.renderingGroupId = character?.spritePlane?.renderingGroupId ?? 1;   // 与 sprite 同组，否则被地面盖住
        this._debugDisc.setEnabled(false);

        this._loadSystem();
    }

    /** setFatigue 输入（0=满状态，1=耗尽）；平滑在 update 内逐 tick 做，接口不暴露视觉阈值 */
    setFatigue(f) {
        this._fatigueTarget = Math.min(1, Math.max(0, f));
    }

    /** GameFlowManager._suspendWorld → 暂停（updateSpeed=0，恢复时续上） */
    setPaused(paused) {
        this._paused = !!paused;
    }

    /** defeated 时宿主调用：停止发射，存量粒子自然消亡（死亡不走 fatigue 通道） */
    stopEmission() {
        this._emissionEnabled = false;
    }

    /** 宿主每 fixedUpdate 调一次；effectiveDeltaMs 来自 TimeControlSystem（hitstop=0 天然停摆） */
    update(effectiveDeltaMs) {
        if (!this._ready || !this._system) return;
        const sys = this._system;
        const st = this.tuning;

        // 疲劳状态节流日志：定位「不见效果」是没喂值还是曲线没到阈值
        if (effectiveDeltaMs > 0 && performance.now() - this._lastFatigueLog > 500) {
            this._lastFatigueLog = performance.now();
            // console.log(`[Breath] target=${this._fatigueTarget.toFixed(3)} smoothed=${this._fatigueSmoothed.toFixed(3)} threshold=${st.fullThreshold} emission=${this._emissionEnabled}`);
        }

        // 时间门控：hitstop/暂停期间 updateSpeed 缩放为 0，粒子冻结，无需额外开关
        sys.updateSpeed = this._paused ? 0 : this._baseUpdateSpeed * (effectiveDeltaMs / FIXED_DELTA_MS);
        if (this._paused || effectiveDeltaMs <= 0) return;

        // 低通平滑（逐 tick，参照 CombatPosture decayAlpha）——扣费是阶跃，不平滑会喘得一顿一顿
        const alpha = Math.min(1, Math.max(0, st.smoothingAlpha));
        this._fatigueSmoothed += (this._fatigueTarget - this._fatigueSmoothed) * alpha;

        // emitter 局部位置：anchors.breath → root 局部偏移（X 乘 facing，D4；root 不缩放所以手动翻转）
        const anchor = this._getBreathAnchor();
        if (anchor) {
            this._emitter.position.set(anchor.x, anchor.y, 0);
        } else {
            const clipName = this.character?.animation?.currentClipName ?? "?";
            if (clipName !== this._lastAnchorMissClip) {
                this._lastAnchorMissClip = clipName;
                // console.log(`[Breath] anchor miss: clip=${clipName}`);
            }
        }

        // 发射许可：有锚点 + 允许发射 + 疲劳过阈；不许可时逐帧压制发射
        const allowed = !!anchor && this._emissionEnabled && this._fatigueSmoothed > st.fullThreshold;
        if (!allowed) {
            this._phaseAccumMs = 0;
            sys.manualEmitCount = 0;   // 图内置 emitRate(2/s) 对 emissionRate 写值免疫，manualEmitCount 逐帧归零是唯一可靠压制
            return;
        }

        const t = this._fatigueSmoothed;
        const cycleMs = st.cycleBaseMs + (st.cycleMinMs - st.cycleBaseMs) * t;
        const burst = Math.round(st.burstMin + (st.burstMax - st.burstMin) * t);

        // 按名写 NPE userdefine 块：fatigue 驱动图内 Lerp（尺寸/寿命外观映射归 Breath.json），breathDir 只管水平朝向（y 延迟渐入在图内 Gradient）
        // 视觉朝向 = 镜像翻转(facing) × 素材朝向(artFacing)；素材朝左的角色 facing 恒 1，不乘 artFacing 会朝世界 +X 喷
        const face = (this.character?.facing ?? 1) * (this.character?.artFacing ?? 1);
        const velX = this._blocks.velX?.value ?? 0.4;
        if (this._dirVec?.set) {
            this._dirVec.set(face * velX, 0, 0);
        }
        // NPE 输入块运行时动态重读块 value，逐帧写实时生效
        if (this._blocks.fatigue) this._blocks.fatigue.value = t;

        // 呼吸节律：相位累计到周期触发一次 burst，呼一口停一拍；非触发帧也显式写 0 压制内置发射
        this._phaseAccumMs += effectiveDeltaMs;
        const fired = this._phaseAccumMs >= cycleMs;
        if (fired) this._phaseAccumMs %= cycleMs;
        sys.manualEmitCount = fired ? burst : 0;
        if (fired) {
            const dv = this._dirVec;
            const dirTxt = dv ? `${dv.x.toFixed(2)},${dv.y.toFixed(2)}` : "NULL";
            // console.log(`[Breath] emit burst=${burst} fatigue=${t.toFixed(3)} dir=(${dirTxt}) anchor=(${anchor.x.toFixed(2)},${anchor.y.toFixed(2)}) facing=${this.character?.facing}`);
        }
    }

    /** X 键全局 debug 链路（Scene._applyDebugVisible → CombatCharacter.setCollisionVisible 下发） */
    setDebugVisible(visible) {
        this._debugDisc?.setEnabled(!!visible);
    }

    dispose() {
        if (this._debugDisc) {
            this._debugDisc.material?.dispose();
            this._debugDisc.dispose();
            this._debugDisc = null;
        }
        if (this._emitter) {
            this._emitter.dispose();
            this._emitter = null;
        }
        try {
            for (const s of this._set?.systems ?? (this._system ? [this._system] : [])) {
                const arr = this.scene?.particleSystems;
                const idx = Array.isArray(arr) ? arr.indexOf(s) : -1;
                if (idx >= 0) arr.splice(idx, 1);   // set.dispose 不摘场景列表，scene.dispose 会二次 dispose 已处置对象，在 get isPlaying 处崩溃
                try { s.dispose(); } catch (e) { console.warn("[Breath] system dispose skipped:", e?.message); }
            }
            this._set?.dispose?.();
        } catch (e) {
            console.warn("[Breath] set dispose skipped:", e?.message);
        }
        this._system = null;
        this._set = null;
        this._ready = false;
    }

    _getBreathAnchor() {
        const ch = this.character;
        const clipName = ch.animation?.currentClipName;
        const frameIndex = ch.animation?.currentFrameIndex;
        const frame = ch.config?.clips?.[clipName]?.colliderData?.frames?.[frameIndex];
        const breath = frame?.anchors?.breath;
        const root = frame?.anchors?.root;
        if (!breath || !root) return null;
        const face = ch.facing ?? 1;
        // 同 getHandAnchorWorld 换算公式（y 轴取反：像素 y 向下，世界 y 向上），X 乘 facing（D4）
        return {
            x: (breath.cx - root.cx) * ch.pxToWorld * face,
            y: (root.cy - breath.cy) * ch.pxToWorld,
            z: 0,
        };
    }

    async _loadSystem() {
        try {
            const res = await fetch(BREATH_SYSTEM_URL);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            if (!BABYLON.NodeParticleSystemSet?.Parse) throw new Error("BABYLON.NodeParticleSystemSet.Parse missing in local lib");
            // NPE 流水线：Parse 得到图对象 → build 编译成运行时 ParticleSystemSet → start；部分版本 Parse 返回 Promise
            let nodeSet = BABYLON.NodeParticleSystemSet.Parse(json, this.scene, BREATH_SYSTEM_DIR);
            if (nodeSet && typeof nodeSet.then === "function") nodeSet = await nodeSet;

            this._collectBlocks(nodeSet);
            this._dirVec = this._blocks.breathDir?.value ?? null;

            let built;
            if (typeof nodeSet.build === "function") {
                built = nodeSet.build(this.scene);
            } else if (typeof nodeSet.buildAsync === "function") {
                built = await nodeSet.buildAsync(this.scene);
            } else {
                const proto = Object.getPrototypeOf(nodeSet);
                const methods = proto ? Object.getOwnPropertyNames(proto).join(",") : "(no proto)";
                throw new Error(`NodeParticleSystemSet has no build: ctor=${nodeSet?.constructor?.name} proto=[${methods}]`);
            }
            if (built && typeof built.then === "function") built = await built;
            const sys = built.systems?.[0];
            if (!sys) throw new Error("Breath.json built no runtime particle system");
            this._baseUpdateSpeed = sys.updateSpeed ?? 0.01;

            built.start();
            sys.emitter = this._emitter;   // 接到嘴部锚点 TransformNode（默认 emitter 是世界原点，不接必看不得）
            sys.emissionRate = 0;          // 关闭 NPE 图内置连续发射：只保留 manualEmitCount 相位触发（否则 anchor-miss 角色会在脚底持续喷）
            sys.renderingGroupId = (this.character?.spritePlane?.renderingGroupId ?? 1) + 2;   // vfx 顶层组（地面0/场景1/前景2 之上），呼吸粒子不被 altar 等前景道具遮挡
            this._set = built;
            this._system = sys;
            this._ready = true;
            const blockNames = Object.keys(this._blocks).join(",");
            const textureOk = sys.texture ? "ok" : "NULL";
            console.log(`[Breath] loaded: systems=${built.systems?.length} blocks=[${blockNames}] dirVec=${this._dirVec ? "ok" : "NULL"} updateSpeed=${this._baseUpdateSpeed} texture=${textureOk} emitter=${sys.emitter?.name ?? sys.emitter} capacity=${sys.capacity} blend=${sys.blendMode} renderGroup=${sys.renderingGroupId} isLocal=${sys.isLocal}`);
        } catch (err) {
            const apis = Object.getOwnPropertyNames(BABYLON).filter((k) => /Particle/i.test(k)).join(",");
            console.warn("[BreathVfxComponent] load failed:", err);
            console.warn("[Breath] particle APIs available:", apis);
        }
    }

    /** NPE Parse 把全部块收入 attachedBlocks，直接按名索引（连线遍历在反序列化图上不可靠，弃用） */
    _collectBlocks(set) {
        const blocks = Array.isArray(set?.attachedBlocks) ? set.attachedBlocks : [];
        for (const b of blocks) {
            if (b?.name) this._blocks[b.name] = b;
        }
        if (typeof set?.getBlockByName === "function") {
            for (const n of ["breathDir", "fatigue", "velX"]) {
                const b = set.getBlockByName(n);
                if (b) this._blocks[n] = b;
            }
        }
    }
}