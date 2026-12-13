import { _decorator, Camera, Canvas, EventKeyboard, EventTouch, game, Game, input, Input, KeyCode, Node, profiler, sys, UITransform, Vec3, view } from 'cc';
import { BaseComp } from '../Component/BaseComp';
import { Battle } from './Battle';
import { BattleEffects } from './BattleEffects';
import { BattleHud } from './BattleHud';
import { CoinPusher } from './CoinPusher';
import { CoinSave, CoinTable } from './CoinTable';
import { HallUI } from './HallUI';
import { LocalGM } from './LocalGM';
import { GMPanel } from './GMPanel';
import { Journey } from './Journey';
import { JourneyView, Page } from './JourneyView';
import { MachineWorld } from './MachineWorld';
import { MountainPass } from './MountainPass';
import { PassBorder } from './PassBorder';
import { Rules } from './Rules';
import { TataAssets, TataSound } from './TataAssets';

const { ccclass } = _decorator;
const slot = 'tata.alliance.v2';
const gmBackup = slot + '.beforeGM';

interface Checkpoint {
    version: number;
    page: Page;
    profile: Journey;
    machine: CoinSave;
    battle: string;
}

/** 聚宝阁与守关共用一份单机档案，战斗期间机台时钟完全停止。 */
@ccclass('TataGame')
export class TataGame extends BaseComp {
    private readonly assets = new TataAssets();
    private readonly battle = new Battle();
    private readonly local = new Vec3();
    private readonly profile = new Journey();
    private field!: UITransform;
    private combat!: Node;
    private world!: MountainPass;
    private machine!: MachineWorld;
    private table!: CoinTable;
    private effects!: BattleEffects;
    private hud!: BattleHud;
    private home!: CoinPusher;
    private pages!: JourneyView;
    private gm!: GMPanel;
    private sound!: TataSound;
    private border!: PassBorder;
    private uiCamera!: Camera;
    private oldFlags!: number;
    private oldVisibility!: number;
    private page: Page = 'home';
    private next: Page | null = null;
    private touchId: number | null = null;
    private downX = 0;
    private downY = 0;
    private lastX = 0;
    private lastY = 0;
    private dragging = false;
    private ready = false;
    private saveIn = 1;
    private savedMode = '';
    private checkpoint = false;
    private lastScreen = 0;
    private stopped = false;
    private failedSave = false;

    async enter(): Promise<void> {
        await this.assets.load();
        if (!this.isValid) {
            return;
        }
        const canvas = this.node.parent!.getComponent(Canvas)!;
        profiler.hideStats();
        this.uiCamera = canvas.cameraComponent!;
        this.oldFlags = this.uiCamera.clearFlags;
        this.oldVisibility = this.uiCamera.visibility;
        this.uiCamera.clearFlags = Camera.ClearFlag.DEPTH_ONLY;
        this.uiCamera.visibility = this.node.layer;
        const root = new Node('塔塔联盟');
        root.layer = this.node.layer;
        this.node.addChild(root);
        this.field = root.addComponent(UITransform);
        this.field.setContentSize(540, 960);
        const save = this.load();
        if (save) {
            Object.assign(this.profile, save.profile);
        }
        this.profile.refresh();
        this.sound = new TataSound(root, this.assets);
        this.world = new MountainPass(this.node.scene, this.battle, this.assets);
        this.machine = new MachineWorld(this.node.scene, this.assets, this.profile.lowFx);
        this.table = new CoinTable(this.profile, this.machine, save?.machine);
        this.border = new PassBorder(root);
        this.resize();
        const ui = new HallUI(this.assets.frame, this.assets.brush, this.action.bind(this));
        this.home = new CoinPusher(root, this.table, ui, this.sound.play, this.assets.frame);
        this.machine.onLand = this.home.land.bind(this.home);
        this.pages = new JourneyView(root, ui, this.table);
        this.gm = new GMPanel(root, ui, this.profile, this.applyGM.bind(this));
        this.combat = ui.node(root, '战场', 270, 480, 540, 960);
        this.battle.onSound = this.sound.play;
        this.battle.onCheckpoint = this.requestSave.bind(this);
        this.effects = new BattleEffects(this.combat, this.battle, this.world.muzzles, this.assets.brush);
        this.hud = new BattleHud(this.combat, this.battle, this.assets.frame, this.assets.brush, this.sound.play, this.giveUp.bind(this));
        this.combat.on(Node.EventType.TOUCH_START, this.beginAim, this);
        this.combat.on(Node.EventType.TOUCH_MOVE, this.moveAim, this);
        this.combat.on(Node.EventType.TOUCH_END, this.endAim, this);
        this.combat.on(Node.EventType.TOUCH_CANCEL, this.cancelAim, this);
        input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.on(Input.EventType.KEY_UP, this.keyUp, this);
        game.on(Game.EVENT_HIDE, this.background, this);
        game.on(Game.EVENT_SHOW, this.foreground, this);
        view.on('design-resolution-changed', this.resize, this);
        view.on('canvas-resize', this.resize, this);
        // Web 版键盘事件由画布接收。刷新后只在页面尚无其他控件持有焦点时恢复。
        if (typeof document !== 'undefined' && document.body && document.activeElement === document.body) {
            game.canvas?.focus?.({ preventScroll: true });
        }
        this.ready = true;
        if (save?.battle && this.profile.attempts > this.profile.settled && this.battle.restore(save.battle)) {
            this.open('battle');
        } else if (save?.page === 'result' && this.profile.lastResult) {
            this.open('result');
        } else {
            this.open('home');
        }
    }

