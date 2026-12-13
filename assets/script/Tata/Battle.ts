import { Player, Rules } from './Rules';
import type { Choice, FoeType, Prize } from './Rules';

export type { Choice, FoeType, Prize, School } from './Rules';
export type Mode = 'ready' | 'fight' | 'choice' | 'rest' | 'pause' | 'win' | 'lose' | 'shop';

export interface Point {
    x: number;
    y: number;
    z: number;
}

export interface Foe extends Point {
    id: number;
    type: FoeType;
    boss: boolean;
    size: number;
    hp: number;
    maxHp: number;
    phase: number;
    top: number;
    eye: number;
    speed: number;
    walk: number;
    hit: number;
    dead: number;
    attack: number;
    wait: number;
    spawn: number;
    windup: number;
    impulse: number;
    curseCD: number;
    curse: number | null;
}

/** 表现层只接收事件。飞剑的目标点在到达前逐帧跟随敌人。 */
export interface BattleEffect {
    kind: 'beam' | 'hit' | 'ring' | 'coin' | 'sword' | 'hurt';
    to: Point;
    from?: Point;
    style?: 'jade' | 'arc' | 'rain';
    value?: number;
    crit?: boolean;
    dead?: boolean;
    magic?: boolean;
    color?: string;
    duration?: number;
    radius?: number;
    index?: number;
    target?: Foe;
}

interface Flight {
    target: Foe;
    to: Point;
    left: number;
    power: number;
}

interface Contact {
    foe: Foe;
    point: Point;
}

const camera = { x: 0, y: 2.25, z: 12 };
const focal = 480 / Math.tan(37 * Math.PI / 180);
const pitchCos = Math.cos(0.079);
const pitchSin = Math.sin(0.079);
const archetypes = {
    grunt: { hp: 61, size: 1, top: 2.17, eye: 1.53, speed: 1.76, reach: 4.1 },
    wisp: { hp: 39, size: 0.84, top: 2.13, eye: 1.53, speed: 3.07, reach: 4.1 },
    oni: { hp: 230, size: 1.56, top: 3.6, eye: 2.54, speed: 1.29, reach: 5.7 },
    boss: { hp: 3950, size: 2.29, top: 5.3, eye: 3.74, speed: 1.75, reach: 7.4 }
};

/** 固定机位守关。战斗和奖励仅依赖逻辑时间，可独立于场景运行。 */
export class Battle {
    mode: Mode = 'ready';
    beforePause: Mode = 'ready';
    p!: Player;
    readonly foes: Foe[] = [];
    choices: Choice[] = [];
    clock = 0;
    wave = 0;
    downed = 0;
    kills = 0;
    combo = 0;
    bestCombo = 0;
    seconds = 0;
    record = 0;
    bestTime = 0;
    notice = '';
    noticeLength = 0;
    notifyTime = 0;
    onSound: (id: string) => void = () => {};
    onEffect: (event: BattleEffect) => void = () => {};

    private beforeShop: Mode = 'ready';
    private readonly flights: Flight[] = [];
    private readonly swordTimers: number[] = [];
    private serial = 0;
    private spawned = 0;
    private nextSpawn = 0;
    private comboTime = 0;
    private clearTime = 0;
    private aiming = false;
    private pendingShot = false;

    constructor() {
        this.reset();
    }

    get waveName(): string {
        return Rules.waveNames[this.wave] ?? '无尽 · ' + (this.wave - 4);
    }

    get total(): number {
        return Rules.waves[this.wave] ?? Math.min(260, 120 + 12 * (this.wave - 5));
    }

    get left(): number {
        return this.total - this.downed;
    }

    get realm(): string {
        return Rules.realm(this.p.level);
    }

    get nextRealm(): string {
        return Rules.realm(this.p.level + 1);
    }

    get needed(): number {
        return Rules.levels[this.p.level] ?? 60;
    }

