import { Journey } from './Journey';
import { Rules } from './Rules';

/** 单机改档草稿。0 保留当前主线，正数为关卡表中的全局编号，与浏览页无关。 */
export class LocalGM {
    stage = 0;
    coins = 0;

    get changed(): boolean {
        return this.coins > 0 || this.stage !== 0;
    }

    /** 只操作副本。成功保存之前保留玩家原有档案及本场战斗。 */
    preview(source: Journey): Journey {
        if (!Number.isSafeInteger(this.stage) || this.stage < 0 || this.stage > Rules.stages.length) {
            throw new Error('请重新选择关卡');
        }
        if (!Number.isSafeInteger(this.coins) || this.coins < 0 || !Number.isSafeInteger(source.coins + source.reserve + this.coins)) {
            throw new Error('战币数量无效');
        }
        const profile = Object.assign(new Journey(), source);
        if (this.coins > 0) {
            profile.addStock(this.coins);
        }
        if (this.stage) {
            profile.stage = this.stage;
            profile.settled = profile.attempts;
            profile.lastResult = null;
        }
        return profile;
    }
}
