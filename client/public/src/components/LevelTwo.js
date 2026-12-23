import { defineComponent, ref, watch } from 'vue';
import { api } from '../api.js';
import DigitalGuide from './DigitalGuide.js';

export default defineComponent({
  name: 'LevelTwo',
  components: { DigitalGuide },
  props: { speechOn: Boolean },
  emits: ['complete', 'toggle-speech'],
  setup(props, { emit }) {
    const presets = ['运河', '拱宸桥', '小河直街', '非遗', '夜游', '香积寺', '桥西'];
    const styles = ['诗意', '活泼', '简洁'];
    const chosen = ref(['运河', '拱宸桥']);
    const custom = ref('');
    const style = ref('诗意');
    const retry = ref(0);
    const card = ref(null);
    const loading = ref(false);
    const guideText = ref('欢迎来到桥西驿站！选几个关键词和喜欢的风格，小文为你写一张拱墅运河明信片～');
    const guideSource = ref('');

    watch([chosen, custom, style], () => {
      retry.value = 0;
      card.value = null;
      guideText.value = '选好关键词和风格后，点击生成明信片。';
      guideSource.value = '';
    }, { deep: true });

    function toggle(kw) {
      const i = chosen.value.indexOf(kw);
      if (i >= 0) chosen.value.splice(i, 1);
      else chosen.value.push(kw);
    }

    async function generate() {
      const keywords = [...chosen.value, custom.value.trim()].filter(Boolean).join('、');
      if (loading.value || !keywords) return;
      loading.value = true;
      guideText.value = '';
      try {
        const res = await api.generate(keywords, style.value, retry.value);
        card.value = res;
        guideSource.value = res.source;
        guideText.value = `明信片写好啦！主题是「${res.title}」，喜欢的话就收下它吧～`;
        retry.value += 1;
      } catch (e) {
        guideText.value = '生成服务暂时不可用，稍后再试一次吧～';
        guideSource.value = 'local';
      } finally {
        loading.value = false;
      }
    }

    return { presets, styles, chosen, custom, style, card, loading, guideText, guideSource, toggle, generate, emit };
  },
  template: `
    <div>
      <h1 class="stage-title">第二关 · 桥西驿站与小河直街</h1>
      <p class="stage-desc">输入拱墅区文旅关键词与风格，生成一张专属明信片文案。</p>
      <div class="grid-2">
        <div class="card">
          <DigitalGuide
            :text="guideText" :source="guideSource" :loading="loading"
            :speech-on="speechOn" @toggle-speech="emit('toggle-speech')"
          />
          <div class="divider"></div>
          <span class="label">选择关键词（可多选）</span>
          <div class="chips">
            <button class="chip" :disabled="loading" v-for="kw in presets" :key="kw"
              :class="{ on: chosen.includes(kw) }" @click="toggle(kw)">{{ kw }}</button>
          </div>
          <span class="label">补充关键词</span>
          <input class="input" v-model="custom" maxlength="48" aria-label="补充关键词" :disabled="loading" placeholder="例如：清晨、乌篷船、茶香" />
          <div style="margin-top:14px">
            <span class="label">文案风格</span>
            <div class="chips">
              <button class="chip" :disabled="loading" v-for="s in styles" :key="s"
                :class="{ on: style === s }" @click="style = s">{{ s }}</button>
            </div>
          </div>
          <div style="display:flex; gap:10px; margin-top:12px">
            <button class="btn btn-primary" :disabled="loading || (!chosen.length && !custom.trim())" @click="generate">
              {{ loading ? '生成中…' : (card ? '换一版 ✨' : '生成明信片 ✨') }}
            </button>
          </div>
        </div>

        <div class="card">
          <span class="label">明信片预览</span>
          <div class="postcard" v-if="card">
            <h3>{{ card.title }} <span class="badge-inline">{{ card.source === 'deepseek' ? 'AI 生成' : '本地示例' }}</span></h3>
            <p>{{ card.body }}</p>
            <p class="wish">{{ card.wish }}</p>
          </div>
          <div v-else class="feedback no">
            还没有明信片哦～选好关键词，点「生成明信片」即可获得。
          </div>
          <div style="margin-top:18px; display:flex; gap:10px">
            <button class="btn btn-gold" v-if="card" :disabled="loading" @click="emit('complete', { score: 30, postcard: card })">
              收下明信片，领取印章 →
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
});
