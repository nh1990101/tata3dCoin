import { BlockInputEvents, Button, Color, EventTouch, Font, Game, game, isValid, KeyCode, Label, Node, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';
import { BaseBtn } from '../Component/BaseComp/BaseBtn';
import { BaseLabel } from '../Component/BaseComp/BaseLabel';
import { BaseSprite } from '../Component/BaseComp/BaseSprite';
import type { Battle } from './Battle';
import { CoinTable } from './CoinTable';
import type { CoinPiece, CoinWin } from './CoinTable';

interface CoinSpark {
    node: Node;
    x: number;
    y: number;
    speedX: number;
    speedY: number;
    life: number;
}

/** 聚宝阁使用 1080 × 1920 的原画坐标，根节点缩放到战斗界面的 540 × 960。 */
export class CoinPusher {
    private readonly root: Node;
    private readonly table: CoinTable;
    private readonly center = 540;
    private readonly startY = 120;
    private readonly depthScale = 1.16;
    private readonly gold = '#ffedbc';
    private readonly ids = ['sword', 'elixir', 'gourd', 'scroll'];
    private readonly names = ['青霄剑', '金丹', '玉葫芦', '雷法卷'];
    private readonly tints = ['#76fff3', '#ffa77d', '#b8ff80', '#ddb0ff'];
    private readonly descriptions = ['飞剑 +1', '灵力 +25%', '上限 +20 · 回满', '雷电连锁 +1'];
    private readonly pieces: BaseSprite[] = [];
    private readonly lamps: Node[] = [];
    private readonly lights: BaseSprite[] = [];
    private readonly tips: BaseLabel[] = [];
    private readonly sparks: CoinSpark[] = [];
    private readonly history: CoinWin[] = [];
    private readonly queue: CoinWin[] = [];
    private readonly historyNames: BaseLabel[] = [];
    private readonly historyText: BaseLabel[] = [];
    private readonly point = new Vec3();

    private board!: Node;
    private counter!: BaseLabel;
    private balance!: BaseLabel;
    private selected!: Node;
    private shuttle!: Node;
    private rim!: Node;
    private pileLayer!: Node;
    private feedButton!: BaseSprite;
    private feedLabel!: BaseLabel;
    private cost!: BaseLabel;
    private hint!: BaseLabel;
    private welcome!: Node;
    private result!: Node;
    private resultIcon!: BaseSprite;
    private resultName!: BaseLabel;
    private resultEffect!: BaseLabel;
    private resultToast!: BaseLabel;
    private last: CoinWin | null = null;
    private activeTouch: number | null = null;
    private used = 0;
    private flash = 0;
    private sparkle = 0;
    private oldBalance = -1;

    constructor(parent: Node, private readonly battle: Battle, private readonly art: (path: string) => SpriteFrame, private readonly font: Font, private readonly sound: (id: string) => void) {
        this.table = new CoinTable(battle, sound);
        this.root = this.makeNode(parent, 'CoinPusher', 1080, 1920);
        this.root.active = false;
        this.root.setScale(0.5, 0.5, 1);
        this.root.addComponent(BlockInputEvents);
        this.createCabinet();
        this.createControls();
        this.createJournal();
        game.on(Game.EVENT_HIDE, this.release, this);
    }

    private makeNode(parent: Node, name: string, width: number, height: number): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform).setContentSize(width, height);
        parent.addChild(node);
        return node;
    }

    private position(node: Node, x: number, y: number): void {
        node.setPosition(x - this.center, 960 - y, 0);
    }

    private sprite(parent: Node, key: string, x: number, y: number, width: number, height: number): BaseSprite {
        const node = this.makeNode(parent, key, width, height);
        const view = node.addComponent(BaseSprite);
        view.sizeMode = Sprite.SizeMode.CUSTOM;
        view.trim = false;
        view.setBorrowedFrame(this.art('Pool/' + key));
        this.position(node, x, y);
        return view;
    }

    private label(parent: Node, value: string, x: number, y: number, width: number, size: number, color: string, brush = false): BaseLabel {
        const node = this.makeNode(parent, 'Label', width, size * 1.6 + 6);
        const label = node.addComponent(BaseLabel);
        // 先固定排版再指定 TTF，避免切换字体时引擎按空字符串重算控件宽度。
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.2);
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.color = new Color().fromHEX(color);
        label.setText(value);
        if (brush && this.font) {
            label.font = this.font;
        }
        node.getComponent(UITransform)!.setContentSize(width, size * 1.6 + 6);
        this.position(node, x, y);
        return label;
    }

    private button(view: BaseSprite): void {
        const button = view.node.addComponent(BaseBtn);
        button.enableClickSound = false;
        button.target = view.node;
        button.transition = Button.Transition.SCALE;
        button.duration = 0.07;
        button.zoomScale = 0.96;
    }

    private cabinetY(y: number): number {
        return this.startY + y * this.depthScale;
    }

    /** 按原始机台的透视关系放置灯笼、入口、推板、筹码及落袋光点。 */
    private createCabinet(): void {
        this.board = this.sprite(this.root, 'board', 540, 960, 1080, 1920).node;
        for (const direction of [-1, 1]) {
            const lamp = this.sprite(this.root, 'lantern', this.center + 441 * direction, this.cabinetY(200), 140, 188 * this.depthScale);
            this.lamps.push(lamp.node);
            for (let i = 0; i < 11; i++) {
                const x = this.center + direction * (369 + 11.4 * i);
                this.lights.push(this.sprite(this.root, 'glow', x, this.cabinetY(278 + i * 35.2), 56, 58));
            }
        }
        this.selected = this.sprite(this.root, 'selection', this.center, this.cabinetY(205), 180, 180 * this.depthScale).node;
        this.shuttle = this.sprite(this.root, 'shuttle', this.center, 435, 688, 72).node;
        this.rim = this.sprite(this.root, 'rim', this.center, 445, 690, 22 * this.depthScale).node;
        this.pileLayer = this.makeNode(this.root, 'CoinPieces', 1080, 1920);
        const slots = this.makeNode(this.root, 'CoinSlots', 938, 645);
        this.position(slots, this.center, this.cabinetY(418));
        this.bindHold(slots);
        slots.on(Node.EventType.TOUCH_MOVE, this.dragSlot, this);
        for (let index = 0; index < 45; index++) {
            const node = this.sprite(this.root, 'spark', 0, 0, 22, 26).node;
            node.active = false;
            this.sparks.push({ node, x: 0, y: 0, speedX: 0, speedY: 0, life: 0 });
        }
    }

    private createControls(): void {
        this.sprite(this.root, 'cash', 96, 66, 69, 69);
        this.balance = this.label(this.root, '', 194, 67, 138, 49, this.gold);
        this.counter = this.label(this.root, '', this.center, 67, 412, 34, '#f0d09b');
        const back = this.sprite(this.root, 'return', 899, 69, 294, 98);
        this.button(back);
        this.label(back.node, '返回战斗', 574, 960, 169, 38, this.gold, true);
        back.node.on(Button.EventType.CLICK, this.leave, this);
        this.label(this.root, '池 中 法 宝', this.center, 1335, 290, 40, this.gold, true);
        for (let i = 0; i < this.ids.length; i++) {
            const x = 165 + i * 250;
            this.label(this.root, this.names[i], x, 1522, 216, 39, this.tints[i], true);
            this.tips.push(this.label(this.root, '', x, 1570, 224, 29, '#fff1ce'));
        }
        this.label(this.root, '推落铜钱抽符印，推落法宝直接获得', this.center, 1650, 976, 34, '#f5dfad');
        const previous = this.sprite(this.root, 'prev', 139, 1765, 190, 142);
        const next = this.sprite(this.root, 'next', 941, 1765, 190, 142);
        this.button(previous);
        this.button(next);
        previous.node.on(Button.EventType.CLICK, this.previousLane, this);
        next.node.on(Button.EventType.CLICK, this.nextLane, this);
        this.feedButton = this.sprite(this.root, 'feed', this.center, 1769, 592, 162);
        this.button(this.feedButton);
        this.feedLabel = this.label(this.feedButton.node, '投  币', 487, 956, 350, 69, '#472315', true);
        this.cost = this.label(this.feedButton.node, '× 1', 663, 958, 75, 34, '#472315');
        this.hint = this.label(this.root, '', this.center, 1881, 972, 31, '#d5e0cc');
        this.bindHold(this.feedButton.node);
    }

    /** 奖励展示区独立于币池，连落时仍能看清当前筹码。 */
    private createJournal(): void {
        this.welcome = this.makeNode(this.root, 'Welcome', 1080, 1920);
        this.label(this.welcome, '投下铜钱  ·  推动法宝', this.center, 1184, 650, 48, this.gold, true);
        this.label(this.welcome, '看准时机，试试中路', this.center, 1244, 604, 31, '#abdaca');
        this.result = this.makeNode(this.root, 'Result', 940, 172);
        this.position(this.result, this.center, 1210);
        this.resultIcon = this.sprite(this.result, 'fortune', 215, 960, 152, 152);
        this.resultName = this.label(this.result, '', 552, 933, 414, 58, this.gold, true);
        this.resultName.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.resultEffect = this.label(this.result, '', 590, 997, 484, 34, this.gold);
        this.resultEffect.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.resultToast = this.label(this.result, '', 845, 944, 210, 36, this.gold, true);
        for (let index = 0; index < 3; index++) {
            this.historyNames.push(this.label(this.root, '', 0, 1184, 271, 43, this.gold, true));
            this.historyText.push(this.label(this.root, '', 0, 1243, 271, 29, '#eee6c9'));
        }
    }

    private bindHold(node: Node): void {
        node.on(Node.EventType.TOUCH_START, this.beginHold, this);
        node.on(Node.EventType.TOUCH_END, this.endHold, this);
        node.on(Node.EventType.TOUCH_CANCEL, this.endHold, this);
    }

    /** 使用面板本地坐标，以免桌面黑边、缩放适配导致通道错位。 */
    private locate(event: EventTouch): boolean {
        const location = event.getUILocation();
        this.point.set(location.x, location.y, 0);
        const local = this.board.getComponent(UITransform)!.convertToNodeSpaceAR(this.point);
        const depth = (960 - local.y - this.startY) / this.depthScale;
        const laneWidth = 129 + Math.max(0, depth - 267) * 0.108;
        if (Math.abs(local.x) > laneWidth * 2.55) {
            return false;
        }
        this.table.lane = Math.max(0, Math.min(4, 2 + Math.round(local.x / laneWidth)));
        return true;
    }

    private beginHold(event: EventTouch): void {
        if (this.activeTouch !== null || this.battle.mode !== 'shop') {
            return;
        }
        if (event.currentTarget !== this.feedButton.node && !this.locate(event)) {
            return;
        }
        this.activeTouch = event.getID();
        this.table.press();
    }

    private dragSlot(event: EventTouch): void {
        if (this.activeTouch === event.getID()) {
            this.locate(event);
        }
    }

    private endHold(event: EventTouch): void {
        if (this.activeTouch === event.getID()) {
            this.release();
        }
    }

    private release(): void {
        this.activeTouch = null;
        this.table.held = false;
    }

    private previousLane(): void {
        this.table.lane = (this.table.lane + 4) % 5;
        this.sound('click');
    }

    private nextLane(): void {
        this.table.lane = (this.table.lane + 1) % 5;
        this.sound('click');
    }

    private leave(): void {
        if (this.battle.mode !== 'shop') {
            return;
        }
        this.release();
        this.sound('click');
        this.battle.leaveShop();
    }

    /** 外层统一转发桌面键盘事件，防止冲突时同时触发战斗技能。 */
    public keyDown(code: KeyCode): void {
        if (this.battle.mode !== 'shop') {
            return;
        }
        switch (code) {
            case KeyCode.ARROW_LEFT:
            case KeyCode.KEY_A:
                this.previousLane();
                break;
            case KeyCode.ARROW_RIGHT:
            case KeyCode.KEY_D:
                this.nextLane();
                break;
            case KeyCode.SPACE:
                this.table.press();
                break;
            case KeyCode.ESCAPE:
            case KeyCode.KEY_G:
                this.leave();
                break;
        }
    }

    /** 松开空格停止连续投币。 */
    public keyUp(code: KeyCode): void {
        if (code === KeyCode.SPACE && this.activeTouch === null) {
            this.release();
        }
    }

    private depthScaleAt(depth: number): number {
        return 0.92 + depth * 0.00063;
    }

    private projectDepth(depth: number): number {
        return 267 + depth * (0.672 + 0.000245 * depth);
    }

    private drawMachine(): void {
        const time = this.table.time;
        const front = this.table.front;
        const lip = this.projectDepth(front);
        const height = Math.max(1, lip - 268) * this.depthScale;
        this.position(this.shuttle, this.center, this.cabinetY(256) + height * 0.5);
        this.shuttle.setScale(1, height / 72, 1);
        this.position(this.rim, this.center, this.cabinetY(lip - 6));
        this.rim.setScale(700 * this.depthScaleAt(front) / 686, 1, 1);
        this.position(this.selected, this.center + 129 * (this.table.lane - 2), this.cabinetY(205));
        this.selected.setScale(1, 1 + 0.025 * Math.sin(time * 5), 1);
        for (let i = 0; i < this.lamps.length; i++) {
            this.lamps[i].angle = 3 * Math.sin(time * 2.7 + i * 2 - 1);
        }
        for (let i = 0; i < this.lights.length; i++) {
            const pulse = Math.max(0, Math.cos(time * 5 - i % 11 * 0.88), this.flash);
            this.lights[i].color = new Color(255, 255, 255, Math.round(85 + pulse * 170));
        }
    }

    /** 按深度依次复用精灵槽位，避免每帧调整大量兄弟节点的顺序。 */
    private paintPiece(piece: CoinPiece, x: number, y: number, radius: number, tilt: number, spin: number): void {
        const key = piece.item || 'coin';
        if (this.used === this.pieces.length) {
            this.pieces.push(this.sprite(this.pileLayer, key, 0, 0, 120, 120));
        }
        const sprite = this.pieces[this.used++];
        const frame = this.art('Pool/' + key);
        if (sprite.spriteFrame !== frame) {
            sprite.setBorrowedFrame(frame);
        }
        const node = sprite.node;
        node.active = true;
        this.position(node, x, this.cabinetY(y));
        let scale = radius / 48;
        if (piece.item) {
            scale *= 154 / 120;
        }
        node.setScale(scale, scale * this.depthScale * tilt, 1);
        node.angle = spin;
    }

    private drawCoins(): void {
        const previous = this.used;
        this.used = 0;
        for (const piece of this.table.pile) {
            const scale = this.depthScaleAt(piece.depth);
            const x = this.center + piece.x * scale;
            const y = this.projectDepth(piece.depth);
            if (piece.item) {
                this.paintPiece(piece, x, y - 10, 38.61 * scale, 1, 7 * Math.sin(piece.spin));
            } else {
                this.paintPiece(piece, x, y - 4, 33 * scale, 1, 12 * Math.sin(piece.spin));
            }
        }
        const depth = this.table.front + 31;
        for (const piece of this.table.incoming) {
            const ratio = piece.age / 0.4;
            const ease = 1 - Math.pow(1 - ratio, 3);
            const start = 129 * (piece.lane - 2);
            const x = this.center + start * (1 - ease) + piece.x * this.depthScaleAt(depth) * ease;
            const y = 202 + (this.projectDepth(depth) - 202) * ratio * ratio;
            const radius = piece.item ? 23 + 17 * ease : 22 + 12 * ease;
            this.paintPiece(piece, x, y, radius, 1 + 0.26 * Math.sin(ratio * Math.PI), 180 * ratio);
        }
        for (const piece of this.table.falling) {
            const ratio = piece.age / 0.5;
            const x = this.center + piece.x * this.depthScaleAt(piece.depth);
            const y = 669 + 172 * ratio * ratio;
            const shrink = Math.max(0, Math.min(1, (776 - y) / 46));
            const radius = piece.item ? 49 : 41;
            this.paintPiece(piece, x, y, radius * shrink, 0.3 + 0.7 * Math.abs(Math.cos(ratio * 7)), 180 * ratio);
        }
        for (let index = this.used; index < previous; index++) {
            this.pieces[index].node.active = false;
        }
    }

    private burst(win: CoinWin): void {
        this.flash = 1;
        const tint = new Color().fromHEX(win.prize.color);
        const count = win.piece.item ? 30 : 15;
        for (let i = 0; i < count; i++) {
            const spark = this.sparks[this.sparkle];
            this.sparkle = (this.sparkle + 1) % this.sparks.length;
            const speed = 80 + Math.random() * 320;
            const angle = Math.random() * 2 * Math.PI;
            spark.life = 0.48 + Math.random() * 0.44;
            spark.x = this.center + win.piece.x * this.depthScaleAt(win.piece.depth);
            spark.y = this.cabinetY(683);
            spark.speedX = speed * Math.cos(angle);
            spark.speedY = speed * Math.sin(angle) - 95;
            spark.node.active = true;
            spark.node.getComponent(BaseSprite)!.color = tint;
        }
    }

    private advanceSparks(dt: number): void {
        this.flash = Math.max(0, this.flash - dt);
        for (const spark of this.sparks) {
            if (spark.life <= 0) {
                continue;
            }
            spark.life -= dt;
            if (spark.life <= 0) {
                spark.node.active = false;
                continue;
            }
            spark.x += spark.speedX * dt;
            spark.y += spark.speedY * dt;
            spark.speedY += 520 * dt;
            const scale = Math.min(1, spark.life * 2);
            spark.node.setScale(scale, scale, 1);
            this.position(spark.node, spark.x, spark.y);
        }
    }

    private refreshBalance(): void {
        const value = this.battle.p.coins;
        const empty = value <= 0;
        if (value !== this.oldBalance) {
            this.oldBalance = value;
            this.balance.setText(String(value));
            this.balance.color = new Color().fromHEX(empty ? '#ffab85' : this.gold);
            this.feedButton.setBorrowedFrame(this.art(empty ? 'Pool/empty' : 'Pool/feed'));
            this.feedLabel.setText(empty ? '铜钱不足' : '投  币');
            this.feedLabel.fontSize = empty ? 57 : 69;
            this.feedLabel.color = new Color().fromHEX(empty ? '#d4d0be' : '#472315');
            this.feedLabel.node.setPosition(empty ? 0 : -53, 4, 0);
            this.cost.node.active = !empty;
            this.hint.setText(empty ? '返回战斗，斩妖获取铜钱' : '点击通道投币  ·  长按连投  ·  左右换道');
            this.hint.color = new Color().fromHEX(empty ? '#ffb58c' : '#d5e0cc');
        }
        const count = '已获 ' + this.table.totalWins + ' 件';
        if (this.counter.string !== count) {
            this.counter.setText(count);
        }
        for (let index = 0; index < this.ids.length; index++) {
            const effect = this.battle.preview(this.ids[index]) || this.descriptions[index];
            if (this.tips[index].string !== effect) {
                this.tips[index].setText(effect);
            }
        }
    }

    /** 实物单独排队显示，防止紧接的普通落币覆盖已获法宝。 */
    private showWin(win: CoinWin): void {
        this.last = win;
        this.welcome.active = false;
        this.result.active = true;
        this.hideHistory();
        const item = win.piece.item;
        const key = item ? 'icon_' + item : 'fortune';
        this.resultIcon.setBorrowedFrame(this.art('Pool/' + key));
        this.resultName.setText(win.prize.name);
        this.resultName.color = new Color().fromHEX(win.prize.color);
        this.resultEffect.setText(win.prize.desc);
        let toast = '祈福所得';
        if (item) {
            toast = '法宝入手';
        } else if (win.streak > 1) {
            toast = '连落 ' + win.streak + ' 枚';
        }
        this.resultToast.setText(toast);
    }

    private hideHistory(): void {
        for (let i = 0; i < 3; i++) {
            this.historyNames[i].node.active = false;
            this.historyText[i].node.active = false;
        }
    }

    private showHistory(): void {
        this.last = null;
        this.result.active = false;
        for (let i = 0; i < this.history.length; i++) {
            const prize = this.history[i].prize;
            const name = this.historyNames[i];
            const detail = this.historyText[i];
            const x = this.center + (i - (this.history.length - 1) * 0.5) * 300;
            name.node.active = true;
            detail.node.active = true;
            name.color = new Color().fromHEX(prize.color);
            name.setText(prize.name);
            detail.setText(prize.desc);
            this.position(name.node, x, 1184);
            this.position(detail.node, x, 1243);
        }
    }

    private advanceJournal(dt: number): void {
        if (this.last) {
            this.last.age += dt;
        }
        if (this.queue.length > 0 && (!this.last || this.last.age >= 1.2)) {
            this.showWin(this.queue.shift()!);
        }
        for (const win of this.table.wins) {
            this.burst(win);
            this.history.unshift(win);
            if (this.history.length > 3) {
                this.history.pop();
            }
            const protectingItem = this.last && this.last.piece.item && this.last.age < 1.2;
            if (this.queue.length || protectingItem) {
                if (win.piece.item) {
                    this.queue.push(win);
                }
            } else {
                this.showWin(win);
            }
        }
        this.table.wins.length = 0;
        if (this.last) {
            const scale = 1 - 0.13 * Math.pow(Math.max(0, 1 - this.last.age * 5), 3);
            this.result.setScale(scale, scale, 1);
            if (this.last.age >= 2.1) {
                this.showHistory();
            }
        }
    }

    /** 开新局清空推台与上局的奖励展示。 */
    public reset(): void {
        this.release();
        this.table.reset();
        this.queue.length = 0;
        this.history.length = 0;
        this.last = null;
        this.oldBalance = -1;
        this.flash = 0;
        this.hideHistory();
        this.result.active = false;
        this.welcome.active = true;
        for (const spark of this.sparks) {
            spark.life = 0;
            spark.node.active = false;
        }
    }

    /** 每帧同步聚宝阁可见性。离开时保留币池与下落途中的筹码。 */
    public update(dt: number): void {
        if (this.battle.mode !== 'shop') {
            if (this.root.active) {
                this.root.active = false;
                this.release();
            }
            return;
        }
        if (!this.root.active) {
            this.root.active = true;
            this.welcome.active = this.table.totalWins === 0;
            this.result.active = this.last !== null;
            if (this.welcome.active) {
                this.hideHistory();
            }
        }
        this.table.update(dt);
        this.advanceJournal(dt);
        this.drawMachine();
        this.drawCoins();
        this.advanceSparks(dt);
        this.refreshBalance();
    }

    /** 本层仅借用外层资源，随场景一同解绑输入并销毁视图。 */
    public dispose(): void {
        game.off(Game.EVENT_HIDE, this.release, this);
        if (isValid(this.root, true)) {
            this.root.destroy();
        }
    }
}
