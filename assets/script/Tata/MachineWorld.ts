import { Camera, Color, Material, Mesh, MeshRenderer, Node, Quat, Rect, Vec3, Vec4 } from 'cc';
import type { TataAssets } from './TataAssets';
import { MachineModels } from './MachineModels';
import { MachinePhysics } from './MachinePhysics';
import { treasures } from './CoinTable';
import type { MachineHit, MachineSnapshot, MachineStep, MachineToken } from './MachineTypes';

const machineLayer = 1 << 16;
const tilt = 39.3;
const fov = 46.22;
const radians = Math.PI / 180;
const c = Math.cos(tilt * radians);
const s = Math.sin(tilt * radians);
const focal = 229 / Math.tan(fov * radians / 2);

/** 原生透视相机与独立三维物理同步。业务只传入机台指令，接收越线实体。 */
export class MachineWorld extends MachinePhysics {
    private readonly root: Node;
    private readonly camera: Camera;
    private readonly metal = new Material();
    private readonly seals = new Map<string, Material>();
    private readonly dropping = new Set<string>();
    onLand: (x: number, y: number, kind: string) => void = () => {};
    private readonly meshes = new Map<string, Mesh>();
    private readonly views = new Map<string, MeshRenderer>();
    private readonly spare = new Map<Mesh, MeshRenderer[]>();
    private readonly simpleMetal = new Material();
    private readonly position = new Vec3();
    private readonly rotation = new Quat();
    private changed = true;
    private readonly slide: Node;
    private readonly gates: Node[] = [];
    private readonly nozzle: Node;
    private readonly net: Node;
    private readonly magnet: Node;
    private readonly waves: { node: Node; start: number }[] = [];
    private nextWave = 0;
    private readonly state = new Vec4();
    private dip = 0;

    constructor(scene: Node, assets: TataAssets, private simple = false) {
        super();
        this.root = new Node('MachineWorld');
        this.root.active = false;
        this.root.layer = machineLayer;
        scene.addChild(this.root);
        const eye = this.child('MachineCamera');
        eye.setPosition(0, 14, 23);
        eye.setRotationFromEuler(-tilt, 0, 0);
        this.camera = eye.addComponent(Camera);
        this.camera.projection = Camera.ProjectionType.PERSPECTIVE;
        this.camera.visibility = machineLayer;
        this.camera.priority = 1;
        this.camera.fov = fov;
        this.camera.near = 1;
        this.camera.far = 96;
        this.camera.clearColor = new Color(11, 29, 35, 255);
        this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        this.resize(1, 1);
        this.metal.initialize({ effectAsset: assets.effects.get('MachineMetal')!, defines: { USE_INSTANCING: true } });
        this.simpleMetal.initialize({ effectAsset: assets.effects.get('MachineMetal')!, defines: { USE_INSTANCING: true, SIMPLE_COIN: true } });
        for (let i = 0; i < treasures.length; i++) {
            const key = treasures[i].key;
            const material = new Material();
            material.initialize({ effectAsset: assets.effects.get('MachineMetal')!, defines: { USE_INSTANCING: true, USE_RELIC: true } });
            material.setProperty('engraving', assets.textures.get(key)!);
            this.seals.set(key, material);
            this.meshes.set(key, MachineModels.treasure(i));
        }
        this.meshes.set('frame', MachineModels.frame());
        this.meshes.set('slide', MachineModels.plate());
        this.meshes.set('gate', MachineModels.gate());
        this.meshes.set('nozzle', MachineModels.nozzle());
        this.meshes.set('net', MachineModels.net());
        this.meshes.set('magnet', MachineModels.magnet());
        this.meshes.set('ring', MachineModels.ring());
        this.draw('frame');
        this.slide = this.draw('slide').node;
        this.gates.push(this.draw('gate').node);
        this.gates.push(this.draw('gate').node);
        this.nozzle = this.draw('nozzle').node;
        this.net = this.draw('net').node;
        this.magnet = this.draw('magnet').node;
        for (let index = 0; index < 3; index++) {
            const node = this.draw('ring').node;
            node.active = false;
            this.waves.push({ node, start: -1 });
        }
    }

