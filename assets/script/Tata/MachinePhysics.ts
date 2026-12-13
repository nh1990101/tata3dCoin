import C from './MachineCannon.js';
import { prepareMachineShape } from './MachineContact';
import type { MachineHit, MachinePose, MachineSnapshot, MachineStep, MachineToken } from './MachineTypes';

export interface MachineBody {
    token: MachineToken;
    body: C.Body;
    diameter: number;
    flight: boolean;
    tower: number;
    protect: number;
}

const unit = 30;
const ledge = 380 / unit;
const plateLength = 220 / unit;
const floorHeight = 0;
const netHeight = -0.52;
const interval = 1 / 60;

interface LanePulse {
    id: string;
    x: number;
    time: number;
}

interface PulseSnapshot extends MachineSnapshot {
    pulses?: LanePulse[];
    forwardingUntil?: number;
}

/** Cannon 为每个摩擦方程提供 μ·m·g 的力上限，迭代求解器却直接用它裁剪冲量。
 * 乘以实际子步时长，避免增大重力后桌面像胶水一样锁死后排。 */
class MachineSolver extends C.GSSolver {
    solve(dt: number, world: C.World): number {
        for (const equation of world.frictionEquations) {
            equation.minForce *= dt;
            equation.maxForce *= dt;
        }
        return super.solve(dt, world);
    }
}

/** 机台独占的三维刚体世界。运动由业务层按固定物理步推进，与 Creator 场景物理隔离。 */
export class MachinePhysics {
    readonly bodies: MachineBody[] = [];
    readonly engine = new C.World();
    readonly plate: C.Body;
    readonly left: C.Body;
    readonly right: C.Body;
    motion: MachineStep = { front: 0, wall: 0, magnetWidth: 0, netX: null, lane: 0 };
    towerStanding = false;
    towerTime = 0;
    towerId = 0;
    time = 0;

    private readonly brass = new C.Material('brass');
    private readonly surface = new C.Material('surface');
    private readonly byId = new Map<string, MachineBody>();
    private readonly byBody = new Map<C.Body, MachineBody>();
    private readonly rising = new Map<MachineBody, number>();
    private readonly pulses: LanePulse[] = [];
    private forwardingUntil = 0;
    private readonly up = new C.Vec3(0, 1, 0);
    private readonly axis = new C.Vec3();

    constructor() {
        this.engine.gravity.set(0, -100, 0);
        this.engine.allowSleep = true;
        const sweep = new C.SAPBroadphase(this.engine);
        sweep.useBoundingBoxes = true;
        sweep.axisIndex = 2;
        this.engine.broadphase = sweep;
        this.engine.solver = new MachineSolver();
        Object.assign(this.engine.narrowphase, { enableFrictionReduction: true });
        this.engine.solver.iterations = 7;
        this.engine.solver.tolerance = 0.002;
        this.surface.friction = 0.18;
        this.surface.restitution = 0.045;
        this.brass.friction = 0.32;
        this.brass.restitution = 0.12;
        this.box(0, -0.5, ledge / 2, 10, 1, ledge);
        this.box(0, 2.4, -0.5, 11, 6, 1);
        for (const side of [-1, 1]) {
            this.box(side * 5.25, 1.35, ledge / 2, 0.5, 2.7, ledge);
        }
        this.plate = this.box(0, 0.5, -plateLength * 0.5, 10, 1, plateLength, true);
        this.left = this.box(-5.25, 1, 8.55, 0.5, 2, 8.15, true);
        this.right = this.box(5.25, 1, 8.55, 0.5, 2, 8.15, true);
    }

    /** 已入库的物体从此计数移除。 */
    get count(): number {
        return this.bodies.length;
    }

    /** 飞行中的币落在已有币堆上也算着陆，静止在边缘的物体保留至下次。 */
    get inFlight(): boolean {
        if (this.pulses.length || this.time < this.forwardingUntil) {
            return true;
        }
        return this.bodies.some(piece =>
            piece.flight || (piece.body.position.z >= ledge && piece.body.velocity.y < -0.2)
        );
    }

