export type FoeType = 'grunt' | 'oni' | 'wisp';
export type School = 'fire' | 'sword' | 'spell' | 'life';
type ArtKey = 'power' | 'rate' | 'clip' | 'crit' | 'split' | 'pierce' | 'swords' | 'swordPower' | 'swordRate' | 'rainPower' | 'chargeRate' | 'chain' | 'blast' | 'maxHp';

export interface Prize {
    name: string;
    desc: string;
    rarity: string;
    color: string;
}

export interface Choice {
    key: ArtKey;
    name: string;
    school: School;
    label: string;
    info: string;
    icon: string;
    before: string;
    after: string;
    rank: number;
    value: number;
}

/** 单局状态。站位固定，手指只控制准星。 */
export class Player {
    readonly x = 0;
    readonly z = 12;
    hp = 100;
    maxHp = 100;
    clip = 36;
    ammo = 36;
    coins = 8;
    fire = 0;
    rate = 1;
    power = 1;
    crit = 0.12;
    leech = 0;
    split = 0;
    chain = 0;
    blast = 0;
    draws = 0;
    pity = 0;
    guard = 0;
    guardCD = 0;
    rain = 0;
    rainTick = 0;
    charge = 100;
    reload = 0;
    cool = 0;
    inv = 0;
    shake = 0;
    swords = 1;
    swordRate = 1;
    swordPower = 1;
    rainPower = 1;
    chargeRate = 1;
    pierce = 0;
    lightning = 0.72;
    level = 0;
    xp = 0;
    items = 0;
    treasures: Record<string, number> = {};
    ranks: Partial<Record<ArtKey, number>> = {};
    crossX = 270;
    crossY = 480;
}

class Art {
    constructor(readonly key: ArtKey, readonly name: string, readonly school: School, readonly label: string, readonly step: number, readonly limit: number, readonly percent: boolean, readonly info: string, readonly icon: string) {
    }

    private format(value: number): string {
        return this.percent ? Math.round(value * 100) + '%' : String(value);
    }

    /** 选项保存最终值，确保展示数值和结算一致。 */
    toChoice(player: Player): Choice {
        const current = player[this.key];
        const value = Math.min(this.limit, Math.round((current + this.step) * 100) / 100);
        return {
            key: this.key,
            name: this.name,
            school: this.school,
            label: this.label,
            info: this.info,
            icon: this.icon,
            before: this.format(current),
            after: this.format(value),
            rank: player.ranks[this.key] ?? 0,
            value
        };
    }
}

const arts = [
    new Art('power', '焚天真火', 'fire', '灵炮威力', 0.28, Infinity, true, '将真火注入每一发灵弹', 'flame'),
    new Art('rate', '疾风连珠', 'fire', '灵炮射速', 0.22, 2.3, true, '缩短两次连射的间隔', 'wind'),
    new Art('clip', '乾坤符匣', 'fire', '符匣容量', 12, 108, false, '立即补充新增的灵符', 'box'),
    new Art('crit', '洞虚灵瞳', 'fire', '暴击概率', 0.12, 0.9, true, '灵弹暴击造成双倍伤害', 'eye'),
    new Art('split', '分光化影', 'fire', '追踪分弹', 1, 5, false, '开火时分弹自行追敌', 'scatter'),
    new Art('pierce', '破阵穿云', 'fire', '贯穿数量', 1, 4, false, '灵弹穿过前排再伤后敌', 'pierce'),
    new Art('swords', '御剑真诀', 'sword', '飞剑数量', 1, 6, false, '多御一柄飞剑自动追敌', 'sword'),
    new Art('swordPower', '太玄剑心', 'sword', '飞剑威力', 0.5, Infinity, true, '强化所有飞剑的伤害', 'soul'),
    new Art('swordRate', '流光剑影', 'sword', '飞剑攻速', 0.3, 2.5, true, '飞剑更频繁地出击', 'flying'),
    new Art('rainPower', '天河剑阵', 'sword', '剑雨威力', 0.6, Infinity, true, '强化万剑归宗的伤害', 'rain'),
    new Art('chargeRate', '聚灵归元', 'sword', '剑意回复', 0.4, 3, true, '万剑归宗更快蓄满', 'lotus'),
    new Art('chain', '九霄引雷', 'spell', '连锁雷击', 1, 6, false, '灵弹命中后雷电弹向邻敌', 'bolt'),
    new Art('blast', '赤焰燎原', 'spell', '爆破倍率', 0.3, 1.8, true, '命中时灼伤周围妖灵', 'sun'),
    new Art('maxHp', '金身不灭', 'life', '气血上限', 25, Infinity, false, '本次突破同时恢复 25 气血', 'shield')
];

