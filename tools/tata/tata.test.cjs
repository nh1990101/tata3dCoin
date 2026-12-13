const assert = require('node:assert/strict');
const { test, beforeEach } = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const creator = process.env.COCOS_CREATOR_ROOT || 'D:/cocos/Creator/3.8.8';
const compiler = path.join(creator, 'resources/app.asar.unpacked/node_modules/typescript/lib/tsc.js');
const project = path.resolve(__dirname, '../..');
const out = path.join(project, 'temp/tata-tests');
execFileSync(process.execPath, [
    compiler, '--strict', '--skipLibCheck', '--target', 'es2018', '--module', 'commonjs',
    '--lib', 'es2018', '--outDir', out, 'assets/script/Tata/Battle.ts',
    'assets/script/Tata/Rules.ts', 'assets/script/Tata/CoinTable.ts'
], { cwd: project, stdio: 'inherit' });
const { Battle } = require(path.join(out, 'Battle'));
const { Rules } = require(path.join(out, 'Rules'));
const { CoinTable } = require(path.join(out, 'CoinTable'));

beforeEach(() => {
    let seed = 1234;
    Math.random = () => {
        seed = (1664525 * seed + 1013904223) >>> 0;
        return seed / 4294967296;
    };
});

function steps(b, frames) {
    for (let i = 0; i < frames; i++) {
        b.update(1 / 60);
    }
}

test('12 个开场目标与原始设计稿的透视投影一致', () => {
    const b = new Battle();
    const expected = [
        [114.378854, 537.766631], [415.718943, 520.884707], [270.707992, 497.007651],
        [50.857344, 487.23289], [482.537783, 481.083945], [198.725951, 433.882275],
        [98.008689, 467.670414], [432.97156, 467.433421], [349.999147, 468.648815],
        [276.604335, 458.166399], [142.066388, 456.178973], [419.738332, 456.895613]
    ];
    assert.equal(b.foes.length, expected.length);
    b.foes.forEach((foe, i) => {
        const actual = b.project({ x: foe.x, y: foe.eye * 0.85, z: foe.z });
        assert.ok(Math.abs(actual.x - expected[i][0]) < 1e-5);
        assert.ok(Math.abs(actual.y - expected[i][1]) < 1e-5);
    });
});

test('ready, pause and shop freeze battle; touch tap fires once then switches to auto', () => {
    const b = new Battle();
    b.update(.05);
    assert.equal(b.mode, 'ready');
    assert.equal(b.seconds, 0);
    b.pause();
    b.shop();
    const clock = b.clock;
    steps(b, 180);
    assert.equal(b.clock, clock);
    b.leaveShop();
    assert.equal(b.mode, 'pause');
    b.proceed();
    assert.equal(b.mode, 'ready');
    const foe = b.foes[1];
    const target = b.project({ x: foe.x, y: foe.eye, z: foe.z });
    b.aim(target.x, target.y);
    b.release();
    b.p.crit = 0;
    steps(b, 1);
    assert.equal(b.mode, 'fight');
    assert.ok(foe.dead, 'manual weak spot hit is critical');
    assert.equal(b.p.ammo, 35);
    b.pause();
    const old = JSON.stringify([b.p, b.foes, b.clock]);
    b.rain();
    b.guard();
    b.aim(0, 0);
    steps(b, 90);
    assert.equal(JSON.stringify([b.p, b.foes, b.clock]), old);
    b.proceed();
    steps(b, 10);
    assert.equal(b.p.ammo, 34);
    assert.notEqual(b.p.crossX, target.x);
    assert.equal(b.p.x, 0);
    assert.equal(b.p.z, 12);
    b.reload();
    steps(b, 50);
    assert.ok(b.p.reload > 0);
    steps(b, 7);
    assert.equal(b.p.reload, 0);
    assert.equal(b.p.ammo, b.p.clip - 1);
});

test('flights track moving targets and hit only on arrival', () => {
    const b = new Battle();
    const effects = [];
    b.onEffect = e => effects.push(e);
    b.aim(0, 0);
    steps(b, 28);
    const sword = effects.find(e => e.kind === 'sword');
    assert.ok(sword && sword.duration > .18);
    const start = sword.to.z;
    assert.equal(sword.target.hp, sword.target.maxHp);
    steps(b, 6);
    assert.ok(sword.to.z > start);
    assert.equal(sword.target.hp, sword.target.maxHp);
    steps(b, 7);
    assert.equal(sword.target.hp, sword.target.maxHp - 58);
    assert.ok(effects.some(e => e.kind === 'hit' && e.magic && e.target === sword.target));
});