    /** 重置整局，保留历史纪录。表现层据玩家引用变化同步重置币池。 */
    reset(): void {
        this.p = new Player();
        this.foes.length = 0;
        this.flights.length = 0;
        this.swordTimers.length = 0;
        this.choices.length = 0;
        this.clock = 0;
        this.wave = 0;
        this.spawned = 0;
        this.downed = 0;
        this.kills = 0;
        this.combo = 0;
        this.bestCombo = 0;
        this.comboTime = 0;
        this.clearTime = 0;
        this.seconds = 0;
        this.nextSpawn = 1.85;
        this.notice = '';
        this.noticeLength = 0;
        this.notifyTime = 0;
        this.beforePause = 'ready';
        this.beforeShop = 'ready';
        this.switchMode('ready');
        for (const [type, x, z] of Rules.opening) {
            this.place(type, x, z, false);
        }
    }

    /** 仅待战或波间休整可发起新一波。 */
    start(): void {
        if (this.mode === 'ready') {
            this.switchMode('fight');
            this.onSound('wave');
        } else if (this.mode === 'rest') {
            this.switchMode('fight');
            this.wave++;
            this.downed = 0;
            this.spawned = 0;
            this.clearTime = 0;
            this.combo = 0;
            this.nextSpawn = 1.05;
            this.p.rain = 0;
            this.p.charge = Math.max(this.p.charge, 35);
            this.p.inv = 1;
            this.p.guard = 0;
            this.p.guardCD = 0;
            const count = Math.min(15 + this.wave * 3, this.total, 36);
            for (let i = 0; i < count; i++) {
                this.spawn();
            }
            this.notify(this.waveName + '  ·  妖潮再临');
        }
    }

    /** 恢复暂停前状态、迎战下一波、携带通关构筑入无尽或败后重开。 */
    proceed(): void {
        if (this.mode === 'pause') {
            this.switchMode(this.beforePause);
            return;
        }
        if (this.mode === 'win') {
            this.p.hp = this.p.maxHp;
            this.p.ammo = this.p.clip;
            this.p.reload = 0;
            this.p.charge = 100;
            this.switchMode('rest');
        } else if (this.mode === 'lose') {
            this.reset();
        }
        this.start();
    }

    /** 暂停可回到原先的待战或交战界面。 */
    pause(): void {
        if (this.mode === 'fight' || this.mode === 'ready') {
            this.beforePause = this.mode;
            this.switchMode('pause');
        }
    }

    /** 进入聚宝阁后冻结战斗计时。 */
    shop(): void {
        if (this.mode === 'fight' || this.mode === 'ready' || this.mode === 'pause' || this.mode === 'rest') {
            this.beforeShop = this.mode;
            this.switchMode('shop');
            this.onSound('click');
        }
    }

    /** 从聚宝阁原路返回，避免从休整或暂停直接开战。 */
    leaveShop(): void {
        if (this.mode === 'shop') {
            this.switchMode(this.beforeShop);
        }
    }

    /** 推币机实际接受投币时扣款。 */
    spend(): boolean {
        if (this.mode !== 'shop' || this.p.coins <= 0) {
            return false;
        }
        this.p.coins--;
        return true;
    }

    /** 普通铜钱落袋奖励。 */
    reward(): Prize {
        return Rules.draw(this.p);
    }

    /** 实物法宝落袋奖励。 */
    item(id: string): Prize {
        return Rules.collect(this.p, id);
    }

    /** 查询未落袋法宝的即时效果，不改动构筑。 */
    preview(id: string): string {
        return Rules.treasure(this.p, id).desc;
    }

    /** 消耗当前境界修为，超出的修为留给下一次突破。 */
    choose(index: number): boolean {
        const choice = this.choices[index];
        if (this.mode !== 'choice' || !Number.isInteger(index) || !choice) {
            return false;
        }
        Rules.learn(this.p, choice);
        this.p.xp -= this.needed;
        this.p.level++;
        this.choices.length = 0;
        this.switchMode('fight');
        this.notify(this.realm + '  ·  ' + choice.name, 1.18);
        this.onSound('jackpot');
        this.ring({ x: 0, y: 0, z: 12 }, 18, '#ffe48c', 1);
        return true;
    }