    private child(name: string): Node {
        const node = new Node(name);
        node.layer = machineLayer;
        this.root.addChild(node);
        return node;
    }

    private draw(key: string): MeshRenderer {
        const view = this.child(key).addComponent(MeshRenderer);
        view.mesh = this.meshes.get(key)!;
        view.setSharedMaterial(this.material(key), 0);
        return view;
    }

    private material(key: string): Material {
        if (key.startsWith('simple')) {
            return this.simpleMetal;
        }
        return this.seals.get(key) ?? this.metal;
    }

    /** 仅替换模型和材质，已有刚体、运动状态和奖励归属完全不变。 */
    setSimple(simple: boolean): void {
        if (simple === this.simple) {
            return;
        }
        this.simple = simple;
        this.recycleAll();
        this.changed = true;
    }

    /** 按原网格回收，停用期间不改写材质或网格，避免再次启用时仍画出旧币面。 */
    private recycle(view: MeshRenderer): void {
        view.node.active = false;
        const mesh = view.mesh!;
        let pool = this.spare.get(mesh);
        if (!pool) {
            pool = [];
            this.spare.set(mesh, pool);
        }
        pool.push(view);
    }

    private recycleAll(): void {
        for (const view of this.views.values()) {
            this.recycle(view);
        }
        this.views.clear();
    }

    /** 与竖屏 540 × 960 主界面对齐，中央机台占 508 × 458。 */
    resize(width: number, height: number): void {
        const left = (1 - width) * 0.5 + 16 / 540 * width;
        const bottom = (1 - height) * 0.5 + 324 / 960 * height;
        this.camera.rect = new Rect(left, bottom, 508 / 540 * width, 458 / 960 * height);
    }

    /** 进入机台时立即显示已保存台面，离开后关闭对应摄像机。 */
    setVisible(visible: boolean): void {
        if (visible !== this.root.active) {
            this.root.active = visible;
            if (visible) {
                this.refresh();
            }
        }
    }

    /** 首次建台和还原均同步展示初始布局。 */
    seed(tokens: MachineToken[]): void {
        this.recycleAll();
        this.dropping.clear();
        super.seed(tokens);
        this.refresh();
    }

    /** 只记录飞行期，触台反馈严格跟随首次真实接触。 */
    shoot(token: MachineToken, lane: number): void {
        super.shoot(token, lane);
        this.dropping.add(token.id);
    }

    drop(token: MachineToken, x: number, z: number, height = 4.25): void {
        super.drop(token, x, z, height);
        this.dropping.add(token.id);
    }

    /** 恢复后先同步全部刚体姿态，再等待下一个物理步。 */
    restore(snapshot: MachineSnapshot): void {
        this.recycleAll();
        super.restore(snapshot);
        this.dropping.clear();
        for (const piece of this.bodies) {
            if (piece.flight) {
                this.dropping.add(piece.token.id);
            }
        }
        this.refresh();
    }

    /** 物理时间只由上层控制。网接币后短暂下沉，判定平面仍保持原高度。 */
    step(state: MachineStep): MachineHit[] {
        const hits = super.step(state);
        if (this.dropping.size) {
            for (const item of this.bodies) {
                if (!item.flight && this.dropping.delete(item.token.id)) {
                    const point = item.body.position;
                    const depth = c * (23 - point.z) - s * (point.y - 14);
                    this.onLand(270 + focal * point.x / depth, 407 - focal * (c * (point.y - 14) + s * (23 - point.z)) / depth, item.token.kind);
                }
            }
        }
        this.dip = Math.max(0, this.dip - 1 / 60);
        for (const hit of hits) {
            if (hit.net) {
                this.dip = 0.31;
            }
            this.dropping.delete(hit.id);
            const view = this.views.get(hit.id);
            if (view) {
                this.recycle(view);
                this.views.delete(hit.id);
            }
        }
        this.changed = true;
        return hits;
    }

    /** 一屏内即使追赶了多个逻辑步，也只上传最后一个状态。 */
    present(): void {
        if (this.changed && this.root.active) {
            this.refresh();
        }
    }

