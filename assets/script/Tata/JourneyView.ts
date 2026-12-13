import { Color, Graphics, Node } from 'cc';
import { HallUI } from './HallUI';
import { Journey } from './Journey';
import { Rules } from './Rules';
import { CoinTable, lottery } from './CoinTable';

export type Page = 'home' | 'map' | 'atlas' | 'battle' | 'result' | 'rank' | 'growth' | 'roster' | 'ban' | 'vault' | 'bounty';
const chapterIcons = ['swords', 'rate', 'swordRate', 'swordPower', 'chain', 'power', 'rainPower', 'blast', 'split', 'crit'];
const parts = ['英雄', '主武器', '灵宠', '套装'];
const options = [Journey.heroes, Journey.weapons, Journey.pets, Journey.suits];
const traits = [
    ['灵力 +15%', '城墙 +42', '攻速 +15%'],
    ['紫 · 连射', '橙 · 散射', '红 · 贯穿'],
    ['攻速 +10%', '城墙 +35', '灵力 +12%'],
    ['城墙 +30', '攻速 +12%', '灵力 +15%']
];
const symbols = ['power', 'swords', 'chargeRate', 'maxHp'];
const ink = '#98dccb';
const gold = '#ffda8b';

/** 局外静态页面只在打开、切换预设和领取奖励时重新排版。 */
export class JourneyView {
    private page!: Node;
    private readonly p: Journey;

    constructor(private readonly parent: Node, private readonly ui: HallUI, private readonly table: CoinTable) {
        this.p = table.player;
    }

    show(name: Page, message = '', preview = -1): void {
        if (this.page) {
            this.page.active = false;
            this.page.destroy();
            this.page = null!;
        }
        if (name === 'battle' || name === 'home') {
            return;
        }
        this.page = this.ui.sprite(this.parent, 'Mountain', 270, 480, 540, 960).node;
        if (name === 'map' || name === 'growth' || name === 'result') {
            const gm = this.ui.box(this.page, 488, 51, 65, 45, '#102d34', '#c8a567').node;
            this.ui.caption(gm, 'GM', 32.5, 22.5, 56, 19, gold);
            this.ui.bind(gm, 'gmOpen');
        }
        if (name === 'result') {
            this.result();
            return;
        }
        const back = this.ui.box(this.page, 56, 51, 81, 46).node;
        this.ui.caption(back, '‹ 返回', 40, 23, 70, 20);
        this.ui.bind(back, 'back');
        if (name === 'map') {
            this.map();
        } else if (name === 'atlas') {
            this.atlas(preview);
        } else if (name === 'roster') {
            this.roster();
        } else if (name === 'ban') {
            this.bans();
        } else {
            this.info(name);
        }
        if (message) {
            this.ui.box(this.page, 270, 824, 460, 44);
            this.text(message, 824, 18, gold);
        }
    }

    private text(content: string, y: number, size = 22, color = '#fff1d3', brush = false): void {
        this.ui.caption(this.page, content, 270, y, 448, size, color, brush);
    }

    private heading(title: string, subtitle: string): void {
        this.ui.caption(this.page, title, 270, 53, 320, 39, '#ffdf95', true);
        this.text(subtitle, 111, 20, '#bcf3e0');
    }

    private footer(key: string, text: string): void {
        this.ui.action(this.page, key, text, 270, 897, 335, 79, true);
    }