    /** 540 × 960 左上角为原点。轻点也保留一次手动攻击。 */
    aim(x: number, y: number): void {
        if (this.mode === 'ready') {
            this.start();
        }
        if (this.mode !== 'fight') {
            return;
        }
        if (!this.aiming) {
            this.pendingShot = true;
        }
        this.aiming = true;
        this.p.crossX = this.clamp(x, 0, 540);
        this.p.crossY = this.clamp(y, 0, 960);
    }

    /** 释放后自动锁定最接近攻击线的目标。 */
    release(): void {
        this.aiming = false;
    }

    /** 顶点投影与灵弹射线共用竖屏相机，屏幕震动不影响判定。 */
    project(point: Point): { x: number, y: number } {
        const distance = camera.z - point.z;
        const height = point.y - camera.y;
        const depth = Math.max(0.045, distance * pitchCos - height * pitchSin);
        const scale = focal / depth;
        return { x: 270 + point.x * scale, y: 480 - (height * pitchCos + distance * pitchSin) * scale };
    }

    /** 手动换符或空匣后自动换符。 */
    reload(): void {
        if (this.mode !== 'fight' || this.p.ammo >= this.p.clip || this.p.reload > 0) {
            return;
        }
        this.p.reload = 0.001;
        this.onSound('reload');
    }

    /** 消耗剑意施放万剑归宗，剑雨持续期间不再累积剑意。 */
    rain(): void {
        if (this.mode === 'ready') {
            this.start();
        }
        if (this.mode !== 'fight') {
            return;
        }
        const player = this.p;
        if (player.charge < 100) {
            this.notify('剑意未满', 0.65);
            return;
        }
        player.charge = 0;
        player.rain = 2.6;
        player.rainTick = 0;
        player.inv = Math.max(player.inv, 0.86);
        player.shake = 0.013;
        this.ring({ x: player.x, y: 0.1, z: player.z }, 22, '#ffe295', 1.1);
        this.notify('万 剑 归 宗', 1.06);
        this.onSound('rain');
    }

    /** 金钟罩可以抵御鬼王天火，只击退普通敌人。 */
    guard(): void {
        if (this.mode === 'ready') {
            this.start();
        }
        const player = this.p;
        if (this.mode !== 'fight' || player.guardCD > 0) {
            return;
        }
        player.guard = 1.65;
        player.inv = Math.max(player.inv, player.guard);
        player.guardCD = 3.8;
        this.onSound('dash');
        this.ring({ x: player.x, y: 0.1, z: player.z }, 12, '#75fff3', 0.55);
        for (const foe of this.foes) {
            if (foe.dead || foe.spawn > 0 || foe.boss || player.z - foe.z > 9) {
                continue;
            }
            foe.impulse = 4;
            foe.windup = 0;
            foe.wait = 0.72;
        }
        this.notify('金 钟 护 体', 0.75);
    }

    /** 低帧率下分步演算，弹出三选一或结算后立即停表。 */
    update(dt: number): void {
        let remaining = Math.min(dt, 0.075);
        while (remaining > 0 && (this.mode === 'fight' || this.mode === 'ready')) {
            const step = Math.min(remaining, 1 / 60);
            remaining -= step;
            this.clock += step;
            this.notifyTime = Math.max(0, this.notifyTime - step);
            if (this.mode === 'fight') {
                this.fight(step);
            }
        }
    }

    private switchMode(mode: Mode): void {
        this.mode = mode;
        this.release();
        this.pendingShot = false;
    }

    private notify(message: string, duration = 1.35): void {
        this.notice = message;
        this.noticeLength = duration;
        this.notifyTime = duration;
    }

    private clamp(value: number, min: number, max: number): number {
        return Math.max(min, Math.min(max, value));
    }

    private ring(point: Point, radius: number, color: string, duration = 0.4): void {
        const to = { x: point.x, y: point.y, z: point.z };
        this.onEffect({ kind: 'ring', to, radius, color, duration });
    }

