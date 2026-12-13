import { Camera, Color, Layers, Material, Mesh, MeshRenderer, Node, Quat, Rect, Vec3, Vec4, utils } from 'cc';
import { Battle, Foe } from './Battle';
import { TataAssets } from './TataAssets';

interface Apparition {
    root: Node;
    mesh: MeshRenderer;
    material: Material;
    pose: Vec4;
    form: Vec4;
}

const degrees = 180 / Math.PI;
const pitch = -0.079;
const halfHeight = Math.tan(37 / degrees);
const identity = new Quat();

/** 原画模型使用局部 XYZ 顺序。统一由弧度生成旋转，避免欧拉角顺序差异。 */
function rotate(node: Node, x: number, y: number, z: number): void {
    const sx = Math.sin(x / 2);
    const sy = Math.sin(y / 2);
    const sz = Math.sin(z / 2);
    const cx = Math.cos(x / 2);
    const cy = Math.cos(y / 2);
    const cz = Math.cos(z / 2);
    identity.set(sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz);
    node.setRotation(identity);
}

/** 云阙关固定机位。场景使用透视相机，敌人与近景法器由有深度的网格绘制。 */
export class MountainPass {
    private readonly root: Node;
    private readonly camera: Camera;
    private readonly meshes = new Map<string, Mesh>();
    private readonly materials: Material[] = [];
    private readonly actors: Apparition[] = [];
    private readonly shadow: Material;
    private readonly jade: Material;
    private readonly pivot: Node;
    private readonly halo: Node;
    private readonly symbols: Node;
    private readonly tassel: Node;
    private readonly motes: Node;
    private readonly light = new Vec4();
    private readonly tip = new Node('SpiritCore');
    private readonly tipPosition = new Vec3();
    readonly muzzle = { x: 330, y: 615 };
    private lookX = 0;
    private lookY = 0;
    private swing = 0;
    private swingVelocity = 0;

    constructor(scene: Node, private readonly battle: Battle, private readonly assets: TataAssets) {
        this.root = this.child(scene, 'CloudPass');
        const eye = this.child(this.root, 'Perspective');
        eye.setPosition(0, 2.25, 12);
        rotate(eye, pitch, 0, 0);
        this.camera = eye.addComponent(Camera);
        this.camera.projection = Camera.ProjectionType.PERSPECTIVE;
        this.camera.visibility = Layers.Enum.DEFAULT;
        this.camera.priority = 0;
        this.camera.fov = 74;
        this.camera.near = 0.015;
        this.camera.far = 110;
        this.camera.clearColor = new Color(16, 26, 34, 255);
        this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        const quad = utils.createMesh({
            positions: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
            uvs: [0, 1, 1, 1, 1, 0, 0, 0],
            indices: [0, 1, 2, 0, 2, 3],
            minPos: new Vec3(-1, -1, -0.001),
            maxPos: new Vec3(1, 1, 0.001)
        });
        this.meshes.set('quad', quad);
        const backdrop = this.render(eye, 'Pass', quad, this.textured('pass', 0)).node;
        backdrop.setPosition(0, 0, -88);
        backdrop.setScale(88 * halfHeight * 9 / 16, 88 * halfHeight, 1);
        this.shadow = this.textured('shadow', 3);
        this.jade = this.material('Jade');
        const close = this.child(eye, 'FirstPerson');
        close.setScale(0.11, 0.11, 0.11);
        this.pivot = this.child(close, 'JadeSeal');
        const body = this.child(this.pivot, 'Body');
        body.setPosition(0, 0, 2.16);
        body.addChild(this.tip);
        this.tip.setPosition(0, 0, -4.98);
        const face = this.child(body, 'Dial');
        face.setPosition(-0.264, 0.215, -1.725);
        face.setScale(0.665, 0.665, 0.665);
        rotate(face, -0.235, -0.293, -0.11);
        this.part(body, 'dragon');
        this.part(face, 'medallion');
        this.symbols = this.part(face, 'symbols');
        this.halo = this.part(body, 'halo');
        this.tassel = this.part(body, 'tassel');
        this.tassel.setPosition(-0.54, 0.027, -2.7);
        this.motes = this.part(body, 'motes');
    }

