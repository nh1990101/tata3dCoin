import type { Foe } from './Battle';
import { Rules } from './Rules';

/** 归一化的缓起缓停曲线。输入是战斗计时，不依赖渲染帧数。 */
function ease(value: number): number {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
}

/** 每个渲染器复用一份。按当前敌人的快照重算全部权重，避免索引复用后继承上一只的姿势。 */
export class SpiritPose {
    stride = 0;
    brace = 0;
    strike = 0;
    stagger = 0;
    recoil = 0;
    casting = 0;

    sample(foe: Foe, clock: number): void {
        this.stride = 0;
        this.brace = 0;
        this.strike = 0;
        this.stagger = 0;
        this.recoil = 0;
        this.casting = 0;
        if (foe.dead || foe.spawn > 0) {
            return;
        }

        if (foe.stun > 0) {
            const elapsed = foe.staggerAt === undefined ? 0.4 : Math.max(0, clock - foe.staggerAt);
            const recover = ease(foe.stun / 0.28);
            // 受力、卸力、回正。连续被击时只闪色，避免频繁重播后仰。
            this.recoil = ease(elapsed / 0.055) * ease((0.23 - elapsed) / 0.175) * recover;
            this.stagger = ease((elapsed - 0.06) / 0.18) * recover;
            return;
        }
        if (foe.weakTime > 0) {
            const raised = ease((Rules.weakWindow - foe.weakTime) / 0.34);
            this.casting = raised * ease(foe.weakTime / 0.18);
            return;
        }
        if (foe.windup > 0) {
            const t = 1 - foe.windup / Rules.windupSeconds(foe.mid);
            const swing = ease((t - 0.64) / 0.36);
            this.brace = ease(t / 0.62) * (1 - swing);
            this.strike = swing;
        } else if (foe.attack > 0) {
            this.strike = ease(foe.attack);
        } else if (foe.walk && !foe.impulse) {
            const distance = 12 - foe.z - Rules.monsters[foe.mid].reach;
            this.stride = ease(distance / 0.55) * (foe.slow > 0 ? 0.48 : 1);
        }
        const hit = 1 - foe.hit;
        this.recoil = ease(hit / 0.22) * ease(foe.hit / 0.78) * (1 - 0.65 * this.strike) * (foe.boss ? 0.11 : 0.34);
    }
}
