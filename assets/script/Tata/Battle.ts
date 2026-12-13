import { Player, Rules } from './Rules';
import { BattleDeck } from './BattleDeck';
import type { BattleSetup, Choice, FoeType, Height, Monster, Rank, SkillState, SpawnRow, Stage } from './Rules';

export type { BattleSetup, Choice, FoeType, School, SkillState } from './Rules';
export type Mode = 'ready' | 'fight' | 'choice' | 'pause' | 'win' | 'lose' | 'chest';

export interface Point {
    x: number;
    y: number;
    z: number;
}

export interface Gun {
    slot: number;
    ammo: number;
    clip: number;
    fire: number;
    cool: number;
    reload: number;
}

export interface Projectile extends Point {
    slot: number;
    dx: number;
    dy: number;
    dz: number;
    speed: number;
    age: number;
    aimX: number;
    aimY: number;
    left: number;
    power: number;
    heights: Height[];
    pierce: number;
    hits: number[];
}

export interface Foe extends Point {
    id: number;
    mid: Monster;
    type: FoeType;
    boss: boolean;
    name: string;
    rank: Rank;
    size: number;
    hp: number;
    maxHp: number;
    shield: number;
    maxShield: number;
    shieldBreak: number;
    damage: number;
    defense: number;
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
    weakTime: number;
    weakHp: number;
    weakMax: number;
    stun: number;
    /** 仅用于衔接失衡动作。旧档未记录时直接进入失衡保持段。 */
    staggerAt?: number;
    healingId: number | null;
    healTime: number;
    slow: number;
    poison: number;
    burning: number;
    dotTime: number;
    dotPower: number;
    summonWait: number;
}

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
    slot?: number;
}

interface Sword {
    to: Point;
    targetId: number;
    left: number;
    power: number;
}

interface Batch {
    row: SpawnRow;
    next: number;
    remaining: number;
}

const focal = 480 / Math.tan(37 * Math.PI / 180);
const pitchCos = Math.cos(0.079);
const pitchSin = Math.sin(0.079);
const gunOffsets = [0, -0.42, 0.42, -0.78, 0.78];

/** 可存档的数据与表现回调分开，保存对象间的关联只用局内编号。 */
class Session {
    p = new Player();
    mode: Mode = 'ready';
    setup: BattleSetup = { stage: 1 };
    deck = new BattleDeck({ stage: 1, seed: 0 });
    foes: Foe[] = [];
    guns: Gun[] = [];
    projectiles: Projectile[] = [];
    choices: Choice[] = [];
    chest: Choice[] = [];
    clock = 0;
    wave = 0;
    downed = 0;
    kills = 0;
    combo = 0;
    bestCombo = 0;
    headCombo = 0;
    headTime = 0;
    comboTime = 0;
    notice = '';
    noticeLength = 0;
    notifyTime = 0;
    auto = true;
    targetId: number | null = null;
    lockedId: number | null = null;
    lockedWeak = false;
    protected lockedHead = false;
    protected flights: Sword[] = [];
    protected batches: Batch[] = [];
    protected serial = 0;
    protected waveTime = 0;
    protected extra = 0;
    protected clearTime = 0;
}

/** 本地战斗裁定。每个逻辑步先结算飞弹和敌人，再处理失败、升级、宝箱及胜利。 */
export class Battle extends Session {
    readonly aimRect = Rules.aimRect;
    onSound: (id: string) => void = () => {};
    onEffect: (event: BattleEffect) => void = () => {};
    onCheckpoint: () => void = () => {};

    get stage(): Stage {
        return Rules.stages[this.setup.stage - 1];
    }

    get waveCount(): number {
        return this.stage.waves.length;
    }

    get waveName(): string {
        return '第 ' + (this.wave + 1) + '/' + this.waveCount + ' 波';
    }

    get total(): number {
        return this.stage.waves[this.wave] + this.extra;
    }

    get left(): number {
        return this.total - this.downed;
    }

    get seconds(): number {
        return this.clock;
    }

    get maxLevel(): number {
        return this.deck.limit;
    }

    get weaponName(): string {
        return this.deck.weapon.name;
    }

    get weaponLevel(): number {
        return this.deck.weaponLevel;
    }

    get skills(): SkillState[] {
        return this.deck.skills;
    }

    get needed(): number {
        return Rules.levels[this.p.level - 1] ?? 0;
    }

    get realm(): string {
        return 'Lv.' + this.p.level;
    }

    get nextRealm(): string {
        return 'Lv.' + (this.deck.round + 1);
    }

    /** 清理本局所有状态，不改动由场景安装的回调。 */
    reset(): void {
        Object.assign(this, new Session());
    }

