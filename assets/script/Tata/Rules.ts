export type FoeType = 'grunt' | 'oni' | 'wisp';
export type School = 'fire' | 'sword' | 'spell' | 'life';
export type Rank = 'normal' | 'elite' | 'boss' | 'summon' | 'barrel';
export type Height = 'ground' | 'low' | 'high';
export type Monster = 'soldier' | 'ghost' | 'charger' | 'shield' | 'healer' | 'lord' | 'spawn' | 'barrel';

export interface BattleSetup {
    stage: number;
    hero?: string;
    weapon?: string;
    pet?: string;
    quality?: number;
    wallHp?: number;
    power?: number;
    rate?: number;
    bans?: string[];
    seed?: number;
}

export interface Choice {
    key: string;
    name: string;
    school: School;
    label: string;
    info: string;
    icon: string;
    before: string;
    after: string;
    rank: number;
    value: number;
    kind: 'weapon' | 'guns' | 'skill';
    max: number;
    awakened: boolean;
}

export interface SkillState {
    key: string;
    name: string;
    icon: string;
    school: School;
    level: number;
    cool: number;
    duration: number;
}

/** 局外装备只在开局读取一次。弹量和换弹进度由中央枪同步给主界面。 */
export class Player {
    readonly x = 0;
    readonly z = 12;
    hp = 100;
    maxHp = 100;
    clip = 24;
    ammo = 24;
    fire = 0;
    rate = 1;
    power = 1;
    guard = 0;
    rain = 0;
    reload = 0;
    shake = 0;
    swords = 0;
    level = 1;
    xp = 0;
    crossX = 270;
    crossY = 480;
}

export class Skill {
    constructor(readonly key: string, readonly name: string, readonly school: School, readonly icon: string, readonly info: string, readonly interval: number, readonly power: number, readonly weight = 10) {
    }
}

export class Weapon {
    constructor(readonly name: string, readonly quality: number, readonly clip: number, readonly reload: number, readonly interval: number, readonly attack: number, readonly count: number[], readonly pierce: number, readonly speed: number, readonly range: number, readonly fit: string[], readonly heights: Height[] = ['ground', 'low', 'high']) {
    }
}

type Formation = 'flock' | 'flank' | 'shield' | 'cross' | 'healer' | 'rush' | 'swarm' | 'column';

// 空中、冲锋的占比，前排数量，首波持续出兵秒数，后续每批山魈数量。
const formations = {
    flock:  { air: 0.51, charge: 0.09, front: 3, span: 5.1, width: 1 },
    flank:  { air: 0.20, charge: 0.28, front: 3, span: 5.3, width: 1 },
    shield: { air: 0.18, charge: 0.08, front: 3, span: 5.5, width: 2 },
    cross:  { air: 0.25, charge: 0.23, front: 4, span: 5.4, width: 1 },
    healer: { air: 0.32, charge: 0.12, front: 4, span: 5.2, width: 1 },
    rush:   { air: 0.13, charge: 0.38, front: 3, span: 5.6, width: 2 },
    swarm:  { air: 0.17, charge: 0.14, front: 5, span: 5.2, width: 3 },
    column: { air: 0.11, charge: 0.14, front: 3, span: 5.7, width: 1 }
};

export class Stage {
    constructor(readonly id: number, readonly name: string, readonly waves: number[], readonly boss: boolean, readonly scale: number, readonly waveStep: number, readonly formations: Formation[] = [], readonly hint = '') {
    }
}

/** 怪物类型只定义行为、表现、经验和合法目标标签。基础属性来自每批刷怪行。 */
export class MonsterType {
    constructor(readonly name: string, readonly type: FoeType, readonly rank: Rank, readonly height: Height, readonly xp: number, readonly size: number, readonly top: number, readonly eye: number, readonly reach: number, readonly ai: string) {
    }
}

export class SpawnRow {
    constructor(readonly mid: Monster, readonly hp: number, readonly attack: number, readonly defense: number, readonly speed: number, readonly delay: number, readonly interval: number, readonly count: number, readonly times: number, readonly x: number, readonly z: number) {
    }
}

export class ChestRule {
    constructor(readonly rank: Rank, readonly priority: number, readonly chance: number, readonly weights: number[], readonly mid?: Monster, readonly wave?: number) {
    }
}

export interface Guide {
    round: number;
    slot: number;
    select: string;
    fallback: string;
}