    private box(x: number, y: number, z: number, width: number, height: number, depth: number, moving = false): C.Body {
        const shape = new C.Box(new C.Vec3(width / 2, height / 2, depth / 2));
        const type = moving ? C.Body.KINEMATIC : C.Body.STATIC;
        const body = new C.Body({ type, mass: 0, material: this.surface, collisionFilterGroup: 2, collisionFilterMask: 1 });
        prepareMachineShape(shape);
        body.addShape(shape);
        body.position.set(x, y, z);
        body.previousPosition.copy(body.position);
        body.computeAABB();
        this.engine.addBody(body);
        return body;
    }

    /** 八段直壁刚体与外观倒角分离。装备箱、晶体各自采用独立接触形状。 */
    private add(token: MachineToken, x: number, y: number, z: number, diameter = 1.5): MachineBody {
        let shape: C.Shape;
        if (this.isDisc(token.kind)) {
            shape = new C.Cylinder(diameter / 2, diameter / 2, 0.24, 8, true);
        } else if (token.kind === 'diamond') {
            shape = new C.Cylinder(0.48, 0.28, 0.58, 6, true);
        } else {
            shape = new C.Box(new C.Vec3(0.62, 0.43, 0.57));
        }
        const body = new C.Body({
            mass: 1,
            material: this.brass,
            collisionFilterGroup: 1,
            collisionFilterMask: 3,
            sleepSpeedLimit: 0.16,
            sleepTimeLimit: 0.46,
            linearDamping: 0.24,
            angularDamping: 0.81
        });
        prepareMachineShape(shape);
        body.addShape(shape);
        body.position.set(x, y, z);
        body.quaternion.setFromAxisAngle(this.up, Math.PI / 8);
        body.previousPosition.copy(body.position);
        body.previousQuaternion.copy(body.quaternion);
        body.computeAABB();
        this.engine.addBody(body);
        const piece = { token, body, diameter, flight: false, tower: 0, protect: 0 };
        this.bodies.push(piece);
        this.byId.set(token.id, piece);
        this.byBody.set(body, piece);
        return piece;
    }

    /** 原厂分支把形体登记在全局字典中，卸载所属刚体时同步释放这一项。 */
    private releaseBody(body: C.Body): void {
        this.engine.remove(body);
        for (const shape of body.shapes) {
            delete C.World.idToShapeMap[shape.id];
        }
    }

    private isDisc(kind: string): boolean {
        return kind === 'coin' || kind === 'sword' || kind === 'elixir' || kind === 'gourd' || kind === 'scroll';
    }

    /** 原版保留 6 × 5，带开场法宝的新台在前排交错摆放六枚法宝。 */
    seed(tokens: MachineToken[]): void {
        this.clear();
        const order = tokens.slice();
        const filled = tokens.length === 36;
        if (filled) {
            const cells = [30, 19, 32, 21, 28, 35];
            for (let i = 0; i < cells.length; i++) {
                const other = order[cells[i]];
                order[cells[i]] = order[i + 30];
                order[i + 30] = other;
            }
        }
        for (let i = 0; i < tokens.length; i++) {
            const x = (i % 6 - 2.5) * 1.5;
            const row = Math.floor(i / 6);
            const z = filled ? 12.48 - (5 - row) * 1.405 : 8.5 + (row - 2) * 41.67 / unit;
            const piece = this.add(order[i], x, 0.12, z);
            piece.body.sleep();
        }
    }

    /** 库存币从喷口竖直下落，保留 6° 初始倾角。 */
    shoot(token: MachineToken, lane: number): void {
        if (this.byId.has(token.id)) {
            return;
        }
        const piece = this.add(token, (lane * 24 - 108) / unit, 6.22, 0.6);
        piece.body.quaternion.setFromEuler(84 * Math.PI / 180, 0, Math.PI / 8);
        piece.body.velocity.set(0, -2, 0);
        piece.body.angularVelocity.set(-1.35, 0.31, 0.14);
        piece.body.aabbNeedsUpdate = true;
        piece.flight = true;
        this.pulses.push({ id: token.id, x: piece.body.position.x, time: -1 });
    }

