const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const dir = path.resolve(__dirname, '../..');
const out = path.join(dir, 'temp/tata-machine-tests');
const nodeModules = path.join(process.env.COCOS_CREATOR_ROOT || 'D:/cocos/Creator/3.8.8', 'resources/app.asar.unpacked/node_modules');
execFileSync(process.execPath, [path.join(nodeModules, 'typescript/lib/tsc.js'), '--strict', '--target', 'es2018', '--module', 'commonjs', '--skipLibCheck', '--esModuleInterop', '--lib', 'es2018', '--outDir', out, 'assets/script/Tata/Journey.ts', 'assets/script/Tata/LocalGM.ts', 'assets/script/Tata/CoinTable.ts', 'assets/script/Tata/MachinePhysics.ts'], { cwd: dir, stdio: 'inherit' });
const cannon = fs.readFileSync(path.join(dir, 'assets/script/Tata/MachineCannon.js'), 'utf8');
fs.writeFileSync(path.join(out, 'MachineCannon.js'), cannon.replace('export default ', 'module.exports = '));
const { CoinTable, lottery } = require(path.join(out, 'CoinTable'));
const { Journey } = require(path.join(out, 'Journey'));
const { Rules } = require(path.join(out, 'Rules'));
const { MachinePhysics } = require(path.join(out, 'MachinePhysics'));

class Board {
    tokens = [];
    hits = [];
    inFlight = false;
    towerStanding = false;
    emit = [];
    shocks = 0;
    get count() { return this.tokens.length; }
    seed(tokens) { this.tokens = tokens; }
    shoot(token, lane) { this.emit.push(lane); this.tokens.push(token); }
    drop(token) { this.tokens.push(token); }
    tower(tokens) { this.towerStanding = true; this.tokens.push(...tokens); }
    shock() { this.shocks++; }
    step(motion) {
        assert.ok(!motion.wall || motion.front <= 130);
        return this.hits.splice(0);
    }
    snapshot() { return { tokens:this.tokens, motion:{} }; }
    restore(data) { this.tokens = data.tokens; }
}

function setup(world = new Board()) {
    const p = new Journey();
    const t = new CoinTable(p, world, undefined, 73);
    return { p, t, world };
}
function run(t, n) {
    for (let i = 0; i < n; i++) t.update(1 / 60);
}
function launch(t) {
    t.press();
    t.release();
}

test('库存门槛按组校验，五枚同向，跨过第五枚只补给一次', () => {
    const {p,t,world} = setup();
    for(const [coins, cap] of [[0,0],[1,1],[49,1],[50,2],[99,2],[100,3],[149,3],[150,5]]) {
        p.coins = coins;
        assert.equal(t.maximum, cap);
    }
    t.data.group = 5;
    t.press();
    assert.equal(p.coins,145);
    run(t,91);
    assert.equal(p.shots,4);
    run(t,1);
    assert.equal(p.shots,5);
    assert.deepEqual(world.emit,[4,4,4,4,4]);
    assert.equal(t.data.group,3);
    run(t,9);
    t.release();
    assert.equal(p.coins,142);
    assert.equal(world.emit[5],5);
    run(t,100);
    assert.equal(p.shots,8);
    assert.equal(world.tokens.filter(x=>x.source==='gift').length,10);
    assert.ok(t.data.pity.every(n=>n===8));
});

test('入库按币号去重，双倍只作用于人物经验，一个网支持两期', () => {
    const {p,t,world} = setup();
    p.researchActive = true;
    t.data.doubleEnd=3;
    world.hits.push({id:'c1',net:true,x:0},{id:'c1',net:true,x:0});
    run(t,2);
    assert.equal(p.xp,20);
    assert.equal(p.points,1);
    assert.equal(p.medals,2);
    world.hits.push({id:'c2',net:false,x:0});
    run(t,1);
    assert.equal(p.xp,30);
    assert.equal(t.data.receipts,2);
    assert.ok(t.data.pity.every(n=>n===0));
});