/** 表内为本地可玩示例。表引用与时序校验独立于场景和资源加载。 */
export class Rules {
    static readonly chapters = ['云阙初试', '赤枫妖潮', '寒山飞雪', '青篁迷阵', '雷泽惊变', '落日金沙', '寒月照关', '赤焰焚城', '星河夜渡', '金阙朝霞'];
    static readonly stages = [
        new Stage(1, '溪桥', [10, 14, 18], false, 1, 0.1),
        new Stage(2, '竹林', [12, 16, 22], false, 1.18, 0.11),
        new Stage(3, '云阙关', [14, 18, 23], true, 1.27, 0.12),
        new Stage(4, '赤枫渡', [13, 16, 20, 24], false, 1.47, 0.1),
        new Stage(5, '焚天栈道', [15, 20, 24, 28], false, 1.65, 0.11),
        new Stage(6, '镇妖台', [15, 21, 25, 30], true, 1.76, 0.12),
        new Stage(7, '霜桥', [13, 19, 24, 29], false, 1.58, 0.09, ['flock', 'flank', 'shield', 'flock'], '幽火从外侧绕入，留意空中目标'),
        new Stage(8, '雪松径', [14, 19, 25, 31], false, 1.66, 0.1, ['flank', 'cross', 'rush', 'flank'], '先锋分批冲阵，先扫清近敌'),
        new Stage(9, '玄冰关', [15, 20, 25, 30], true, 1.73, 0.085, ['flock', 'column', 'shield', 'flank'], '盾将护送鬼王，及时转火弱点'),
        new Stage(10, '竹海', [14, 18, 23, 27, 30], false, 1.63, 0.08, ['column', 'column', 'flock', 'swarm', 'column'], '山魈排成长列，贯穿更容易命中'),
        new Stage(11, '翠影坡', [15, 20, 26, 31], false, 1.8, 0.09, ['cross', 'flank', 'healer', 'cross'], '两翼同时来袭，先清冲锋先锋'),
        new Stage(12, '听风台', [15, 19, 24, 31], true, 1.9, 0.1, ['column', 'healer', 'flock', 'cross'], '引魂使藏在后排，点选集火'),
        new Stage(13, '引雷谷', [15, 20, 24, 29], false, 1.81, 0.09, ['rush', 'flock', 'rush', 'swarm'], '短波密集冲锋，注意换弹空隙'),
        new Stage(14, '惊蛰渡', [14, 20, 24, 28, 30], false, 1.9, 0.08, ['flock', 'swarm', 'flock', 'healer', 'flock'], '幽火成群出现，群攻技能更有效'),
        new Stage(15, '紫电门', [16, 22, 26, 32], true, 2.01, 0.1, ['flank', 'flock', 'healer', 'rush'], '先锋与鬼王交替施压，留意红框'),
        new Stage(16, '落霞滩', [16, 20, 24, 30], false, 1.94, 0.09, ['swarm', 'swarm', 'column', 'cross'], '成群山魈靠近火药桶时引爆'),
        new Stage(17, '金砂岭', [15, 19, 23, 27, 32], false, 2.01, 0.08, ['shield', 'column', 'shield', 'swarm', 'shield'], '披甲鬼将先行，破盾可打断进攻'),
        new Stage(18, '长明塔', [16, 20, 25, 29, 31], true, 2.1, 0.08, ['swarm', 'cross', 'column', 'shield', 'healer'], '注意高空治疗，别让鬼王回满生命'),
        new Stage(19, '月下潭', [14, 19, 24, 29, 31], false, 1.97, 0.085, ['flock', 'healer', 'flock', 'flank', 'flock'], '低空幽火掩护引魂使，先断治疗'),
        new Stage(20, '寒鸦岭', [15, 21, 27, 33], false, 2.13, 0.095, ['cross', 'flock', 'rush', 'flank'], '两翼突进后还有一队先锋'),
        new Stage(21, '望月关', [16, 21, 26, 30, 33], true, 2.16, 0.085, ['flock', 'healer', 'cross', 'flank', 'shield'], '末波重甲压阵，鬼王蓄力时点红框'),
        new Stage(22, '熔火道', [16, 21, 26, 32], false, 2.08, 0.1, ['rush', 'rush', 'swarm', 'cross'], '先锋连冲，中路火药桶可以解围'),
        new Stage(23, '赤砂城', [15, 19, 23, 28, 32], false, 2.16, 0.085, ['swarm', 'shield', 'column', 'swarm', 'shield'], '用桶清杂兵，留出火力破盾'),
        new Stage(24, '烬火台', [15, 20, 25, 29, 34], true, 2.23, 0.085, ['cross', 'flank', 'healer', 'rush', 'swarm'], '冲锋夹着治疗，选择优先目标'),
        new Stage(25, '星河渡', [16, 21, 24, 28, 33], false, 2.14, 0.085, ['flock', 'column', 'flock', 'healer', 'cross'], '空中与地面交错，留意两翼'),
        new Stage(26, '天璇峰', [16, 21, 26, 30, 34], false, 2.22, 0.09, ['flank', 'column', 'shield', 'cross', 'healer'], '先破先锋，再击引魂使'),
        new Stage(27, '北辰殿', [16, 22, 26, 31, 35], true, 2.28, 0.09, ['shield', 'healer', 'flock', 'cross', 'column'], '盾将与幽火轮番掩护鬼王'),
        new Stage(28, '登云阶', [16, 20, 24, 28, 32], false, 2.19, 0.09, ['column', 'rush', 'flank', 'flock', 'cross'], '左右换阵，优先守住近处'),
        new Stage(29, '朝天门', [16, 21, 25, 30, 35], false, 2.3, 0.095, ['cross', 'swarm', 'healer', 'rush', 'shield'], '近处先锋和后排引魂使交替出现'),
        new Stage(30, '九霄金阙', [16, 20, 24, 28, 32, 36], true, 2.38, 0.085, ['flock', 'cross', 'column', 'swarm', 'healer', 'shield'], '六波决战，保留火力击破鬼王弱点')
    ];
    static readonly weapons = [
        new Weapon('苍龙印', 4, 24, 0.95, 0.165, 44, [1, 1, 2, 2, 3, 3], 0, 72, 32, ['swords', 'chain', 'guard']),
        new Weapon('赤焰铳', 5, 30, 1.12, 0.29, 32, [2, 2, 3, 4, 4, 5], 0, 64, 31, ['blast', 'fire', 'meteor']),
        new Weapon('破军弩', 6, 12, 1.24, 0.42, 114, [1, 1, 1, 2, 2, 2], 2, 107, 38, ['lance', 'frost', 'wind'])
    ];
    static readonly qualityLimits = [0, 2, 3, 4, 5, 5, 6];
    static readonly levels = [100, 135, 160, 185, 205, 220, 235, 250, 270, 300, 330, 360, 400, 450, 500, 550, 600, 650, 700];
    static readonly headMultiplier = 1.5;
    static readonly headWindow = 2;
    static readonly killWindow = 4;
    static readonly weakRatio = 0.12;
    static readonly weakWindow = 3;