    private load(key = slot): Checkpoint | undefined {
        try {
            const save = JSON.parse(sys.localStorage.getItem(key) || 'null') as Checkpoint;
            if (save?.version === 2 && Number.isInteger(save.profile?.stage) && save.profile.stage >= 1 &&
                save.profile.stage <= Rules.stages.length + 1 && Array.isArray(save.machine?.physics?.bodies) && save.machine.state?.live) {
                return save;
            }
        } catch (err) {
            console.warn('[塔塔] 本地档案格式异常', err);
        }
        return undefined;
    }

    private requestSave(): void {
        this.checkpoint = true;
    }

    private snapshot(): Checkpoint {
        const battle = this.page === 'battle' ? this.battle.snapshot() : '';
        return { version: 2, profile: this.profile, machine: this.table.snapshot(), page: this.page, battle };
    }

    /** GM 是本地模态面板，选项尚未确认时不修改关卡或库存。 */
    private toggleGM(): void {
        if (!this.ready || this.next) {
            return;
        }
        if (this.gm.visible) {
            this.gm.close();
            return;
        }
        this.cancelAim();
        this.home.cancelInput();
        if (this.page === 'battle' && this.battle.mode === 'fight') {
            this.battle.pause();
            this.hud.update();
        }
        this.save();
        this.gm.show(!!this.load(gmBackup));
    }

    /** 先在副本中校验和落盘，再应用到当前场景。恢复时不覆盖备份，允许中途退出后再恢复。 */
    private applyGM(change: LocalGM | null): void {
        const current = this.snapshot();
        let next: Checkpoint;
        try {
            if (change) {
                const profile = change.preview(this.profile);
                next = { ...current, profile };
                if (change.stage) {
                    next.page = 'map';
                    next.battle = '';
                }
                sys.localStorage.setItem(gmBackup, JSON.stringify(current));
            } else {
                const backup = this.load(gmBackup);
                if (!backup || !backup.machine.physics.motion || !backup.machine.state.pending || (backup.battle && !new Battle().restore(backup.battle))) {
                    this.gm.error('本机备份无效，未更改存档');
                    return;
                }
                next = backup;
            }
            sys.localStorage.setItem(slot, JSON.stringify(next));
        } catch (error) {
            console.error('[塔塔] GM 改档未完成', error);
            this.gm.error('保存失败，当前进度未更改');
            return;
        }
        Object.assign(this.profile, next.profile);
        if (!change) {
            this.home.clearFeedback();
            this.machine.setSimple(this.profile.lowFx);
            this.table.restore(next.machine);
            this.battle.reset();
            if (next.battle) {
                this.battle.restore(next.battle);
            }
        } else if (change.stage) {
            this.battle.reset();
        }
        this.gm.close();
        let message = '已恢复上次 GM 改动前的存档';
        if (change) {
            const label = change.stage ? '已设置 ' + Rules.stages[change.stage - 1].name : '';
            message = (label + (change.coins ? '  战币 +' + change.coins : '')).trim();
        }
        if (next.page === 'home') {
            this.home.tip(message);
        }
        this.open(next.page, message);
    }

    /** 单一键整体提交，避免库存已扣但同组剩余币、物体或奖励未保存。 */
    private save(): void {
        if (!this.ready) {
            return;
        }
        try {
            sys.localStorage.setItem(slot, JSON.stringify(this.snapshot()));
            this.failedSave = false;
        } catch (error) {
            if (!this.failedSave) {
                console.error('[塔塔] 本地存档失败', error);
                this.home.tip('存档空间不足，请检查设备存储');
                this.failedSave = true;
            }
        }
        this.saveIn = 1;
        this.checkpoint = false;
        this.table.dirty = false;
        this.savedMode = this.battle.mode;
    }

