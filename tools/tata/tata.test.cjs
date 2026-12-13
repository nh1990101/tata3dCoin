const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const creator = process.env.COCOS_CREATOR_ROOT || 'D:/cocos/Creator/3.8.8';
const compiler = path.join(creator, 'resources/app.asar.unpacked/node_modules/typescript/lib/tsc.js');
const project = path.resolve(__dirname, '../..');
const out = path.join(project, 'temp/tata-tests');
execFileSync(process.execPath, [
    compiler, '--strict', '--skipLibCheck', '--target', 'es2018', '--module', 'commonjs',
    '--lib', 'es2018', '--outDir', out, 'assets/script/Tata/Battle.ts', 'assets/script/Tata/Rules.ts', 'assets/script/Tata/SpiritPose.ts'
], { cwd: project, stdio: 'inherit' });
const { Battle } = require(path.join(out, 'Battle'));
const { Rules } = require(path.join(out, 'Rules'));
const { SpiritPose } = require(path.join(out, 'SpiritPose'));

function start(setup = {}) {
    const battle = new Battle();
    battle.begin({ stage: 1, seed: 1234, ...setup });
    return battle;
}

function advance(b, frames) {
    for (let i = 0; i < frames; i++) {
        b.update(1 / 60);
    }
}

function isolate(b) {
    b.foes = [];
    b.projectiles = [];
    b.batches = [];
    b.unlock();
    return b;
}

function place(b, mid, x = 0, z = 0) {
    const foe = b.place(Rules.row(b.stage, mid, 0, 0, 1, 1, x, z), x, z);
    foe.spawn = 0;
    return foe;
}

function learn(b, key) {
    const choice = b.deck.candidates().find(item => item.key === key);
    assert.ok(choice, key);
    assert.ok(b.deck.apply(choice));
    b.syncBuild();
    return choice;
}

function select(b, key) {
    const index = b.choices.findIndex(card => card.key === key);
    assert.ok(b.choose(index < 0 ? 0 : index));
}

test('开局锁定配置，重试恢复中央满弹、一级武器、一级角色和空技能槽', () => {
    const bans = ['storm', 'frost'];
    const setup = { stage: 2, weapon: '赤焰铳', wallHp: 170, bans };
    const b = start(setup);
    bans.push('fire');
    assert.deepEqual(b.deck.bans, ['storm', 'frost']);
    assert.equal(b.p.hp, 170);
    assert.equal(b.p.level, 1);
    assert.equal(b.p.xp, 0);
    assert.equal(b.p.x, 0);
    assert.equal(b.p.z, 12);
    for (let i = 0; i < 4; i++) {
        learn(b, 'guns');
    }
    assert.deepEqual(b.guns.map(gun => gun.slot), [0, 1, 2, 3, 4]);
    assert.ok(!b.deck.candidates().some(card => card.key === 'guns'));
    learn(b, 'weapon');
    learn(b, 'swords');
    advance(b, 1);
    b.begin(setup);
    assert.equal(b.guns.length, 1);
    assert.equal(b.weaponLevel, 1);
    assert.equal(b.p.ammo, 30);
    assert.equal(b.skills.length, 0);
    for (const stage of [-1, 0, 1.5, NaN, Rules.stages.length + 1]) {
        assert.throws(() => b.begin({ stage }));
    }
});

test('保留前两章，旧档下一关与末关均可开战、重载，通关编号不能当作关卡', () => {
    const firstChapters = [
        ['溪桥', [10, 14, 18], 1, 0.1],
        ['竹林', [12, 16, 22], 1.18, 0.11],
        ['云阙关', [14, 18, 23], 1.27, 0.12],
        ['赤枫渡', [13, 16, 20, 24], 1.47, 0.1],
        ['焚天栈道', [15, 20, 24, 28], 1.65, 0.11],
        ['镇妖台', [15, 21, 25, 30], 1.76, 0.12]
    ];
    const count = Rules.stages.length;
    assert.ok(count > firstChapters.length);
    assert.equal(count % 3, 0);
    assert.deepEqual(Rules.stages.slice(0, firstChapters.length).map(s =>
        [s.name, s.waves, s.scale, s.waveStep]
    ), firstChapters);
    for (const stage of [7, count]) {
        const b = start({ stage });
        assert.equal(b.stage.id, stage);
        assert.equal(b.wave, 0);
        advance(b, 12);
        const saved = b.snapshot();
        const restored = new Battle();
        assert.ok(restored.restore(saved));
        assert.equal(restored.mode, 'pause');
        assert.equal(restored.stage.id, stage);
        restored.proceed();
        advance(restored, 21);
        advance(b, 21);
        assert.equal(restored.snapshot(), b.snapshot());
        const invalid = JSON.parse(saved);
        invalid.state.setup.stage = count + 1;
        assert.equal(new Battle().restore(JSON.stringify(invalid)), false);
    }
});

