import { Asset, AudioClip, AudioSource, BufferAsset, EffectAsset, Node, SpriteFrame, sys, Texture2D, TTFFont } from 'cc';
import { AssetMgr } from '../Common/AssetMgr';

/** 整个关卡共用一份引用。按类型读取 remote 中的子资源，避免散落 UUID 或逐个绑定图集。 */
export class TataAssets {
    readonly frames = new Map<string, SpriteFrame>();
    readonly sounds = new Map<string, AudioClip>();
    readonly meshes = new Map<string, BufferAsset>();
    readonly effects = new Map<string, EffectAsset>();
    readonly textures = new Map<string, Texture2D>();
    brush!: TTFFont;
    private readonly keys: string[] = [];
    private disposed = false;

    /** 按组装载，场景关闭或其中一项失败时归还尚未使用的引用。 */
    async load(): Promise<void> {
        try {
            await Promise.all([
                this.group('Hud', SpriteFrame, this.frames),
                this.group('Pool', SpriteFrame, this.frames),
                this.group('World', BufferAsset, this.meshes),
                this.group('World', EffectAsset, this.effects),
                this.group('World', Texture2D, this.textures),
                this.group('Audio', AudioClip, this.sounds)
            ]);
            for (const key of ['sword', 'elixir', 'gourd', 'scroll']) {
                this.textures.set(key, await this.acquire('Res/Tata/Pool/icon_' + key + '/texture', Texture2D));
            }
            this.brush = await this.acquire('Res/Tata/Type/Brush', TTFFont);
        } catch (error) {
            this.dispose();
            throw error;
        }
    }

    private async group<T extends Asset>(folder: string, type: new () => T, out: Map<string, T>): Promise<void> {
        const dir = 'Res/Tata/' + folder;
        const entries = AssetMgr.remoteBundle.getDirWithPath(dir, type);
        if (entries.length === 0) {
            throw new Error('缺少资源目录 ' + dir);
        }
        await Promise.all(entries.map(async entry => {
            const asset = await this.acquire(entry.path, type);
            const file = entry.path.slice(dir.length + 1).split('/')[0];
            const key = folder === 'Hud' || folder === 'Pool' ? folder + '/' + file : file;
            out.set(key, asset);
        }));
    }

    private async acquire<T extends Asset>(path: string, type: new () => T): Promise<T> {
        const res = await AssetMgr.acquireRes(path, type);
        if (this.disposed) {
            AssetMgr.releaseRes(res.key);
            throw new Error('场景已关闭');
        }
        this.keys.push(res.key);
        return res.asset;
    }

    /** 查找已经加载的界面图，路径不带扩展名。 */
    frame = (name: string): SpriteFrame => {
        const frame = this.frames.get(name);
        if (!frame) {
            throw new Error('缺少界面贴图 ' + name);
        }
        return frame;
    };

    dispose(): void {
        this.disposed = true;
        for (const key of this.keys) {
            AssetMgr.releaseRes(key);
        }
        this.keys.length = 0;
    }
}

/** 首次交互后启用原声。切换推币机时更换乐曲，频繁音效按种类限流。 */
export class TataSound {
    private music: AudioSource;
    private effects: AudioSource;
    private muted = sys.localStorage.getItem('tata.mute') === '1';
    private started = false;
    private last = new Map<string, number>();

    constructor(node: Node, private readonly assets: TataAssets) {
        this.music = node.addComponent(AudioSource);
        this.music.playOnAwake = false;
        this.music.loop = true;
        this.music.volume = 0.5;
        const fx = new Node('SoundFx');
        node.addChild(fx);
        this.effects = fx.addComponent(AudioSource);
        this.effects.playOnAwake = false;
    }

    play = (id: string): boolean => {
        if (id === 'isMuted') {
            return this.muted;
        }
        this.started = true;
        if (id === 'mute') {
            this.muted = !this.muted;
            sys.localStorage.setItem('tata.mute', this.muted ? '1' : '0');
            id = 'click';
        }
        const now = Date.now();
        const gap = id === 'kill' || id === 'coin' ? 80 : 43;
        const sound = this.assets.sounds.get(id);
        if (!this.muted && sound && now - (this.last.get(id) || 0) >= gap) {
            this.last.set(id, now);
            this.effects.playOneShot(sound, 0.68);
        }
        return this.muted;
    };

    /** 音乐只在模式切换时操作播放器，避免重复发起异步播放。 */
    private track = '';
    update(mode: string): void {
        let desired = mode === 'shop' ? 'pusher' : 'fight';
        if (this.muted || !this.started || mode === 'pause') {
            desired = '';
        }
        if (this.track === desired) {
            return;
        }
        this.track = desired;
        this.music.stop();
        if (desired) {
            this.music.clip = this.assets.sounds.get(desired)!;
            this.music.play();
        }
    }
}