test('guard repels enemies, respects cooldown; rain consumes charge and pauses for choice', () => {
    const b = new Battle();
    const effects = [];
    b.onEffect = e => effects.push(e);
    b.guard();
    assert.equal(b.mode, 'fight');
    assert.equal(b.p.guardCD, 3.8);
    const foe = b.foes[0];
    const start = foe.z;
    b.aim(0, 0);
    steps(b, 13);
    assert.ok(foe.z < start - 3);
    const earlier = b.p.guardCD;
    b.guard();
    assert.equal(b.p.guardCD, earlier);
    b.rain();
    assert.equal(b.p.charge, 0);
    steps(b, 30);
    assert.ok(effects.some(e => e.style === 'rain'));
    assert.equal(b.mode, 'choice');
    assert.equal(b.choices.length, 3);
    assert.equal(b.choices[0].school, 'fire');
    assert.equal(b.choices[1].key, 'swords');
    const frozen = b.clock;
    b.shop();
    b.pause();
    b.start();
    steps(b, 300);
    assert.equal(b.clock, frozen);
    assert.equal(b.choose(3), false);
    const xp = b.p.xp;
    assert.equal(b.choose(1), true);
    assert.equal(b.choose(1), false);
    assert.equal(b.p.swords, 2);
    assert.equal(b.p.xp, xp - 6);
    assert.equal(b.p.level, 1);
    assert.equal(b.realm, '筑基');
});

test('14 selectable arts, caps, rank and immediate growth correct', () => {
    const b = new Battle();
    const seen = new Set();
    b.p.level = 1;
    for (let i = 0; i < 300; i++) {
        const choices = Rules.offer(b.p);
        assert.equal(new Set(choices.map(c => c.key)).size, 3);
        for (const choice of choices) {
            seen.add(choice.key);
            assert.ok(choice.value > b.p[choice.key]);
        }
        const choice = choices[i % 3];
        const prior = {...b.p};
        Rules.learn(b.p, choice);
        assert.equal(b.p[choice.key], choice.value);
        assert.equal(b.p.ranks[choice.key], choice.rank + 1);
        if (choice.key === 'maxHp') {
            assert.equal(b.p.hp, prior.hp + 25);
        }
        if (choice.key === 'clip') {
            assert.equal(b.p.ammo, prior.ammo + 12);
        }
    }
    assert.equal(seen.size, 14);
    assert.equal(b.p.clip, 108);
    assert.equal(b.p.swords, 6);
    assert.equal(b.p.chain, 6);
    assert.equal(b.p.crit, .9);
});

test('pierce, blast, split, chain all dispatch distinct hits', () => {
    const b = new Battle();
    const effects = [];
    b.onEffect = e => effects.push(e);
    b.p.pierce = 1;
    b.p.blast = .2;
    b.p.chain = 2;
    b.p.split = 1;
    b.p.crit = 0;
    b.foes[0].x = 0;
    b.foes[1].x = 0;
    b.start();
    steps(b, 1);
    assert.equal(effects.filter(e => e.kind === 'hit' && !e.magic).length, 2);
    assert.equal(effects.filter(e => e.style === 'arc').length, 2);
    assert.equal(effects.filter(e => e.style === 'jade').length, 2);
    assert.ok(effects.some(e => e.kind === 'ring' && e.radius > 3));
});

test('currency, first rare, tenth pity, all four treasures and over-cap conversions', () => {
    const b = new Battle();
    assert.equal(b.spend(), false);
    b.shop();
    for (let i = 0; i < 8; i++) {
        assert.ok(b.spend());
    }
    assert.equal(b.spend(), false);
    Math.random = () => .95;
    assert.equal(b.reward().rarity, '稀有');
    for (let i = 0; i < 8; i++) {
        assert.equal(b.reward().rarity, '灵品');
    }
    assert.equal(b.p.pity, 9);
    assert.equal(b.reward().rarity, '绝品');
    assert.equal(b.p.pity, 0);
    b.p.hp = 1;
    b.item('gourd');
    assert.equal(b.p.maxHp, 120);
    assert.equal(b.p.hp, 120);
    const power = b.p.power;
    b.item('elixir');
    assert.equal(b.p.power, power + .25);
    for (let i = 0; i < 7; i++) {
        b.item('sword');
        b.item('scroll');
    }
    assert.equal(b.p.swords, 6);
    assert.equal(b.p.chain, 6);
    assert.ok(Math.abs(b.p.swordPower - 1.8) < .00001);
    assert.ok(Math.abs(b.p.lightning - 1.02) < .00001);
    assert.equal(b.p.items, 16);
    assert.equal(b.p.treasures.scroll, 7);
    assert.equal(b.p.draws, 10);
});

test('loss and restart reset funds, enemies, skills and preserve record', () => {
    const b = new Battle();
    b.aim(0, 0);
    steps(b, 3000);
    assert.equal(b.mode, 'lose');
    assert.equal(b.p.hp, 0);
    const previousPlayer = b.p;
    const record = b.kills;
    b.proceed();
    assert.notEqual(previousPlayer, b.p);
    assert.equal(b.mode, 'fight');
    assert.equal(b.p.hp, 100);
    assert.equal(b.p.coins, 8);
    assert.equal(b.kills, 0);
    assert.equal(b.record, record);
    assert.equal(b.foes.length, 12);
});

