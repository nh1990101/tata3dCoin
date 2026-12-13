import { Journey } from './Journey';
import type { MachineToken, MachineStep, MachineHit, MachineSnapshot } from './MachineTypes';

/** 逻辑只依赖这层接口。每帧返回已越过入库线的实体，发奖与动画互相独立。 */
export interface TableWorld {
    seed(tokens: MachineToken[]): void;
    shoot(token: MachineToken, lane: number): void;
    drop(token: MachineToken, x: number, z: number, height?: number): void;
    tower(tokens: MachineToken[]): void;
    shock(x: number, z: number, id: string, first: boolean): void;
    step(input: MachineStep): MachineHit[];
    readonly towerStanding: boolean;
    readonly inFlight: boolean;
    readonly count: number;
    snapshot(): MachineSnapshot;
    restore(snapshot: MachineSnapshot): void;
}

class Lottery {
    constructor(readonly key: string, readonly title: string, readonly cooldown: number, readonly chance: number, readonly guarantee: number, readonly grade: number) {
    }
}

/** 前八种对应水果机格子。大雨及双倍使用联调数值。 */
export const lottery = [
    new Lottery('air', '空投', 30, 0.04, 55, 1),
    new Lottery('rain', '战币雨', 40, 0.012, 115, 1),
    new Lottery('gem', '钻石雨', 35, 0.008, 130, 1),
    new Lottery('super', '超空投', 60, 0.0035, 260, 3),
    new Lottery('wall', '夹击', 20, 0.02, 85, 2),
    new Lottery('magnet', '磁铁', 20, 0.018, 90, 2),
    new Lottery('sweep', '扫币', 30, 0.014, 110, 2),
    new Lottery('tower', '币塔', 45, 0.007, 170, 3),
    new Lottery('small', '小币雨', 20, 0.03, 65, 0),
    new Lottery('double', '经验翻倍', 30, 0.018, 95, 0)
];

interface Performance {
    key: string;
    quality: number;
    start: number;
    age: number;
    left: number;
    nextDrop: number;
    x: number;
    z: number;
    token: string;
    kind: string;
}

interface Entity extends MachineToken {
    rare: boolean;
}

export class TableSave {
    frame = 0;
    remainder = 0;
    lane = 4;
    direction = 1;
    group = 1;
    groupId = 0;
    nextGroup = 0;
    nextShot = 0;
    turn = 0;
    pending: Entity[] = [];
    serial = 0;
    live: Record<string, Entity> = {};
    pity = lottery.map(() =>
        0
    );
    triggers = lottery.map(() =>
        0
    );
    events: Performance[] = [];
    doubleEnd = 0;
    lightStart = -500;
    lightEnd = -500;
    lightSlots: number[] = [];
    pushTick = 0;
    sweep = false;
    firstGift = false;
    wave = 0;
    seed = 1;
    recent: string[] = [];
    receipts = 0;
}

export interface CoinSave {
    state: TableSave;
    physics: MachineSnapshot;
}

export type EffectKind = 'cast' | 'gift' | 'collect' | 'win' | 'alert' | 'info';

export interface TableNotice {
    type: EffectKind;
    title: string;
    x: number;
    grade: number;
    readonly entity?: Readonly<Pick<MachineToken, 'id' | 'kind' | 'quality'>>;
}

/** 物资以宝物币的形式直接上台，入库沿用原养成属性，不参与库存币开奖。 */
export const treasures = [
    { key: 'sword', name: '青霄剑', reward: '武器 +1 · 灵力 +3%', color: '#73fff1' },
    { key: 'elixir', name: '金丹', reward: '材料 +3 · 城墙 +3', color: '#ffaf73' },
    { key: 'gourd', name: '玉葫芦', reward: '装备 +1 · 城墙 +4', color: '#a3ff90' },
    { key: 'scroll', name: '雷法卷', reward: '钻石 +3', color: '#d6aeff' }
];
const opening = ['elixir', 'scroll', 'sword', 'gourd', 'elixir', 'scroll'];
const sizes = [1, 2, 3, 5];
const limits = [1, 50, 100, 150];
const smallCounts = [8, 10, 12, 14, 16];
const delays = [0, 24, 48, 72];