    /** 攻墙判定与起手动作共享前摇时长。 */
    static windupSeconds(mid: Monster): number {
        return this.monsters[mid].ai === 'charge' ? 0.66 : 0.38;
    }
    static readonly aimRect = { left: 10.8, top: 201.6, right: 529.2, bottom: 758.4 };
    static readonly skills = [
        new Skill('swords', '御剑真诀', 'sword', 'swords', '御使飞剑逐敌，抵达时造成伤害', 1.8, 68),
        new Skill('rain', '万剑归宗', 'sword', 'rainPower', '剑雨从天而降，打击多名敌人', 6.2, 80),
        new Skill('chain', '九霄引雷', 'spell', 'chain', '雷电在相邻敌人之间连续跳跃', 3.2, 65),
        new Skill('blast', '赤焰燎原', 'fire', 'blast', '在敌阵中引发范围爆破', 3.6, 82),
        new Skill('frost', '寒霜诀', 'spell', 'swordRate', '冰封一片区域，伤害并减速', 4.6, 42),
        new Skill('fire', '焚天真火', 'fire', 'power', '灼烧目标并持续造成伤害', 3.2, 46),
        new Skill('storm', '天雷引', 'spell', 'crit', '雷击强敌，使其短暂失衡', 4.2, 94),
        new Skill('meteor', '星陨', 'fire', 'split', '流星砸向后排并震退周围敌人', 5.1, 102),
        new Skill('poison', '蚀骨雾', 'spell', 'blast', '毒雾侵蚀范围内的妖灵', 5.2, 30),
        new Skill('guard', '金钟罩', 'life', 'maxHp', '短暂保护城墙免受伤害', 9, 0, 7),
        new Skill('heal', '回春术', 'life', 'chargeRate', '恢复城墙耐久，满血时保留', 7.5, 8, 7),
        new Skill('thorns', '荆棘阵', 'life', 'pierce', '攻击所有接近城墙的妖灵', 3.6, 86),
        new Skill('wind', '罡风', 'spell', 'rate', '击退前排普通妖灵并造成伤害', 4.2, 54),
        new Skill('lance', '破阵穿云', 'sword', 'pierce', '贯穿目标所在纵列的妖灵', 3.1, 78),
        new Skill('orb', '灵珠散射', 'spell', 'split', '数颗灵珠分别追击敌人', 2.7, 46),
        new Skill('talisman', '镇妖符', 'life', 'clip', '削去护盾并重创精英或首领', 4.5, 126),
        new Skill('vortex', '归墟', 'spell', 'swordPower', '牵引附近敌人向阵心聚集', 5.7, 62)
    ];
    static readonly guides: Guide[] = [
        { round: 1, slot: 1, select: 'fit', fallback: 'new' },
        { round: 2, slot: 2, select: 'guns', fallback: 'weapon' },
        { round: 4, slot: 1, select: 'upgrade', fallback: 'any' }
    ];
    static readonly chests = [
        new ChestRule('boss', 30, 10000, [0, 0, 5, 3, 2]),
        new ChestRule('elite', 20, 10000, [6, 3, 1, 0, 0], 'shield'),
        new ChestRule('elite', 10, 4800, [8, 2, 0, 0, 0])
    ];
    static readonly monsters: Record<Monster, MonsterType> = {
        soldier: new MonsterType('山魈', 'grunt', 'normal', 'ground', 20, 1, 2.17, 1.53, 4.1, 'melee'),
        ghost: new MonsterType('幽火', 'wisp', 'normal', 'low', 18, 0.84, 2.13, 1.53, 4.1, 'melee'),
        charger: new MonsterType('破城先锋', 'grunt', 'normal', 'ground', 28, 1, 2.17, 1.53, 4.1, 'charge'),
        shield: new MonsterType('披甲鬼将', 'oni', 'elite', 'ground', 85, 1.56, 3.6, 2.54, 5.7, 'armored'),
        healer: new MonsterType('引魂使', 'wisp', 'elite', 'high', 75, 0.84, 2.13, 1.53, 8, 'heal'),
        lord: new MonsterType('赤角鬼王', 'oni', 'boss', 'ground', 180, 2.29, 5.3, 3.74, 7.4, 'boss'),
        spawn: new MonsterType('小妖', 'grunt', 'summon', 'ground', 6, 1, 2.17, 1.53, 4.1, 'melee'),
        barrel: new MonsterType('火药桶', 'grunt', 'barrel', 'ground', 0, 0.8, 1.4, 0.8, 0, 'idle')
    };