    /** 战前配置按值锁定，重试也重新生成一把满弹中央枪。 */
    begin(setup: BattleSetup): void {
        if (!Number.isInteger(setup.stage) || !Rules.stages[setup.stage - 1]) {
            throw new Error('无效的关卡编号');
        }
        this.reset();
        this.setup = { ...setup, bans: (setup.bans ?? []).slice(0, 6) };
        this.deck = new BattleDeck(this.setup);
        this.p.maxHp = Math.max(1, Math.round(setup.wallHp ?? 100));
        this.p.hp = this.p.maxHp;
        this.p.power = Math.max(0.01, setup.power ?? 1);
        this.p.rate = Math.max(0.01, setup.rate ?? 1);
        this.syncBuild();
        this.mode = 'fight';
        this.startWave();
        this.onCheckpoint();
    }

    /** 只在局内保存。字典包含随机进度、武器、飞行物及已到账但尚未关闭的宝箱。 */
    snapshot(): string {
        const state = new Session();
        for (const key of Object.keys(state)) {
            Object.assign(state, { [key]: this[key as keyof Session] });
        }
        return JSON.stringify({ version: 2, state });
    }

    /** 执行中的关卡从暂停恢复，选择与宝箱直接恢复原面板，不重新发奖。 */
    restore(json: string): boolean {
        try {
            const data = JSON.parse(json);
            const state = data.state as Session;
            if (data.version !== 2 || !['fight', 'pause', 'choice', 'chest'].includes(state.mode)) {
                return false;
            }
            const stage = Rules.stages[state.setup.stage - 1];
            if (!stage || !stage.waves[state.wave] || !state.p.hp || !state.guns.length || state.guns.length !== state.deck.gunCount) {
                return false;
            }
            if (!Array.isArray(state.foes) || !Array.isArray(state.projectiles) || !Array.isArray(state.deck.skills)) {
                return false;
            }
            const restored = new Session();
            for (const key of Object.keys(restored)) {
                if (!Object.prototype.hasOwnProperty.call(state, key)) {
                    return false;
                }
                Object.assign(restored, { [key]: state[key as keyof Session] });
            }
            restored.deck = Object.assign(new BattleDeck(state.setup), state.deck);
            restored.p = Object.assign(new Player(), state.p);
            Object.assign(this, restored);
            if (this.mode === 'fight') {
                this.mode = 'pause';
            }
            return true;
        } catch {
            return false;
        }
    }

    /** 暂停只影响交战中的关卡。 */
    pause(): void {
        if (this.mode === 'fight') {
            this.mode = 'pause';
            this.onCheckpoint();
        }
    }

    /** 继续原剩余时间，所有计时器均使用战斗时间。 */
    proceed(): void {
        if (this.mode === 'pause') {
            this.mode = 'fight';
        }
    }

    /** 只确认当前一轮。连升时前一轮生效后才生成新的候选。 */
    choose(index: number, round = this.deck.round): boolean {
        const choice = this.choices[index];
        if (this.mode !== 'choice' || !choice || round !== this.deck.round || !this.deck.apply(choice)) {
            return false;
        }
        this.choices = [];
        this.syncBuild();
        this.notify('领悟 · ' + choice.name);
        this.onSound('jackpot');
        this.resumeRewards();
        return true;
    }

    /** 宝箱内容在打开时已经生效，继续只负责关闭。 */
    acceptChest(): void {
        if (this.mode === 'chest') {
            this.chest = [];
            this.resumeRewards();
        }
    }

    private resumeRewards(): void {
        this.mode = 'fight';
        if (!this.showRewards()) {
            this.onCheckpoint();
        }
    }

    private showRewards(): boolean {
        while (this.deck.pendingLevels > 0) {
            this.deck.pendingLevels--;
            this.choices = this.deck.offer();
            if (this.choices.length) {
                this.mode = 'choice';
                this.onSound('prize');
                this.onCheckpoint();
                return true;
            }
        }
        while (this.deck.pendingBoxes.length) {
            this.chest = this.deck.openBox();
            if (this.chest.length) {
                this.syncBuild();
                this.mode = 'chest';
                this.onSound('jackpot');
                this.onCheckpoint();
                return true;
            }
        }
        return false;
    }

    private syncBuild(): void {
        const clip = this.deck.weapon.clip;
        while (this.guns.length < this.deck.gunCount) {
            this.guns.push({ slot: this.guns.length, clip, ammo: clip, fire: 0, cool: 0, reload: 0 });
        }
        const swords = this.skills.find(skill =>
            skill.key === 'swords'
        );
        this.p.swords = swords?.level ?? 0;
        this.syncGun();
    }

    private syncGun(): void {
        const central = this.guns[0];
        this.p.clip = central.clip;
        this.p.ammo = central.ammo;
        this.p.reload = central.reload;
        this.p.fire = central.fire;
    }

