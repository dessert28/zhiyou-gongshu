import { defineComponent, ref, watch, onUnmounted } from 'vue';

export default defineComponent({
  name: 'DigitalGuide',
  props: {
    text: { type: String, default: '' },
    source: { type: String, default: '' },
    loading: { type: Boolean, default: false },
    speechOn: { type: Boolean, default: false },
  },
  emits: ['toggle-speech'],
  setup(props, { emit }) {
    const shown = ref('');
    let timer = null;
    watch(() => props.text, (val) => {
      clearInterval(timer);
      shown.value = '';
      if (!val) return;
      let i = 0;
      timer = setInterval(() => {
        i += 2;
        shown.value = val.slice(0, i);
        if (i >= val.length) clearInterval(timer);
      }, 20);
    }, { immediate: true });
    onUnmounted(() => {
      clearInterval(timer);
      window.speechSynthesis?.cancel();
    });
    watch([() => props.text, () => props.speechOn], ([val, enabled]) => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        if (!enabled || !val) return;
        const u = new SpeechSynthesisUtterance(val);
        u.lang = 'zh-CN';
        u.rate = 1.05;
        window.speechSynthesis.speak(u);
      }
    }, { immediate: true });
    return { shown, emit };
  },
  template: `
    <div class="guide-panel">
      <div class="guide-avatar">
        <img src="/assets/guide_xiaowen.png" alt="虚拟数字人向导小文" />
      </div>
      <div style="flex:1">
        <p class="guide-name">virtual guide · 小文</p>
        <div class="bubble" :class="{ typing: loading }">
          <span>{{ loading ? '小文正在思考' : shown }}</span>
          <span v-if="source && !loading" class="tag" :class="{ local: source === 'local', rule: source === 'rule' }">
            {{ source === 'deepseek' ? 'DeepSeek 生成' : (source === 'rule' ? '规则判定' : '本地示例') }}
          </span>
        </div>
        <div class="guide-controls">
          <button class="icon-btn" @click="emit('toggle-speech')">
            {{ speechOn ? '🔊 语音朗读：开' : '🔇 语音朗读：关' }}
          </button>
        </div>
      </div>
    </div>
  `,
});