    /** 刷怪行提供完整基础值。同一波的召唤物也只乘一次该波系数。 */
    static row(stage: Stage, mid: Monster, delay: number, interval: number, count: number, times: number, x: number, z: number): SpawnRow {
        const stats: Record<Monster, number[]> = {
            soldier: [70, 7, 2, 1.65],
            ghost: [48, 5, 1, 2.3],
            charger: [87, 12, 3, 2.6],
            shield: [230, 15, 7, 1.35],
            healer: [145, 8, 4, 1.45],
            lord: [stage.id >= 6 ? 4650 : 3550, 24, 7, 1.2],
            spawn: [44, 4, 0, 1.95],
            barrel: [15, 0, 0, 0]
        };
        const [health, attack, defense, speed] = stats[mid];
        const scale = stage.scale;
        return new SpawnRow(mid, Math.round(health * scale), Math.round(attack * scale), Math.round(defense * scale), speed, delay, interval, count, times, x, z);
    }

    /** 第三章起按每波指定的队形排兵。总数包含精英与首领，不包含火药桶。 */
    private static formationRows(stage: Stage, wave: number, shape: Formation): SpawnRow[] {
        const rows: SpawnRow[] = [];
        const boss = stage.boss && wave === stage.waves.length - 1;
        const side = (stage.id + wave) % 2 ? 1 : -1;
        const guards = shape === 'shield' && wave > 0 ? 2 : 1;
        const healer = shape === 'healer' || wave > 0 && (shape === 'flock' || shape === 'cross' || boss);
        const count = stage.waves[wave] - guards - Number(healer) - Number(boss);
        const formation = formations[shape];
        const ghosts = Math.round(count * formation.air);
        const chargers = Math.round(count * formation.charge);
        const soldiers = count - ghosts - chargers;
        const span = formation.span + wave * 0.96 + Math.max(0, count - 17) * 0.18;
        const opening = Math.min(formation.front, soldiers);
        rows.push(this.row(stage, 'soldier', 0, 0, opening, 1, 0, -2.5));
        // 同批按横向间距展开，各路错峰补入。短队列在后段留出清场空间。
        const send = (mid: Monster, total: number, x: number, z: number, start: number, end: number, width: number): void => {
            const batches = Math.floor(total / width);
            const gap = (end - start) / Math.max(1, batches - 1);
            if (batches > 0) {
                rows.push(this.row(stage, mid, start, gap, width, batches, x * side, z));
            }
            if (total % width) {
                rows.push(this.row(stage, mid, end + 0.21, 0, total % width, 1, -x * side, z));
            }
        };
        const rest = soldiers - opening;
        if (shape === 'cross' || shape === 'flank') {
            send('soldier', Math.ceil(rest / 2), -2.45, -9, 1, span, 1);
            send('soldier', Math.floor(rest / 2), 2.45, -10, 1.6, span - 0.4, 1);
        } else {
            send('soldier', rest, 0, -10, 1.35, span, formation.width);
        }
        if (shape === 'flock') {
            send('ghost', Math.floor(ghosts / 2), -2.7, -7, 0.3, span - 1, 1);
            send('ghost', Math.ceil(ghosts / 2), 2.7, -9, 1.1, span, 1);
        } else {
            send('ghost', ghosts, 2.1, -7, 0.75, span * 0.85, 1);
        }
        const quick = shape === 'rush' || shape === 'cross';
        send('charger', chargers, -1.85, -11, quick ? 0.48 : 1.85, span * 0.94, quick ? 2 : 1);
        rows.push(this.row(stage, 'shield', shape === 'shield' ? 0.4 : 2.25, 0, 1, 1, 1.45 * side, -7.2));
        if (guards > 1) {
            rows.push(this.row(stage, 'shield', span * 0.7, 0, 1, 1, -1.7 * side, -8));
        }
        if (healer) {
            rows.push(this.row(stage, 'healer', shape === 'healer' ? 1.1 : 3.2, 0, 1, 1, -2.7 * side, -9));
        }
        rows.push(this.row(stage, 'barrel', 0, 0, 1, 1, -2 * side, 0.2));
        if (shape === 'swarm') {
            rows.push(this.row(stage, 'barrel', span * 0.44, 0, 1, 1, 2.25 * side, -2));
        }
        if (boss) {
            rows.push(this.row(stage, 'lord', 2.4, 0, 1, 1, 0, -14));
        }
        return rows;
    }