    /** 战斗帧的结算顺序为阵亡、突破、清场。 */
    private fight(dt: number): void {
        this.seconds += dt;
        this.comboTime -= dt;
        this.nextSpawn -= dt;
        if (this.comboTime <= 0) {
            this.combo = 0;
        }
        if (this.spawned < this.total && this.nextSpawn <= 0 && this.foes.length < 46) {
            const count = Math.min(this.total - this.spawned, 3 + this.wave, 46 - this.foes.length);
            for (let i = 0; i < count; i++) {
                this.spawn();
            }
            this.nextSpawn = Math.max(0.45, 1.26 - this.wave * 0.145);
        }
        this.updatePlayer(dt);
        this.updateFoes(dt);
        if (this.p.hp <= 0) {
            this.finish(false);
        } else if (this.p.xp >= this.needed) {
            this.choices = Rules.offer(this.p);
            this.switchMode('choice');
            this.onSound('prize');
        } else if (this.left === 0) {
            this.clearTime += dt;
            if (this.clearTime > 0.94) {
                this.finishWave();
            }
        }
    }

    private finishWave(): void {
        if (this.wave === Rules.waves.length - 1) {
            this.finish(true);
            return;
        }
        if (this.wave >= Rules.waves.length) {
            this.record = Math.max(this.record, this.kills);
        }
        this.p.coins += 2;
        this.p.hp = Math.min(this.p.maxHp, this.p.hp + 24);
        this.p.ammo = this.p.clip;
        this.p.reload = 0;
        this.chargeUp(20);
        this.switchMode('rest');
        this.onSound('wave');
    }

    private finish(victory: boolean): void {
        this.record = Math.max(this.record, this.kills);
        if (victory && (!this.bestTime || this.seconds < this.bestTime)) {
            this.bestTime = this.seconds;
        }
        this.switchMode(victory ? 'win' : 'lose');
        this.onSound(victory ? 'victory' : 'lose');
    }

    /** 每波分批进场，鬼王在第五波及无尽每波的中段出现。 */
    private spawn(): void {
        const boss = this.wave >= 4 && this.spawned === Math.floor(this.total * 0.56);
        let bestX = 0;
        let bestZ = 0;
        let score = -Infinity;
        for (let i = 0; i < 16; i++) {
            const distance = 17 + Math.random() * 10;
            const x = (Math.random() - 0.5) * distance * (boss ? 0.34 : 0.73);
            const z = this.p.z - distance;
            let rank = Math.random();
            for (const foe of this.foes) {
                if (Math.abs(foe.x - x) < 1.38 && Math.abs(foe.z - z) < 1.45) {
                    rank -= 4;
                }
            }
            if (rank > score) {
                score = rank;
                bestX = x;
                bestZ = z;
            }
            if (rank > 0.72) {
                break;
            }
        }
        if (boss) {
            this.notify('赤 角 鬼 王', 1.4);
            this.onSound('wave');
        }
        const roll = Math.random();
        let type: FoeType = 'grunt';
        if (boss || roll < Math.min(0.32, 0.042 + 0.03 * this.wave)) {
            type = 'oni';
        } else if (roll < Math.min(0.64, 0.3 + 0.036 * this.wave)) {
            type = 'wisp';
        }
        this.place(type, bestX, bestZ, boss);
    }

    private place(type: FoeType, x: number, z: number, boss: boolean): void {
        const stats = boss ? archetypes.boss : archetypes[type];
        const base = boss ? stats.hp * Math.max(1, this.p.power * 0.65) : stats.hp;
        const scaling = 1 + Math.pow(Math.max(0, this.wave - 4), 1.8) * 0.074;
        const hp = Math.round(base * (1 + this.wave * 0.185) * scaling);
        const foe: Foe = {
            id: ++this.serial,
            type,
            boss,
            x,
            y: 0,
            z,
            hp,
            maxHp: hp,
            size: stats.size,
            top: stats.top,
            eye: stats.eye,
            phase: Math.random() * 20,
            speed: stats.speed * (0.87 + Math.random() * 0.21 + Math.min(this.wave, 12) * 0.095),
            walk: 0,
            hit: 0,
            dead: 0,
            attack: 0,
            wait: 0.68,
            spawn: this.mode === 'ready' ? 0 : 0.39,
            windup: 0,
            impulse: 0,
            curseCD: 0.66,
            curse: null
        };
        this.foes.push(foe);
        this.spawned++;
        if (foe.spawn > 0) {
            this.ring(foe, foe.size * 1.2, '#ff9839');
            foe.y = -foe.top;
        }
    }