test('已扣未出膛的五连组重启后续发，切页等待完成，塔未倒不触发', () => {
    const {p,t,world} = setup();
    t.data.group = 5;
    world.towerStanding=true;
    t.data.pity[7]=169;
    launch(t);
    run(t,23);
    assert.equal(t.data.pity[7],170);
    assert.equal(t.data.triggers[7],0);
    const next = new Board();
    const restored = new CoinTable(p,next,JSON.parse(JSON.stringify(t.snapshot())));
    restored.drain();
    assert.ok(!restored.canLeave);
    run(restored,400);
    assert.equal(p.coins,155);
    assert.equal(p.shots,5);
    assert.equal(next.emit.length,3);
    assert.equal(restored.data.triggers[7],1);
    assert.ok(restored.canLeave);
    assert.equal(next.count,75);
});

test('十项同币命中，动作互斥且全部兑现，保底分别清零', () => {
    const {t,p,world}=setup();
    t.data.pity = lottery.map(e=>e.guarantee-1);
    launch(t);
    assert.ok(t.data.triggers.every(n=>n===1));
    assert.ok(t.data.pity.every(n=>n===0));
    assert.equal(t.doubleSeconds,12);
    t.drain();
    run(t,640);
    assert.ok(t.canLeave);
    assert.equal(world.shocks,3);
    assert.equal(world.tokens.filter(x=>x.source==='refill').length,15);
    assert.equal(world.tokens.filter(x=>x.source==='small').length,8);
    assert.equal(world.tokens.filter(x=>x.source==='gem').length,20);
    assert.equal(p.diamonds,0);
    assert.equal(p.shots,1);
});

test('节点可跨级，关卡首胜与章末奖励同一局只发一次', () => {
    const p=new Journey();
    p.gainXp(200+260+80);
    assert.deepEqual([p.level,p.node,p.attack,p.xp],[3,1,22,80]);
    p.stage=3;
    p.attempts++;
    assert.ok(p.finish(1,true,55,21));
    assert.ok(!p.finish(1,true,55,21));
    assert.deepEqual([p.stage,p.diamonds,p.coins,p.reserve],[4,10,180,40]);
    assert.ok(p.finish(++p.attempts,false,1,1));
    assert.equal(p.stage,4);
});

test('八棱柱 3D 实机逻辑，连续投放、存档、恢复、入库数守恒且可切页', tcase => {
    const {p,t,world}=setup(new MachinePhysics());
    t.data.group=5;
    t.press();
    run(t,400);
    const simulation=new MachinePhysics();
    const next=new CoinTable(p,simulation,JSON.parse(JSON.stringify(t.snapshot())));
    next.press();
    run(next,1400);
    next.drain();
    for (let i=0;!next.canLeave && i<1500;i++) run(next,1);
    tcase.diagnostic(JSON.stringify({launched:p.shots,receipts:next.data.receipts,remaining:simulation.bodies.length,events:next.data.triggers,frame:next.data.frame}));
    assert.ok(next.canLeave);
    assert.ok(next.data.receipts>0);
    assert.equal(simulation.bodies.length+next.data.receipts,next.data.serial);
    for (const piece of simulation.bodies) assert.ok(Number.isFinite(piece.body.position.y));
    world.dispose();
    simulation.dispose();
});

test('新档空转不送奖，首投只走真实触台碰撞，选路能改变前沿掉落', () => {
    for (const [lane, key] of [[0,'elixir'],[4,'sword'],[9,'scroll']]) {
        const {p,t,world} = setup(new MachinePhysics());
        run(t, 180 + lane * 12);
        assert.equal(t.data.receipts, 0);
        assert.equal(world.count, 36);
        assert.equal(world.bodies.filter(piece => piece.token.kind === 'coin').length, 30);
        const itemId = world.bodies.find(item => item.token.kind === key && item.body.position.z > 12).token.id;
        for (const {body} of world.bodies) {
            assert.ok(body.aabb.upperBound.z >= body.position.z && body.aabb.lowerBound.z <= body.position.z);
        }
        t.aim(lane);
        launch(t);
        const paid = world.bodies.find(item => item.token.source === 'stock');
        let frame = 0;
        while (paid.flight && frame < 90) {
            run(t,1);
            frame++;
        }
        assert.ok(frame >= 15 && frame <= 22, '首次接触帧 ' + frame);
        assert.ok(t.data.live[itemId], '触台之前不能发奖');
        run(t, 80);
        assert.equal(p.coins,159);
        assert.ok(!t.data.live[itemId], '目标法宝需真实入库 ' + key);
        if (key === 'sword') assert.equal(p.weapons,1);
        assert.equal(t.data.receipts + world.count,37);
        world.dispose();
    }
});