    /** 进度节点只显示状态，挑战始终使用玩家当前未通关的关卡。 */
    private map(): void {
        const ui = this.ui;
        const total = Rules.stages.length;
        const finished = this.p.stage > total;
        const stage = Rules.stages[Math.min(total, this.p.stage) - 1];
        const chapter = Math.floor((stage.id - 1) / 3);
        this.heading('第' + (chapter + 1) + '章 · ' + Rules.chapters[chapter], finished ? '章末奖励已到账' : '章末奖励     战币 ×40    钻石 ×10');
        const points = [[129, 539], [385, 388], [198, 225]];
        const route = ui.node(this.page, '登山路', 270, 480, 540, 960).addComponent(Graphics);
        for (let i = 0; i < 2; i++) {
            const a = points[i];
            const b = points[i + 1];
            for (let j = 0; j < 26; j++) {
                const t = j / 26;
                const k = t * t * (3 - 2 * t);
                const x = a[0] + (b[0] - a[0]) * k;
                route.fillColor = new Color(255, 228, 162, i + chapter * 3 + 1 < this.p.stage ? 255 : 175);
                route.circle(x - 270, 480 - a[1] - (b[1] - a[1]) * t, 2.7);
                route.fill();
            }
        }
        for (let i = 0; i < 3; i++) {
            const id = chapter * 3 + i + 1;
            const item = Rules.stages[id - 1];
            const current = id === this.p.stage;
            const done = id < this.p.stage;
            const [x, y] = points[i];
            ui.box(this.page, x, y, 206, 116, current ? '#86331fee' : '#09262cef', current ? '#ffe79a' : '#82aa9c', 17);
            const icon = item.boss ? 'crit' : 'swords';
            ui.sprite(this.page, 'motif-' + icon, x - 58, y, 69, 69);
            ui.caption(this.page, (chapter + 1) + ' - ' + (i + 1), x + 36, y - 31, 98, 16, ink);
            ui.caption(this.page, item.name, x + 36, y, 118, 25, '#fff3c8', true);
            let state = done ? '已通关' : '未解锁';
            if (current) {
                state = item.boss ? '首领现身' : '当前关';
            }
            ui.caption(this.page, state, x + 36, y + 32, 110, 17, current ? gold : ink);
        }
        ui.action(this.page, 'atlas', '世界地图', 420, 566, 164, 54);
        if (!finished && stage.hint) {
            ui.box(this.page, 270, 620, 454, 34, '#061f26ef', '#779581', 6);
            this.text(stage.hint, 620, 18, '#d2ffee');
        }
        ui.box(this.page, 270, 722, 486, 162);
        this.text(finished ? '全境已平定  ·  ' + total + ' 关全部通过' : stage.name + '   ·   ' + stage.waves.length + ' 波   ·   首通战币 ×20', 676, 24, gold, true);
        const cfg = this.p.setup();
        this.text(cfg.hero + '  /  ' + cfg.weapon + '  /  ' + cfg.pet + '  /  ' + Journey.suits[this.p.suit], 726, 21);
        this.text('城墙 ' + cfg.wallHp + '    灵力 ' + Math.round(cfg.power * 100) + '%    攻速 ' + Math.round(cfg.rate * 100) + '%', 770, 19, ink);
        ui.action(this.page, 'roster', '战前布阵', 133, 894, 205, 75);
        const label = stage.boss ? '挑战首领' : '挑战';
        if (finished) {
            ui.box(this.page, 365, 894, 237, 65);
            ui.caption(this.page, '全部通关', 365, 894, 210, 26, '#99aba9', true);
        } else {
            ui.action(this.page, 'fight', label, 365, 894, 246, 75, true);
        }
    }

    /** 章册只提供浏览，预览其它章节不会改变存档与当前可挑战关卡。 */
    private atlas(preview: number): void {
        const ui = this.ui;
        const cleared = this.p.stage - 1;
        const current = Math.floor(cleared / 3);
        const selected = Rules.chapters[preview] ? preview : Math.min(current, Rules.chapters.length - 1);
        this.heading('世界地图', '主线进度   ' + cleared + ' / ' + Rules.stages.length + '   ·   点选章节查看关卡');
        for (let i = 0; i < Rules.chapters.length; i++) {
            const done = i < current;
            const live = current === i;
            const picked = i === selected;
            const left = 146 + i % 2 * 248;
            const y = 186 + Math.floor(i / 2) * 111;
            const face = live ? '#7d2816fa' : '#08222bf2';
            const edge = done ? '#65af99' : '#496b6b';
            const box = ui.box(this.page, left, y, 232, 96, face, picked ? '#ffe082' : edge, 12).node;
            const icon = ui.sprite(box, 'motif-' + chapterIcons[i], 42, 47, 64, 64);
            if (!live && !done) {
                icon.color = new Color(135, 161, 169);
            }
            const tone = done || live ? '#fff5d2' : '#bfced3';
            ui.caption(box, '第 ' + (i + 1) + ' 章', 109, 24, 74, 16, tone);
            let state = '未解锁';
            if (live) {
                state = '当前';
            } else if (done) {
                state = '已平定';
            }
            ui.caption(box, state, 186, 24, 67, 16, live ? gold : ink);
            ui.caption(box, Rules.chapters[i], 147, 57, 149, 28, picked ? gold : tone, true);
            if (picked) {
                ui.box(box, 144, 84, 117, 3, gold, gold, 1);
            }
            ui.bind(box, 'chapter' + i);
        }
        ui.box(this.page, 270, 765, 480, 147, '#051e28f7', '#d9ad61');
        this.text('第 ' + (selected + 1) + ' 章  ·  ' + Rules.chapters[selected], 718, 24, gold, true);
        for (let j = 0; j < 3; j++) {
            const stage = Rules.stages[selected * 3 + j];
            const x = 116 + 154 * j;
            ui.caption(this.page, stage.name, x, 763, 149, 24, '#fff3d4', true);
            const type = stage.boss ? '首领' : '守关';
            ui.caption(this.page, type + ' · ' + stage.waves.length + ' 波', x, 803, 143, 17, stage.boss ? '#ffbc85' : ink);
        }
        this.footer('map', current < Rules.chapters.length ? '回到当前关' : '返回章节');
    }

