import { Rules } from './Rules';

/** 单机养成数据。机台收益跨关保留，战斗只读取开战时的快照。 */
export class Journey {
    stage = 1;
    hero = 0;
    weapon = 0;
    pet = 0;
    suit = 0;
    bans: string[] = [];
    coins = 160;
    stockLimit = 180;
    diamonds = 0;
    materials = 0;
    equipment = 0;
    weapons = 0;
    rare = 0;
    level = 1;
    xp = 0;
    node = 0;
    attack = 0;
    shots = 0;
    landed = 0;
    points = 0;
    medals = 0;
    paidBonus = 0;
    attempts = 0;
    settled = 0;
    lastResult: null | { won: boolean; stage: number; kills: number; seconds: number; reward: string } = null;
    lowFx = false;
    period = -1;
    researchActive = false;
    refillAt = 0;

    /** 演示赛季采用东八区自然周，周末同时开放第二期。 */
    refresh(now = Date.now()): void {
        const days = Math.floor((now + 28800000) / 86400000) + 3;
        const week = Math.floor(days / 7);
        if (week > this.period) {
            this.period = week;
            this.points = 0;
            this.medals = 0;
        }
        this.researchActive = days % 7 >= 5;
    }

    /** 单机兜底补给，耗尽后允许领取，防止原型无币时卡死。 */
    refill(now = Date.now()): boolean {
        if (this.coins > 0 || this.refillAt > now) {
            return false;
        }
        this.refillAt = now + 60000;
        this.addStock(30);
        return true;
    }
    static readonly heroes = ['陆离', '白芷', '凌霜'];
    static readonly pets = ['灵狐', '玄龟', '朱雀'];
    static readonly weapons = ['苍龙印', '赤焰铳', '破军弩'];
    static readonly suits = ['金刚套', '逐风套', '烈阳套'];
    static readonly coinNames = ['铜', '银', '金', '紫', '赤'];
    static readonly xpValues = [10, 15, 20, 30, 50];

    get need(): number {
        return 200 + (this.level - 1) * 60;
    }

    get tier(): number {
        return Math.min(5, 1 + this.paidBonus);
    }

    get banLimit(): number {
        return Math.min(6, 2 + this.paidBonus);
    }

    /** 悬赏阶取已领档位，升阶只影响下一组和新触发的事件。 */
    get bounty(): number {
        const thresholds = [15, 45, 95, 175, 300];
        return thresholds[Math.min(this.paidBonus, 4)];
    }

    claim(): boolean {
        if (this.paidBonus >= 5 || this.shots < this.bounty) {
            return false;
        }
        this.paidBonus++;
        this.addStock(30);
        this.diamonds += 5;
        return true;
    }

    reserve = 0;

    /** 满仓的赠币暂留仓库，开组前后自动补入。 */
    addStock(amount: number): void {
        this.reserve += amount;
        const accepted = Math.min(this.reserve, this.stockLimit - this.coins);
        this.reserve -= accepted;
        this.coins += accepted;
    }

    /** 25%、50%、75% 节点各加 2，整级另加 4，按跨越顺序结算。 */
    gainXp(amount: number): void {
        this.xp += amount;
        while (true) {
            while (this.node < 3 && this.xp * 4 >= this.need * (this.node + 1)) {
                this.attack += 2;
                this.node++;
            }
            if (this.xp < this.need) {
                return;
            }
            this.xp -= this.need;
            this.level++;
            this.attack += 4;
            this.node = 0;
        }
    }

    /** 战前搭配与仓库收益换算为本局初始参数。 */
    setup() {
        const wallHp = 120 + (this.hero === 1 ? 42 : 0) + (this.pet === 1 ? 35 : 0) + (this.suit === 0 ? 30 : 0) + 2 * (this.level - 1) + 4 * this.equipment + this.materials;
        const power = 1 + (this.hero === 0 ? 0.15 : 0) + (this.pet === 2 ? 0.12 : 0) + (this.suit === 2 ? 0.15 : 0) + (this.attack + 4 * this.rare + 3 * this.weapons) / 100;
        const rate = 1 + (this.hero === 2 ? 0.15 : 0) + (this.pet === 0 ? 0.1 : 0) + (this.suit === 1 ? 0.12 : 0);
        return {
            stage: this.stage,
            hero: Journey.heroes[this.hero],
            pet: Journey.pets[this.pet],
            weapon: Journey.weapons[this.weapon],
            quality: 4 + this.weapon,
            wallHp,
            power,
            rate,
            bans: this.bans.slice(),
            seed: (Date.now() ^ (this.attempts * 13477)) >>> 0
        };
    }

    /** 仅对当前挑战发奖。同一战斗号重复回调不再推进关卡。 */
    finish(id: number, won: boolean, kills: number, seconds: number): boolean {
        if (id !== this.attempts || id <= this.settled || !Rules.stages[this.stage - 1]) {
            return false;
        }
        this.settled = id;
        const stage = this.stage;
        const boss = Rules.stages[stage - 1].boss;
        let reward = '关卡进度已保留，可免费重试';
        if (won) {
            this.stage++;
            this.addStock(boss ? 60 : 20);
            reward = '首通  战币 +20';
            if (boss) {
                this.diamonds += 10;
                reward += '    章末  战币 +40 · 钻石 +10';
            }
        }
        this.lastResult = { won, kills, seconds, stage, reward };
        return true;
    }
}
