import { Camera, Color, Layers, Material, Mesh, MeshRenderer, Node, Quat, Rect, Vec3, Vec4, utils } from 'cc';
import { Battle, Foe } from './Battle';
import { TataAssets } from './TataAssets';
import { SpiritPose } from './SpiritPose';

interface Apparition {
    root: Node;
    mesh: MeshRenderer;
    material: Material;
    pose: Vec4;
    form: Vec4;
    action: Vec4;
    movement: SpiritPose;
}

interface JadeGun {
    pivot: Node;
    halo: Node;
    symbols: Node;
    tassel: Node;
    motes: Node;
    tip: Node;
    material: Material;
    swing: number;
    velocity: number;
}

const degrees = 180 / Math.PI;
const pitch = -0.079;
const halfHeight = Math.tan(37 / degrees);
const nearFocal = 480 * 1.69246 / halfHeight;
const columns = [0, -1, 1, -2, 2];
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
    private readonly backdrop: MeshRenderer;
    private readonly originalSky: Material;
    private readonly skyState = new Vec4();
    private chapterSky: Material | null = null;
    private chapter = 0;
    private readonly foreground: Node;
    private readonly weapons: JadeGun[] = [];
    private readonly light = new Vec4();
    private readonly tipPosition = new Vec3();
    readonly muzzles = columns.map(column =>
        ({ x: 270 + column * 106, y: 680 })
    );
    private lookX = 0;
    private lookY = 0;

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
        this.originalSky = this.textured('pass', 0);
        this.backdrop = this.render(eye, 'Pass', quad, this.originalSky);
        const backdrop = this.backdrop.node;
        backdrop.setPosition(0, 0, -88);
        backdrop.setScale(88 * halfHeight * 9 / 16, 88 * halfHeight, 1);
        this.shadow = this.textured('shadow', 3);
        this.foreground = this.child(eye, 'FirstPerson');
        this.foreground.setScale(0.11, 0.11, 0.11);
    }

    /** 所有枪共用原模型，各自持有独立的后坐、挂穗、枪口和发光状态。 */
    private createGun(slot: number): JadeGun {
        const material = this.material('Jade');
        const pivot = this.child(this.foreground, 'JadeSeal' + slot);
        const body = this.child(pivot, 'Body');
        body.setPosition(0, 0, 2.16);
        const tip = this.child(body, 'SpiritCore');
        tip.setPosition(0, 0, -4.98);
        const face = this.child(body, 'Dial');
        face.setPosition(-0.264, 0.215, -1.725);
        face.setScale(0.665, 0.665, 0.665);
        rotate(face, -0.235, -0.293, -0.11);
        this.part(body, 'dragon', material);
        this.part(face, 'medallion', material);
        const symbols = this.part(face, 'symbols', material);
        const halo = this.part(body, 'halo', material);
        const tassel = this.part(body, 'tassel', material);
        tassel.setPosition(-0.54, 0.027, -2.7);
        const motes = this.part(body, 'motes', material);
        motes.active = slot === 0;
        return {
            pivot,
            halo,
            symbols,
            tassel,
            motes,
            tip,
            material,
            swing: 0,
            velocity: 0
        };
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

    private part(parent: Node, name: string, material: Material): Node {
        return this.render(parent, name, this.model(name, false), material).node;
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
        // 多枪视野会露出旧近景模型末端，以同心玉印封口。所有实例共享同一网格。
        if (name === 'dragon' && indices) {
            const rings = [
                [0.263, -1.06, 0xc87c29], [0.268, -1.015, 0xffdc81],
                [0.239, -0.986, 0xffdf84], [0.228, -0.983, 0x68391a],
                [0.212, -0.983, 0x136e62], [0.152, -0.965, 0x043d36],
                [0.135, -0.951, 0xffb44b], [0.119, -0.952, 0x772b14],
                [0.098, -0.93, 0x13a791], [0.046, -0.9, 0x96f9df],
                [0, -0.891, 0xeaffb9]
            ];
            for (let i = 0; i < rings.length; i++) {
                const [radius, z, color] = rings[i];
                for (let j = 0; j < 24; j++) {
                    const angle = j * Math.PI / 12;
                    const x = Math.cos(angle);
                    const y = Math.sin(angle);
                    const index = positions.length / 3;
                    positions.push(radius * x, radius * y, z);
                    normals.push(0.34 * x, 0.34 * y, 0.91);
                    colors.push((color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, i >= 8 ? 0.72 : 0);
                    uvs.push(0.44, 0.52);
                    if (i > 0) {
                        const next = j === 23 ? index - 23 : index + 1;
                        indices.push(index - 24, next - 24, index, index, next - 24, next);
                    }
                }
            }
        }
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
        return {
            root,
            mesh,
            material,
            pose: new Vec4(),
            form: new Vec4(),
            action: new Vec4(),
            movement: new SpiritPose()
        };
    }

    /** 共用各类妖怪的网格，按当前同屏数量复用渲染器和动画材质。 */
    private present(index: number, foe: Foe): void {
        let actor = this.actors[index];
        if (foe.rank === 'barrel') {
            if (actor) {
                actor.root.active = false;
            }
            return;
        }
        if (!actor) {
            actor = this.createActor(foe);
            this.actors[index] = actor;
        }
        const model = this.model(foe.type, true);
        if (actor.mesh.mesh !== model) {
            actor.mesh.mesh = model;
        }
        actor.root.active = true;
        actor.root.setPosition(foe.x, foe.y, foe.z);
        // 根节点保持直立，脚底与地面阴影不跟上半身摇摆。
        actor.root.setRotationFromEuler(0, Math.atan2(-foe.x, 12 - foe.z) * degrees, 0);
        const scale = foe.boss ? 1.47 : 1;
        actor.root.setScale(scale, scale, scale);
        const oni = foe.type === 'oni';
        const movement = actor.movement;
        movement.sample(foe, this.battle.clock);
        actor.pose.set(this.battle.clock + foe.phase, movement.stride, foe.hit, movement.strike);
        actor.action.set(movement.brace, movement.stagger, movement.casting, movement.recoil);
        actor.material.setProperty('action', actor.action);
        actor.form.set(oni ? 0.0165 : 0.01, foe.dead, foe.type === 'wisp' ? 1 : 0, oni ? 1 : 0);
        actor.material.setProperty('pose', actor.pose);
        actor.material.setProperty('form', actor.form);
    }

    /** 保证三维视口与触摸投影、界面中央的 9:16 区域重合。 */
    resize(w: number, h: number): void {
        this.camera.rect = new Rect((1 - w) / 2, (1 - h) / 2, w, h);
    }

    /** 离开关卡时关闭相机和全部绘制，避免机台的三维相机看到战场。 */
    setActive(active: boolean): void {
        this.root.active = active;
        this.camera.enabled = active;
    }

    /** 前两章保留原始材质。后续章共用同一张底图和一个材质，天气只跟随战斗时钟。 */
    private updateSky(): void {
        const stage = this.battle.stage?.id ?? 1;
        const chapter = Math.min(10, Math.max(1, Math.ceil(stage / 3)));
        if (chapter !== this.chapter) {
            this.chapter = chapter;
            if (chapter <= 2) {
                this.backdrop.setSharedMaterial(this.originalSky, 0);
                return;
            }
            if (!this.chapterSky) {
                this.chapterSky = this.material('PassSky');
                this.chapterSky.setProperty('mainTexture', this.assets.textures.get('pass')!);
            }
            this.backdrop.setSharedMaterial(this.chapterSky, 0);
        }
        if (chapter > 2 && this.chapterSky) {
            this.skyState.set(chapter, this.battle.clock, 0, 0);
            this.chapterSky.setProperty('skyState', this.skyState);
        }
    }

    /** 战斗时钟暂停时保留最后一帧，下一关以零步长重置瞄准偏移。 */
    update(dt: number): void {
        this.updateSky();
        const foes = this.battle.foes;
        for (let i = 0; i < foes.length; i++) {
            this.present(i, foes[i]);
        }
        for (let i = foes.length; i < this.actors.length; i++) {
            if (this.actors[i]) {
                this.actors[i].root.active = false;
            }
        }
        this.animateJade(dt);
    }

    /** 镜头站位始终不变。瞄准、反冲和换弹只驱动前景法器。 */
    private animateJade(dt: number): void {
        const p = this.battle.p;
        const follow = dt > 0 ? 1 - Math.exp(-dt * 18) : 1;
        this.lookX += ((p.crossX - 270) / 270 - this.lookX) * follow;
        this.lookY += ((480 - p.crossY) / 480 - this.lookY) * follow;
        const count = this.battle.guns.length;
        for (let slot = 0; slot < count; slot++) {
            if (!this.weapons[slot]) {
                this.weapons.push(this.createGun(slot));
            }
            const gun = this.weapons[slot];
            gun.pivot.active = true;
            if (dt === 0) {
                gun.swing = 0;
                gun.velocity = 0;
            }
            this.animateGun(gun, slot, count, dt);
        }
        for (let i = count; i < this.weapons.length; i++) {
            this.weapons[i].pivot.active = false;
        }
    }

    /** 多枪随数量收窄占屏宽度；所有枪朝同一准星收束，枪口取自实际模型挂点。 */
    private animateGun(gun: JadeGun, slot: number, count: number, dt: number): void {
        const state = this.battle.guns[slot];
        const t = this.battle.clock + slot * 0.39;
        const load = Math.sin(Math.PI * state.reload);
        const kick = state.fire * state.fire;
        let depth = 3.48;
        if (count >= 4) {
            depth = 9.55;
        } else if (count >= 2) {
            depth = 5.95;
        }
        const lateral = columns[slot] * (count >= 4 ? 105 : 161);
        const yaw = Math.atan((lateral - this.lookX * 270) / nearFocal);
        const x = lateral * depth / nearFocal + 0.15;
        const y = (count === 1 ? -0.311 : -0.328) * depth + Math.sin(t * 1.82) * 0.013;
        gun.pivot.setPosition(x - 0.05 * load, y - 0.18 * load + 0.028 * kick, -depth + 0.13 * kick - 0.08 * load);
        rotate(gun.pivot, 0.082 + 0.045 * kick + 0.055 * load + 0.17 * this.lookY, 0.05 + yaw * 0.83 + 0.012 * kick, -0.19 - 0.035 * kick + 0.46 * load - 0.032 * this.lookX);
        const wind = Math.sin(t * 2.21) * 0.066 - 0.57 * load - 0.21 * state.fire - 0.14 * this.lookX;
        gun.velocity = (gun.velocity + (wind - gun.swing) * dt * 82) * Math.exp(-dt * 7);
        gun.swing += gun.velocity * dt;
        rotate(gun.tassel, -0.03 + 0.21 * state.fire, Math.sin(t * 1.7) * 0.19, gun.swing);
        this.light.set(0.34 + Math.sin(t * 2.2) * 0.22 + state.fire * 1.23 + 0.39 * load, this.battle.weaponLevel / 6, 0, 0);
        gun.material.setProperty('lightState', this.light);
        gun.halo.setPosition(0, 0, -4.566 - 0.067 * Math.sin(t * 2.3) - 0.21 * state.fire - 0.13 * load);
        gun.halo.setRotationFromEuler(0, 0, 0.34 * t * degrees + state.reload * 360);
        gun.symbols.setRotationFromEuler(0, 0, state.reload * 360);
        gun.symbols.setPosition(0, 0, 0.058 * load);
        gun.motes.setPosition(0, 0, -4.124 - 0.42 * kick);
        gun.motes.setRotationFromEuler(0, 0, -t * 0.77 * degrees);
        const scale = 0.95 + 0.095 * Math.sin(t * 1.37) + 0.46 * kick;
        gun.motes.setScale(scale, scale, scale);
        gun.tip.getWorldPosition(this.tipPosition);
        const point = this.battle.project(this.tipPosition);
        this.muzzles[slot].x = 270 + (point.x - 270) * 1.69246;
        this.muzzles[slot].y = 480 + (point.y - 480) * 1.69246;
    }

    /** 只销毁实例和运行时网格，不释放资源管理器持有的原文件。 */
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