interface Boon {
    name: string;
    desc: string;
    apply: () => void;
}

/** 战斗、境界和聚宝阁共用数值。 */
export class Rules {
    static readonly waves = [24, 40, 58, 82, 108];
    static readonly waveNames = ['第一波', '第二波', '第三波', '第四波', '第五波'];
    static readonly levels = [6, 10, 16, 23, 30, 36, 43, 49, 55];
    static readonly opening: [FoeType, number, number][] = [
        ['grunt', -1.37, 6.45], ['grunt', 1.52, 5.41], ['grunt', 0.01, 3.05],
        ['wisp', -3.62, 1.52], ['wisp', 3.93, 0.26], ['oni', -1.51, -1.53],
        ['grunt', -4.3, -3.9], ['grunt', 4.1, -4], ['grunt', 1.95, -3.5],
        ['grunt', 0.22, -9.21], ['wisp', -4.58, -10.8], ['grunt', 5.22, -10.2]
    ];
    private static readonly realms = ['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫', '真仙', '金仙', '太乙', '大罗'];

    /** 无尽试炼可以继续突破。 */
    static realm(level: number): string {
        return this.realms[level] ?? '仙尊' + (level - this.realms.length + 1);
    }

    private static random<T>(list: T[]): T {
        return list[Math.floor(Math.random() * list.length)];
    }

    /** 第一项保证火力，首次第二项保证飞剑，第三项从剩余功法中选取。 */
    static offer(player: Player): Choice[] {
        const pool = arts.filter(art =>
            player[art.key] < art.limit
        );
        const fire = pool.filter(art =>
            art.school === 'fire'
        );
        const skills = pool.filter(art =>
            art.school === 'sword' || art.school === 'spell'
        );
        const first = this.random(fire);
        const second = player.level === 0 ? skills[0] : this.random(skills);
        const other = pool.filter(art =>
            art !== first && art !== second
        );
        return [first.toChoice(player), second.toChoice(player), this.random(other).toChoice(player)];
    }

    /** 提升上限时同步补足本次新增的符弹或气血。 */
    static learn(player: Player, choice: Choice): void {
        const key = choice.key;
        const growth = choice.value - player[key];
        player[key] = choice.value;
        player.ranks[key] = choice.rank + 1;
        if (key === 'clip') {
            player.ammo += growth;
        } else if (key === 'maxHp') {
            player.hp += growth;
        }
    }

    /** 飞剑和连锁数量封顶后，池内对应宝物转为伤害加成。 */
    static treasure(player: Player, id: string): Prize {
        switch (id) {
            case 'sword':
                return { name: '青霄剑', desc: player.swords < 6 ? '飞剑 +1' : '剑伤 +40%', color: '#76ffe7', rarity: '绝品' };
            case 'elixir':
                return { name: '金丹', desc: '灵力 +25%', color: '#ffdb72', rarity: '绝品' };
            case 'gourd':
                return { name: '玉葫芦', desc: '气血上限 +20，回满', color: '#a6ff8d', rarity: '绝品' };
            case 'scroll':
                return { name: '雷法卷', desc: player.chain < 6 ? '灵雷连锁 +1' : '灵雷伤害 +30%', color: '#c3adff', rarity: '绝品' };
            default:
                throw new Error('未知法宝 ' + id);
        }
    }

