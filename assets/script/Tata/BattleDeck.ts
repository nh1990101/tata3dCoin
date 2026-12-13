import { Rules } from './Rules';
import type { BattleSetup, Choice, Monster, Skill, SkillState, Weapon } from './Rules';

/** 负责局内发牌。升级与宝箱共享合法池，指定卡位只对升级轮生效。 */
export class BattleDeck {
    readonly skills: SkillState[] = [];
    readonly pendingBoxes: number[] = [];
    readonly bans: string[];
    readonly weapon: Weapon;
    readonly limit: number;
    gunCount = 1;
    weaponLevel = 1;
    pendingLevels = 0;
    round = 0;
    private seed: number;

    constructor(setup: BattleSetup) {
        const equipped = Rules.weapons.find(item =>
            item.name === setup.weapon
        );
        this.weapon = equipped ?? Rules.weapons[0];
        this.limit = Rules.qualityLimits[setup.quality ?? this.weapon.quality] || 2;
        this.bans = (setup.bans ?? []).slice(0, 6);
        this.seed = setup.seed ?? Math.floor(Math.random() * 4294967296);
    }

    /** 所有战斗随机值共用可存档的随机序列，重连不会重抽候选。 */
    random(): number {
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        return this.seed / 4294967296;
    }

    private weighted(weights: number[]): number {
        let total = 0;
        for (const weight of weights) {
            total += weight;
        }
        let roll = this.random() * total;
        for (let index = 0; index < weights.length; index++) {
            roll -= weights[index];
            if (roll < 0) {
                return index;
            }
        }
        return 0;
    }

    /** 同一击杀只判定一条最高优先级配置，入队的仅是张数，发牌时再查技能状态。 */
    rollBox(mid: Monster, wave: number): void {
        const rank = Rules.monsters[mid].rank;
        const eligible = Rules.chests.filter(rule =>
            rule.rank === rank && (!rule.mid || rule.mid === mid) && (!rule.wave || rule.wave === wave)
        );
        eligible.sort((a, b) =>
            b.priority - a.priority
        );
        const rule = eligible[0];
        if (rule && this.random() * 10000 < rule.chance) {
            this.pendingBoxes.push(this.weighted(rule.weights) + 1);
        }
    }

    /** 卡牌上的数字和实际结算使用相同的上限及前后等级。 */
    private card(key: string, name: string, rank: number, max: number, kind: Choice['kind'], info: string, skill?: Skill): Choice {
        const unit = kind === 'guns' ? '把' : '级';
        const awake = kind === 'skill' && rank === 5;
        let label = '技能等级';
        if (kind === 'guns') {
            label = '主武器数量';
        } else if (kind === 'weapon') {
            label = '武器等级';
        }
        return {
            key,
            name,
            school: skill?.school ?? 'fire',
            label,
            info: awake ? '觉醒 · 效果增强，冷却缩短' : info,
            icon: skill?.icon ?? (kind === 'guns' ? 'split' : 'power'),
            before: rank ? rank + unit : '未习得',
            after: rank + 1 + unit,
            rank,
            value: rank + 1,
            kind,
            max,
            awakened: awake
        };
    }

    /** 满六槽仍能升级已有技能和主武器，六级战斗技能最多两个。 */
    candidates(skillsOnly = false): Choice[] {
        const cards: Choice[] = [];
        if (!skillsOnly && this.gunCount < 5) {
            cards.push(this.card('guns', '主武器数量 +1', this.gunCount, 5, 'guns', '新增一把满弹同款主武器'));
        }
        if (!skillsOnly && this.weaponLevel < this.limit) {
            cards.push(this.card('weapon', this.weapon.name, this.weaponLevel, this.limit, 'weapon', '提升所有同款武器的等级'));
        }
        let awakened = 0;
        for (const state of this.skills) {
            if (state.level === 6) {
                awakened++;
            }
        }
        for (const skill of Rules.skills) {
            if (this.bans.includes(skill.key)) {
                continue;
            }
            const known = this.skills.find(state =>
                state.key === skill.key
            );
            const rank = known?.level ?? 0;
            const blocked = !known && this.skills.length >= 6;
            if (blocked || rank >= this.limit || (rank === 5 && awakened >= 2)) {
                continue;
            }
            cards.push(this.card(skill.key, skill.name, rank, this.limit, 'skill', skill.info, skill));
        }
        return cards;
    }