    private center(foe: Foe): Point {
        return { x: foe.x, y: foe.eye * 0.85, z: foe.z };
    }

    private reach(foe: Foe): number {
        return foe.boss ? archetypes.boss.reach : archetypes[foe.type].reach;
    }

    private distanceSquared(a: Point, b: Point): number {
        const x = a.x - b.x;
        const y = a.y - b.y;
        const z = a.z - b.z;
        return x * x + y * y + z * z;
    }

    /** 优先攻击即将抵达各自攻击线的敌人。 */
    private nearest(excluded?: Set<Foe>): Foe | null {
        let target: Foe | null = null;
        let best = Infinity;
        for (const foe of this.foes) {
            if (foe.dead || foe.spawn > 0.18 || excluded?.has(foe)) {
                continue;
            }
            const distance = this.p.z - foe.z - this.reach(foe) + Math.abs(foe.x) * 0.07;
            if (distance < best) {
                best = distance;
                target = foe;
            }
        }
        return target;
    }

    /** 连锁和剑雨按距离依次命中不同的目标。 */
    private nearby(excluded: Set<Foe>, from: Point, radius: number): Foe | null {
        let target: Foe | null = null;
        let best = radius * radius;
        for (const foe of this.foes) {
            if (foe.dead || foe.spawn > 0.24 || excluded.has(foe)) {
                continue;
            }
            const distance = this.distanceSquared(foe, from);
            if (distance < best) {
                target = foe;
                best = distance;
            }
        }
        return target;
    }

    private chargeUp(amount: number): void {
        if (this.p.rain <= 0) {
            this.p.charge = Math.min(100, this.p.charge + amount * this.p.chargeRate);
        }
    }

    /** 伤害只结算一次，死亡动画期间不再进入选敌集合。 */
    private damage(foe: Foe, raw: number, point: Point, crit = false, magic = false): void {
        if (foe.dead) {
            return;
        }
        const value = Math.max(1, Math.round(raw));
        foe.hp = Math.max(0, foe.hp - value);
        foe.hit = 1;
        this.onEffect({
            kind: 'hit',
            to: point,
            value,
            crit,
            dead: foe.hp === 0,
            magic,
            target: foe
        });
        this.chargeUp(0.66);
        if (foe.hp > 0) {
            this.onSound(crit ? 'crit' : 'hit');
            return;
        }
        this.onSound('kill');
        foe.dead = 0.001;
        foe.curse = null;
        this.kills++;
        this.downed++;
        this.p.xp++;
        this.combo++;
        this.comboTime = 2.3;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.chargeUp(3.45);
        this.p.hp = Math.min(this.p.maxHp, this.p.hp + this.p.leech);
        if (this.kills % 5 === 0 || foe.type === 'oni') {
            let amount = 1;
            if (foe.boss) {
                amount = 6;
            } else if (foe.type === 'oni') {
                amount = 2;
            }
            this.p.coins += amount;
            this.onEffect({ kind: 'coin', to: point, value: amount });
            this.onSound('coin');
        }
        if (foe.type === 'oni') {
            this.ring(foe, 3.2, '#ffc55c');
        }
    }