test('unprotected boss spell hits for 27, same warning blocked by guard', () => {
    for (const guarded of [true, false]) {
        const b = new Battle();
        b.aim(0, 0);
        b.foes.length = 0;
        b.wave = 4;
        b.place('oni', 0, -10, true);
        const boss = b.foes[0];
        steps(b, 69);
        assert.ok(boss.curse > 0);
        assert.ok(b.notice.includes('天火'));
        if (guarded) {
            b.guard();
            assert.equal(boss.impulse, 0);
        }
        steps(b, 75);
        assert.equal(boss.curse, null);
        assert.equal(b.p.hp, guarded ? 100 : 73);
    }
});

test('30 and 60 Hz runs have the same auto-target timing and outcomes', () => {
    const runs = [30, 60].map(fps => {
        let seed = 37;
        Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        const b = new Battle();
        b.start();
        while (b.mode === 'fight' && b.seconds < 20) {
            b.update(1 / fps);
        }
        return [b.mode, b.seconds, b.kills, b.p.hp, b.p.ammo, b.p.coins, b.choices];
    });
    assert.deepEqual(runs[0], runs[1]);
});

test('full automated campaign including physical coin pushes, five waves, ghost king and endless', t => {
    const b = new Battle();
    const machine = new CoinTable(b, () => {});
    function visitShop() {
        b.shop();
        machine.press();
        const duration = 60 * (2 + b.p.coins * .36);
        for (let i = 0; i < duration; i++) {
            machine.lane = Math.floor(i / 27) % 5;
            machine.update(1 / 60);
        }
        machine.held = false;
        b.leaveShop();
    }
    visitShop();
    assert.ok(b.p.items > 0 && b.p.draws > 0);
    b.start();
    let bosses = 0;
    let spells = 0;
    let previousBoss = null;
    const waves = [];
    let choices = 0;
    let won = false;
    for (let frame = 0; frame < 60000; frame++) {
        if (b.mode === 'choice') {
            const preferred = ['split','power','pierce','chain','blast','swords','rate'];
            const index = preferred.map(key => b.choices.findIndex(c => c.key === key)).find(i => i !== -1);
            b.choose(index ?? 0);
            choices++;
        }
        if (b.mode === 'rest') {
            waves.push(b.total);
            if (b.wave === 5) {
                break;
            }
            visitShop();
            b.proceed();
        }
        if (b.mode === 'win') {
            won = true;
            waves.push(b.total);
            assert.equal(b.kills, 312);
            assert.ok(b.bestTime > 0);
            assert.equal(b.record, 312);
            const hero = b.p;
            b.proceed();
            assert.equal(b.p, hero);
            assert.equal(b.waveName, '无尽 · 1');
            assert.equal(b.p.hp, b.p.maxHp);
            assert.equal(b.p.charge, 100);
        }
        assert.equal(b.mode, 'fight');
        const boss = b.foes.find(e => e.boss && !e.dead);
        if (boss && previousBoss !== boss) {
            bosses++;
            previousBoss = boss;
        }
        if (boss && boss.curse && !b.p.guardCD) {
            spells++;
            b.guard();
        }
        if (b.p.charge >= 100 && (boss || b.foes.length > 17)) {
            b.rain();
        }
        b.update(1 / 60);
        assert.ok(b.foes.length <= 46);
        assert.ok(b.p.hp > 0 && b.p.hp <= b.p.maxHp);
        assert.ok(b.p.ammo >= 0 && b.p.ammo <= b.p.clip);
        assert.ok(b.left >= 0);
    }
    assert.equal(won, true);
    assert.equal(bosses, 2);
    assert.deepEqual(waves, [24, 40, 58, 82, 108, 120]);
    assert.equal(b.kills, 432);
    assert.ok(choices >= 9);
    assert.equal(b.record, 432);
    t.diagnostic(JSON.stringify({ waves, choices, kills:b.kills, bosses, spells, draws:b.p.draws, items:b.p.items, seconds:b.seconds, bestTime:b.bestTime, hp:b.p.hp }));
});


test('多个帧率下长按投币，奖励和池内剩余的总数守恒', () => {
    for (const rate of [20, 30, 60, 90]) {
        const b = new Battle();
        b.shop();
        b.p.coins = 200;
        const table = new CoinTable(b, () => {});
        const amount = table.pile.length;
        assert.equal(amount, 80);
        assert.equal(table.pile.filter(piece => piece.item).length, 12);
        table.press();
        for (let i = 0; i < 25; i++) {
            table.lane = i % 5;
            for (let j = 0; j < rate * 3; j++) {
                table.update(1 / rate);
            }
        }
        assert.equal(b.p.coins, 0);
        assert.equal(table.paid, 200);
        assert.equal(table.pile.length + table.totalWins, 200 + amount);
        assert.ok(table.pile.every(piece => Number.isFinite(piece.depth + piece.x)));
        assert.ok(b.p.items > 0);
    }
});
