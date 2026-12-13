import C from './MachineCannon.js';

interface ClipContact {
    point: C.Vec3;
    normal: C.Vec3;
    depth: number;
}

interface ClipHull extends C.ConvexPolyhedron {
    cutPlanes?: CutPlanes;
}

/** 原厂声明漏了另一个凸包参数，按 @cocos/cannon 1.2.8 运行时签名调用。 */
type ClipPair = (this: ClipHull, a: C.Vec3, qa: C.Quaternion, other: ClipHull, b: C.Vec3, qb: C.Quaternion, axis: C.Vec3, min: number, max: number, contacts: ClipContact[]) => void;
const canonicalClip = C.ConvexPolyhedron.prototype.clipAgainstHull as unknown as ClipPair;

/** 仅缓存不可变的局部几何，不跨物理步缓存姿态或接触结果。 */
class CutPlanes {
    readonly adjacent: number[][] = [];
    readonly constants: number[] = [];

    constructor(hull: C.ConvexPolyhedron) {
        const faces = hull.faces;
        for (let i = 0; i < faces.length; i++) {
            const face = faces[i];
            const ids: number[] = [];
            // 与原版相同，按面编号遍历共享顶点的面，保留原先裁切顺序。
            for (let j = 0; j < faces.length && ids.length < face.length; j++) {
                if (i !== j && faces[j].some(vertex =>
                    face.indexOf(vertex) >= 0
                )) {
                    ids.push(j);
                }
            }
            this.adjacent.push(ids);
            this.constants.push(hull.getPlaneConstantOfFace(i));
        }
    }
}

/** 每个机台形状最多八边。每裁一面最多两个新交点，额外保留退回原算法的保护空间。 */
class ClipScratch {
    readonly normal = new C.Vec3();
    readonly rotated = new C.Vec3();
    readonly left: C.Vec3[] = [];
    readonly right: C.Vec3[] = [];
    readonly points: C.Vec3[] = [];
    readonly results: ClipContact[] = [];

    constructor() {
        for (let i = 0; i < 32; i++) {
            const point = new C.Vec3();
            this.points.push(point);
            this.results.push({ point, normal: this.normal, depth: 0 });
        }
    }
}

// 1.2.8 的 convexConvex 按碰撞对同步处理，返回后立即把点和法线复制到约束方程。
// 复用区与原厂临时向量生命周期一致，不能把这里的结果引用放入业务侧队列。
const scratch = new ClipScratch();

function clipPair(this: ClipHull, a: C.Vec3, qa: C.Quaternion, other: ClipHull, b: C.Vec3, qb: C.Quaternion, axis: C.Vec3, min: number, max: number, contacts: ClipContact[]): void {
    const planes = this.cutPlanes;
    if (!planes || !other.cutPlanes || contacts.length > 0) {
        canonicalClip.call(this, a, qa, other, b, qb, axis, min, max, contacts);
        return;
    }
    const rotated = scratch.rotated;
    let high = -Infinity;
    let low = Infinity;
    let front = -1;
    let back = -1;
    for (let i = 0; i < other.faceNormals.length; i++) {
        qb.vmult(other.faceNormals[i], rotated);
        const dot = rotated.dot(axis);
        if (dot > high) {
            high = dot;
            front = i;
        }
    }
    for (let i = 0; i < this.faceNormals.length; i++) {
        qa.vmult(this.faceNormals[i], rotated);
        const dot = rotated.dot(axis);
        if (dot < low) {
            low = dot;
            back = i;
        }
    }
    const face = other.faces[front];
    const sides = planes.adjacent[back];
    if (!face || !sides || face.length > 8 || sides.length > 8) {
        canonicalClip.call(this, a, qa, other, b, qb, axis, min, max, contacts);
        return;
    }
    let input = scratch.left;
    let output = scratch.right;
    let used = face.length;
    let count = face.length;
    for (let i = 0; i < count; i++) {
        const point = scratch.points[i];
        qb.vmult(other.vertices[face[i]], point);
        b.vadd(point, point);
        input[i] = point;
    }
    const normal = scratch.normal;
    for (let i = 0; i < sides.length; i++) {
        if (count < 2) {
            return;
        }
        const side = sides[i];
        qa.vmult(this.faceNormals[side], normal);
        const offset = planes.constants[side] - normal.dot(a);
        let previous = input[count - 1];
        let prior = normal.dot(previous) + offset;
        let written = 0;
        for (let j = 0; j < count; j++) {
            const next = input[j];
            const distance = normal.dot(next) + offset;
            if ((prior < 0) !== (distance < 0)) {
                if (used === scratch.points.length) {
                    canonicalClip.call(this, a, qa, other, b, qb, axis, min, max, contacts);
                    return;
                }
                const intersection = scratch.points[used++];
                previous.lerp(next, prior / (prior - distance), intersection);
                output[written++] = intersection;
            }
            if (distance < 0) {
                output[written++] = next;
            }
            previous = next;
            prior = distance;
        }
        // 在两个数组间交换读写方向。原有点只传递引用，只有交点使用新的向量。
        const swap = input;
        input = output;
        output = swap;
        count = written;
    }
    qa.vmult(this.faceNormals[back], normal);
    const constant = planes.constants[back] - normal.dot(a);
    for (let i = 0; i < count; i++) {
        const point = input[i];
        const depth = Math.max(min, normal.dot(point) + constant);
        if (depth <= max && depth <= 0) {
            const hit = scratch.results[contacts.length];
            hit.point = point;
            hit.depth = depth;
            contacts.push(hit);
        }
    }
}

/** 仅对当前桌的固定尺寸八棱币、钻石和盒体安装。第三方库及其他世界保持原样。 */
export function prepareMachineClip(hull: ClipHull): void {
    if (typeof canonicalClip !== 'function' || !hull.getPlaneConstantOfFace) {
        return;
    }
    hull.cutPlanes = new CutPlanes(hull);
    hull.clipAgainstHull = clipPair as unknown as ClipHull['clipAgainstHull'];
}
