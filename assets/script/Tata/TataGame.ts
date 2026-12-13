import { _decorator, Camera, Canvas, EventKeyboard, EventTouch, game, Game, input, Input, KeyCode, Node, profiler, sys, UITransform, Vec3, view } from 'cc';
import { BaseComp } from '../Component/BaseComp';
import { Battle } from './Battle';
import { BattleEffects } from './BattleEffects';
import { BattleHud } from './BattleHud';
import { CoinPusher } from './CoinPusher';
import { MountainPass } from './MountainPass';
import { PassBorder } from './PassBorder';
import { TataAssets, TataSound } from './TataAssets';

const { ccclass } = _decorator;

/** 框架启动后挂载。主场景持有资源和存档，战斗与推币共用同一份玩家状态。 */
@ccclass('TataGame')
export class TataGame extends BaseComp {
    private readonly assets = new TataAssets();
    private readonly battle = new Battle();
    private readonly local = new Vec3();
    private player = this.battle.p;
    private field!: UITransform;
    private world!: MountainPass;
    private border!: PassBorder;
    private effects!: BattleEffects;
    private hud!: BattleHud;
    private pool!: CoinPusher;
    private sound!: TataSound;
    private uiCamera!: Camera;
    private oldFlags!: number;
    private oldVisibility!: number;
    private touchId: number | null = null;
    private ready = false;
    private lastRecord = 0;
    private lastTime = 0;

    /** 只从 Pure 的 remote 资源包取资源，沿用场景内的 Canvas 和 UI 相机。 */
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
        const root = new Node('镇妖录');
        root.layer = this.node.layer;
        this.node.addChild(root);
        this.field = root.addComponent(UITransform);
        this.field.setContentSize(540, 960);
        this.lastRecord = this.battle.record = Number(sys.localStorage.getItem('tata.record')) || 0;
        this.lastTime = this.battle.bestTime = Number(sys.localStorage.getItem('tata.time')) || 0;
        this.sound = new TataSound(root, this.assets);
        this.battle.onSound = this.sound.play;
        this.world = new MountainPass(this.node.scene, this.battle, this.assets);
        this.border = new PassBorder(root);
        this.resize();
        this.world.update(0);
        this.effects = new BattleEffects(root, this.battle, this.world.muzzle, this.assets.brush);
        this.hud = new BattleHud(root, this.battle, this.assets.frame, this.assets.brush, this.sound.play);
        this.pool = new CoinPusher(root, this.battle, this.assets.frame, this.assets.brush, this.sound.play);
        root.on(Node.EventType.TOUCH_START, this.beginAim, this);
        root.on(Node.EventType.TOUCH_MOVE, this.moveAim, this);
        root.on(Node.EventType.TOUCH_END, this.endAim, this);
        root.on(Node.EventType.TOUCH_CANCEL, this.endAim, this);
        input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.on(Input.EventType.KEY_UP, this.keyUp, this);
        game.on(Game.EVENT_HIDE, this.background, this);
        view.on('design-resolution-changed', this.resize, this);
        view.on('canvas-resize', this.resize, this);
        this.ready = true;
    }

    private resize(): void {
        const size = view.getVisibleSize();
        const scale = Math.min(size.width / 540, size.height / 960);
        this.field.node.setScale(scale, scale, 1);
        this.world.resize(540 * scale / size.width, 960 * scale / size.height);
        this.border.resize(size.width / scale, size.height / scale);
    }

    private beginAim(event: EventTouch): void {
        if (event.target !== this.field.node || this.battle.mode !== 'fight' || this.touchId !== null) {
            return;
        }
        this.touchId = event.getID();
        this.moveAim(event);
    }

    private moveAim(event: EventTouch): void {
        if (event.getID() === this.touchId && this.battle.mode === 'fight') {
            const point = event.getUILocation();
            this.local.set(point.x, point.y, 0);
            this.field.convertToNodeSpaceAR(this.local, this.local);
            this.battle.aim(this.local.x + 270, 480 - this.local.y);
        }
    }

    private endAim(event: EventTouch): void {
        if (event.getID() === this.touchId) {
            this.touchId = null;
            this.battle.release();
        }
    }

    private keyDown(event: EventKeyboard): void {
        if (event.keyCode === KeyCode.KEY_M) {
            this.sound.play('mute');
        } else if (this.battle.mode === 'shop') {
            this.pool.keyDown(event.keyCode);
        } else {
            this.hud.keyDown(event.keyCode);
        }
    }

    private keyUp(event: EventKeyboard): void {
        this.pool.keyUp(event.keyCode);
    }

    private background(): void {
        this.touchId = null;
        this.battle.release();
        if (this.battle.mode === 'fight') {
            this.battle.pause();
        }
    }

    /** 切出战斗即停止推进怪物和飞剑，在推币机内只更新机台。 */
    protected update(delta: number): void {
        if (!this.ready) {
            return;
        }
        const dt = Math.min(delta, 0.05);
        if (this.player !== this.battle.p) {
            this.player = this.battle.p;
            this.effects.reset();
            this.pool.reset();
        }
        const active = this.battle.mode === 'fight' || this.battle.mode === 'ready';
        if (active) {
            this.battle.update(dt);
            this.world.update(dt);
            this.effects.update(dt);
        }
        if (this.battle.mode !== 'fight') {
            this.touchId = null;
        }
        this.pool.update(dt);
        this.world.setVisible(this.battle.mode !== 'shop');
        this.hud.update();
        this.sound.update(this.battle.mode);
        if (this.lastRecord !== this.battle.record || this.lastTime !== this.battle.bestTime) {
            this.lastRecord = this.battle.record;
            this.lastTime = this.battle.bestTime;
            sys.localStorage.setItem('tata.record', String(this.lastRecord));
            sys.localStorage.setItem('tata.time', String(this.lastTime));
        }
    }

    protected onDestroy(): void {
        this.ready = false;
        input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.off(Input.EventType.KEY_UP, this.keyUp, this);
        game.off(Game.EVENT_HIDE, this.background, this);
        view.off('design-resolution-changed', this.resize, this);
        view.off('canvas-resize', this.resize, this);
        this.field?.node.targetOff(this);
        this.pool?.dispose();
        this.hud?.dispose();
        this.effects?.dispose();
        this.world?.dispose();
        if (this.uiCamera?.isValid) {
            this.uiCamera.clearFlags = this.oldFlags;
            this.uiCamera.visibility = this.oldVisibility;
        }
        this.assets.dispose();
        super.onDestroy();
    }
}