test('途中恢复不重扣、不漏发，休眠物体的碰撞范围与实际位置一致', () => {
    const {p,t,world}=setup(new MachinePhysics());
    launch(t);
    run(t,23);
    const board=new MachinePhysics();
    const restored = new CoinTable(p,board,JSON.parse(JSON.stringify(t.snapshot())));
    for(const {body} of board.bodies){
        assert.ok(body.aabb.upperBound.z >= body.position.z && body.aabb.lowerBound.z <= body.position.z);
    }
    run(restored,180);
    assert.equal(p.weapons,1);
    assert.equal(p.coins,159);
    assert.equal(p.shots,1);
    assert.equal(restored.data.receipts + board.count,37);
    board.dispose();
    world.dispose();
});

test('冷却内多点只保留一次，收尾取消未扣款请求，回到机台不重放旧灯', () => {
    const {p,t,world}=setup();
    launch(t);
    t.aim(9);
    launch(t);
    launch(t);
    run(t,30);
    assert.deepEqual(world.emit,[4,9]);
    launch(t);
    t.data.lightSlots=[2];
    t.drain();
    run(t,90);
    assert.equal(p.shots,2);
    assert.equal(t.data.lightSlots.length,0);
    assert.equal(t.canLeave,true);
});

test('每 12 枚额外补一件宝物，不额外扣库存，不推进事件进度，不触发网分', () => {
    const {p,t,world}=setup();
    t.press();
    run(t,330);
    t.release();
    const drop=world.tokens.find(piece => piece.source === 'relic');
    assert.equal(drop.kind,'sword');
    assert.equal(p.shots,12);
    assert.equal(p.coins,148);
    assert.ok(t.data.pity.every(n=>n===12));
    assert.equal(p.weapons,0);
    world.hits.push({id:drop.id,x:0,net:true},{id:drop.id,x:0,net:true});
    run(t,1);
    assert.equal(p.weapons,1);
    assert.equal(p.points,0);
    assert.equal(p.xp,0);
});

test('八棱币、盒体与钻石的快速接触检测与原厂算法逐点相同', tcase => {
    const C = require(path.join(out, 'MachineCannon'));
    const { prepareMachineShape } = require(path.join(out, 'MachineContact'));
    const factories = [
        () => new C.Cylinder(0.75,0.75,0.24,8,true),
        () => new C.Box(new C.Vec3(5,0.5,3.667)),
        () => new C.Cylinder(0.48,0.28,0.58,6,true),
        () => new C.Box(new C.Vec3(0.62,0.43,0.57))
    ];
    let seed = 7324;
    function rnd() {
        seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
        return seed / 4294967296;
    }
    function orientation(flat) {
        return flat ? new C.Quaternion() : new C.Quaternion().setFromEuler(rnd()*3,rnd()*5,rnd()*4);
    }
    function hull(index, fast) {
        const shape = factories[index]();
        if (fast) prepareMachineShape(shape);
        return shape.convexPolyhedronRepresentation || shape;
    }
    let points = 0;
    for (const [left,right] of [[0,0],[0,1],[1,0],[0,2],[2,0],[0,3],[3,0],[1,2],[3,3]]) {
        const originalA = hull(left,false);
        const originalB = hull(right,false);
        const actualA = hull(left,true);
        const actualB = hull(right,true);
        for (let i=0;i<500;i++) {
            const flat = i%3===0;
            const a = new C.Vec3(rnd()*4,0,rnd()*3);
            const b = new C.Vec3(a.x+rnd()-.5,a.y+rnd()*(flat?.26:1.5),a.z+rnd()-.5);
            const qa = orientation(flat);
            const qb = orientation(flat);
            const normal = new C.Vec3();
            const expected = new C.Vec3();
            const colliding = originalA.findSeparatingAxis(originalB,a,qa,b,qb,expected);
            assert.equal(actualA.findSeparatingAxis(actualB,a,qa,b,qb,normal),colliding);
            if (!colliding) continue;
            assert.deepEqual(normal.toArray(),expected.toArray());
            const contacts = [];
            const reference = [];
            originalA.clipAgainstHull(a,qa,originalB,b,qb,expected,-100,100,reference);
            actualA.clipAgainstHull(a,qa,actualB,b,qb,normal,-100,100,contacts);
            assert.equal(contacts.length,reference.length);
            for (let n=0;n<contacts.length;n++) {
                const actual = contacts[n];
                const prior = reference[n];
                assert.equal(actual.depth,prior.depth);
                assert.deepEqual(actual.normal.toArray(),prior.normal.toArray());
                assert.deepEqual(actual.point.toArray(),prior.point.toArray());
                points++;
            }
        }
    }
    tcase.diagnostic('原厂算法对照，共检查 ' + points + ' 个接触点');
    assert.ok(points > 5000);
});