    private resize(): void {
        const size = view.getVisibleSize();
        const scale = Math.min(size.width / 540, size.height / 960);
        if (!(scale > 0)) {
            return;
        }
        this.lastScreen = size.width / size.height;
        this.field.node.setScale(scale, scale, 1);
        this.world.resize(540 * scale / size.width, 960 * scale / size.height);
        this.machine.resize(540 * scale / size.width, 960 * scale / size.height);
        this.border.resize(size.width / scale, size.height / scale);
    }

    private open(page: Page, message = ''): void {
        this.cancelAim();
        this.next = null;
        this.home.cancelInput();
        this.table.settling = false;
        this.page = page;
        this.home.root.active = page === 'home';
        this.combat.active = page === 'battle';
        this.world.setActive(this.combat.active);
        this.machine.setVisible(page === 'home');
        this.pages.show(page, message);
        if (page === 'battle') {
            this.effects.reset();
            this.world.update(0);
            this.effects.update(0);
            this.hud.update();
        }
        if (page === 'home') {
            this.profile.refresh();
            this.home.update(0);
        }
        this.save();
    }

    private action(command: string): void {
        if (!this.ready || this.next) {
            return;
        }
        if (this.gm.visible) {
            this.sound.play('click');
            this.gm.handle(command);
            return;
        }
        if (command === 'gmOpen') {
            this.toggleGM();
            return;
        }
        if (this.page === 'battle') {
            return;
        }
        if (command === 'mute') {
            this.sound.play('mute');
            return;
        }
        this.sound.play('click');
        const p = this.profile;
        if (command === 'multiplier') {
            this.table.changeGroup();
        } else if (command.startsWith('event')) {
            const index = Number(command.slice(5));
            const hints = ['补给空投 · 装备、武器或材料落入机台', '战币雨 · 成片战币从天而降', '钻石雨 · 每颗入库获 1 钻石', '超级空投 · 三次冲击，投放稀有装备', '护栏夹击 · 两侧同时收拢', '磁铁 · 牵引前排中部的物体', '扫币 · 推板前伸，收回后补币', '币塔 · 层层升起，推倒后可再触发'];
            this.home.tip(hints[index]);
        } else if (command === 'fight') {
            if (p.stage <= Rules.stages.length && (this.page === 'map' || this.page === 'result' && !p.lastResult?.won)) {
                p.attempts++;
                this.battle.begin(p.setup());
                this.open('battle');
            }
        } else if (command === 'back') {
            if (this.page === 'atlas') {
                this.open('map');
            } else {
                this.open(this.page === 'ban' ? 'roster' : 'home');
            }
        } else if (command === 'atlas') {
            this.open('atlas');
        } else if (this.page === 'atlas' && command.startsWith('chapter')) {
            this.pages.show('atlas', '', Number(command.slice(7)));
        } else if (command === 'claim') {
            this.open('bounty', p.claim() ? '已领战币 ×30  ·  钻石 ×5' : '本次悬赏尚未达成');
        } else if (command === 'fx') {
            p.lowFx = !p.lowFx;
            this.machine.setSimple(p.lowFx);
            this.open('growth', p.lowFx ? '机台已精简特效' : '机台已恢复完整特效');
        } else if (command.startsWith('pick')) {
            const properties: Array<'hero' | 'weapon' | 'pet' | 'suit'> = ['hero', 'weapon', 'pet', 'suit'];
            const prop = properties[Number(command[4])];
            p[prop] = Number(command[5]);
            this.open('roster');
        } else if (command.startsWith('ban') && command !== 'ban') {
            const skill = Rules.skills[Number(command.slice(3))];
            let prompt = skill.info;
            if (p.bans.includes(skill.key)) {
                p.bans = p.bans.filter(key =>
                    key !== skill.key
                );
            } else if (p.bans.length < p.banLimit) {
                p.bans.push(skill.key);
            } else {
                prompt = '已达到禁用上限，领取悬赏可扩充';
            }
            this.open('ban', prompt);
        } else if (this.page === 'home') {
            this.home.drain();
            this.next = command as Page;
            this.save();
        } else {
            this.open(command as Page);
        }
    }

    private giveUp(): void {
        this.profile.settled = this.profile.attempts;
        this.battle.reset();
        this.open('home');
    }

    private locate(event: EventTouch): Vec3 {
        const point = event.getUILocation();
        this.local.set(point.x, point.y, 0);
        this.field.convertToNodeSpaceAR(this.local, this.local);
        this.local.set(this.local.x + 270, 480 - this.local.y, 0);
        return this.local;
    }

    private beginAim(event: EventTouch): void {
        if (this.gm.visible || event.target !== this.combat || this.battle.mode !== 'fight' || this.touchId !== null) {
            return;
        }
        const point = this.locate(event);
        this.touchId = event.getID();
        this.downX = point.x;
        this.downY = point.y;
        this.lastX = point.x;
        this.lastY = point.y;
        this.dragging = false;
        this.hud.wheel(point.x, point.y, true);
    }