    private updatePlayer(dt: number): void {
        const player = this.p;
        player.inv = Math.max(0, player.inv - dt);
        player.guard = Math.max(0, player.guard - dt);
        player.guardCD = Math.max(0, player.guardCD - dt);
        player.shake *= Math.exp(-dt * 11);
        player.fire = Math.max(0, player.fire - dt * 9);
        player.cool = Math.max(-dt, player.cool - dt);
        if (player.reload > 0) {
            player.reload += dt / 0.92;
            if (player.reload >= 1) {
                player.reload = 0;
                player.ammo = player.clip;
            }
        }
        const manual = this.aiming || this.pendingShot;
        const target = manual ? null : this.nearest();
        if (!manual) {
            const focus = target ? this.project(this.center(target)) : { x: 270, y: 480 };
            player.crossX = focus.x;
            player.crossY = focus.y;
        }
        if ((manual || target) && player.cool <= 0 && !player.reload && player.ammo > 0) {
            this.fire(manual);
            this.pendingShot = false;
        }
        if (player.reload > 0) {
            this.pendingShot = false;
        }
        this.updateSwords(dt);
        this.updateRain(dt);
    }

    /** 从准星反投影到世界，按深度处理贯穿，再独立结算爆破、雷法和分弹。 */
    private fire(manual: boolean): void {
        const player = this.p;
        player.cool += (manual ? 0.102 : 0.145) / player.rate;
        player.fire = 1;
        player.ammo--;
        player.shake = Math.max(0.0018, player.shake);
        this.onSound('shot');
        const dx = (player.crossX - 270) / focal;
        const dy = (480 - player.crossY) / focal;
        const length = Math.sqrt(1 + dx * dx + dy * dy);
        const dir = { x: dx / length, y: (pitchCos * dy - pitchSin) / length, z: -(pitchCos + pitchSin * dy) / length };
        const contacts: Contact[] = [];
        for (const foe of this.foes) {
            if (foe.dead || foe.spawn > 0.18) {
                continue;
            }
            const distance = (foe.z - camera.z) / dir.z;
            const x = dir.x * distance;
            const y = camera.y + dir.y * distance;
            const centerY = this.clamp(y, foe.type === 'wisp' ? 0.95 : foe.top * 0.2, foe.eye + 0.07);
            if (Math.hypot(x - foe.x, y - centerY) > foe.size * 0.59 + 0.022 * distance) {
                continue;
            }
            const point = { x: foe.x * 0.41 + x * 0.59, y: centerY, z: foe.z };
            contacts.push({ foe, point });
        }
        contacts.sort((a, b) =>
            b.foe.z - a.foe.z
        );
        const used = new Set<Foe>();
        const base = 37 * player.power * (manual ? 1.2 : 1);
        if (contacts.length > 0) {
            const last = Math.min(player.pierce, contacts.length - 1);
            this.onEffect({ kind: 'beam', to: contacts[last].point, style: 'jade' });
            for (let i = 0; i <= last; i++) {
                const { foe, point } = contacts[i];
                const weakSpot = manual && point.y > foe.eye * 0.94 && Math.abs(point.x - foe.x) < 0.22 * foe.size;
                const crit = Math.random() < player.crit || weakSpot;
                this.damage(foe, base * (crit ? 2 : 1) * (i === 0 ? 1 : 0.83), point, crit);
                used.add(foe);
            }
            this.secondaryHits(contacts[0], base, used);
        } else {
            const distance = dir.y < -0.04 ? Math.min(60, -camera.y / dir.y) : 60;
            const to = { x: dir.x * distance, y: camera.y + dir.y * distance, z: camera.z + dir.z * distance };
            this.onEffect({ kind: 'beam', to, style: 'jade' });
        }
        for (let i = 0; i < player.split; i++) {
            const target = this.nearest(used);
            if (!target) {
                break;
            }
            const to = this.center(target);
            this.onEffect({ kind: 'beam', to, style: 'jade' });
            this.damage(target, base * 0.66, to, false, true);
            used.add(target);
        }
        if (player.ammo === 0) {
            this.reload();
        }
    }