    /** 库存币真正触台后，沿所选槽口将冲量传到后排。前沿物体只能由碰撞带动。 */
    private transmit(): void {
        for (let index = this.pulses.length - 1; index >= 0; index--) {
            const pulse = this.pulses[index];
            if (pulse.time < 0) {
                if (this.byId.get(pulse.id)?.flight) {
                    continue;
                }
                // 碰撞后的第四个固定步开始传力，避免硬币已经停下而前排才突然跳动。
                pulse.time = this.time + 0.065;
            }
            if (this.time < pulse.time) {
                continue;
            }
            this.pulses.splice(index, 1);
            this.forwardingUntil = this.time + 0.42;
            for (const piece of this.bodies) {
                if (piece.flight || piece.protect > 0 || this.rising.has(piece)) {
                    continue;
                }
                const body = piece.body;
                const p = body.position;
                const offset = Math.abs(p.x - pulse.x);
                if (offset > 1.15 || p.z > ledge || p.y > 1.65) {
                    continue;
                }
                body.wakeUp();
                if (p.z >= 4.5 && p.z < 8.7) {
                    const impulse = 7.75 * (1 - offset * 0.5);
                    body.velocity.z = Math.min(8, body.velocity.z + impulse);
                }
            }
        }
    }

    /** 非库存物体直接落入台面，不参与出膛事件。 */
    drop(token: MachineToken, x: number, z: number, height = 4.25): void {
        if (this.byId.has(token.id)) {
            return;
        }
        const piece = this.add(token, x / unit, height, z / unit);
        piece.body.quaternion.setFromEuler(0.21, x * 0.03, 0.18);
        piece.body.angularVelocity.set(0.34, 0.9, -0.4);
        piece.body.aabbNeedsUpdate = true;
        piece.flight = true;
    }

    /** 币塔三枚一层。升降时仅与动态实物接触，四秒后逐币交还动力学求解器。 */
    tower(tokens: MachineToken[]): void {
        if (this.towerStanding || !tokens.length) {
            return;
        }
        this.towerId++;
        this.towerTime = 0;
        this.towerStanding = true;
        const height = Math.ceil(tokens.length / 3) * 0.246;
        for (let i = 0; i < tokens.length; i++) {
            const angle = i % 3 * 2 * Math.PI / 3;
            const y = 0.123 + Math.floor(i / 3) * 0.246;
            const piece = this.add(tokens[i], 0.91 * Math.sin(angle), y - height, 8.8 + 0.91 * Math.cos(angle));
            piece.tower = this.towerId;
            this.lift(piece, y);
        }
    }

    private lift(piece: MachineBody, y: number): void {
        const body = piece.body;
        body.type = C.Body.KINEMATIC;
        body.collisionFilterGroup = 2;
        body.collisionFilterMask = 1;
        body.mass = 0;
        body.updateMassProperties();
        this.rising.set(piece, y);
    }

    private advanceTower(): void {
        if (!this.towerStanding) {
            return;
        }
        this.towerTime += interval;
        if (this.rising.size > 0) {
            const height = Math.ceil(this.rising.size / 3) * 0.246;
            const remaining = Math.max(0, 1 - this.towerTime / 4);
            for (const [piece, y] of this.rising) {
                const body = piece.body;
                body.position.y = y - height * remaining;
                body.aabbNeedsUpdate = true;
                if (!remaining) {
                    body.type = C.Body.DYNAMIC;
                    body.collisionFilterGroup = 1;
                    body.collisionFilterMask = 3;
                    body.mass = 1;
                    body.updateMassProperties();
                    body.velocity.set(0, 0, 0);
                    body.wakeUp();
                }
            }
            if (!remaining) {
                this.rising.clear();
            }
            return;
        }
        let upper = 0;
        for (const piece of this.bodies) {
            if (piece.tower === this.towerId && piece.body.position.y > 0.85) {
                piece.body.quaternion.vmult(this.up, this.axis);
                if (Math.abs(this.axis.y) > 0.9) {
                    upper++;
                }
            }
        }
        if (upper < 3) {
            this.towerStanding = false;
        }
    }