    private moveAim(event: EventTouch): void {
        if (event.getID() !== this.touchId || this.battle.mode !== 'fight') {
            return;
        }
        const point = this.locate(event);
        if (!this.dragging && Math.hypot(point.x - this.downX, point.y - this.downY) < 7) {
            return;
        }
        this.dragging = true;
        this.hud.wheel(point.x, point.y);
        this.battle.drag(point.x - this.lastX, point.y - this.lastY);
        this.lastX = point.x;
        this.lastY = point.y;
    }

    private endAim(event: EventTouch): void {
        if (this.touchId !== event.getID()) {
            return;
        }
        this.moveAim(event);
        if (!this.dragging && this.battle.mode === 'fight') {
            const p = this.locate(event);
            this.battle.tap(p.x, p.y);
        }
        this.cancelAim();
    }

    private cancelAim(event?: EventTouch): void {
        if (event && event.getID() !== this.touchId) {
            return;
        }
        this.touchId = null;
        this.hud.hideWheel();
        this.battle.release();
    }

    private keyDown(event: EventKeyboard): void {
        if (event.keyCode === KeyCode.F2) {
            this.toggleGM();
            return;
        }
        if (this.gm.visible) {
            if (event.keyCode === KeyCode.ESCAPE) {
                this.gm.close();
            }
            return;
        }
        if (event.keyCode === KeyCode.KEY_M) {
            this.sound.play('mute');
        } else if (this.page === 'battle') {
            this.hud.keyDown(event.keyCode);
        } else if (this.page === 'home') {
            if (event.keyCode === KeyCode.SPACE) {
                this.home.key(true);
            } else if (event.keyCode === KeyCode.ARROW_LEFT || event.keyCode === KeyCode.ARROW_RIGHT) {
                this.home.changeLane(event.keyCode === KeyCode.ARROW_LEFT ? -1 : 1);
            } else if (event.keyCode === KeyCode.KEY_G || event.keyCode === KeyCode.ENTER) {
                this.action('map');
            }
        } else if (event.keyCode === KeyCode.ESCAPE) {
            this.action('back');
        } else if (event.keyCode === KeyCode.ENTER) {
            this.action('fight');
        }
    }

    private keyUp(event: EventKeyboard): void {
        if (event.keyCode === KeyCode.SPACE) {
            this.home.key(false);
        }
    }

    private background(): void {
        this.stopped = true;
        this.cancelAim();
        this.home.cancelInput();
        if (this.page === 'battle' && this.battle.mode === 'fight') {
            this.battle.pause();
        }
        this.save();
    }

    private foreground(): void {
        this.stopped = false;
        this.profile.refresh();
    }

    protected update(delta: number): void {
        if (!this.ready || this.stopped || this.gm.visible) {
            return;
        }
        const size = view.getVisibleSize();
        if (Math.abs(size.width / size.height - this.lastScreen) > 0.0001) {
            this.resize();
        }
        const dt = Math.min(delta, 0.1);
        if (this.page === 'home') {
            this.profile.refresh();
            this.table.update(dt);
            this.machine.present();
            this.home.update(dt);
            if (this.next && this.table.canLeave) {
                this.open(this.next);
            }
        } else if (this.page === 'battle') {
            const b = this.battle;
            if (b.mode === 'fight') {
                b.update(dt);
                this.world.update(dt);
                this.effects.update(dt);
            }
            if (b.mode !== 'fight' && this.touchId !== null) {
                this.cancelAim();
            }
            this.hud.update();
            if (b.mode === 'win' || b.mode === 'lose') {
                this.profile.finish(this.profile.attempts, b.mode === 'win', b.kills, b.seconds);
                this.open('result');
            }
        }
        this.sound.update(this.page === 'battle' ? this.battle.mode : 'shop');
        this.saveIn -= delta;
        if (this.checkpoint || this.savedMode !== this.battle.mode || this.table.dirty || this.saveIn <= 0 && (this.page === 'home' || this.page === 'battle')) {
            this.save();
        }
    }

    protected onDestroy(): void {
        this.save();
        this.ready = false;
        input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.off(Input.EventType.KEY_UP, this.keyUp, this);
        game.off(Game.EVENT_HIDE, this.background, this);
        game.off(Game.EVENT_SHOW, this.foreground, this);
        view.off('design-resolution-changed', this.resize, this);
        view.off('canvas-resize', this.resize, this);
        this.combat?.targetOff(this);
        this.hud?.dispose();
        this.effects?.dispose();
        this.world?.dispose();
        this.machine?.dispose();
        if (this.uiCamera?.isValid) {
            this.uiCamera.clearFlags = this.oldFlags;
            this.uiCamera.visibility = this.oldVisibility;
        }
        this.assets.dispose();
        super.onDestroy();
    }
}
