import { Mesh, utils, Vec3 } from 'cc';

const gold = 0xf4b643;
const lightGold = 0xffe89f;
const bronze = 0x874712;
const jade = 0x168879;
const lacquer = 0xa12816;
const shadow = 0x10232c;
const peach = 0xff7044;
const mint = 0x73ffe1;
const coinColors = [0xffc65a, 0xc6e1ef, 0xffdd62, 0xbd72fc, 0xfc4643];
const coinWells = [0xab4910, 0x557e97, 0xce7413, 0x7338af, 0xb21a23];
const full = Math.PI * 2;

/** 顶点携带金属度与饰面类型。一个模型合并为单个子网格，避免为每道花纹单独提交绘制。 */
class Enamel {
    private readonly positions: number[] = [];
    private readonly normals: number[] = [];
    private readonly colors: number[] = [];
    private readonly uvs: number[] = [];
    private readonly indices: number[] = [];

    /** 以平面法线分开倒角、直壁和币面，保留八棱反光。 */
    quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, tint: number, metal = 0.5, finish = 0): void {
        const index = this.positions.length / 3;
        const first = Vec3.subtract(new Vec3(), b, a);
        const second = Vec3.subtract(new Vec3(), d, a);
        const normal = Vec3.cross(new Vec3(), first, second);
        normal.normalize();
        for (const point of [a, b, c, d]) {
            this.positions.push(point.x, point.y, point.z);
            this.normals.push(normal.x, normal.y, normal.z);
            this.colors.push((tint >> 16) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255, 1);
            this.uvs.push(metal, finish);
        }
        this.indices.push(index, index + 1, index + 2, index, index + 2, index + 3);
    }

    /** 方材按竖轴旋转，斜纹和网线复用这一路径。 */
    box(x: number, y: number, z: number, width: number, height: number, depth: number, tint: number, metal = 0.35, finish = 0, rotation = 0): void {
        const corners: Vec3[] = [];
        const cosine = Math.cos(rotation);
        const sine = Math.sin(rotation);
        for (let index = 0; index < 8; index++) {
            const dx = (index & 1 ? 1 : -1) * width * 0.5;
            const dz = (index & 2 ? 1 : -1) * depth * 0.5;
            const dy = (index & 4 ? 1 : -1) * height * 0.5;
            corners.push(new Vec3(x + dx * cosine - dz * sine, y + dy, z + dz * cosine + dx * sine));
        }
        const sides = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
        for (const side of sides) {
            this.quad(corners[side[0]], corners[side[1]], corners[side[2]], corners[side[3]], tint, metal, finish);
        }
    }

    private polar(x: number, z: number, radius: number, y: number, angle: number): Vec3 {
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        const length = radius < 0 ? -radius / Math.max(Math.abs(cosine), Math.abs(sine)) : radius;
        return new Vec3(x + cosine * length, y, z + sine * length);
    }

    /** 连接上下两道轮廓，负半径表示方孔的半宽。 */
    ring(x: number, z: number, r1: number, y1: number, r2: number, y2: number, tint: number, segments = 8, metal = 0.8, finish = 0): void {
        for (let index = 0; index < segments; index++) {
            const start = full * index / segments;
            const end = full * (index + 1) / segments;
            const a = this.polar(x, z, r1, y1, start);
            const b = this.polar(x, z, r1, y1, end);
            const c = this.polar(x, z, r2, y2, end);
            const d = this.polar(x, z, r2, y2, start);
            this.quad(a, b, c, d, tint, metal, finish);
        }
    }

    /** 着色器将阴影投影到台面或运动推板。 */
    shade(radius: number): void {
        this.ring(0.06, 0.07, radius * 0.94, 0, 0, 0, shadow, 8, 0, 4);
        this.ring(0.06, 0.07, radius * 1.04, 0, radius * 0.94, 0, shadow, 8, 0, 5);
    }

    build(): Mesh {
        const geometry = { positions: this.positions, normals: this.normals, colors: this.colors, uvs: this.uvs, indices: this.indices };
        return utils.createMesh(geometry, undefined, { calculateBounds: true });
    }
}

/** 机台与物件使用真实世界尺寸，重复物件按外观共享网格。 */
export class MachineModels {
    /** 金边珐琅实物。两面共用原版图案，图案随刚体滚动倾斜。 */
    static treasure(index: number): Mesh {
        const mesh = new Enamel();
        const enamel = [0x18d8d2, 0xf75022, 0x6cda36, 0xa053ed];
        mesh.ring(0, 0, 0.75, -0.08, 0.75, 0.08, enamel[index], 8, 0.12, 1);
        for (const sign of [1, -1]) {
            mesh.ring(0, 0, 0.75, 0.08 * sign, 0.701, 0.12 * sign, lightGold, 8, 0.72);
            mesh.ring(0, 0, 0.701, 0.12 * sign, 0, 0.12 * sign, enamel[index], 8, 0, -1);
        }
        mesh.shade(0.755);
        return mesh.build();
    }