/** 单机机台以 60 Hz 固定步为唯一时钟。扣款、逐币触发、逐件入库分别有唯一编号。 */
export class CoinTable {
    data = new TableSave();
    held = false;
    settling = false;
    dirty = false;
    onNotice: (message: TableNotice) => void = () => {};
    private input: MachineStep = { front: 0, wall: 0, lane: 4, magnetWidth: 0, netX: -105 };
    private aimedLane = -1;
    private tapped = false;
    private blocked = false;
    private roundCoins = 0;
    roundLimit = 0;

    constructor(readonly player: Journey, private readonly world: TableWorld, resume?: CoinSave, seed = Date.now()) {
        if (resume) {
            this.restore(resume);
            return;
        }
        this.data.seed = seed >>> 0;
        const start: Entity[] = [];
        for (let i = 0; i < 30; i++) {
            start.push(this.token('seed', 1));
        }
        for (const kind of opening) {
            start.push(this.token('welcome', 1, kind));
        }
        world.seed(start);
        this.dirty = true;
    }

    /** 登入和调试读档共用。保留业务引用和输入配置，仅续发已授权的组。 */
    public restore(save: CoinSave): void {
        this.held = false;
        this.settling = false;
        this.tapped = false;
        this.blocked = false;
        this.aimedLane = -1;
        this.roundCoins = 0;
        this.dirty = false;
        // 事件、待发币和活动物体会原地变化，重放不能污染作为起点的原始存档。
        this.data = Object.assign(new TableSave(), JSON.parse(JSON.stringify(save.state)));
        this.input = { ...save.physics.motion };
        this.world.restore(save.physics);
    }

    snapshot(): CoinSave {
        return { state: this.data, physics: this.world.snapshot() };
    }

    private random(): number {
        this.data.seed = (Math.imul(this.data.seed, 1664525) + 1013904223) >>> 0;
        return this.data.seed / 4294967296;
    }

    private token(source: string, quality: number, kind = 'coin', rare = false): Entity {
        const id = 'c' + (++this.data.serial);
        const token = { id, source, kind, quality, rare };
        this.data.live[id] = token;
        return token;
    }

    get maximum(): number {
        for (let i = limits.length - 1; i >= 0; i--) {
            if (this.player.coins >= limits[i]) {
                return sizes[i];
            }
        }
        return 0;
    }

    get doubleSeconds(): number {
        return Math.max(0, Math.ceil((this.data.doubleEnd - this.data.frame) / 60));
    }

    get towerBlocked(): boolean {
        return this.world.towerStanding || this.data.events.some(e =>
            e.key === 'tower'
        );
    }

    get physicalCount(): number {
        return this.world.count;
    }

    get canLeave(): boolean {
        return this.data.pending.length === 0 && !this.data.turn && !this.data.sweep && !this.data.events.length && !this.world.inFlight;
    }

    /** 切换倍率仅作用于下一组。 */
    changeGroup(): void {
        if (this.settling) {
            return;
        }
        const next = sizes.indexOf(this.data.group) + 1;
        if (next >= sizes.length || sizes[next] > this.maximum) {
            this.data.group = 1;
            if (this.maximum <= 1) {
                this.note('info', '库存达到 50 枚可切换双投');
            }
        } else {
            this.data.group = sizes[next];
        }
        this.dirty = true;
    }

    /** 点台面或拖动时指定下一组落点，不能改变已经扣款的同一组。 */
    aim(lane: number): void {
        if (this.settling || !Number.isFinite(lane)) {
            return;
        }
        this.aimedLane = Math.max(0, Math.min(9, Math.round(lane)));
        this.positionLane();
    }

    get targetLane(): number {
        return this.aimedLane >= 0 ? this.aimedLane : this.data.lane;
    }

    private positionLane(): void {
        const s = this.data;
        if (this.aimedLane < 0 || s.pending.length || s.turn) {
            return;
        }
        s.lane = this.aimedLane;
        if (s.lane === 0 || s.lane === 9) {
            s.direction = s.lane === 0 ? 1 : -1;
        }
    }

    press(): void {
        if (this.settling || this.held) {
            return;
        }
        this.held = true;
        this.tapped = this.player.coins > 0;
        this.authorize();
    }

    release(cancel = false): void {
        this.held = false;
        if (cancel) {
            this.tapped = false;
        }
        if (!this.tapped) {
            this.aimedLane = -1;
        }
    }