test('三种武器和全主线刷怪行的基础值、次数、章节首领与波次系数可解出', () => {
    for (const weapon of Rules.weapons) {
        assert.ok(weapon.count.every(count => count >= 1 && count <= weapon.clip));
        assert.ok(weapon.fit.every(key => Rules.skills.some(skill => skill.key === key)));
    }
    for (const [index, stage] of Rules.stages.entries()) {
        assert.equal(stage.id, index + 1);
        assert.equal(stage.boss, stage.id % 3 === 0);
        assert.ok(stage.waves.length > 0);
        for (let wave = 0; wave < stage.waves.length; wave++) {
            assert.ok(Number.isInteger(stage.waves[wave]) && stage.waves[wave] > 0);
            const rows = Rules.rows(stage, wave);
            let count = 0;
            for (const row of rows) {
                assert.ok(Rules.monsters[row.mid]);
                assert.ok([row.hp, row.attack, row.defense, row.speed].every(Number.isFinite));
                if (row.mid !== 'barrel') {
                    count += row.count * row.times;
                }
            }
            assert.equal(count, stage.waves[wave]);
            assert.equal(rows.some(row => row.mid === 'lord'), stage.boss && wave === stage.waves.length - 1);
        }
    }
    const b = isolate(start({ stage: 4 }));
    b.wave = 2;
    const row = Rules.row(b.stage, 'spawn', 0, 0, 1, 1, 0, 0);
    const summon = b.place(row, 0, 0);
    assert.equal(summon.hp, Math.round(row.hp * 1.2));
    assert.equal(summon.damage, Math.round(row.attack * 1.2));
    assert.equal(summon.defense, 0);
    assert.equal(summon.speed, row.speed * 1.2);
});

test('拖动四边界即停，反向立即移动；松手空射保持方向，轻点空处保留锁定', () => {
    const b = isolate(start());
    b.drag(2000, 2000);
    assert.equal(b.p.crossX, b.aimRect.right);
    assert.equal(b.p.crossY, b.aimRect.bottom);
    b.drag(-1, -1);
    assert.equal(b.p.crossX, b.aimRect.right - 1);
    assert.equal(b.p.crossY, b.aimRect.bottom - 1);
    b.drag(-2000, -2000);
    b.release();
    advance(b, 25);
    assert.equal(b.p.crossX, b.aimRect.left);
    assert.equal(b.p.crossY, b.aimRect.top);
    assert.ok(b.guns[0].ammo < b.guns[0].clip);
    const foe = place(b, 'soldier');
    const point = b.project(b.focusPoint(foe));
    assert.ok(b.tap(point.x, point.y));
    assert.equal(b.auto, false);
    assert.equal(b.lockedId, foe.id);
    assert.equal(b.tap(0, 0), false);
    assert.equal(b.tap(70, 700), false);
    assert.equal(b.lockedId, foe.id);
    b.release();
    b.damage(foe, 500, foe);
    advance(b, 1);
    assert.equal(b.lockedId, null);
    assert.equal(b.p.crossX, point.x);
    b.toggleAuto();
    const oldAmmo = b.p.ammo;
    advance(b, 22);
    assert.ok(b.p.ammo < oldAmmo);
    assert.equal(b.p.crossY, point.y);
});