    private filter(cards: Choice[], selector: string): Choice[] {
        switch (selector) {
            case 'any':
                return cards;
            case 'fit':
                return cards.filter(card =>
                    !card.rank && this.weapon.fit.includes(card.key)
                );
            case 'new':
                return cards.filter(card =>
                    card.kind === 'skill' && !card.rank
                );
            case 'upgrade':
                return cards.filter(card =>
                    card.kind === 'skill' && card.rank > 0
                );
            default:
                return cards.filter(card =>
                    card.key === selector
                );
        }
    }

    private pick(cards: Choice[]): Choice {
        const weights = cards.map(card => {
            if (card.kind === 'guns') {
                return 34;
            }
            if (card.kind === 'weapon') {
                return 32;
            }
            const skill = Rules.skills.find(item =>
                item.key === card.key
            );
            return (skill?.weight ?? 10) * (card.rank ? 2 : 1);
        });
        return cards[this.weighted(weights)];
    }

    /** 轮号与升级机会一一对应。候选不足时保留合法项，全部封顶则静默跳过。 */
    offer(): Choice[] {
        this.round++;
        const pool = this.candidates();
        const choices: Choice[] = [];
        for (const guide of Rules.guides) {
            if (guide.round !== this.round) {
                continue;
            }
            let options = this.filter(pool, guide.select);
            if (!options.length) {
                options = this.filter(pool, guide.fallback);
            }
            if (options.length) {
                const chosen = this.pick(options);
                choices[guide.slot - 1] = chosen;
                pool.splice(pool.indexOf(chosen), 1);
            }
        }
        for (let index = 0; index < 3 && pool.length; index++) {
            if (!choices[index]) {
                const chosen = this.pick(pool);
                choices[index] = chosen;
                pool.splice(pool.indexOf(chosen), 1);
            }
        }
        return choices.filter(card =>
            !!card
        );
    }

    /** 确认时按当前等级重新校验，失效卡和旧卡不能重复授予。 */
    apply(choice: Choice): boolean {
        const eligible = this.candidates().find(card =>
            card.key === choice.key && card.rank === choice.rank
        );
        if (!eligible) {
            return false;
        }
        if (eligible.kind === 'guns') {
            this.gunCount++;
        } else if (eligible.kind === 'weapon') {
            this.weaponLevel++;
        } else {
            const source = Rules.skills.find(skill =>
                skill.key === eligible.key
            )!;
            let state = this.skills.find(skill =>
                skill.key === eligible.key
            );
            if (!state) {
                state = {
                    key: source.key,
                    name: source.name,
                    icon: source.icon,
                    school: source.school,
                    level: 1,
                    cool: 0,
                    duration: source.interval
                };
                this.skills.push(state);
            }
            state.level = eligible.value;
            state.duration = source.interval * (1 - (state.level - 1) * 0.045) * (eligible.awakened ? 0.68 : 1);
            state.cool = Math.min(state.cool, state.duration);
        }
        return true;
    }

    /** 同箱逐张到账，下一张按刚更新的栏位与等级重新抽取。 */
    openBox(): Choice[] {
        const amount = this.pendingBoxes.shift() ?? 0;
        const results: Choice[] = [];
        for (let i = 0; i < amount; i++) {
            const pool = this.candidates(true);
            if (!pool.length) {
                break;
            }
            const choice = this.pick(pool);
            if (this.apply(choice)) {
                results.push(choice);
            }
        }
        return results;
    }
}
