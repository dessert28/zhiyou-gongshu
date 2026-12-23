import { defineComponent, ref, computed } from 'vue';
import { api } from '../api.js';
import DigitalGuide from './DigitalGuide.js';

export default defineComponent({
  name: 'LevelOne',
  components: { DigitalGuide },
  props: { quiz: Object, speechOn: Boolean },
  emits: ['complete', 'toggle-speech'],
  setup(props, { emit }) {
    const idx = ref(0);
    const questionText = ref('');
    const selected = ref('');
    const attempts = ref(0);
    const checking = ref(false);
    const asking = ref(false);
    const feedback = ref(null);
    const solved = ref({});
    const correctCount = computed(() => Object.values(solved.value).filter(Boolean).length);
    const logs = ref([]);
    const guideText = ref('你好呀，我是拱墅区运河向导「小文」！先点「问问小文」了解拱宸桥，再回答右侧问题吧～');
    const guideSource = ref('');
    const guideLoading = ref(false);

    const q = computed(() => props.quiz?.questions?.[idx.value]);
    const allDone = computed(() => idx.value >= (props.quiz?.questions?.length || 0));
    const canClaim = computed(() => correctCount.value >= (props.quiz?.passScore || 2));

    async function askGuide() {
      if (asking.value || checking.value) return;
      const text = questionText.value.trim() || q.value?.suggestedAsk || '拱宸桥有什么历史地位？';
      asking.value = true;
      guideLoading.value = true;
      guideText.value = '';
      try {
        const res = await api.ask(text);
        guideText.value = res.answer;
        guideSource.value = res.source;
        logs.value.push({ type: 'ask', q: text, a: res.answer, source: res.source, matched: res.matched });
      } catch (e) {
        guideText.value = '小文刚才没连上，稍后再试一次吧～';
        guideSource.value = 'local';
      } finally {
        asking.value = false;
        guideLoading.value = false;
      }
    }

    function pick(opt) {
      if (checking.value || feedback.value?.correct) return;
      selected.value = opt;
      feedback.value = null;
    }

    async function submit() {
      if (!selected.value || asking.value || checking.value || feedback.value?.correct) return;
      checking.value = true;
      try {
        const res = await api.answer(q.value.id, selected.value, attempts.value + 1);
        feedback.value = res;
        if (res.correct) {
          solved.value = { ...solved.value, [q.value.id]: true };
          guideText.value = `答对啦！${res.explain}`;
          guideSource.value = 'rule';
          logs.value.push({ type: 'answer', q: q.value.question, a: selected.value, ok: true });
        } else {
          attempts.value += 1;
          guideText.value = `再想想哦～线索：${res.hint}`;
          guideSource.value = 'rule';
          logs.value.push({ type: 'answer', q: q.value.question, a: selected.value, ok: false });
        }
      } catch (e) {
        guideText.value = '判定服务暂时不可用，请重试。';
      } finally {
        checking.value = false;
      }
    }

    function next() {
      idx.value += 1;
      selected.value = '';
      questionText.value = '';
      attempts.value = 0;
      feedback.value = null;
      guideSource.value = '';
      if (!allDone.value) {
        guideText.value = `第 ${idx.value + 1} 题来啦，可以先问问小文，再选答案～`;
      }
    }

    function claim() {
      emit('complete', { score: correctCount.value * 10 + 20, qa: logs.value });
    }

    return {
      idx, questionText, selected, feedback, checking, asking, q, allDone, canClaim,
      correctCount, guideText, guideSource, guideLoading, logs,
      askGuide, pick, submit, next, claim, emit,
    };
  },
  template: `
    <div>
      <h1 class="stage-title">第一关 · 拱宸桥入口</h1>
      <p class="stage-desc">{{ quiz.description }}</p>
      <div class="grid-2">
        <div class="card">
          <DigitalGuide
            :text="guideText" :source="guideSource" :loading="guideLoading"
            :speech-on="speechOn" @toggle-speech="emit('toggle-speech')"
          />
          <div class="divider"></div>
          <span class="label">向「小文」自由提问（基于拱墅区知识库）</span>
          <div class="row">
            <input class="input" maxlength="200" aria-label="向小文提问" v-model="questionText" placeholder="例如：拱宸桥有什么历史地位？"
              @keyup.enter="askGuide" />
            <button class="btn btn-primary btn-sm" :disabled="asking || checking" @click="askGuide">
              {{ asking ? '检索中…' : '问问小文' }}
            </button>
          </div>
          <div class="row" v-if="q" style="margin-top:8px; flex-wrap:wrap">
            <span class="muted">快捷提问：</span>
            <button class="chip" :disabled="asking || checking" @click="questionText = q.suggestedAsk; askGuide()">{{ q.suggestedAsk }}</button>
            <button class="chip" :disabled="asking || checking" @click="questionText = '桥西街区有哪些非遗工艺博物馆？'; askGuide()">桥西非遗</button>
            <button class="chip" :disabled="asking || checking" @click="questionText = '香积寺有什么特色？'; askGuide()">香积寺</button>
          </div>
          <div class="log-list" v-if="logs.length">
            <div class="log-item" v-for="(item, i) in logs" :key="i">
              <b>{{ item.type === 'ask' ? '问' : '答' }}</b> {{ item.q }}
              <span v-if="item.type === 'ask' && item.matched"> · 命中「{{ item.matched }}」</span>
              <span v-if="item.type === 'answer'" :style="{ color: item.ok ? '#236a45' : '#9a4032' }">
                → {{ item.ok ? '正确' : '待改进' }}
              </span>
            </div>
          </div>
        </div>

        <div class="card">
          <template v-if="!allDone">
            <span class="label">文旅知识挑战 · 第 {{ idx + 1 }} / {{ quiz.questions.length }} 题</span>
            <h2 class="q-title"><span class="q-num">{{ idx + 1 }}</span>{{ q.question }}</h2>
            <div class="options">
              <button class="opt" v-for="opt in q.options" :key="opt"
                :class="{ selected: selected === opt,
                  right: feedback && feedback.correct && selected === opt,
                  wrong: feedback && !feedback.correct && selected === opt }"
                @click="pick(opt)">
                {{ opt }}
              </button>
            </div>
            <div class="feedback" :class="feedback ? (feedback.correct ? 'ok' : 'no') : ''" v-if="feedback">
              {{ feedback.correct ? '✓ ' + feedback.explain : '✗ ' + feedback.hint }}
            </div>
            <div style="margin-top:18px; display:flex; gap:10px">
              <button class="btn btn-primary" :disabled="!selected || asking || checking || feedback?.correct" @click="submit">
                {{ checking ? '判定中…' : (feedback?.correct ? '本题已答对 ✓' : '提交答案') }}
              </button>
              <button class="btn btn-ghost" v-if="feedback" :disabled="checking || asking" @click="next">
                {{ idx + 1 === quiz.questions.length ? '完成作答 →' : '下一题 →' }}
              </button>
            </div>
          </template>
          <template v-else>
            <span class="label">关卡结算</span>
            <h2 class="q-title">答对 {{ correctCount }} / {{ quiz.questions.length }} 题</h2>
            <p class="muted">通关条件：答对 {{ quiz.passScore }} 题。可领取智慧印章，或返回地图重新挑战更高分。</p>
            <div class="feedback ok" v-if="canClaim">🎉 已达成通关条件，获得「智慧印章」与 {{ correctCount * 10 + 20 }} 积分！</div>
            <div class="feedback no" v-else>还差一点，答对 {{ quiz.passScore }} 题即可通关，可再试一次。</div>
            <div style="margin-top:18px; display:flex; gap:10px">
              <button class="btn btn-gold" v-if="canClaim" :disabled="asking" @click="claim">领取智慧印章 →</button>
              <button class="btn btn-ghost" @click="emit('complete', { score: 0, qa: logs })">返回地图</button>
            </div>
          </template>
        </div>
      </div>
    </div>
  `,
});