    private notify(text: string, duration = 1.3): void {
        this.notice = text;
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

    /** 与竖屏三维相机使用相同的投影。逻辑原点在设计画布左上角。 */
    project(point: Point): { x: number, y: number } {
        const distance = 12 - point.z;
        const height = point.y - 2.25;
        const scale = focal / Math.max(0.045, distance * pitchCos - height * pitchSin);
        return { x: 270 + point.x * scale, y: 480 - (height * pitchCos + distance * pitchSin) * scale };
    }

    /** 鬼王弱点位于胸口，与普通头部命中区域分离。 */
    weakPoint(foe: Foe): Point {
        return { x: foe.x, y: foe.eye * 0.68, z: foe.z };
    }

    /** 锁定时按点击的头部、弱点或常规身体挂点跟踪。 */
    focusPoint(foe: Foe): Point {
        if (foe.id === this.lockedId && this.lockedWeak) {
            return this.weakPoint(foe);
        }
        const head = this.lockedId === foe.id && this.lockedHead;
        return { x: foe.x, y: foe.eye * (head ? 1 : 0.8), z: foe.z };
    }

    private inside(x: number, y: number): boolean {
        const box = this.aimRect;
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    }

    /** 手动或自动切换均清除临时点选。 */
    toggleAuto(): void {
        if (this.mode === 'fight') {
            this.unlock();
            this.auto = !this.auto;
            this.track();
        }
    }

    /** 直接瞄准和轮盘拖动共用边界，超出部分不累计。 */
    aim(x: number, y: number): void {
        if (this.mode !== 'fight') {
            return;
        }
        this.auto = false;
        this.unlock();
        this.p.crossX = this.clamp(x, this.aimRect.left, this.aimRect.right);
        this.p.crossY = this.clamp(y, this.aimRect.top, this.aimRect.bottom);
    }

    /** 拖动传入相对上一触点的逻辑像素差。 */
    drag(dx: number, dy: number): void {
        this.aim(this.p.crossX + dx, this.p.crossY + dy);
    }

    /** 松手只由交互层收起轮盘，准星和集火保持。 */
    release(): void {
    }

    /** 轻点只切换临时锁定，空点不清锁，弱点优先于主体。 */
    tap(x: number, y: number): boolean {
        if (this.mode !== 'fight' || !this.inside(x, y)) {
            return false;
        }
        let target: Foe | null = null;
        let score = Infinity;
        let weak = false;
        let head = false;
        for (const foe of this.foes) {
            if (!this.legal(foe, true)) {
                continue;
            }
            const point = this.project(this.weakPoint(foe));
            const radius = focal * foe.size / (12 - foe.z);
            if (foe.weakHp > 0 && this.inside(point.x, point.y) && Math.hypot(x - point.x, y - point.y) <= Math.max(25, radius * 0.36)) {
                target = foe;
                weak = true;
                head = false;
                break;
            }
            const focus = this.project({ x: foe.x, y: foe.eye * 0.8, z: foe.z });
            const eye = this.project({ x: foe.x, y: foe.eye, z: foe.z });
            const d = Math.hypot(x - focus.x, (y - focus.y) * 0.6) / Math.max(20, radius * 0.68);
            if (d <= 1 && d < score) {
                score = d;
                target = foe;
                head = this.inside(eye.x, eye.y) && Math.abs(y - eye.y) < radius * 0.22;
            }
        }
        if (!target) {
            return false;
        }
        this.lockedId = target.id;
        this.lockedHead = head;
        this.lockedWeak = weak;
        this.track();
        return true;
    }

    private unlock(): void {
        this.lockedId = null;
        this.targetId = null;
        this.lockedWeak = false;
        this.lockedHead = false;
    }

    private legal(foe: Foe, manual = false): boolean {
        const weapon = this.deck.weapon;
        if (foe.dead || foe.spawn > 0 || (!manual && foe.rank === 'barrel') || !weapon.heights.includes(Rules.monsters[foe.mid].height)) {
            return false;
        }
        if (Math.hypot(foe.x, 12 - foe.z) > weapon.range) {
            return false;
        }
        const point = this.project(this.focusPoint(foe));
        return this.inside(point.x, point.y);
    }

    private byId(id: number | null): Foe | undefined {
        return this.foes.find(foe =>
            foe.id === id
        );
    }

    /** 自动优先选正在进攻的目标，同距离时保留先生成者。 */
    private track(): void {
        let target = this.byId(this.lockedId);
        if (!target || !this.legal(target, true) || (this.lockedWeak && !target.weakHp)) {
            this.unlock();
            target = undefined;
        }
        if (!target && this.auto) {
            let best = Infinity;
            for (const foe of this.foes) {
                if (!this.legal(foe)) {
                    continue;
                }
                const priority = foe.attack > 0 || foe.windup > 0 || foe.weakTime > 0;
                const score = Math.hypot(foe.x, 12 - foe.z) - (priority ? 100 : 0);
                if (score < best) {
                    target = foe;
                    best = score;
                }
            }
        }
        if (target) {
            this.targetId = target.id;
            const focus = this.project(this.focusPoint(target));
            this.p.crossX = focus.x;
            this.p.crossY = focus.y;
        }
    }

    /** 以 60Hz 以内的小步推进；面板出现时立即停止本帧剩余逻辑。 */
    update(delta: number): void {
        let remaining = Math.min(0.075, delta);
        while (this.mode === 'fight' && remaining > 1e-9) {
            const dt = Math.min(remaining, 1 / 60);
            remaining -= dt;
            this.clock += dt;
            this.waveTime += dt;
            this.notifyTime = Math.max(0, this.notifyTime - dt);
            this.comboTime = Math.max(0, this.comboTime - dt);
            this.headTime = Math.max(0, this.headTime - dt);
            if (!this.headTime) {
                this.headCombo = 0;
            }
            if (!this.comboTime) {
                this.combo = 0;
            }
            this.p.guard = Math.max(0, this.p.guard - dt);
            this.p.rain = Math.max(0, this.p.rain - dt);
            this.p.shake *= Math.exp(-dt * 12);
            this.spawn();
            this.track();
            this.updateGuns(dt);
            this.updateBullets(dt);
            this.updateSkills(dt);
            this.updateFoes(dt);
            this.track();
            if (this.p.hp <= 0) {
                this.finish(false);
                return;
            }
            if (this.showRewards()) {
                return;
            }
            if (!this.left && !this.batches.length) {
                this.clearTime += dt;
                if (this.clearTime >= 0.42) {
                    if (this.wave + 1 >= this.waveCount) {
                        this.finish(true);
                    } else {
                        this.wave++;
                        this.startWave();
                    }
                }
            }
        }
    }

    private finish(win: boolean): void {
        this.mode = win ? 'win' : 'lose';
        this.choices = [];
        this.chest = [];
        this.deck.pendingLevels = 0;
        this.deck.pendingBoxes.length = 0;
        this.flights.length = 0;
        this.projectiles.length = 0;
        this.unlock();
        this.onSound(win ? 'victory' : 'lose');
    }

    private startWave(): void {
        this.foes.length = 0;
        this.waveTime = 0;
        this.downed = 0;
        this.extra = 0;
        this.clearTime = 0;
        this.batches = Rules.rows(this.stage, this.wave).map(row =>
            ({ row, next: row.delay, remaining: row.times })
        );
        this.spawn();
        this.track();
        this.notify(this.waveName);
        this.onSound('wave');
    }

    /** 每行独立判断首次延迟和间隔，出生位置按同批数量排开。 */
    private spawn(): void {
        for (let index = 0; index < this.batches.length;) {
            const batch = this.batches[index];
            const row = batch.row;
            if (batch.next > this.waveTime) {
                index++;
                continue;
            }
            for (let i = 0; i < row.count; i++) {
                const spread = (i - (row.count - 1) / 2) * 1.83;
                const jitter = row.times > 1 ? (this.deck.random() - 0.5) * 5.2 : 0;
                const z = row.z + (i % 2) * 2;
                this.place(row, row.x + spread + jitter, z);
            }
            batch.remaining--;
            if (batch.remaining > 0) {
                batch.next += row.interval;
                index++;
            } else {
                this.batches.splice(index, 1);
            }
        }
    }

    private place(row: SpawnRow, x: number, z: number): Foe {
        const stats = Rules.monsters[row.mid];
        const ratio = 1 + this.wave * this.stage.waveStep;
        const hp = Math.max(1, Math.round(row.hp * ratio));
        const boss = stats.rank === 'boss';
        let shield = 0;
        if (boss || stats.ai === 'armored') {
            shield = Math.ceil(hp * (boss ? 0.09 : 0.42));
        }
        const foe: Foe = {
            id: ++this.serial,
            mid: row.mid,
            type: stats.type,
            boss,
            name: stats.name,
            rank: stats.rank,
            x,
            y: 0,
            z,
            hp,
            maxHp: hp,
            shield,
            maxShield: shield,
            shieldBreak: 0,
            damage: Math.round(row.attack * ratio),
            defense: Math.round(row.defense * ratio),
            speed: row.speed * ratio,
            size: stats.size,
            top: stats.top,
            eye: stats.eye,
            phase: this.deck.random() * 20,
            walk: 0,
            hit: 0,
            dead: 0,
            attack: 0,
            wait: 0.65,
            spawn: this.waveTime === 0 ? 0 : 0.32,
            windup: 0,
            impulse: 0,
            curseCD: 1.15,
            curse: null,
            weakTime: 0,
            weakHp: 0,
            weakMax: 0,
            stun: 0,
            healingId: null,
            healTime: 0,
            slow: 0,
            burning: 0,
            poison: 0,
            dotTime: 0,
            dotPower: 0,
            summonWait: 2.25
        };
        this.foes.push(foe);
        if (foe.spawn) {
            this.ring(foe, foe.size * 1.28, '#ff9839');
        }
        if (foe.rank === 'summon') {
            this.extra++;
        }
        if (boss) {
            this.notify(foe.name + ' · 降临');
        }
        return foe;
    }

    /** 单枪独立扣除完整齐射所需弹量，弹量不足时保留余弹直至换弹结束。 */
    private updateGuns(dt: number): void {
        const weapon = this.deck.weapon;
        const count = weapon.count[this.weaponLevel - 1];
        for (const gun of this.guns) {
            gun.fire = Math.max(0, gun.fire - dt * 9);
            gun.cool = Math.max(0, gun.cool - dt);
            if (gun.reload > 0) {
                gun.reload += dt / weapon.reload;
                if (gun.reload < 1) {
                    continue;
                }
                gun.reload = 0;
                gun.ammo = gun.clip;
            }
            if (gun.cool > 1e-8) {
                continue;
            }
            const canFire = gun.ammo >= count;
            if (canFire) {
                gun.ammo -= count;
                gun.fire = 1;
                gun.cool = weapon.interval / this.p.rate;
                for (let i = 0; i < count; i++) {
                    this.shoot(gun, i - (count - 1) / 2);
                }
                this.onSound('shot');
            }
            if (!gun.ammo || !canFire) {
                gun.reload = 0.0001;
                if (!gun.slot) {
                    this.onSound('reload');
                }
            }
        }
        this.syncGun();
    }

    /** 各枪从自己的枪口射向同一锁定平面。伤害、弹道和穿透次数均在发射时固定。 */
    private shoot(gun: Gun, offset: number): void {
        const weapon = this.deck.weapon;
        const target = this.byId(this.targetId);
        const z = target?.z ?? -7;
        const u = (this.p.crossX - 270) / focal;
        const v = (480 - this.p.crossY) / focal;
        const factor = (12 - z) / (pitchCos + pitchSin * v);
        const to = { x: u * factor + offset * 0.21, y: 2.25 + (v * pitchCos - pitchSin) * factor, z };
        const x = gunOffsets[gun.slot];
        const dx = to.x - x;
        const dy = to.y - 1.65;
        const dz = z - 11.2;
        const len = Math.hypot(dx, dy, dz);
        const bullet: Projectile = {
            slot: gun.slot,
            x,
            y: 1.65,
            z: 11.2,
            dx: dx / len,
            dy: dy / len,
            dz: dz / len,
            speed: weapon.speed,
            age: 0,
            aimX: this.p.crossX,
            aimY: this.p.crossY,
            left: weapon.range,
            power: weapon.attack * this.p.power * (1 + 0.19 * (this.weaponLevel - 1)),
            heights: weapon.heights,
            pierce: weapon.pierce,
            hits: []
        };
        this.projectiles.push(bullet);
        this.onEffect({ kind: 'beam', slot: gun.slot, to, style: 'jade' });
    }

    /** 用深度平面扫过本步所有命中，先处理近处目标，同一子弹不会重复命中。 */
    private updateBullets(dt: number): void {
        const ordered = this.foes.slice().sort((a, b) =>
            b.z - a.z
        );
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const bullet = this.projectiles[i];
            const travel = Math.min(bullet.left, bullet.speed * dt);
            bullet.age += dt;
            bullet.left -= travel;
            for (const foe of ordered) {
                if (foe.dead || foe.spawn || !bullet.heights.includes(Rules.monsters[foe.mid].height)) {
                    continue;
                }
                const length = (foe.z - bullet.z) / bullet.dz;
                if (length < 0 || length > travel || bullet.hits.includes(foe.id)) {
                    continue;
                }
                const x = bullet.x + length * bullet.dx;
                const y = bullet.y + length * bullet.dy;
                const floor = foe.type === 'wisp' ? 0.9 : 0.18;
                if (Math.abs(foe.x - x) > foe.size * 0.57 || y < floor || y > foe.top) {
                    continue;
                }
                const point = { x, y, z: foe.z };
                const weak = foe.weakHp > 0 && Math.hypot(x - foe.x, y - this.weakPoint(foe).y) <= foe.size * 0.185;
                const head = !weak && foe.rank !== 'barrel' && y >= foe.eye * 0.94;
                this.damage(foe, bullet.power, point, head, weak, false);
                bullet.hits.push(foe.id);
                if (bullet.hits.length > bullet.pierce) {
                    bullet.left = 0;
                    break;
                }
            }
            if (bullet.left <= 0) {
                this.projectiles.splice(i, 1);
            } else {
                bullet.x += bullet.dx * travel;
                bullet.y += bullet.dy * travel;
                bullet.z += bullet.dz * travel;
            }
        }
    }