test('自动优先攻墙目标，同距按生成顺序，点选与自动失锁重选互不污染', () => {
    const b = isolate(start());
    const a = place(b, 'soldier', -1, 3);
    const c = place(b, 'soldier', 1, 3);
    const far = place(b, 'charger', 3, -6);
    b.track();
    assert.equal(b.targetId, a.id);
    far.windup = 0.2;
    b.track();
    assert.equal(b.targetId, far.id);
    const pt = b.project(b.focusPoint(c));
    assert.ok(b.tap(pt.x, pt.y));
    assert.ok(b.auto);
    assert.equal(b.lockedId, c.id);
    c.x = 100;
    b.track();
    assert.equal(b.lockedId, null);
    assert.equal(b.targetId, far.id);
});

test('双弹齐射保留不足余弹、独立换弹，增枪继承等级与现有枪计时', () => {
    const b = isolate(start({ weapon: '赤焰铳' }));
    learn(b, 'guns');
    const [center, left] = b.guns;
    left.ammo = 1;
    advance(b, 1);
    assert.equal(left.ammo, 1);
    assert.ok(left.reload > 0);
    assert.equal(center.ammo, center.clip - 2);
    assert.equal(b.projectiles.length, 2);
    const before = JSON.stringify(b.guns);
    learn(b, 'weapon');
    learn(b, 'guns');
    assert.equal(b.weaponLevel, 2);
    assert.equal(before, JSON.stringify(b.guns.slice(0, 2)));
    assert.equal(b.guns[2].ammo, b.guns[2].clip);
    advance(b, 68);
    assert.equal(left.reload, 0);
    assert.equal(left.ammo, left.clip - 2);
    assert.ok(center.ammo < center.clip - 2);
});

test('射出后按发射时快照飞行和穿透，离场发射者不影响既有飞弹', () => {
    const b = isolate(start({ weapon: '破军弩' }));
    const near = place(b, 'soldier', 0, 3);
    const far = place(b, 'soldier', 0, -3);
    b.track();
    b.updateGuns(1 / 60);
    assert.equal(b.guns[0].ammo, b.guns[0].clip - 1);
    assert.equal(near.hp, near.maxHp);
    b.p.power = 0;
    b.guns = [];
    for (let i = 0; i < 12; i++) {
        b.updateBullets(1 / 60);
    }
    assert.equal(near.hp, 0);
    assert.equal(far.hp, 0);
    assert.equal(b.kills, 2);
});

test('头部倍率、独立超时、护盾溢出和暂停冻结', () => {
    const b = isolate(start());
    b.aim(40, 240);
    const foe = place(b, 'shield');
    const shield = foe.shield;
    b.damage(foe, foe.defense + 80, foe, true);
    assert.equal(b.headCombo, 1);
    assert.equal(b.combo, 0);
    assert.equal(foe.shield, 0);
    assert.equal(foe.hp, foe.maxHp - (120 - shield));
    assert.ok(foe.stun > 0);
    const other = place(b, 'soldier', 2, 0);
    b.damage(other, 1000, other);
    assert.equal(b.combo, 1);
    b.pause();
    const state = b.snapshot();
    advance(b, 150);
    assert.equal(b.snapshot(), state);
    b.proceed();
    advance(b, 122);
    assert.equal(b.headCombo, 0);
    assert.equal(b.combo, 1);
    advance(b, 122);
    assert.equal(b.combo, 0);
});

test('首领独立部位按最大生命向上取整，弱点击破不扣主体或护盾，打断后失衡', () => {
    const b = isolate(start({ stage: 3 }));
    const boss = place(b, 'lord', 0, -5);
    boss.curseCD = 0;
    b.bossSpell(boss, 1 / 60);
    assert.equal(boss.weakMax, Math.ceil(boss.maxHp * 0.12));
    const point = b.project(b.weakPoint(boss));
    assert.ok(b.tap(point.x, point.y));
    assert.ok(b.lockedWeak);
    const oldShield = boss.shield;
    b.damage(boss, boss.defense + 70, boss, false, true);
    assert.equal(boss.weakHp, boss.weakMax - 70);
    b.damage(boss, boss.weakMax + 100, boss, false, true);
    assert.ok(boss.stun > 0);
    assert.equal(boss.hp, boss.maxHp);
    assert.equal(boss.shield, oldShield);
    assert.equal(boss.weakTime, 0);
    assert.equal(b.headCombo, 0);
    assert.equal(b.lockedId, null);
    boss.curseCD = 0;
    b.bossSpell(boss, 1 / 60);
    boss.weakTime = 0.01;
    b.bossSpell(boss, 1 / 60);
    assert.equal(b.p.hp, b.p.maxHp - boss.damage);
});