    /** 各行分批生成，末波首领和精英统计在本波总数内，油桶不计入必清数量。 */
    static rows(stage: Stage, wave: number): SpawnRow[] {
        const shape = stage.formations[wave];
        if (shape) {
            return this.formationRows(stage, wave, shape);
        }
        const rows: SpawnRow[] = [];
        const n = stage.waves[wave];
        const boss = stage.boss && wave === stage.waves.length - 1;
        const healer = stage.id > 1 && wave > 0;
        const count = n - 1 - Number(boss) - Number(healer);
        const ghosts = Math.floor(count * 0.25);
        const chargers = Math.floor(count * 0.16);
        const soldiers = count - ghosts - chargers;
        const opening = Math.min(soldiers, 5);
        rows.push(this.row(stage, 'soldier', 0, 0, opening, 1, 0, -1.2));
        if (soldiers > opening) {
            rows.push(this.row(stage, 'soldier', 1.2, 0.65, 1, soldiers - opening, 0, -10));
        }
        rows.push(this.row(stage, 'ghost', 0.6, 1.22, 1, ghosts, 2.4, -6));
        rows.push(this.row(stage, 'charger', 1.65, 1.5, 1, chargers, -2.5, -11));
        rows.push(this.row(stage, 'shield', 2.15, 0, 1, 1, 1.35, -6));
        rows.push(this.row(stage, 'barrel', 0, 0, 1, 1, -2, 0.2));
        if (healer) {
            rows.push(this.row(stage, 'healer', 2.9, 0, 1, 1, -3, -8));
        }
        if (boss) {
            rows.push(this.row(stage, 'lord', 2.4, 0, 1, 1, 0, -14));
        }
        return rows;
    }
}