    /** 破盾、击破弱点与雷击共用中断流程，不能在失衡期间保留上次攻墙姿势。 */
    private stagger(foe: Foe, seconds: number): void {
        foe.staggerAt = this.clock;
        foe.stun = seconds;
        foe.walk = 0;
        foe.windup = 0;
        foe.attack = 0;
    }

    /** 独立弱点只扣部位生命；其余命中先结算防御与头部倍率，再消耗护盾。 */
    private damage(foe: Foe, raw: number, point: Point, head = false, weak = false, magic = true): void {
        if (foe.dead || foe.spawn) {
            return;
        }
        const base = Math.max(1, raw - foe.defense);
        const value = Math.round(base * (head ? Rules.headMultiplier : 1));
        foe.hit = 1;
        if (weak && foe.weakHp > 0) {
            foe.weakHp = Math.max(0, foe.weakHp - value);
            if (!foe.weakHp) {
                foe.weakTime = 0;
                foe.curse = null;
                this.stagger(foe, 2.1);
                this.notify('击破弱点 · 首领失衡');
                this.ring(foe, 4.5, '#80faff');
                if (this.lockedWeak && this.lockedId === foe.id) {
                    this.unlock();
                }
            }
        } else {
            if (head) {
                this.headCombo++;
                this.headTime = Rules.headWindow;
            }
            const blocked = Math.min(value, foe.shield);
            foe.shield -= blocked;
            if (blocked && !foe.shield) {
                foe.shieldBreak = 0.45;
                this.stagger(foe, 0.78);
                this.ring(foe, 3.6, '#8fd7ff');
            }
            foe.hp = Math.max(0, foe.hp - value + blocked);
        }
        this.onEffect({
            kind: 'hit',
            to: point,
            target: foe,
            value,
            crit: head || weak,
            dead: !foe.hp,
            magic
        });
        if (foe.hp) {
            this.onSound(head || weak ? 'crit' : 'hit');
            return;
        }
        foe.dead = 0.001;
        foe.walk = 0;
        foe.stun = 0;
        foe.attack = 0;
        foe.windup = 0;
        foe.weakHp = 0;
        foe.weakTime = 0;
        foe.healingId = null;
        if (foe.rank === 'barrel') {
            this.ring(foe, 5.5, '#ff8d25');
            for (const other of this.foes) {
                if (!other.dead && Math.hypot(other.x - foe.x, other.z - foe.z) < 5.5) {
                    this.damage(other, 175 * this.p.power, this.focusPoint(other));
                }
            }
            return;
        }
        this.onSound('kill');
        this.kills++;
        this.downed++;
        this.combo++;
        this.comboTime = Rules.killWindow;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.p.xp += Rules.monsters[foe.mid].xp;
        while (this.needed && this.p.xp >= this.needed) {
            this.p.xp -= this.needed;
            this.p.level++;
            this.deck.pendingLevels++;
        }
        this.deck.rollBox(foe.mid, this.wave + 1);
    }