    /** 只有法宝落入取物口才结算，并独立记录法宝件数。 */
    static collect(player: Player, id: string): Prize {
        const prize = this.treasure(player, id);
        switch (id) {
            case 'sword':
                if (player.swords < 6) {
                    player.swords++;
                } else {
                    player.swordPower += 0.4;
                }
                break;
            case 'elixir':
                player.power += 0.25;
                break;
            case 'gourd':
                player.maxHp += 20;
                player.hp = player.maxHp;
                break;
            case 'scroll':
                if (player.chain < 6) {
                    player.chain++;
                } else {
                    player.lightning += 0.3;
                }
                break;
        }
        player.items++;
        player.treasures[id] = (player.treasures[id] ?? 0) + 1;
        return prize;
    }

    /** 首枚铜钱掉落保底稀有，之后至多十枚必出绝品。 */
    static draw(player: Player): Prize {
        const roll = Math.random();
        let grade = 0;
        if (player.draws === 0) {
            grade = 1;
        } else if (player.pity >= 9 || roll < 0.085) {
            grade = 2;
        } else if (roll < 0.36) {
            grade = 1;
        }
        const pool: Boon[] = [];
        let rarity: string;
        let color: string;
        if (grade === 2) {
            rarity = '绝品';
            color = '#ffd37e';
            if (player.split < 5) {
                pool.push({ name: '千机化影', desc: '追踪分弹 +1', apply: () => player.split++ });
            }
            if (player.chain < 6) {
                const thunder = () => {
                    player.chain++;
                    player.blast += 0.2;
                };
                pool.push({ name: '九天雷引', desc: '灵雷 +1，爆破 +20%', apply: thunder });
            }
            pool.push({ name: '天罡战意', desc: '灵力 +35%', apply: () => player.power += 0.35 });
        } else if (grade === 1) {
            rarity = '稀有';
            color = '#9fccff';
            if (player.chain < 6) {
                pool.push({ name: '惊雷诀', desc: '连锁灵雷 +1', apply: () => player.chain++ });
            }
            if (player.blast < 1.21) {
                pool.push({ name: '赤焰诀', desc: '爆破威力 +20%', apply: () => player.blast += 0.2 });
            }
            if (player.leech < 3) {
                pool.push({ name: '归元诀', desc: '斩妖回血 +1', apply: () => player.leech++ });
            }
            pool.push({ name: '破军诀', desc: '灵力 +18%', apply: () => player.power += 0.18 });
        } else {
            rarity = '灵品';
            color = '#86eed7';
            pool.push({ name: '炽阳符', desc: '灵力 +8%', apply: () => player.power += 0.08 });
            if (player.rate < 1.9) {
                pool.push({ name: '流风符', desc: '射速 +6%', apply: () => player.rate += 0.06 });
            }
            const health = () => {
                player.hp += 10;
                player.maxHp += 10;
            };
            pool.push({ name: '金刚符', desc: '气血上限 +10', apply: health });
            if (player.crit <= 0.68) {
                pool.push({ name: '明心符', desc: '暴击率 +4%', apply: () => player.crit += 0.04 });
            }
            if (player.clip <= 84) {
                const more = () => {
                    player.clip += 6;
                    player.ammo += 6;
                };
                pool.push({ name: '藏灵符', desc: '符匣容量 +6', apply: more });
            }
            if (player.maxHp - player.hp >= 25) {
                pool.push({ name: '回春符', desc: '恢复 35 气血', apply: () => player.hp = Math.min(player.maxHp, player.hp + 35) });
            }
        }
        const prize = this.random(pool);
        prize.apply();
        player.draws++;
        player.pity = grade === 2 ? 0 : player.pity + 1;
        return { name: prize.name, desc: prize.desc, rarity, color };
    }
}
