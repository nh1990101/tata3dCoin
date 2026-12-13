/** 对外坐标 X / Z 均为策划原型单位，币号由业务层分配。 */
export interface MachineToken {
    id: string;
    kind: string;
    source: string;
    quality: number;
}

export interface MachineHit {
    id: string;
    net: boolean;
    x: number;
}

/** 每个物理步开始时的机台输入。lane 按从左至右 0 至 9，可含换向动画的小数。 */
export interface MachineStep {
    front: number;
    wall: number;
    magnetWidth: number;
    netX: number | null;
    lane: number;
}

/** 三维物理内部状态按场景单位保存，读档时无需再次缩放。 */
export interface MachinePose {
    token: MachineToken;
    position: number[];
    orientation: number[];
    velocity: number[];
    angular: number[];
    diameter: number;
    sleeping: boolean;
    flight: boolean;
    tower: number;
    protect: number;
}

export interface MachineSnapshot {
    bodies: MachinePose[];
    motion: MachineStep;
    towerId: number;
    towerTime: number;
    standing: boolean;
    time: number;
}