    /** 技能按各自冷却自动触发。没有合法目标时不消耗冷却。 */
    private updateSkills(dt: number): void {
        for (let i = this.flights.length - 1; i >= 0; i--) {
            const flight = this.flights[i];
            const target = this.byId(flight.targetId);
            if (!target || target.dead) {
                this.flights.splice(i, 1);
                continue;
            }
            flight.to.x = target.x;
            flight.to.z = target.z;
            flight.left -= dt;
            if (flight.left <= 0) {
                this.damage(target, flight.power, flight.to);
                this.flights.splice(i, 1);
            }
        }
        for (const skill of this.skills) {
            skill.cool = Math.max(0, skill.cool - dt);
            if (skill.cool > 0) {
                continue;
            }
            const live = this.foes.filter(foe =>
                !foe.dead && !foe.spawn && foe.rank !== 'barrel'
            );
            if (!live.length) {
                continue;
            }
            live.sort((a, b) =>
                b.z - a.z
            );
            if (this.cast(skill, live)) {
                skill.cool = skill.duration;
            }
        }
    }

    private cast(skill: SkillState, targets: Foe[]): boolean {
        const source = Rules.skills.find(config =>
            config.key === skill.key
        )!;
        const level = skill.level;
        const scale = (1 + 0.28 * (level - 1)) * (level === 6 ? 1.5 : 1);
        const power = source.power * scale * this.p.power;
        const count = Math.min(targets.length, 2 + level);
        const first = targets[0];
        switch (skill.key) {
            case 'swords':
                for (let index = 0; index < level; index++) {
                    const foe = targets[index % targets.length];
                    const to = this.focusPoint(foe);
                    const duration = 0.18 + (12 - foe.z) * 0.004;
                    this.flights.push({ to, left: duration, targetId: foe.id, power });
                    this.onEffect({ kind: 'sword', index, to, target: foe, duration });
                }
                break;
            case 'guard':
                if (first.z < 2 && !targets.some(foe =>
                    foe.weakTime > 0
                )) {
                    return false;
                }
                this.p.guard = 1.65 * scale;
                this.onSound('dash');
                this.ring({ x: 0, y: 0.1, z: 12 }, 15, '#72ffde');
                break;
            case 'heal':
                if (this.p.hp >= this.p.maxHp) {
                    return false;
                }
                this.p.hp = Math.min(this.p.maxHp, this.p.hp + Math.ceil(source.power * scale));
                this.ring({ x: 0, y: 0.1, z: 12 }, 12, '#aaff95');
                break;
            case 'orb':
            case 'rain':
                if (skill.key === 'rain') {
                    this.p.rain = 0.6;
                    this.onSound('rain');
                }
                for (let i = 0; i < count; i++) {
                    const foe = targets[i];
                    const to = this.focusPoint(foe);
                    const from = { x: to.x + 1.9, y: to.y + 6, z: to.z - 0.5 };
                    this.onEffect({ kind: 'beam', from, to, style: skill.key === 'rain' ? 'rain' : 'jade' });
                    this.damage(foe, power, to);
                }
                break;
            case 'chain':
                this.chain(targets, power, count);
                break;
            case 'storm':
            case 'talisman': {
                const elite = targets.find(foe =>
                    foe.boss || foe.rank === 'elite'
                );
                const foe = elite ?? first;
                const to = this.focusPoint(foe);
                this.onEffect({ kind: 'beam', from: { x: foe.x, y: 10, z: foe.z }, to, style: 'arc' });
                if (skill.key === 'storm' && !foe.boss) {
                    this.stagger(foe, 1.2);
                }
                const shieldDamage = skill.key === 'talisman' ? foe.shield : 0;
                this.damage(foe, power + shieldDamage, to);
                break;
            }
            default:
                return this.area(skill.key, targets, power);
        }
        return true;
    }