test('完整与精简模式按同一输入和种子推进，机台结果、姿态和账目一致', () => {
    const simulate = simple => {
        const {p,t,world}=setup(new MachinePhysics());
        p.lowFx = simple;
        p.researchActive = true;
        t.data.group = 5;
        t.press();
        run(t,152);
        t.drain();
        for (let i=0;!t.canLeave && i<600;i++) run(t,1);
        assert.ok(t.canLeave);
        assert.ok(t.data.receipts > 0);
        assert.equal(t.data.serial,t.data.receipts+world.count);
        const data = t.snapshot();
        world.dispose();
        const {lowFx,...account} = p;
        return {account,data};
    };
    assert.deepEqual(simulate(true),simulate(false));
});

const { LocalGM } = require(path.join(out, 'LocalGM'));

function reloadJourney(profile) {
    return Object.assign(new Journey(), JSON.parse(JSON.stringify(profile)));
}

test('旧版两章已通关的第 7 关存档接续新章，重进不补发第 6 关章末奖励', () => {
    const old = {
        stage: 7,
        attempts: 9,
        settled: 9,
        coins: 166,
        reserve: 0,
        diamonds: 20,
        weapon: 2,
        bans: ['frost', 'chain'],
        lastResult: { stage: 6, won: true, kills: 91, seconds: 42, reward: '首通与章末奖励已到账' }
    };
    const p = reloadJourney(old);
    assert.ok(Rules.stages.length >= 7);
    assert.equal(p.setup().stage, 7);
    assert.equal(p.finish(p.attempts, true, 91, 42), false);
    assert.deepEqual([p.stage, p.coins, p.reserve, p.diamonds], [7, 166, 0, 20]);
    assert.deepEqual(p.lastResult, old.lastResult);
    assert.equal(p.finish(++p.attempts, false, 6, 15), true);
    assert.deepEqual([p.stage, p.coins, p.reserve, p.diamonds], [7, 166, 0, 20]);
    assert.equal(p.finish(++p.attempts, true, 70, 50), true);
    const next = reloadJourney(p);
    assert.equal(next.finish(next.attempts, true, 70, 50), false);
    assert.deepEqual([next.stage, next.coins, next.reserve, next.diamonds], [8, 180, 6, 20]);
    assert.deepEqual(next.bans, old.bans);
    assert.equal(next.weapon, old.weapon);
    assert.equal(next.lastResult.stage, 7);
});

test('主线逐关首通与整章奖励持久化，末关重进和新编号均不能重复发奖', () => {
    let p = new Journey();
    const count = Rules.stages.length;
    const startingCoins = p.coins;
    assert.equal(count % 3, 0);
    for (let stage = 1; stage <= count; stage++) {
        assert.equal(p.setup().stage, stage);
        const before = p.coins + p.reserve;
        const diamonds = p.diamonds;
        const id = ++p.attempts;
        assert.equal(p.finish(id + 1, true, 50, 30), false);
        assert.equal(p.finish(id, true, 50, 30), true);
        const chapterEnd = stage % 3 === 0;
        assert.equal(p.coins + p.reserve, before + (chapterEnd ? 60 : 20));
        assert.equal(p.diamonds, diamonds + (chapterEnd ? 10 : 0));
        assert.equal(p.lastResult.stage, stage);
        assert.equal(p.lastResult.won, true);
        assert.equal(p.stage, stage + 1);
        const settled = JSON.stringify(p);
        p = reloadJourney(p);
        assert.equal(p.finish(id, true, 72, 45), false);
        assert.equal(p.finish(id, false, 0, 0), false);
        assert.equal(JSON.stringify(p), settled);
    }
    assert.equal(p.stage, count + 1);
    assert.equal(p.coins + p.reserve, startingCoins + 20 * count + 40 * (count / 3));
    assert.equal(p.diamonds, 10 * (count / 3));
    assert.equal(p.finish(++p.attempts, true, 0, 0), false);
    assert.equal(p.finish(p.attempts, false, 0, 0), false);
    const restored = reloadJourney(p);
    assert.equal(restored.stage, count + 1);
    assert.equal(restored.lastResult.stage, count);
    assert.equal(restored.lastResult.won, true);
    assert.equal(restored.coins + restored.reserve, startingCoins + 20 * count + 40 * (count / 3));
    assert.equal(restored.diamonds, 10 * (count / 3));
});

