import C from './MachineCannon.js';
import { prepareMachineClip } from './MachineClip';

/** Cannon 1.2.8 的运行时方法名。发行包的声明文件把 Separating 写成了 Saparating。 */
interface Hull extends C.ConvexPolyhedron {
    projection?: Projection;
    findSeparatingAxis(other: Hull, a: C.Vec3, qa: C.Quaternion, b: C.Vec3, qb: C.Quaternion, axis: C.Vec3, facesA?: number[], facesB?: number[]): boolean;
}

/** 仅在机台的固定形状上使用。缓存一次配对中各个投影轴共用的逆旋转和局部原点。 */
class Projection {
    private readonly inverse = new C.Quaternion();
    private readonly origin = new C.Vec3();
    private readonly local = new C.Vec3();
    private readonly half: C.Vec3 | null;
    private readonly coin: boolean;
    min = 0;
    max = 0;

    constructor(private readonly vertices: C.Vec3[], shape: C.Shape) {
        this.half = shape instanceof C.Box ? shape.halfExtents : null;
        this.coin = shape instanceof C.Cylinder && vertices.length === 16;
    }

    prepare(p: C.Vec3, q: C.Quaternion): void {
        q.conjugate(this.inverse);
        this.local.set(-p.x, -p.y, -p.z);
        this.inverse.vmult(this.local, this.origin);
    }

    project(axis: C.Vec3): void {
        const local = this.local;
        this.inverse.vmult(axis, local);
        const center = this.origin.dot(local);
        const x = local.x;
        const y = local.y;
        const z = local.z;
        if (this.half) {
            // 盒体八个角的投影极值，按轴分别取正负半长。
            const h = this.half;
            const extent = Math.abs(x) * h.x + Math.abs(y) * h.y + Math.abs(z) * h.z;
            this.max = extent - center;
            this.min = -extent - center;
            return;
        }
        const points = this.vertices;
        let high = -Infinity;
        let low = Infinity;
        if (this.coin) {
            // 八棱柱上下顶点成对，XZ 相同。保留原顶点和点积顺序，不近似为球或圆盘。
            const rise = Math.abs(points[0].y * y);
            for (let i = 0; i < points.length; i += 2) {
                const v = points[i];
                const dx = v.x * x;
                const dz = v.z * z;
                high = Math.max(high, dx + rise + dz);
                low = Math.min(low, dx - rise + dz);
            }
        } else {
            // 钻石上下半径不同，逐点求投影。
            for (const point of points) {
                const projection = point.dot(local);
                high = Math.max(high, projection);
                low = Math.min(low, projection);
            }
        }
        this.max = high - center;
        this.min = low - center;
    }
}

const canonical = C.ConvexPolyhedron.prototype as Hull;

function beginPair(this: Hull, other: Hull, a: C.Vec3, qa: C.Quaternion, b: C.Vec3, qb: C.Quaternion, axis: C.Vec3, facesA?: number[], facesB?: number[]): boolean {
    if (this.projection && other.projection) {
        this.projection.prepare(a, qa);
        other.projection.prepare(b, qb);
    }
    return canonical.findSeparatingAxis.call(this, other, a, qa, b, qb, axis, facesA, facesB);
}

function overlap(this: Hull, axis: C.Vec3, other: Hull, a: C.Vec3, qa: C.Quaternion, b: C.Vec3, qb: C.Quaternion): number | false {
    const first = this.projection;
    const second = other.projection;
    if (!first || !second) {
        return canonical.testSepAxis.call(this, axis, other, a, qa, b, qb);
    }
    first.project(axis);
    second.project(axis);
    if (first.max < second.min || second.max < first.min) {
        return false;
    }
    return Math.min(first.max - second.min, second.max - first.min);
}

/** 只修改本机台实例。方向严格相反的边产生相同分离轴，保留第一条以稳定平局顺序。 */
export function prepareMachineShape(shape: C.Shape): void {
    const hull = (shape instanceof C.Box ? shape.convexPolyhedronRepresentation : shape) as Hull;
    if (!(hull instanceof C.ConvexPolyhedron) || typeof hull.findSeparatingAxis !== 'function') {
        return;
    }
    const edges: C.Vec3[] = [];
    for (const v of hull.uniqueEdges) {
        if (!edges.some(e =>
            e.x === -v.x && e.y === -v.y && e.z === -v.z
        )) {
            edges.push(v);
        }
    }
    hull.uniqueEdges = edges;
    prepareMachineClip(hull);
    hull.projection = new Projection(hull.vertices, shape);
    hull.findSeparatingAxis = beginPair;
    // 1.2.8 实际返回 false 或穿透量，声明只标注了 number。
    hull.testSepAxis = overlap as Hull['testSepAxis'];
}