    private chain(targets: Foe[], power: number, count: number): void {
        let previous: Point = { x: 0, y: 1.8, z: 10.5 };
        for (let i = 0; i < count; i++) {
            const foe = targets.shift()!;
            const to = this.focusPoint(foe);
            this.onEffect({ kind: 'beam', from: previous, to, style: 'arc' });
            this.damage(foe, power, to);
            previous = to;
            targets.sort((a, b) =>
                Math.hypot(a.x - to.x, a.z - to.z) - Math.hypot(b.x - to.x, b.z - to.z)
            );
        }
    }

    private area(key: string, targets: Foe[], power: number): boolean {
        const center = key === 'meteor' ? targets[targets.length - 1] : targets[0];
        let used = false;
        for (const foe of targets) {
            const distance = Math.hypot(foe.x - center.x, foe.z - center.z);
            if (key === 'lance') {
                if (Math.abs(foe.x - center.x) > 1.25) {
                    continue;
                }
            } else if (key === 'thorns') {
                if (foe.z < 3) {
                    continue;
                }
            } else if (distance > 4.7) {
                continue;
            }
            used = true;
            if (key === 'frost') {
                foe.slow = 2.5;
            } else if (key === 'poison' || key === 'fire') {
                if (key === 'fire') {
                    foe.burning = 2.1;
                } else {
                    foe.poison = 3.1;
                }
                foe.dotPower = Math.max(foe.dotPower, power * 0.55);
            } else if ((key === 'wind' || key === 'meteor') && !foe.boss) {
                foe.impulse = 2.3;
                foe.windup = 0;
            } else if (key === 'vortex' && !foe.boss) {
                foe.x += (center.x - foe.x) * 0.6;
                foe.z += (center.z - foe.z) * 0.6;
            }
            this.damage(foe, power, this.focusPoint(foe));
        }
        if (used) {
            const hot = key === 'fire' || key === 'blast' || key === 'meteor';
            this.ring(center, 4.7, hot ? '#ffac42' : '#69eaf4');
        }
        return used;
    }