    /** 首版方案 B。剩余组与排队动作执行完再保存，双倍时间随台面一起冻结。 */
    drain(): void {
        this.release(true);
        this.settling = true;
        this.data.lightSlots.length = 0;
        this.data.lightEnd = Math.min(this.data.lightEnd, this.data.frame);
        for (const event of this.data.events) {
            event.start = Math.min(event.start, this.data.frame);
        }
    }

    private note(type: EffectKind, title: string, x = 0, grade = 0): void {
        this.onNotice({ type, title, x, grade });
    }

    private authorize(): void {
        const s = this.data;
        if (s.frame < s.nextGroup || s.pending.length || s.turn || this.blocked || this.settling) {
            return;
        }
        if (!this.maximum) {
            this.release();
            this.note('info', '战币不足 · 领取悬赏或挑战关卡');
            return;
        }
        s.group = Math.min(s.group, this.maximum);
        if (this.roundLimit > 0 && this.roundCoins + s.group > this.roundLimit) {
            this.blocked = true;
            return;
        }
        this.positionLane();
        this.tapped = false;
        if (!this.held) {
            this.aimedLane = -1;
        }
        this.player.coins -= s.group;
        this.player.addStock(0);
        this.roundCoins += s.group;
        s.groupId++;
        s.nextGroup = s.frame + 30;
        s.nextShot = s.frame;
        for (let i = 0; i < s.group; i++) {
            s.pending.push(this.token('stock', this.player.tier));
        }
        this.launch();
    }

    /** 判定时机是实际出膛。授权时只锁住库存、实体号、方向和币品。 */
    private launch(): void {
        const s = this.data;
        const token = s.pending.shift()!;
        this.world.shoot(token, s.lane);
        s.nextShot = s.frame + 23;
        if (!s.pending.length) {
            s.turn = 9;
            s.group = Math.min(s.group, this.maximum || 1);
        }
        this.player.shots++;
        this.note('cast', '', s.lane);
        if (this.player.shots === 5 && !s.firstGift) {
            s.firstGift = true;
            this.queue('gift', token.quality, 0);
            this.note('gift', '新手补给 · 10 枚战币落台');
        }
        if (this.player.shots % 12 === 0) {
            const drop = treasures[(this.player.shots / 12 - 1) % treasures.length];
            const item = this.token('relic', token.quality, drop.key);
            this.world.drop(item, (s.lane - 4.5) * 19, 202, 3.2);
            this.note('gift', drop.name + ' · 已落台');
        }
        const hits: number[] = [];
        for (let i = 0; i < lottery.length; i++) {
            const rule = lottery[i];
            const count = Math.min(rule.guarantee, s.pity[i] + 1);
            s.pity[i] = count;
            if (rule.key === 'tower' && this.towerBlocked) {
                continue;
            }
            if (count > rule.cooldown && (count >= rule.guarantee || this.random() < rule.chance)) {
                s.pity[i] = 0;
                s.triggers[i]++;
                hits.push(i);
            }
        }
        if (hits.length) {
            this.announce(hits, token.quality);
        }
        this.dirty = true;
    }

    /** 八格跑灯只控制演出时刻，直接类效果不等待跑灯。 */
    private announce(hits: number[], quality: number): void {
        const s = this.data;
        const slots = hits.filter(i =>
            i < 8
        );
        const grade = Math.max(...hits.map(i =>
            lottery[i].grade
        ));
        let delay = this.settling ? 0 : delays[grade];
        if (slots.length) {
            if (s.frame - s.lightStart <= 30 && s.lightEnd > s.frame) {
                delay = Math.max(0, s.lightEnd - s.frame);
                s.lightSlots = s.lightSlots.concat(slots);
            } else {
                s.lightStart = s.frame;
                s.lightEnd = s.frame + delay;
                s.lightSlots = slots;
            }
            s.lightSlots.sort((a, b) =>
                lottery[b].grade - lottery[a].grade
            );
        }
        for (const i of hits) {
            const key = lottery[i].key;
            if (key === 'double') {
                s.doubleEnd = s.frame + 720;
            } else {
                this.queue(key, quality, i < 8 ? delay : 0);
            }
        }
        const names = hits.map(i =>
            lottery[i].title
        );
        const title = names.length > 3 ? names.slice(0, 2).join(' + ') + '  等' + names.length + '项' : names.join(' + ');
        this.note('win', title, s.lane, grade);
        this.history('出膛  ' + title);
    }