    private child(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = Layers.Enum.DEFAULT;
        parent.addChild(node);
        return node;
    }

    private material(name: string): Material {
        const mat = new Material();
        mat.initialize({ effectAsset: this.assets.effects.get(name)! });
        this.materials.push(mat);
        return mat;
    }

    private textured(name: string, technique: number): Material {
        const mat = new Material();
        mat.initialize({ effectName: 'builtin-unlit', technique, defines: { USE_TEXTURE: true } });
        mat.setProperty('mainTexture', this.assets.textures.get(name)!);
        this.materials.push(mat);
        return mat;
    }

    private render(parent: Node, name: string, mesh: Mesh, material: Material): MeshRenderer {
        const model = this.child(parent, name).addComponent(MeshRenderer);
        model.mesh = mesh;
        model.setSharedMaterial(material, 0);
        return model;
    }

    private part(parent: Node, name: string): Node {
        return this.render(parent, name, this.model(name, false), this.jade).node;
    }

    /** 顶点流首字为顶点数，第二字保留。敌人每顶点 8 个定点数，法器 12 个，末尾是索引。 */
    private model(name: string, enemy: boolean): Mesh {
        const cached = this.meshes.get(name);
        if (cached) {
            return cached;
        }
        const src = new Int16Array(this.assets.meshes.get(name)!.buffer());
        const positions: number[] = [];
        const colors: number[] = [];
        const normals: number[] = [];
        const uvs: number[] = [];
        let cursor = 2;
        for (let i = 0; i < src[0]; i++) {
            positions.push(src[cursor++] / 5000, src[cursor++] / 5000, src[cursor++] / 5000);
            if (enemy) {
                colors.push(src[cursor++] / 4000, src[cursor++] / 4000, src[cursor++] / 4000, 1);
                uvs.push(src[cursor++] / 1000, src[cursor++] / 1000);
            } else {
                normals.push(src[cursor++] / 16000, src[cursor++] / 16000, src[cursor++] / 16000);
                colors.push(src[cursor++] / 10000, src[cursor++] / 10000, src[cursor++] / 10000);
                uvs.push(src[cursor++] / 10000, src[cursor++] / 10000);
                colors.push(src[cursor++] / 10000);
            }
        }
        const indices = enemy ? undefined : Array.from(src.subarray(cursor));
        const mesh = utils.createMesh({ positions, colors, normals, uvs, indices }, undefined, { calculateBounds: true });
        this.meshes.set(name, mesh);
        return mesh;
    }

    private createActor(foe: Foe): Apparition {
        const root = this.child(this.root, 'Spirit');
        const material = this.material('MaskSpirit');
        const mesh = this.render(root, 'Mask', this.model(foe.type, true), material);
        const shade = this.render(root, 'Shadow', this.meshes.get('quad')!, this.shadow).node;
        shade.setRotationFromEuler(-90, 0, 0);
        shade.setScale(0.82, 0.55, 1);
        return { root, mesh, material, pose: new Vec4(), form: new Vec4() };
    }

    /** 共用各类妖怪的网格，按当前同屏数量复用渲染器和动画材质。 */
    private present(index: number, foe: Foe): void {
        let actor = this.actors[index];
        if (!actor) {
            actor = this.createActor(foe);
            this.actors.push(actor);
        }
        const model = this.model(foe.type, true);
        if (actor.mesh.mesh !== model) {
            actor.mesh.mesh = model;
        }
        actor.root.active = true;
        actor.root.setPosition(foe.x, foe.y, foe.z);
        actor.root.setRotationFromEuler(0, Math.atan2(-foe.x, 12 - foe.z) * degrees, 0);
        const scale = foe.boss ? 1.47 : 1;
        actor.root.setScale(scale, scale, scale);
        const oni = foe.type === 'oni';
        actor.pose.set(this.battle.clock + foe.phase, foe.walk, foe.hit, foe.windup > 0 ? 0.23 : foe.attack);
        actor.form.set(oni ? 0.0165 : 0.01, foe.dead, foe.type === 'wisp' ? 1 : 0, oni ? 1 : 0);
        actor.material.setProperty('pose', actor.pose);
        actor.material.setProperty('form', actor.form);
    }