    /** 保护只绑定本次空投；冲击沿台面向前，靠近前沿时降低抬升。 */
    shock(x: number, z: number, tokenId: string, first: boolean): void {
        const cargo = this.byId.get(tokenId);
        if (first && cargo) {
            cargo.protect = 0.95;
            cargo.body.velocity.x = 0;
            cargo.body.velocity.z = 0;
            cargo.body.angularVelocity.set(0, 0, 0);
            cargo.body.linearFactor.set(0, 1, 0);
            cargo.body.angularFactor.set(0, 0, 0);
        }
        for (const piece of this.bodies) {
            if (piece.token.kind !== 'coin' || this.rising.has(piece)) {
                continue;
            }
            const body = piece.body;
            const dx = body.position.x - x / unit;
            const dz = body.position.z - z / unit;
            const power = Math.max(0, 1 - Math.hypot(dx, dz) / 5.4) * 0.6;
            if (power <= 0) {
                continue;
            }
            const edge = Math.max(0, Math.min(1, (ledge - body.position.z) / 2));
            body.wakeUp();
            body.velocity.x += (Math.sin(body.id * 2.14) + dx) * power * 0.24;
            body.velocity.z = Math.min(2.7 + 4.1 * edge, body.velocity.z + power);
            body.velocity.y = Math.min(2.8, body.velocity.y + power * edge * 0.74);
        }
    }

    /** 高度投影包含倾斜后的半径，避免直接把立币压进推板。 */
    private halfHeight(piece: MachineBody): number {
        const body = piece.body;
        body.quaternion.vmult(this.up, this.axis);
        if (this.isDisc(piece.token.kind)) {
            const flat = Math.abs(this.axis.y);
            return 0.12 * flat + piece.diameter * 0.5 * Math.sqrt(Math.max(0, 1 - flat * flat));
        }
        return piece.token.kind === 'diamond' ? 0.29 : 0.43;
    }

    private moveCabinet(state: MachineStep): void {
        this.plate.position.z = state.front / unit - plateLength * 0.5;
        this.left.position.x = -5.25 + state.wall / unit;
        this.right.position.x = 5.25 - state.wall / unit;
        this.plate.aabbNeedsUpdate = true;
        this.left.aabbNeedsUpdate = true;
        this.right.aabbNeedsUpdate = true;
        this.motion = { ...state };
    }

    private applyField(piece: MachineBody): void {
        const body = piece.body;
        const p = body.position;
        if (piece.protect > 0) {
            piece.protect = Math.max(0, piece.protect - interval);
            if (piece.protect === 0) {
                body.linearFactor.set(1, 1, 1);
                body.angularFactor.set(1, 1, 1);
            }
            return;
        }
        if (this.motion.magnetWidth > 0 && p.z >= ledge - 2 && Math.abs(p.x) <= this.motion.magnetWidth / 60) {
            body.wakeUp();
            body.velocity.z = Math.max(body.velocity.z, 1.25);
        }
        if (body.type === C.Body.KINEMATIC || !this.isDisc(piece.token.kind)) {
            return;
        }
        const height = this.halfHeight(piece);
        const support = p.z < this.motion.front / unit ? 1 : 0;
        if (Math.abs(this.axis.y) < 0.23 && p.y < support + height + 0.09 && body.velocity.norm2() < 0.05 && body.angularVelocity.norm2() < 0.18) {
            body.wakeUp();
            body.angularVelocity.set(-1.5 * this.axis.z, 0, 1.5 * this.axis.x);
        }
    }