    private queue(key: string, quality: number, delay: number): void {
        let left = 1;
        let kind = 'coin';
        if (key === 'rain' || key === 'gem') {
            left = 20 + 2 * (quality - 1);
        } else if (key === 'small') {
            left = smallCounts[quality - 1];
        } else if (key === 'gift') {
            left = 10;
        } else if (key === 'super') {
            left = 3;
            kind = this.random() < 0.9 - 0.05 * (quality - 1) ? 'equipment' : 'weapon';
        } else if (key === 'air') {
            const roll = this.random();
            kind = 'equipment';
            if (roll > 0.95) {
                kind = 'weapon';
            } else if (roll > 0.65) {
                kind = 'material';
            }
        }
        this.data.events.push({
            key, quality, left, kind,
            nextDrop: 0,
            age: -1,
            start: this.data.frame + delay,
            x: this.random() * 180 - 90,
            z: 222 + 55 * this.random(),
            token: ''
        });
    }

    /** 夹击和扫币先后互斥，其他事件可与其并行。 */
    private action(event: Performance, blocked: boolean): boolean {
        const s = this.data;
        if (s.frame < event.start || blocked) {
            return false;
        }
        const age = ++event.age;
        const q = event.quality;
        const key = event.key;
        if (age === 0 && key !== 'gift' && key !== 'small') {
            this.note('alert', key, event.x);
        }
        const t = age - (key === 'gift' || key === 'small' ? 0 : 18);
        if (t < 0) {
            return false;
        }
        if (key === 'wall') {
            const end = 234 + 18 * (q - 1);
            this.input.wall = Math.max(0, Math.min(1, t / 27, (end - t) / 27)) * 50;
            return t >= end;
        }
        if (key === 'sweep') {
            if (s.pushTick === 72 && !event.token) {
                s.sweep = true;
                event.token = 'busy';
            }
            if (event.token && !s.sweep) {
                this.queue('refill', q, 0);
                s.events[s.events.length - 1].left = 15 + 2 * (q - 1);
                return true;
            }
            return false;
        }
        if (key === 'magnet') {
            this.input.magnetWidth = Math.max(this.input.magnetWidth, 120 + (q - 1) * 7.5);
            return t + 1 >= 72 + (q - 1) * 6;
        }
        if (key === 'tower') {
            if (!t) {
                const tower: Entity[] = [];
                for (let i = 0; i < 24 + (q - 1) * 3; i++) {
                    tower.push(this.token(key, q));
                }
                this.world.tower(tower);
            }
            return t >= 240;
        }
        if (key === 'air' || key === 'super') {
            if (!t) {
                const drop = this.token(key, q, event.kind, key === 'super');
                event.token = drop.id;
                this.world.drop(drop, event.x, event.z, key === 'super' ? 3.8 : 3);
            }
            if (key === 'air') {
                return t >= 42;
            }
            if (t === 16 || t === 28 || t === 40) {
                this.world.shock(event.x, event.z, event.token, t === 16);
                this.note('alert', 'shock', event.x);
            }
            return t >= 73;
        }
        const refill = key === 'refill';
        let interval = refill ? 3.6 : 4.8;
        if (key === 'gem') {
            interval = 6;
        }
        if (t >= event.nextDrop) {
            const token = this.token(key, q, key === 'gem' ? 'diamond' : 'coin');
            this.world.drop(token, this.random() * 240 - 120, refill ? 47 : 155 + this.random() * 160, refill ? 2.1 : 4.2);
            event.left--;
            event.nextDrop += interval;
        }
        return !event.left;
    }