test('GM 选关和加币只改副本，保留养成，超出库存的战币进入储备', () => {
    const p = new Journey();
    const last = Rules.stages.length;
    const complete = last + 1;
    p.stage = complete;
    p.weapon = 2;
    p.level = 6;
    p.attempts = 11;
    p.settled = 10;
    p.lastResult = { stage:last, won:true, reward:'通关' };
    const gm = new LocalGM();
    assert.equal(gm.changed,false);
    gm.coins = 1000;
    const money = gm.preview(p);
    assert.deepEqual([money.coins,money.reserve,money.stage,money.settled],[180,980,complete,10]);
    assert.equal(money.lastResult.won,true);
    gm.stage = 1;
    const first = gm.preview(p);
    assert.equal(first.stage,1);
    assert.equal(first.attempts,first.settled);
    assert.equal(first.lastResult,null);
    assert.deepEqual([first.level,first.weapon],[6,2]);
    assert.equal(first.finish(11,true,45,20),false);
    assert.deepEqual([p.stage,p.coins,p.reserve,p.settled],[complete,160,0,10]);
    for (let stage = 1; stage <= last; stage++) {
        gm.stage = stage;
        const selected = gm.preview(p);
        assert.equal(selected.setup().stage, stage);
        assert.equal(selected.lastResult, null);
        assert.equal(selected.settled, selected.attempts);
        assert.equal(selected.finish(p.attempts, true, 90, 31), false);
    }
    for (const invalid of [-1, 1.5, complete, complete + 1, NaN, Infinity]) {
        gm.stage = invalid;
        assert.throws(() => gm.preview(p));
    }
    gm.stage = last;
    gm.coins = -1;
    assert.throws(()=>gm.preview(p));
});

test('同位置连续入库的雷法卷、紫战币与铜币分别按实体编号提示，只发放一次', () => {
    const {p,t,world} = setup();
    const events = [];
    t.onNotice = e => events.push(e);
    const relic=world.tokens.find(piece=>piece.kind==='scroll');
    const violet=t.token('stock',4);
    const copper=world.tokens[0];
    world.hits.push(...[relic,violet,copper,relic].map(piece=>({id:piece.id,x:110,net:false})));
    run(t,1);
    const drops = events.filter(e=>e.type==='collect');
    assert.deepEqual(drops.map(e=>e.entity.id),[relic.id,violet.id,copper.id]);
    assert.deepEqual(drops.map(e=>e.entity.kind),['scroll','coin','coin']);
    assert.deepEqual(drops.map(e=>e.entity.quality),[1,4,1]);
    assert.match(drops[1].title,/紫战币/);
    assert.equal(p.diamonds,3);
    assert.equal(p.xp,40);
    assert.equal(t.data.receipts,3);
});

test('恢复 GM 备份时保留同一玩家和回调，清除临时输入，已扣的五连组只补发剩余币', () => {
    const {p,t,world} = setup(new MachinePhysics());
    const callback = t.onNotice;
    t.data.group = 5;
    t.press();
    run(t,30);
    const snap = JSON.parse(JSON.stringify({player:p, table:t.snapshot()}));
    const json = JSON.stringify(snap);
    t.drain();
    run(t,140);
    Object.assign(p,snap.player);
    t.restore(snap.table);
    assert.equal(t.held,false);
    assert.equal(t.settling,false);
    assert.equal(t.player,p);
    assert.equal(t.onNotice,callback);
    assert.equal(t.data.pending.length,3);
    run(t,135);
    assert.equal(p.shots,5);
    assert.equal(p.coins,155);
    assert.equal(t.data.receipts+world.count,t.data.serial);
    assert.equal(JSON.stringify(snap),json);
    world.dispose();
});