    private secondaryHits(first: Contact, base: number, used: Set<Foe>): void {
        const player = this.p;
        if (player.blast > 0) {
            this.ring(first.foe, 3.62, '#ffb846', 0.29);
            let count = 0;
            for (const foe of this.foes) {
                if (!foe.dead && foe.spawn < 0.18 && foe !== first.foe && this.distanceSquared(foe, first.foe) < 13) {
                    this.damage(foe, base * player.blast, this.center(foe), false, true);
                    count++;
                    if (count >= 8) {
                        break;
                    }
                }
            }
        }
        let previous = first.point;
        for (let i = 0; i < player.chain; i++) {
            const target = this.nearby(used, previous, 7.4);
            if (!target) {
                break;
            }
            const to = this.center(target);
            this.onEffect({ kind: 'beam', from: previous, to, style: 'arc' });
            this.damage(target, base * player.lightning, to, false, true);
            used.add(target);
            previous = to;
        }
    }

    /** 每柄剑独立计时，尽量分散目标，抵达时才造成伤害。 */
    private updateSwords(dt: number): void {
        for (let i = this.flights.length - 1; i >= 0; i--) {
            const shot = this.flights[i];
            shot.left -= dt;
            if (!shot.target.dead) {
                shot.to.x = shot.target.x;
                shot.to.z = shot.target.z;
            }
            if (shot.left <= 0) {
                this.damage(shot.target, shot.power, shot.to, false, true);
                this.flights.splice(i, 1);
            }
        }
        const player = this.p;
        for (let i = 0; i < player.swords; i++) {
            this.swordTimers[i] = (this.swordTimers[i] ?? (0.45 + 0.14 * i)) - dt;
            if (this.swordTimers[i] > 0) {
                continue;
            }
            const marked = new Set<Foe>();
            for (const flight of this.flights) {
                marked.add(flight.target);
            }
            const target = this.nearest(marked) || this.nearest();
            if (!target) {
                continue;
            }
            const to = this.center(target);
            const duration = 0.18 + 0.004 * (player.z - to.z);
            const power = 58 * player.swordPower * (0.72 + 0.28 * player.power);
            this.swordTimers[i] = Math.max(0.62, 1.66 / player.swordRate);
            this.flights.push({ target, to, left: duration, power });
            this.onEffect({ kind: 'sword', index: i, target, to, duration });
        }
    }

    private updateRain(dt: number): void {
        const player = this.p;
        if (player.rain <= 0) {
            return;
        }
        player.rain = Math.max(0, player.rain - dt);
        player.rainTick -= dt;
        if (player.rainTick > 0) {
            return;
        }
        player.rainTick += 0.11;
        const used = new Set<Foe>();
        for (let i = 0; i < 3; i++) {
            const target = this.nearby(used, camera, 45);
            if (!target) {
                break;
            }
            used.add(target);
            const to = this.center(target);
            const from = { x: to.x + 1.8 + Math.random() * 3, y: to.y + 6 + Math.random() * 4, z: to.z - 0.5 };
            this.onEffect({ kind: 'beam', from, to, style: 'rain' });
            this.damage(target, 66 * player.power * player.rainPower, to, true, true);
        }
    }

    /** 受击后短暂无敌，同一批攻击不会重复扣血。 */
    private hurt(amount: number): void {
        const player = this.p;
        if (player.inv > 0) {
            return;
        }
        const value = Math.round(amount * (1 + Math.max(0, this.wave - 4) * 0.26));
        player.hp = Math.max(0, player.hp - value);
        player.inv = 0.54;
        player.shake = 0.063;
        this.onEffect({ kind: 'hurt', to: { x: player.x, y: 0.24, z: player.z }, value });
        this.onSound('hurt');
    }

    /** 鬼王进场后周期性施放天火。固定站位下可用金钟罩或剑雨抵挡。 */
    private bossSpell(foe: Foe, dt: number): void {
        foe.curseCD -= dt;
        if (foe.curseCD <= 0) {
            foe.curse = 1.25;
            foe.curseCD = 4.1;
            this.notify('天火将落  ·  开启金钟罩', 1.24);
            this.onSound('reload');
        }
        if (foe.curse === null) {
            return;
        }
        foe.curse -= dt;
        if (foe.curse <= 0) {
            this.ring({ x: this.p.x, y: 0.24, z: this.p.z }, 4.2, '#ff4114', 0.53);
            this.hurt(27);
            this.onSound('wave');
            foe.curse = null;
        }
    }