    private advanceBoard(): void {
        const s = this.data;
        const motion = this.input;
        motion.magnetWidth = 0;
        motion.wall = 0;
        let mechanical = false;
        for (let i = 0; i < s.events.length; i++) {
            const event = s.events[i];
            const exclusive = event.key === 'wall' || event.key === 'sweep';
            const finished = this.action(event, exclusive && mechanical);
            if (exclusive) {
                mechanical = true;
            }
            if (finished) {
                s.events.splice(i, 1);
                i--;
            }
        }
        const phase = s.pushTick++;
        if (phase < 72) {
            motion.front = 130 * phase / 72;
        } else if (s.sweep) {
            if (phase < 108) {
                motion.front = 130 + (phase - 72) * 2.5;
            } else {
                motion.front = 220 * Math.max(0, Math.min(1, (192 - phase) / 72));
            }
        } else {
            motion.front = 130 * Math.max(0, Math.min(1, (135 - phase) / 54));
        }
        if (s.pushTick >= (s.sweep ? 222 : 165)) {
            s.pushTick = 0;
            s.sweep = false;
        }
        motion.netX = 105 - Math.abs((s.frame % 420) - 210);
        motion.lane = s.lane;
        if (s.turn) {
            motion.lane += s.direction * (1 - s.turn / 9);
        }
        const hits = this.world.step(motion);
        for (const hit of hits) {
            this.receive(hit);
        }
    }

    private history(line: string): void {
        this.data.recent.unshift(line);
        this.data.recent.length = Math.min(6, this.data.recent.length);
    }

    /** 实体号只可从未结算变为已结算一次，重复回执不再入账。 */
    private receive(hit: MachineHit): void {
        const s = this.data;
        const token = s.live[hit.id];
        if (!token) {
            return;
        }
        delete s.live[hit.id];
        s.receipts++;
        const p = this.player;
        let label = '';
        const relic = treasures.findIndex(item =>
            item.key === token.kind
        );
        if (relic >= 0) {
            if (token.kind === 'sword') {
                p.weapons++;
            } else if (token.kind === 'elixir') {
                p.materials += 3;
            } else if (token.kind === 'gourd') {
                p.equipment++;
            } else {
                p.diamonds += 3;
            }
            label = treasures[relic].name + ' · ' + treasures[relic].reward;
        } else if (token.kind === 'coin') {
            const xp = Journey.xpValues[token.quality - 1] * (s.frame < s.doubleEnd ? 2 : 1);
            const previous = p.attack;
            p.gainXp(xp);
            p.landed++;
            label = '经验 +' + xp;
            if (hit.net) {
                p.points++;
                if (p.researchActive) {
                    p.medals += 2;
                }
                label += p.researchActive ? '  军械 +1 · 研究 +2' : '   军械 +1';
            }
            if (previous < p.attack) {
                this.note('gift', '全体英雄攻击 +' + (p.attack - previous));
            }
        } else if (token.kind === 'diamond') {
            p.diamonds++;
            label = '钻石 +1';
        } else if (token.kind === 'material') {
            p.materials++;
            label = '强化材料 +1';
        } else {
            if (token.kind === 'weapon') {
                p.weapons++;
                label = '武器 +1';
            } else {
                p.equipment++;
                label = '装备 +1';
            }
            if (token.rare) {
                p.rare++;
                label = '稀有' + label;
            }
        }
        // 以入库编号对应的实际物体生成提示。当前悬赏阶可能已经高于老币的品质。
        let title = label;
        if (token.kind === 'coin') {
            title = Journey.coinNames[token.quality - 1] + '战币 · ' + label;
        }
        let grade = token.kind === 'coin' ? 0 : 2;
        if (relic >= 0) {
            grade = 4 + relic;
            title = treasures[relic].name + '入库 · ' + treasures[relic].reward;
        }
        this.history(relic >= 0 ? title : '入库  ' + title);
        const entity = { id: token.id, kind: token.kind, quality: token.quality };
        this.onNotice({ type: 'collect', title, x: hit.x, grade, entity });
        this.dirty = true;
    }

    /** 固定步内先处理出膛，再结算台面。组间冷却与九帧换向均完成才开新组。 */
    update(dt: number): void {
        const s = this.data;
        s.remainder += Math.min(0.25, Math.max(0, dt));
        while (s.remainder + 1e-9 >= 1 / 60) {
            s.remainder -= 1 / 60;
            s.frame++;
            if (s.turn && --s.turn === 0) {
                s.lane += s.direction;
                if (s.lane === 9 || s.lane === 0) {
                    s.direction *= -1;
                }
            }
            if (this.blocked && this.canLeave) {
                this.blocked = false;
                this.roundCoins = 0;
            }
            if (s.pending.length && s.frame >= s.nextShot) {
                this.launch();
            } else if (this.held || this.tapped) {
                this.authorize();
            }
            this.advanceBoard();
        }
    }
}