test('油桶不自动锁定、不计击杀经验，爆炸击杀的召唤物逐只记账且只结算一次', () => {
    const b = isolate(start());
    const barrel = place(b, 'barrel');
    b.track();
    assert.equal(b.targetId, null);
    for (let i = 0; i < 3; i++) {
        place(b, 'spawn', i, -1);
    }
    b.damage(barrel, 30, barrel);
    b.damage(barrel, 30, barrel);
    assert.equal(b.kills, 3);
    assert.equal(b.p.xp, 18);
});

test('连升两级按顺序选完才发箱，重连面板与已发技能一致，继续不会重复发奖', () => {
    const b = isolate(start());
    b.p.xp = 90;
    const boss = place(b, 'lord');
    b.damage(boss, 100000, boss);
    assert.equal(b.p.level, 3);
    assert.equal(b.p.xp, 35);
    assert.equal(b.deck.pendingLevels, 2);
    assert.ok(b.showRewards());
    assert.equal(b.mode, 'choice');
    const candidates = JSON.stringify(b.choices);
    const restored = new Battle();
    assert.ok(restored.restore(b.snapshot()));
    assert.equal(JSON.stringify(restored.choices), candidates);
    assert.equal(restored.mode, 'choice');
    const oldRound = restored.deck.round;
    select(restored, 'swords');
    assert.equal(restored.mode, 'choice');
    assert.equal(restored.choices[1].key, 'guns');
    assert.equal(restored.choose(1, oldRound), false);
    assert.ok(restored.choose(1));
    assert.equal(restored.guns.length, 2);
    assert.equal(restored.mode, 'chest');
    const skills = JSON.stringify(restored.skills);
    assert.ok(b.restore(restored.snapshot()));
    assert.equal(JSON.stringify(b.chest), JSON.stringify(restored.chest));
    assert.equal(JSON.stringify(b.skills), skills);
    b.acceptChest();
    b.acceptChest();
    assert.equal(b.mode, 'fight');
    assert.equal(JSON.stringify(b.skills), skills);
});

test('品质上限、禁用、六槽、双觉醒、引导回退和空池静默跳过', () => {
    const b = start({ quality: 6, bans: ['chain', 'swords', 'guard'] });
    const first = b.deck.offer();
    assert.equal(first[0].kind, 'skill');
    assert.ok(first.every(card => !b.deck.bans.includes(card.key)));
    assert.equal(new Set(first.map(card => card.key)).size, first.length);
    for (const key of ['frost', 'wind', 'storm', 'heal', 'rain', 'vortex']) {
        for (let j = 0; j < 5; j++) {
            learn(b, key);
        }
    }
    learn(b, 'frost');
    learn(b, 'wind');
    assert.equal(b.skills.filter(skill => skill.level === 6).length, 2);
    assert.equal(b.deck.candidates(true).length, 0);
    assert.equal(b.deck.offer().length, 2);
    while (b.weaponLevel < b.maxLevel) {
        learn(b, 'weapon');
    }
    assert.equal(b.deck.offer().length, 1);
    for (let j = 0; j < 4; j++) {
        learn(b, 'guns');
    }
    b.deck.pendingLevels = 2;
    b.deck.pendingBoxes.push(4);
    assert.equal(b.showRewards(), false);
    assert.equal(b.deck.pendingLevels, 0);
    assert.equal(b.deck.pendingBoxes.length, 0);
    assert.equal(b.deck.round, 5);
});

test('17 项技能均能实际触发，飞剑抵达后才命中', () => {
    assert.equal(Rules.skills.length, 17);
    for (const skill of Rules.skills) {
        const b = isolate(start());
        learn(b, skill.key);
        const foe = place(b, 'shield', 0, 4);
        const before = foe.hp + foe.shield;
        b.p.hp = 25;
        b.updateSkills(1 / 60);
        assert.ok(b.skills[0].cool > 0, skill.key);
        if (skill.key === 'swords') {
            assert.equal(foe.hp + foe.shield, before);
            b.updateSkills(0.3);
        }
        if (skill.key === 'heal') {
            assert.ok(b.p.hp > 25);
        } else if (skill.key === 'guard') {
            assert.ok(b.p.guard > 0);
        } else {
            assert.ok(foe.hp + foe.shield < before, skill.key);
        }
    }
});