    private correct(piece: MachineBody): void {
        const body = piece.body;
        const p = body.position;
        if (body.type !== C.Body.DYNAMIC || body.sleepState === C.Body.SLEEPING) {
            return;
        }
        const height = this.halfHeight(piece);
        const abovePlate = p.z < this.motion.front / unit;
        const surface = abovePlate ? 1 : floorHeight;
        if (piece.flight && (p.y <= surface + height + 0.06 || body.velocity.y > -0.08 && p.y < 2.2)) {
            piece.flight = false;
        }
        if (abovePlate && p.y < 1) {
            p.z = this.motion.front / unit + 0.12;
            body.velocity.z = Math.max(body.velocity.z, this.plate.velocity.z);
        }
        if (p.z < ledge - 0.1 && p.y < 0) {
            p.y = 0.08;
            body.velocity.y = 0;
        }
        if (p.z <= ledge && piece.protect === 0) {
            // 以八边柱内切圆和倾角算出最低限度的边界保护，避免多层堆叠将薄币挤入墙中。
            const edgeX = Math.max(0.16, 0.706 * Math.sqrt(Math.max(0, 1 - this.axis.x * this.axis.x)) + 0.12 * Math.abs(this.axis.x));
            const edgeZ = Math.max(0.16, 0.706 * Math.sqrt(Math.max(0, 1 - this.axis.z * this.axis.z)) + 0.12 * Math.abs(this.axis.z));
            p.x = Math.max(-5 + edgeX, Math.min(5 - edgeX, p.x));
            p.z = Math.max(edgeZ, p.z);
        }
    }

    /** 币心首次下穿网平面时按同一物理步插值，压线算中。随后立即移出世界。 */
    step(state: MachineStep): MachineHit[] {
        const hits: MachineHit[] = [];
        const before = this.motion.netX;
        this.time += interval;
        const previous = this.motion;
        this.transmit();
        this.advanceTower();
        for (const piece of this.bodies) {
            this.applyField(piece);
        }
        const substeps = this.bodies.some(piece =>
            piece.flight
        ) ? 3 : 2;
        const stepNet = (before !== null && state.netX !== null) ? (state.netX - before) / substeps : 0;
        for (let i = 1; i <= substeps; i++) {
            const t = i / substeps;
            const front = previous.front + (state.front - previous.front) * t;
            const wall = previous.wall + (state.wall - previous.wall) * t;
            this.moveCabinet({ ...state, front, wall });
            this.engine.step(interval / substeps);
            for (const contact of this.engine.contacts) {
                if (Math.abs(contact.ni.y) > 0.24) {
                    const supported = contact.ni.y > 0 ? contact.bj : contact.bi;
                    const landed = this.byBody.get(supported);
                    if (landed) {
                        landed.flight = false;
                    }
                }
            }
            // 在跨越网面的那个子步立即入账，而非用末子步的位置倒推整个逻辑帧。
            const startX = (before ?? state.netX ?? 0) + stepNet * (i - 1);
            this.collect(hits, state.netX === null ? null : startX, stepNet);
        }
        for (const piece of this.bodies) {
            if (!this.rising.has(piece)) {
                this.correct(piece);
            }
        }
        return hits;
    }

    private collect(hits: MachineHit[], netStart: number | null, stepNet: number): void {
        for (let i = this.bodies.length - 1; i >= 0; i--) {
            const piece = this.bodies[i];
            if (this.rising.has(piece)) {
                continue;
            }
            const body = piece.body;
            const p = body.position;
            if (p.y > netHeight || p.z < ledge - 0.1) {
                continue;
            }
            const old = body.previousPosition;
            const ratio = Math.max(0, Math.min(1, (old.y - netHeight) / Math.max(0.00001, old.y - p.y)));
            const x = (old.x + (p.x - old.x) * ratio) * unit;
            let net = false;
            if (netStart !== null && piece.token.kind === 'coin') {
                const center = netStart + stepNet * ratio;
                net = Math.abs(x - center) <= 45;
            }
            hits.push({ id: piece.token.id, net, x });
            this.releaseBody(body);
            this.bodies.splice(i, 1);
            this.byId.delete(piece.token.id);
            this.byBody.delete(body);
        }
    }