    /** 三个节点循环表现超级空投的三次冲击。 */
    shock(x: number, z: number, tokenId: string, first: boolean): void {
        super.shock(x, z, tokenId, first);
        const wave = this.waves[this.nextWave];
        this.nextWave = (this.nextWave + 1) % this.waves.length;
        wave.start = this.time;
        wave.node.setPosition(x / 30, 0.72, z / 30);
    }

    private tokenKey(token: MachineToken): string {
        if (this.simple && token.kind === 'coin') {
            const simpleKey = 'simple' + token.quality;
            if (!this.meshes.has(simpleKey)) {
                this.meshes.set(simpleKey, MachineModels.simpleCoin(token.quality));
            }
            return simpleKey;
        }
        const key = token.kind === 'coin' ? 'coin' + token.quality : token.kind;
        if (!this.meshes.has(key)) {
            const mesh = token.kind === 'coin' ? MachineModels.coin(token.quality) : MachineModels.cargo(token.kind);
            this.meshes.set(key, mesh);
        }
        return key;
    }

    /** 网格和材质共享，实体到达峰值后持续复用渲染器。 */
    private refresh(): void {
        this.changed = false;
        const motion = this.motion;
        this.slide.setPosition(0, 1, motion.front / 30);
        this.gates[0].setPosition(this.left.position.x, 0, 0);
        this.gates[1].setPosition(this.right.position.x, 0, 0);
        this.nozzle.setPosition((motion.lane * 24 - 108) / 30, 0, 0);
        this.net.active = motion.netX !== null;
        if (motion.netX !== null) {
            this.net.setPosition(motion.netX / 30, -0.19 * Math.sin(Math.PI * this.dip / 0.31), 13.43);
        }
        this.magnet.active = motion.magnetWidth > 0;
        if (this.magnet.active) {
            this.magnet.setPosition(0, 1.07 + Math.sin(this.time * 14) * 0.13, 13.61);
        }
        for (const wave of this.waves) {
            const progress = (this.time - wave.start) / 0.49;
            wave.node.active = progress > 0 && progress < 1;
            if (wave.node.active) {
                const distance = 5.4 * (2 - progress) * progress;
                wave.node.setScale(distance, 1, distance);
            }
        }
        this.state.set(motion.front / 30, motion.magnetWidth / 30, motion.wall / 30, this.time);
        this.metal.setProperty('motion', this.state);
        if (this.simple) {
            this.simpleMetal.setProperty('motion', this.state);
        }
        for (const mat of this.seals.values()) {
            mat.setProperty('motion', this.state);
        }
        for (const piece of this.bodies) {
            const body = piece.body;
            const p = body.position;
            const q = body.quaternion;
            let view = this.views.get(piece.token.id);
            if (!view) {
                const key = this.tokenKey(piece.token);
                const mesh = this.meshes.get(key)!;
                view = this.spare.get(mesh)?.pop() ?? this.draw(key);
                const scale = piece.diameter / 1.5;
                view.node.setScale(scale, 1, scale);
                this.views.set(piece.token.id, view);
            }
            const node = view.node;
            node.active = p.y > -0.3 || p.z > 12.5;
            const pos = node.position;
            const rot = node.rotation;
            if (pos.x !== p.x || pos.y !== p.y || pos.z !== p.z || rot.x !== q.x || rot.y !== q.y || rot.z !== q.z || rot.w !== q.w) {
                this.position.set(p.x, p.y, p.z);
                this.rotation.set(q.x, q.y, q.z, q.w);
                node.setRTS(this.rotation, this.position);
            }
        }
    }

    /** 释放共享资源和机台专用物理世界。 */
    dispose(): void {
        super.dispose();
        this.root.destroy();
        for (const mesh of this.meshes.values()) {
            mesh.destroy();
        }
        for (const mat of this.seals.values()) {
            mat.destroy();
        }
        this.views.clear();
        this.spare.clear();
        this.simpleMetal.destroy();
        this.metal.destroy();
    }
}