    private updateFoes(dt: number): void {
        for (let i = this.foes.length - 1; i >= 0; i--) {
            const foe = this.foes[i];
            foe.walk = 0;
            if (foe.dead) {
                foe.dead += dt * 3.7;
                if (foe.dead >= 1) {
                    this.foes.splice(i, 1);
                }
                continue;
            }
            foe.hit = Math.max(0, foe.hit - dt * 6);
            foe.wait -= dt;
            foe.attack = Math.max(0, foe.attack - dt * 3.5);
            foe.spawn = Math.max(0, foe.spawn - dt);
            if (foe.spawn > 0) {
                foe.y = -foe.top * Math.pow(foe.spawn / 0.39, 2);
                continue;
            }
            foe.y = 0;
            if (foe.boss) {
                this.bossSpell(foe, dt);
            }
            this.advance(foe, dt);
            this.separate(foe, i, dt);
        }
        // 挤压完成后统一收回屏幕边界，避免无法移动时出现视野外的敌人。
        for (const foe of this.foes) {
            foe.z = this.clamp(foe.z, -17.8, this.p.z - this.reach(foe));
            const width = (this.p.z - foe.z) * 0.407 - foe.size * 0.49;
            foe.x = this.clamp(foe.x, -width, width);
        }
    }

    /** 普通妖灵在攻击线前蓄力，鬼王蓄力更久并预告震地。 */
    private advance(foe: Foe, dt: number): void {
        if (foe.impulse > 0) {
            const impulse = Math.min(dt * 17, foe.impulse);
            foe.z -= impulse;
            foe.impulse -= impulse;
        }
        const dx = this.p.x - foe.x;
        const dz = this.p.z - foe.z;
        const distance = Math.hypot(dx, dz);
        const reach = this.reach(foe);
        if (foe.windup > 0) {
            foe.windup = Math.max(0, foe.windup - dt);
            if (foe.windup === 0) {
                foe.attack = 1;
                foe.wait = foe.boss ? 1.4 : 1.25 + Math.random() * 0.5;
                if (foe.boss) {
                    this.ring(foe, 8.3, '#ff5829', 0.48);
                }
                if (distance < reach + 0.9) {
                    this.hurt(this.meleeDamage(foe));
                }
            }
        } else if (distance < reach + 0.36 && foe.wait <= 0) {
            foe.windup = foe.boss ? 0.95 : 0.29;
            if (foe.boss) {
                this.ring(foe, 8.3, '#ff3415', 0.95);
                this.notify('鬼王震地  ·  开启金钟罩', 0.95);
            }
        } else if (distance > reach && foe.impulse <= 0) {
            const step = Math.min(foe.speed * dt * (1 - 0.56 * foe.hit), distance - reach);
            foe.x += dx / distance * step;
            foe.z += dz / distance * step;
            foe.walk = 1;
        }
    }

    private meleeDamage(foe: Foe): number {
        if (foe.boss) {
            return 24;
        }
        if (foe.type === 'oni') {
            return 16;
        }
        return foe.type === 'wisp' ? 7 : 9;
    }

    /** 每对敌人只做一次水平面分离，避免重复推挤。 */
    private separate(foe: Foe, index: number, dt: number): void {
        for (let j = index - 1; j >= 0; j--) {
            const other = this.foes[j];
            if (other.dead) {
                continue;
            }
            const x = foe.x - other.x;
            const z = foe.z - other.z;
            const gap = 0.475 * (foe.size + other.size);
            const squared = x * x + z * z;
            if (squared >= gap * gap) {
                continue;
            }
            const distance = Math.sqrt(squared) || 0.0001;
            const factor = (gap - distance) * Math.min(0.5, dt * 11) / distance;
            foe.x += x * factor;
            foe.z += z * factor;
            other.x -= x * factor;
            other.z -= z * factor;
        }
    }
}