    /** 完整保存物体姿态与剩余效果时长，无需重播投放动作。 */
    snapshot(): PulseSnapshot {
        const bodies: MachinePose[] = [];
        for (const piece of this.bodies) {
            const b = piece.body;
            bodies.push({
                token: { ...piece.token },
                position: b.position.toArray(),
                orientation: b.quaternion.toArray(),
                velocity: b.velocity.toArray(),
                angular: b.angularVelocity.toArray(),
                diameter: piece.diameter,
                sleeping: b.sleepState === C.Body.SLEEPING,
                flight: piece.flight,
                tower: piece.tower,
                protect: piece.protect
            });
        }
        return {
            bodies,
            motion: { ...this.motion },
            towerId: this.towerId,
            towerTime: this.towerTime,
            standing: this.towerStanding,
            time: this.time,
            forwardingUntil: this.forwardingUntil,
            pulses: this.pulses.map(pulse =>
                ({ ...pulse })
            )
        };
    }

    /** 恢复时定位运动刚体并同步上一步位置，防止把读档位移错误转换为速度。 */
    restore(data: PulseSnapshot): void {
        this.clear();
        this.time = data.time;
        this.towerId = data.towerId;
        this.towerTime = data.towerTime;
        this.towerStanding = data.standing;
        this.forwardingUntil = data.forwardingUntil ?? 0;
        const pulses = data.pulses ?? [];
        for (const pulse of pulses) {
            this.pulses.push({ ...pulse });
        }
        this.moveCabinet(data.motion);
        for (const part of [this.plate, this.left, this.right]) {
            part.previousPosition.copy(part.position);
            part.aabbNeedsUpdate = true;
        }
        let count = 0;
        for (const pose of data.bodies) {
            const p = pose.position;
            const piece = this.add(pose.token, p[0], p[1], p[2], pose.diameter);
            const body = piece.body;
            const rot = pose.orientation;
            body.quaternion.set(rot[0], rot[1], rot[2], rot[3]);
            body.previousQuaternion.copy(body.quaternion);
            body.computeAABB();
            body.velocity.set(pose.velocity[0], pose.velocity[1], pose.velocity[2]);
            body.angularVelocity.set(pose.angular[0], pose.angular[1], pose.angular[2]);
            piece.tower = pose.tower;
            piece.protect = pose.protect;
            piece.flight = pose.flight;
            if (piece.protect > 0) {
                body.linearFactor.set(0, 1, 0);
                body.angularFactor.set(0, 0, 0);
            }
            if (this.towerStanding && this.towerTime < 4 && piece.tower === this.towerId) {
                this.lift(piece, 0.123 + Math.floor(count / 3) * 0.246);
                count++;
            }
            if (pose.sleeping) {
                body.sleep();
            }
        }
    }

    /** 清空动态物体，保留固定机台以便再次建台。 */
    clear(): void {
        for (const piece of this.bodies) {
            this.releaseBody(piece.body);
        }
        this.bodies.length = 0;
        this.byId.clear();
        this.byBody.clear();
        this.rising.clear();
        this.pulses.length = 0;
        this.forwardingUntil = 0;
        this.towerId = 0;
        this.towerTime = 0;
        this.time = 0;
        this.towerStanding = false;
        this.moveCabinet({ front: 0, wall: 0, magnetWidth: 0, netX: null, lane: 0 });
    }

    /** 场景卸载时一并释放固定台体。 */
    dispose(): void {
        this.clear();
        for (const body of this.engine.bodies.slice()) {
            this.releaseBody(body);
        }
    }
}