test('同一逻辑步墙归零与胜利冲突时失败优先，清理待选与飞弹', () => {
    const b = isolate(start());
    b.downed = b.total;
    b.p.hp = 0;
    b.deck.pendingLevels = 1;
    b.deck.pendingBoxes.push(2);
    advance(b, 1);
    assert.equal(b.mode, 'lose');
    assert.equal(b.deck.pendingLevels, 0);
    assert.equal(b.deck.pendingBoxes.length, 0);
    assert.equal(b.projectiles.length, 0);
});

test('战斗恢复后保持暂停，飞行距离、冷却、换弹及锁定可精确续算', () => {
    const b = start({ weapon: '赤焰铳' });
    learn(b, 'guns');
    b.guns[1].ammo = 1;
    const pt = b.project(b.focusPoint(b.foes[0]));
    b.tap(pt.x, pt.y);
    advance(b, 3);
    const snapshot = b.snapshot();
    const restored = new Battle();
    assert.equal(restored.restore('损坏记录'), false);
    assert.equal(restored.restore('{}'), false);
    assert.equal(restored.restore(snapshot), true);
    assert.equal(restored.mode, 'pause');
    restored.proceed();
    assert.deepEqual(restored.guns, b.guns);
    assert.deepEqual(restored.projectiles, b.projectiles);
    assert.equal(restored.lockedId, b.lockedId);
    advance(restored, 80);
    advance(b, 80);
    assert.equal(restored.snapshot(), b.snapshot());
});

test('全主线三种武器均能通关，实际演算波次、首领机制、升级和末击开箱', t => {
    let total = 0;
    for (const weapon of Rules.weapons) {
        let seconds = 0;
        let choices = 0;
        let chests = 0;
        for (const stage of Rules.stages) {
            const b = start({ stage: stage.id, weapon: weapon.name });
            let picks = 0;
            let boxes = 0;
            let windows = 0;
            for (let frame = 0; frame < 6000; frame++) {
                if (b.mode === 'choice') {
                    const keys = ['guns', 'weapon', 'swords', 'chain', 'blast', 'guard', 'storm', 'orb', 'heal'];
                    const preferred = keys.find(key => b.choices.some(c => c.key === key));
                    select(b, preferred);
                    picks++;
                }
                if (b.mode === 'chest') {
                    boxes++;
                    b.acceptChest();
                }
                if (b.mode === 'win' || b.mode === 'lose') {
                    break;
                }
                const boss = b.foes.find(foe => foe.weakHp > 0);
                if (boss && !b.lockedWeak) {
                    windows++;
                    const pt = b.project(b.weakPoint(boss));
                    b.tap(pt.x, pt.y);
                }
                b.update(1 / 30);
                assert.ok(b.guns.length >= 1 && b.guns.length <= 5);
                assert.ok(b.skills.length <= 6);
                assert.ok(b.p.ammo >= 0);
                assert.ok(b.left >= 0);
            }
            const run = weapon.name + ' 第 ' + stage.id + ' 关，战斗 ' + b.seconds.toFixed(2) + ' 秒';
            assert.equal(b.mode, 'win', run);
            assert.equal(b.wave + 1, stage.waves.length);
            assert.ok(boxes >= stage.waves.length, run);
            assert.equal(b.deck.pendingLevels, 0);
            assert.equal(b.deck.pendingBoxes.length, 0);
            assert.equal(windows > 0, stage.boss, run);
            assert.ok(b.seconds > 0 && Number.isFinite(b.seconds), run);
            assert.ok(picks > 0 && picks <= b.deck.round, run);
            seconds += b.seconds;
            choices += picks;
            chests += boxes;
            total++;
        }
        t.diagnostic(weapon.name + ' · ' + Rules.stages.length + ' 关纯战斗 ' + seconds.toFixed(2) + ' 秒（' + (seconds / 60).toFixed(2) + ' 分钟），升级选卡 ' + choices + ' 次，技能宝箱 ' + chests + ' 个，不计界面停留');
    }
    assert.equal(total, Rules.weapons.length * Rules.stages.length);
    t.diagnostic('通关样例 ' + total + ' 组');
});

