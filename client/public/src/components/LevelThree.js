import { defineComponent, ref, computed, watch } from 'vue';
import { api } from '../api.js';
import DigitalGuide from './DigitalGuide.js';

export default defineComponent({
  name: 'LevelThree',
  components: { DigitalGuide },
  props: { traffic: Object, speechOn: Boolean },
  emits: ['complete', 'toggle-speech'],
  setup(props, { emit }) {
    const selPoint = ref('');
    const selSlot = ref('');
    const choice = ref('');
    const loading = ref(false);
    const result = ref(null);
    const attempt = ref(0);
    const guideText = ref('欢迎来到运河数据中心！下表是拱墅区四个点位周末分时段客流（本周 / 上周），请找出较上周增长超过 100% 的时段并制定处置方案。');
    const guideSource = ref('');

    watch([selPoint, selSlot, choice], () => {
      if (!result.value) return;
      result.value = null;
      guideText.value = '选择已更新，请重新提交分析。';
      guideSource.value = '';
    });

    function selectCell(point, slot) {
      selPoint.value = point;
      selSlot.value = slot;
    }

    async function submit() {
      if (!selPoint.value || !selSlot.value || !choice.value || loading.value) return;
      result.value = null;
      loading.value = true;
      guideText.value = '';
      try {
        const res = await api.analyze(choice.value, { point: selPoint.value, slot: selSlot.value }, attempt.value + 1);
        result.value = res;
        attempt.value += 1;
        guideText.value = res.analysis;
        guideSource.value = res.source;
      } catch (e) {
        guideText.value = '分析服务暂时不可用，请重试。';
        guideSource.value = 'local';
      } finally {
        loading.value = false;
      }
    }

    const earnedScore = computed(() => {
      if (!result.value) return 0;
      return (result.value.spotted ? 15 : 0) + (result.value.correct ? 35 : 10);
    });

    return {
      selPoint, selSlot, choice, loading, result, attempt, guideText, guideSource, selectCell,
      submit, earnedScore, emit,
    };
  },
  template: `
    <div>
      <h1 class="stage-title">第三关 · 运河数据中心</h1>
      <p class="stage-desc">{{ traffic.description }}（{{ traffic.note }}）</p>
      <div class="grid-2">
        <div class="card">
          <span class="label">各点位周末客流对比（人次，本周 / 上周）</span>
          <p class="muted">点击表格选择异常点位和时段，也可以用下拉框选择。</p>
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>点位</th>
                  <th v-for="slot in traffic.slots" :key="slot">{{ slot }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(nums, point) in traffic.series['本周']" :key="point">
                  <td>{{ point }}</td>
                  <td v-for="(v, i) in nums" :key="i">
                    <button class="cell" :disabled="loading" :aria-label="point + traffic.slots[i]"
                      :aria-pressed="selPoint === point && selSlot === traffic.slots[i]"
                      @click="selectCell(point, traffic.slots[i])">
                    <strong>{{ v }}</strong><br><span class="muted">/ {{ traffic.series['上周'][point][i] }}</span></button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="divider"></div>
          <span v-if="result" class="label">本周各时段占全区客流比例（程序计算）</span>
          <div class="bar-row" v-for="item in result?.metrics?.slotShare || []" :key="item.slot">
            <span class="bar-label">{{ item.slot }}</span>
            <div class="bar-track"><div class="bar-fill" :style="{ width: item.percent + '%' }"></div></div>
            <span class="bar-val">{{ item.percent }}%</span>
          </div>
        </div>

        <div class="card">
          <DigitalGuide
            :text="guideText" :source="guideSource" :loading="loading"
            :speech-on="speechOn" @toggle-speech="emit('toggle-speech')"
          />
          <div class="divider"></div>
          <span class="label">1. 标出异常点位与时段</span>
          <div class="row">
            <select :disabled="loading" aria-label="异常点位" class="input" v-model="selPoint">
              <option value="">选择点位</option>
              <option v-for="p in traffic.points" :key="p" :value="p">{{ p }}</option>
            </select>
            <select :disabled="loading" aria-label="异常时段" class="input" v-model="selSlot">
              <option value="">选择时段</option>
              <option v-for="s in traffic.slots" :key="s" :value="s">{{ s }}</option>
            </select>
          </div>
          <div style="margin-top:16px">
            <span class="label">2. 选择运营处置方案</span>
            <div class="options">
              <button :disabled="loading" class="opt" v-for="a in traffic.actions" :key="a.id"
                :class="{ selected: choice === a.id }" @click="choice = a.id">
                {{ a.id }}. {{ a.text }}
              </button>
            </div>
          </div>
          <div style="margin-top:16px">
            <button class="btn btn-primary" :disabled="!selPoint || !selSlot || !choice || loading" @click="submit">
              {{ loading ? '分析中…' : '提交数据分析' }}
            </button>
          </div>
          <div v-if="result" style="margin-top:16px">
            <div class="feedback" :class="result.correct ? 'ok' : 'no'">
              {{ result.correct ? '✓ 判断准确，处置得当！' : '△ 还有提升空间，调整后可重新提交' }}<br>{{ result.feedback }}
            </div>
            <div style="margin-top:12px; display:flex; gap:10px">
              <button class="btn btn-gold" v-if="result.correct"
                @click="emit('complete', { score: earnedScore, analysis: result })">
                领取印章（+{{ earnedScore }} 分） →
              </button>
              <span class="muted" v-else>标出真正异常并选对处置方案后，才可领取第三枚印章。</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
});