    private hurt(amount: number): void {
        if (this.p.guard > 0 || this.p.hp <= 0) {
            return;
        }
        this.p.hp = Math.max(0, this.p.hp - amount);
        this.p.shake = 0.055;
        this.onEffect({ kind: 'hurt', to: { x: 0, y: 0.24, z: 12 }, value: amount });
        this.onSound('hurt');
    }

    /** 行为按失衡、首领技能、治疗、普通攻墙顺序执行。 */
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
            foe.spawn = Math.max(0, foe.spawn - dt);
            foe.y = -foe.top * Math.pow(foe.spawn / 0.32, 2);
            foe.hit = Math.max(0, foe.hit - dt * 6);
            foe.shieldBreak = Math.max(0, foe.shieldBreak - dt);
            foe.attack = Math.max(0, foe.attack - dt * 3.5);
            if (foe.spawn || foe.rank === 'barrel') {
                continue;
            }
            foe.slow = Math.max(0, foe.slow - dt);
            foe.burning = Math.max(0, foe.burning - dt);
            foe.poison = Math.max(0, foe.poison - dt);
            if (foe.burning || foe.poison) {
                foe.dotTime -= dt;
                if (foe.dotTime <= 0) {
                    foe.dotTime += 0.5;
                    this.damage(foe, foe.dotPower, this.focusPoint(foe));
                }
            }
            if (foe.dead) {
                continue;
            }
            const ai = Rules.monsters[foe.mid].ai;
            foe.wait -= dt;
            foe.stun = Math.max(0, foe.stun - dt);
            if (foe.stun > 0) {
                continue;
            }
            if (ai === 'boss') {
                this.bossSpell(foe, dt);
                if (foe.weakTime > 0) {
                    continue;
                }
            } else if (ai === 'heal') {
                this.heal(foe, dt);
            }
            this.advance(foe, dt);
            this.separate(foe, i, dt);
        }
        for (const foe of this.foes) {
            const reach = Rules.monsters[foe.mid].reach;
            foe.z = this.clamp(foe.z, -17.8, 12 - reach);
            const width = (12 - foe.z) * 0.4 - foe.size * 0.49;
            foe.x = this.clamp(foe.x, -width, width);
        }
    }

    /** 首次蓄能尽早展示机制，后续每十二秒触发；命中在同帧到期检查之前结算。 */
    private bossSpell(foe: Foe, dt: number): void {
        foe.summonWait -= dt;
        if (foe.summonWait <= 0) {
            foe.summonWait = 7;
            const summons = this.foes.filter(other =>
                other.rank === 'summon' && !other.dead
            );
            const row = Rules.row(this.stage, 'spawn', 0, 0, 1, 1, foe.x, foe.z);
            for (let i = 0; i < Math.min(2, 4 - summons.length); i++) {
                this.place(row, foe.x + (i ? 1.8 : -1.8), foe.z + 0.5);
            }
        }
        foe.curseCD -= dt;
        if (foe.curseCD <= 0) {
            foe.weakTime = Rules.weakWindow;
            foe.weakMax = Math.ceil(foe.maxHp * Rules.weakRatio);
            foe.weakHp = foe.weakMax;
            foe.curseCD = 12;
            foe.windup = 0;
            this.notify('点选红框 · 击破弱点', 2.4);
        }
        if (foe.weakTime > 0) {
            foe.weakTime = Math.max(0, foe.weakTime - dt);
            foe.curse = foe.weakTime;
            if (foe.weakTime === 0) {
                foe.weakHp = 0;
                foe.curse = null;
                this.ring(foe, 8, '#ff5c27');
                this.hurt(foe.damage);
            }
        }
    }

    /** 治疗连线只在源和目标均存活时有效。 */
    private heal(source: Foe, dt: number): void {
        source.healTime -= dt;
        if (source.healTime > 0) {
            return;
        }
        source.healTime = 0.65;
        let target: Foe | null = null;
        for (const foe of this.foes) {
            if (foe === source || foe.dead || foe.spawn || foe.rank === 'barrel' || foe.hp === foe.maxHp) {
                continue;
            }
            if (!target || foe.hp / foe.maxHp < target.hp / target.maxHp) {
                target = foe;
            }
        }
        source.healingId = target?.id ?? null;
        if (target) {
            target.hp = Math.min(target.maxHp, target.hp + Math.ceil(target.maxHp * 0.016));
        }
    }

    private advance(foe: Foe, dt: number): void {
        if (foe.impulse > 0) {
            const impulse = Math.min(dt * 17, foe.impulse);
            foe.z -= impulse;
            foe.impulse -= impulse;
            return;
        }
        const stats = Rules.monsters[foe.mid];
        const dx = -foe.x;
        const dz = 12 - foe.z;
        const distance = Math.hypot(dx, dz);
        if (foe.windup > 0) {
            foe.windup = Math.max(0, foe.windup - dt);
            if (!foe.windup) {
                foe.attack = 1;
                foe.wait = foe.boss ? 1.8 : 1.45;
                if (distance < stats.reach + 0.9) {
                    this.hurt(foe.damage);
                }
            }
        } else if (distance < stats.reach + 0.36 && foe.wait <= 0) {
            foe.windup = Rules.windupSeconds(foe.mid);
        } else if (foe.attack === 0 && dz > stats.reach + 0.0001) {
            // 城墙是平面。偏离中轴的怪物到墙即停，避免横向挤向中心并在收招时踏步。
            const speed = foe.speed * (foe.slow ? 0.35 : 1);
            const step = Math.min(speed * dt, (dz - stats.reach) * distance / dz);
            foe.x += dx / distance * step;
            foe.z += dz / distance * step;
            foe.walk = 1;
        }
    }

    private separate(foe: Foe, index: number, dt: number): void {
        for (let j = index - 1; j >= 0; j--) {
            const other = this.foes[j];
            if (other.dead || other.rank === 'barrel' || other.spawn) {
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