    private roster(): void {
        this.heading('战前布阵', '开战后阵容锁定  ·  关卡挑战与重试均免费');
        const selected = [this.p.hero, this.p.weapon, this.p.pet, this.p.suit];
        for (let i = 0; i < 4; i++) {
            const y = 206 + 146 * i;
            this.ui.box(this.page, 270, y, 500, 134);
            this.ui.sprite(this.page, 'motif-' + symbols[i], 67, y - 10, 58, 58);
            this.ui.caption(this.page, parts[i], 67, y + 36, 85, 20, gold, true);
            for (let j = 0; j < 3; j++) {
                const x = 174 + 133 * j;
                const on = selected[i] === j;
                const card = this.ui.box(this.page, x, y, 121, 93, on ? '#974324' : '#123c43', on ? '#ffdf8c' : '#407573').node;
                this.ui.caption(card, options[i][j], 60, 31, 104, 24, '#fff1c6', true);
                this.ui.caption(card, traits[i][j], 60, 68, 110, 16, on ? gold : ink);
                this.ui.bind(card, 'pick' + i + j);
            }
        }
        this.ui.action(this.page, 'ban', '禁用技能   ' + this.p.bans.length + ' / ' + this.p.banLimit, 270, 767, 360, 65);
        this.footer('map', '前往关卡');
    }

    private bans(): void {
        this.heading('技能取舍', '已禁用 ' + this.p.bans.length + ' / ' + this.p.banLimit + '   ·   点击切换，武器卡不受影响');
        for (let i = 0; i < Rules.skills.length; i++) {
            const skill = Rules.skills[i];
            const ban = this.p.bans.includes(skill.key);
            const node = this.ui.box(this.page, 103 + i % 3 * 167, 192 + Math.floor(i / 3) * 111, 152, 99, ban ? '#71281eea' : '#081e29f5', ban ? '#fd925e' : '#78b098').node;
            this.ui.sprite(node, 'motif-' + skill.icon, 76, 31, 52, 52);
            this.ui.caption(node, (ban ? '禁 · ' : '') + skill.name, 76, 74, 133, 20, ban ? '#ffb688' : '#fcebbb', true);
            this.ui.bind(node, 'ban' + i);
        }
        this.footer('roster', '确定');
    }

    private result(): void {
        const last = this.p.lastResult!;
        const name = Rules.stages[last.stage - 1].name;
        this.text('第 ' + Math.ceil(last.stage / 3) + ' 章    ·    ' + name, 142, 31, gold, true);
        this.ui.box(this.page, 270, 474, 465, 514);
        this.ui.sprite(this.page, last.won ? 'motif-swords' : 'motif-maxHp', 270, 314, 111, 111);
        this.text(last.won ? '守关大捷' : '城墙失守', 427, 54, '#ffda86', true);
        this.text('斩妖 ' + last.kills + '    ·    用时 ' + last.seconds.toFixed(1) + ' 秒', 517);
        this.text(last.reward, 581, 21, ink);
        this.text('库存 ' + this.p.coins + '    待补入 ' + this.p.reserve + '    钻石 ' + this.p.diamonds, 658, 18);
        if (this.p.stage > Rules.stages.length) {
            this.footer('home', '返回聚宝阁');
        } else {
            this.ui.action(this.page, 'home', '返回机台', 149, 832, 215, 75);
            this.ui.action(this.page, last.won ? 'map' : 'fight', last.won ? '下一关' : '免费重试', 388, 832, 215, 75, true);
        }
    }