    /** 精简币保留八棱外轮廓、双面金边与方孔。省去立体印花和外圈阴影。 */
    static simpleCoin(quality: number): Mesh {
        const mesh = new Enamel();
        const index = Math.max(0, Math.min(coinColors.length - 1, quality - 1));
        const face = coinColors[index];
        const inner = coinWells[index];
        mesh.ring(0, 0, 0.75, -0.08, 0.75, 0.08, face);
        mesh.ring(0, 0, -0.14, -0.12, -0.14, 0.12, inner);
        for (const sign of [-1, 1]) {
            const y = sign * 0.12;
            mesh.ring(0, 0, 0.75, sign * 0.08, 0.67, y, lightGold);
            mesh.ring(0, 0, 0.67, y, 0.56, y, face);
            mesh.ring(0, 0, 0.56, y, -0.21, y, inner);
            mesh.ring(0, 0, -0.21, y, -0.14, y, lightGold);
        }
        mesh.ring(0.06, 0.07, 0.72, 0, 0, 0, shadow, 8, 0, 4);
        return mesh.build();
    }

    /** 八面直边、上下斜肩、方孔与印纹，两面都可朝向镜头。 */
    static coin(quality: number): Mesh {
        const mesh = new Enamel();
        const index = Math.max(0, Math.min(coinColors.length - 1, quality - 1));
        const face = coinColors[index];
        const inner = coinWells[index];
        mesh.ring(0, 0, 0.75, -0.079, 0.75, 0.079, face);
        mesh.ring(0, 0, -0.135, -0.11, -0.135, 0.11, inner, 8, 0.32);
        for (const side of [-1, 1]) {
            mesh.ring(0, 0, 0.75, 0.079 * side, 0.705, 0.12 * side, lightGold);
            mesh.ring(0, 0, 0.705, 0.12 * side, 0.619, 0.12 * side, face);
            mesh.ring(0, 0, 0.619, 0.12 * side, 0.586, 0.096 * side, inner);
            mesh.ring(0, 0, 0.586, 0.096 * side, -0.198, 0.096 * side, inner, 16, 0.6);
            mesh.ring(0, 0, -0.198, 0.096 * side, -0.18, 0.12 * side, lightGold);
            mesh.ring(0, 0, -0.18, 0.12 * side, -0.135, 0.11 * side, face);
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 2;
                const x = Math.cos(a);
                const z = Math.sin(a);
                const y = side * 0.112;
                mesh.box(x * 0.457, y, z * 0.457, 0.105, 0.018, 0.27, face, 0.76, 0, a);
                mesh.box(x * 0.361, y, z * 0.361, 0.118, 0.018, 0.112, lightGold, 0.58, 0, a + 0.785);
                mesh.box((x - z) * 0.32, y, (z + x) * 0.32, 0.081, 0.018, 0.081, face, 0.69, 0, a);
            }
        }
        mesh.shade(0.755);
        return mesh.build();
    }

    /** 钻石以切面折光，宝箱用外壳与封印颜色区分物资。 */
    static cargo(kind: string): Mesh {
        const mesh = new Enamel();
        if (kind === 'diamond') {
            mesh.ring(0, 0, 0.51, -0.06, 0.26, 0.29, 0x7ff8ff, 6);
            mesh.ring(0, 0, 0.26, 0.29, 0, 0.29, 0xc2fffc, 6);
            mesh.ring(0, 0, 0.51, -0.06, 0, -0.36, 0x129ad4, 6);
            mesh.shade(0.53);
            return mesh.build();
        }
        let color = 0x167f66;
        let gem = mint;
        if (kind === 'weapon') {
            color = lacquer;
            gem = 0xff7460;
        } else if (kind === 'equipment') {
            color = 0x713389;
            gem = 0xf099ff;
        }
        mesh.box(0, 0, 0, 1.2, 0.8, 1.12, color);
        for (const sign of [-1, 1]) {
            mesh.box(sign * 0.48, 0, 0, 0.099, 0.86, 1.16, gold);
            mesh.box(0, sign * 0.37, 0, 1.24, 0.08, 1.15, gold);
            mesh.box(0, sign * 0.43, 0, 0.38, 0.065, 0.38, lightGold, 0.8, 0, Math.PI * 0.25);
            mesh.box(0, sign * 0.456, 0, 0.235, 0.057, 0.235, gem, 0, 1, Math.PI * 0.25);
            mesh.box(0, 0, sign * 0.58, 0.23, 0.29, 0.06, gold);
        }
        mesh.shade(0.83);
        return mesh.build();
    }

    /** 漆木机身留出真实开口和入库通道，后墙十个金色槽位对应喷口行程。 */
    static frame(): Mesh {
        const mesh = new Enamel();
        mesh.box(0, -3.1, 6.4, 64, 0.21, 70, 0x0d222b, 0, 3);
        mesh.box(0, -0.5, 6.333, 10, 1, 12.666, 0x164e53, 0, 2);
        mesh.box(0, -1.52, 13.64, 10.2, 0.17, 2.03, 0x071420, 0.08);
        mesh.box(0, -0.96, 14.57, 13.33, 0.58, 0.25, lacquer);
        mesh.box(0, -0.65, 14.61, 13.33, 0.09, 0.27, gold);
        mesh.box(0, -0.94, 14.72, 11.7, 0.12, 0.05, bronze);
        mesh.box(0, -0.04, 12.57, 10, 0.085, 0.18, gold);
        for (let i = -10; i <= 10; i++) {
            mesh.box(i * 0.46, -0.94, 14.77, 0.14, 0.14, 0.03, gold);
        }
        for (let z = 1; z <= 12; z++) {
            mesh.box(0, 0.002, z, 9.92, 0.004, 0.015, 0x287471, 0);
        }
        mesh.ring(0, 8.5, 3.32, 0.003, 3.29, 0.003, 0x638263, 48, 0);
        mesh.ring(0, 8.5, 3.13, 0.003, 3.04, 0.003, 0x5c8368, 48, 0);
        mesh.ring(0, 8.5, 1.13, 0.003, 1.07, 0.003, 0x5c8368, 8, 0);
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI * 0.25;
            mesh.box(2.1 * Math.cos(a), 0.004, 8.5 + 2.1 * Math.sin(a), 0.94, 0.005, 0.94, 0x226868, 0, 0, a + 0.785);
        }
        mesh.box(0, 2.6, -0.83, 11.67, 5.8, 1.66, 0x153539, 0.18);
        for (const y of [1.41, 4.62, 5.3]) {
            mesh.box(0, y, 0.02, 11.8, 0.095, 0.11, gold);
        }
        mesh.box(0, 5.78, -0.6, 11.75, 0.43, 0.92, lacquer);
        mesh.box(0, 5.94, 0.03, 11.84, 0.081, 0.36, gold);
        for (let i = 0; i < 10; i++) {
            const x = -3.6 + 0.8 * i;
            mesh.box(x, 3.01, 0.035, 0.65, 2.81, 0.06, 0x0b212e);
            mesh.box(x, 3.01, 0.07, 0.47, 2.54, 0.05, jade);
            mesh.box(x, 3.01, 0.106, 0.27, 2.39, 0.052, 0x122b35);
            mesh.box(x, 5.04, 0.124, 0.11, 0.21, 0.08, lightGold, 0.12, 1);
        }
        for (const side of [-1, 1]) {
            const x = 5.78 * side;
            mesh.box(x, 0.07, 6.51, 1.54, 2.8, 16.23, 0x671f1a);
            mesh.box(x, 1.49, 6.51, 1.6, 0.11, 16.3, gold);
            mesh.box(x, 1.59, 6.52, 1.36, 0.18, 16.02, lacquer);
            mesh.box(x, 1.71, 6.56, 0.82, 0.1, 15.7, 0x611916);
            mesh.box(5.19 * side, 1.79, 6.8, 0.11, 0.14, 15.54, lightGold);
            mesh.box(6.32 * side, 1.79, 6.8, 0.11, 0.14, 15.54, gold);
            for (let j = 0; j < 14; j++) {
                const z = 0.6 + j;
                mesh.ring(x, z, 0.305, 1.76, 0.25, 1.86, gold);
                mesh.ring(x, z, 0.25, 1.86, 0.165, 1.96, 0xff922d, 8, 0.2, 1);
                mesh.ring(x, z, 0.165, 1.96, 0, 1.98, lightGold, 8, 0.3, 1);
            }
            mesh.box(5.25 * side, 3.72, -0.46, 1.1, 4.91, 1.31, lacquer);
            for (let j = 0; j < 3; j++) {
                mesh.box(5.25 * side, 2.07 + j * 1.93, -0.46, 1.19, 0.17, 1.41, gold);
            }
            mesh.box(4.51 * side, 3.6, 0.08, 0.32, 4.42, 0.28, bronze);
            mesh.box(4.51 * side, 3.6, 0.23, 0.082, 3.84, 0.12, peach, 0, 1);
        }
        return mesh.build();
    }

    static plate(): Mesh {
        const mesh = new Enamel();
        mesh.box(0, -0.5, -3.666, 10, 1, 7.33, 0x237670, 0.3);
        mesh.box(0, -0.32, 0, 10, 0.6, 0.017, lacquer);
        for (const y of [-0.075, -0.58, -0.92]) {
            mesh.box(0, y, 0.017, 10, 0.104, 0.032, gold);
        }
        for (let i = -5; i <= 5; i++) {
            mesh.box(i * 0.84, -0.32, 0.046, 0.21, 0.21, 0.04, lightGold);
            for (const side of [-1, 1]) {
                mesh.box(i * 0.84 + side * 0.14, 0.002, -0.47, 0.39, 0.005, 0.08, mint, 0.1, 1, -side * 0.56);
            }
        }
        mesh.box(0, 0.004, -0.977, 9.97, 0.005, 0.065, gold);
        return mesh.build();
    }

    static gate(): Mesh {
        const mesh = new Enamel();
        mesh.box(0, 1, 8.55, 0.5, 2, 8.15, jade);
        mesh.box(0, 2, 8.55, 0.54, 0.09, 8.15, gold);
        mesh.box(0, 2.06, 8.55, 0.36, 0.05, 8.15, lacquer);
        for (let i = 0; i < 8; i++) {
            mesh.box(0, 2.11, 5.05 + i, 0.22, 0.075, 0.53, peach, 0.14, 1);
        }
        return mesh.build();
    }

    static nozzle(): Mesh {
        const mesh = new Enamel();
        mesh.box(0, 6.51, 0.6, 1.54, 0.74, 1.27, shadow);
        mesh.box(0, 6.96, 0.6, 1.65, 0.16, 1.49, gold);
        mesh.box(0, 7.05, 0.6, 1.37, 0.042, 1.23, jade);
        mesh.box(0, 6.45, 1.267, 1.28, 0.51, 0.17, bronze);
        mesh.box(0, 6.44, 1.363, 1.1, 0.33, 0.05, 0x120c19);
        for (const side of [-1, 1]) {
            mesh.box(0.22 * side, 7.086, 0.65, 0.66, 0.05, 0.17, mint, 0.2, 1, -0.72 * side);
            mesh.box(0.712 * side, 6.45, 0.63, 0.16, 0.77, 1.31, lightGold);
        }
        return mesh.build();
    }

    static net(): Mesh {
        const mesh = new Enamel();
        for (const side of [-1, 1]) {
            mesh.box(0, -0.52, side * 0.68, 3.18, 0.13, 0.12, mint, 0.3, 1);
            mesh.box(side * 1.55, -0.52, 0, 0.12, 0.13, 1.41, mint, 0.3, 1);
            mesh.box(0, -1.13, side * 0.31, 1.71, 0.09, 0.09, jade);
            for (let i = -5; i < 6; i++) {
                const x = i * 0.28;
                mesh.quad(new Vec3(x, -0.51, side * 0.68), new Vec3(x + 0.04, -0.51, side * 0.68), new Vec3(x * 0.57 + 0.04, -1.12, side * 0.31), new Vec3(x * 0.57, -1.12, side * 0.31), lightGold);
            }
        }
        for (let i = -4; i <= 4; i++) {
            mesh.box(i * 0.19, -1.13, 0, 0.042, 0.04, 0.65, mint);
        }
        return mesh.build();
    }

    /** 两极朝向台面的磁铁，蓝色箭纹标记牵引方向。 */
    static magnet(): Mesh {
        const mesh = new Enamel();
        mesh.box(0, 0, 0.18, 1.9, 0.23, 0.33, lacquer);
        mesh.box(0, 0.13, 0.18, 1.9, 0.06, 0.08, lightGold);
        for (const side of [-1, 1]) {
            mesh.box(side * 0.81, 0, -0.21, 0.29, 0.24, 0.66, lacquer);
            mesh.box(side * 0.81, 0, -0.68, 0.3, 0.25, 0.31, 0x7cd9ff, 0.2, 1);
            for (let i = 0; i < 3; i++) {
                mesh.box(side * 0.18, 0.03, -0.26 - i * 0.26, 0.4, 0.06, 0.073, 0x63cfff, 0.1, 1, -side * 0.47);
            }
        }
        return mesh.build();
    }

    /** 冲击波只显示作用半径以内的环，不添加第二套碰撞。 */
    static ring(): Mesh {
        const mesh = new Enamel();
        mesh.ring(0, 0, 1, 0, 0.97, 0.045, lightGold, 48, 0.2, 1);
        mesh.ring(0, 0, 0.94, 0, 0.925, 0.03, peach, 48, 0.2, 1);
        return mesh.build();
    }
}