    /** 保证三维视口与触摸投影、界面中央的 9:16 区域重合。 */
    resize(w: number, h: number): void {
        this.camera.rect = new Rect((1 - w) / 2, (1 - h) / 2, w, h);
    }

    /** 机台完全挡住战场时保留清屏，省去后台网格的绘制。 */
    setVisible(visible: boolean): void {
        const layer = visible ? Layers.Enum.DEFAULT : 0;
        if (this.camera.visibility !== layer) {
            this.camera.visibility = layer;
        }
    }

    update(dt: number): void {
        const foes = this.battle.foes;
        for (let i = 0; i < foes.length; i++) {
            this.present(i, foes[i]);
        }
        for (let i = foes.length; i < this.actors.length; i++) {
            this.actors[i].root.active = false;
        }
        this.animateJade(dt);
    }

    /** 镜头站位始终不变。瞄准、反冲和换弹只驱动前景法器。 */
    private animateJade(dt: number): void {
        const p = this.battle.p;
        const t = this.battle.clock;
        const follow = 1 - Math.exp(-dt * 13);
        this.lookX += ((p.crossX - 270) / 270 - this.lookX) * follow;
        this.lookY += ((480 - p.crossY) / 480 - this.lookY) * follow;
        const load = Math.sin(Math.PI * p.reload);
        const kick = p.fire * p.fire;
        this.pivot.setPosition(0.601 + Math.sin(t * 1.21) * 0.008 - 0.075 * load, -0.918 + Math.sin(t * 1.82) * 0.011 - 0.12 * load + 0.017 * kick, -3.01 + 0.105 * kick - 0.092 * load);
        rotate(this.pivot, 0.054 + 0.045 * kick + 0.105 * load + 0.136 * this.lookY, 0.104 - 0.09 * load + 0.019 * kick - 0.135 * this.lookX, -0.24 - 0.035 * kick + 0.58 * load - 0.032 * this.lookX);
        const wind = Math.sin(t * 2.21) * 0.066 - 0.57 * load - 0.21 * p.fire - 0.14 * this.lookX;
        this.swingVelocity = (this.swingVelocity + (wind - this.swing) * dt * 82) * Math.exp(-dt * 7);
        this.swing += this.swingVelocity * dt;
        rotate(this.tassel, -0.03 + 0.21 * p.fire, Math.sin(t * 1.7) * 0.19, this.swing);
        this.light.set(0.34 + Math.sin(t * 2.2) * 0.22 + p.fire * 1.23 + 0.39 * load, Math.min(1, (p.level + p.draws) / 9), 0, 0);
        this.jade.setProperty('lightState', this.light);
        this.halo.setPosition(0, 0, -4.566 - 0.067 * Math.sin(t * 2.3) - 0.21 * p.fire - 0.13 * load);
        this.halo.setRotationFromEuler(0, 0, 0.34 * t * degrees + p.reload * 360);
        this.symbols.setRotationFromEuler(0, 0, p.reload * 360);
        this.symbols.setPosition(0, 0, 0.058 * load);
        this.motes.setPosition(0, 0, -4.124 - 0.42 * kick);
        this.motes.setRotationFromEuler(0, 0, -t * 0.77 * degrees);
        const scale = 0.95 + 0.095 * Math.sin(t * 1.37) + 0.46 * kick;
        this.motes.setScale(scale, scale, scale);
        this.tip.getWorldPosition(this.tipPosition);
        const point = this.battle.project(this.tipPosition);
        this.muzzle.x = 270 + (point.x - 270) * 1.69246;
        this.muzzle.y = 480 + (point.y - 480) * 1.69246;
    }

    dispose(): void {
        this.root.destroy();
        for (const material of this.materials) {
            material.destroy();
        }
        for (const mesh of this.meshes.values()) {
            mesh.destroy();
        }
    }
}