    private info(name: Page): void {
        const p = this.p;
        const lines: string[] = [];
        let title = '';
        let sub = '';
        let key = 'home';
        let action = '返回机台';
        if (name === 'rank') {
            title = '冲刺榜';
            sub = '单机演练  ·  本周积分  ·  每周一重置';
            lines.push('武器冲刺     军械积分 ' + p.points);
            lines.push('战币入网每枚 1 分，品质与倍率不加分');
            lines.push(p.researchActive ? '研究冲刺     研究积分 ' + p.medals : '研究冲刺     周末开放');
            lines.push('周末双期共用一个网，研究每枚 2 分');
            lines.push(p.researchActive ? '名次        武器冲刺         研究冲刺' : '本地演练榜  ·  武器冲刺');
            const list = [{ name: '青岚', n: 30 }, { name: '逐月', n: 10 }, { name: '我', n: p.points }];
            const peers = [{ name: '逐月', n: 38 }, { name: '青岚', n: 26 }, { name: '我', n: p.medals }];
            for (const season of [list, peers]) {
                season.sort((a, b) =>
                    b.n - a.n
                );
            }
            for (let i = 0; i < list.length; i++) {
                const second = p.researchActive ? '            ' + peers[i].name + '  ' + peers[i].n : '';
                lines.push('第 ' + (i + 1) + ' 名        ' + list[i].name + '  ' + list[i].n + second);
            }
            lines.push('对手为演示数据');
        } else if (name === 'vault') {
            title = '仓库';
            sub = '奖励入库自动生效  ·  战斗开始时读取';
            lines.push('装备 ' + p.equipment + '   材料 ' + p.materials + '   武器 ' + p.weapons);
            lines.push('其中稀有 ' + p.rare + ' 件    钻石 ' + p.diamonds + '    待补币 ' + p.reserve);
            lines.push('装备 +4 城墙  ·  材料 +1 城墙');
            lines.push('武器 +3% 灵力  ·  稀有额外 +4%');
            lines.push('最近记录');
            lines.push(...this.table.data.recent.slice(0, 5));
        } else if (name === 'bounty') {
            title = '悬赏';
            sub = '累计投币    ' + p.shots + ' 枚';
            lines.push('悬赏 ' + p.tier + ' 阶   ·   ' + Journey.coinNames[p.tier - 1] + '战币');
            lines.push('每枚入库可得 ' + Journey.xpValues[p.tier - 1] + ' 人物经验');
            lines.push('每次可领 30 战币及 5 钻石');
            lines.push('升阶将提高新币品质与事件收益');
            lines.push('旧币仍按原品质结算');
            lines.push('已领取 ' + p.paidBonus + ' / 5');
            lines.push(p.paidBonus < 5 ? '下个目标    累计投币 ' + p.bounty + ' 枚' : '本期悬赏已全部完成');
            if (p.paidBonus < 5 && p.shots >= p.bounty) {
                key = 'claim';
                action = '领取奖励';
            }
        } else {
            title = '人物养成';
            sub = '等级 ' + p.level + '    ·    经验 ' + p.xp + ' / ' + p.need;
            lines.push('全体英雄灵力加成  +' + p.attack + '%');
            lines.push('每级 25%、50%、75% 各加 2%');
            lines.push('升级再加 4% 灵力与 2 点城墙');
            lines.push('本级已领节点  ' + p.node + ' / 3');
            lines.push('累计入库战币  ' + p.landed + ' 枚');
            lines.push('双倍经验只看入库时的状态');
            lines.push('各事件独立计数  ·  点击事件图标查看');
            lines.push('战币耗尽时可免费补给，每分钟一次');
            lines.push(p.lowFx ? '当前 · 精简特效' : '当前 · 完整特效');
            lines.push(p.lowFx ? '简化币面与光影，保留入库提示和奖励' : '立体币纹、扫光、火花与入库飘字');
            key = 'fx';
            action = p.lowFx ? '启用完整特效' : '启用精简特效';
        }
        this.heading(title, sub);
        this.ui.box(this.page, 270, 466, 472, 623);
        for (let i = 0; i < lines.length; i++) {
            this.text(lines[i], 210 + i * 58, i === 0 ? 27 : 21, i === 0 ? gold : '#def5e9', i === 0);
        }
        this.footer(key, action);
    }
}