test('墙前偏轴的怪物连续攻墙，起手、出击、回正与行走互斥', () => {
    for (const mid of ['soldier', 'charger', 'ghost', 'shield', 'lord']) {
        for (const sign of [-1, 1]) {
            const b = isolate(start({stage: 3, wallHp: 1000}));
            const pose = new SpiritPose();
            const x = sign * 0.95;
            const z = 12 - Rules.monsters[mid].reach;
            const foe = place(b, mid, x, z);
            foe.curseCD = 100;
            foe.summonWait = 100;
            b.guns[0].cool = 100;
            let hits = 0;
            let lifted = false;
            let relaxed = false;
            let hp = b.p.hp;
            for (let n = 0; n < 420; n++) {
                b.update(1 / 60);
                pose.sample(foe, b.clock);
                assert.equal(foe.walk, 0, mid);
                assert.equal(pose.stride, 0);
                assert.equal(foe.x, x);
                assert.equal(foe.z, z);
                if (pose.brace > 0.85) lifted = true;
                if (b.p.hp < hp) {
                    hits++;
                    assert.ok(lifted);
                    assert.equal(pose.strike, 1);
                    hp = b.p.hp;
                }
                if (hits && !foe.windup && !foe.attack && foe.wait > 0.2) {
                    assert.equal(pose.strike + pose.brace + pose.stagger + pose.recoil, 0);
                    relaxed = true;
                }
            }
            assert.ok(hits >= 3 && relaxed, mid);
        }
    }
});

test('失衡从冲击过渡到低头并在解除前平滑起身，暂停和读档保留动作进度', () => {
    for (const mid of ['lord', 'shield']) {
        const b = isolate(start({stage: 3, wallHp: 1000}));
        const pose = new SpiritPose();
        const f = place(b, mid, 0.9, 12 - Rules.monsters[mid].reach);
        f.curseCD = 100;
        f.summonWait = 100;
        b.guns[0].cool = 100;
        f.attack = 0.65;
        if (f.boss) f.weakHp = 10;
        b.damage(f, f.boss ? 100 : f.shield + f.defense, f, false, f.boss);
        assert.equal(f.attack + f.windup, 0);
        const duration = f.stun;
        assert.equal(duration, f.boss ? 2.1 : 0.78);
        advance(b, 4);
        pose.sample(f, b.clock);
        assert.ok(pose.recoil > 0.8 && pose.stagger < 0.1);
        advance(b, 16);
        pose.sample(f, b.clock);
        assert.equal(pose.stagger, 1);
        b.pause();
        const previous = { ...pose };
        advance(b, 25);
        pose.sample(f, b.clock);
        assert.deepEqual({ ...pose }, previous);
        const saved = new Battle();
        assert.ok(saved.restore(b.snapshot()));
        pose.sample(saved.foes[0], saved.clock);
        assert.deepEqual({ ...pose }, previous);
        b.proceed();
        while (f.stun > 0.08) advance(b, 1);
        pose.sample(f, b.clock);
        assert.ok(pose.stagger > 0 && pose.stagger < 0.25);
        advance(b, 6);
        pose.sample(f, b.clock);
        assert.equal(pose.stagger + pose.recoil + pose.stride, 0);
        assert.equal(b.p.hp, 1000);
    }
});

test('致死破盾与渲染器换人时清除上一个动作，不沿用失衡或攻击角度', () => {
    const b = isolate(start());
    const f = place(b, 'shield');
    const pose = new SpiritPose();
    f.windup = 0.14;
    pose.sample(f, b.clock);
    assert.ok(pose.brace > 0);
    b.damage(f, f.maxHp + f.shield + f.defense + 1, f);
    pose.sample(f, b.clock);
    assert.ok(f.dead);
    assert.equal(f.attack + f.windup + f.stun + f.walk, 0);
    assert.deepEqual(pose, new SpiritPose());
    const other = place(b, 'lord');
    other.weakTime = 1.7;
    pose.sample(other, b.clock);
    assert.equal(pose.casting, 1);
    pose.sample(place(b, 'soldier'), b.clock);
    assert.deepEqual(pose, new SpiritPose());
});
