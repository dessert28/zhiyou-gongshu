import { defineComponent, ref, reactive, computed, onMounted, watch } from 'vue';
import { api } from './api.js';
import StartScreen from './components/StartScreen.js';
import MapScreen from './components/MapScreen.js';
import LevelOne from './components/LevelOne.js';
import LevelTwo from './components/LevelTwo.js';
import LevelThree from './components/LevelThree.js';
import ResultScreen from './components/ResultScreen.js';

export default defineComponent({
  name: 'App',
  components: { StartScreen, MapScreen, LevelOne, LevelTwo, LevelThree, ResultScreen },
  setup() {
    const config = ref({ district: '杭州市拱墅区', aiEnabled: false, model: 'deepseek-flash' });
    const data = ref(null);
    const error = ref('');
    const screen = ref('start');
    const speechOn = ref(false);
    const storageKey = 'gongshu:trip:v1';
    const emptyTrip = () => ({
      scores: [0, 0, 0],
      logs: { qa: [], postcard: null, analysis: null },
    });
    const state = reactive(emptyTrip());
    const stamps = computed(() => state.scores.map(n => n > 0));
    const score = computed(() => state.scores.reduce((total, n) => total + n, 0));
    const storageWarning = ref(false);

    // 只保存已结算的旅程，标签页关闭后清除。
    try {
      const trip = JSON.parse(sessionStorage.getItem(storageKey));
      if (trip?.scores?.length === 3 && Array.isArray(trip.scores) &&
          trip.scores.every((n, i) => [[0,40,50],[0,30],[0,50]][i].includes(n) &&
            (!n || !i || trip.scores[i-1])) && Array.isArray(trip.logs?.qa)) {
        state.scores = trip.scores;
        state.logs = trip.logs;
        screen.value = 'map';
      }
    } catch {
      storageWarning.value = true;
    }
    watch(screen, () => window.scrollTo(0, 0));

    const background = computed(() => {
      const map = {
        start: '/assets/scene_gongchenqiao.png',
        map: '/assets/scene_gongchenqiao.png',
        level1: '/assets/scene_gongchenqiao.png',
        level2: '/assets/scene_qiaoxi.png',
        level3: '/assets/scene_datacenter.png',
        result: '/assets/scene_gongchenqiao.png',
      };
      return map[screen.value] || map.start;
    });

    async function load() {
      error.value = '';
      try {
        const [cfg, dat] = await Promise.all([api.config(), api.data()]);
        config.value = cfg;
        data.value = dat;
      } catch (e) {
        error.value = '无法连接后端服务，请确认已运行 npm start。';
      }
    }
    onMounted(load);

    function enter(level) {
      if (level > 1 && !stamps.value[level - 2]) return;
      screen.value = level === 1 ? 'level1' : level === 2 ? 'level2' : level === 3 ? 'level3' : 'result';
    }

    function completeLevel(n, payload = {}) {
      if (payload.score > 0 && payload.score >= state.scores[n - 1]) {
        state.scores[n - 1] = payload.score;
        if (payload.qa) state.logs.qa = payload.qa;
        if (payload.postcard) state.logs.postcard = payload.postcard;
        if (payload.analysis) state.logs.analysis = payload.analysis;
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(state));
        } catch {
          storageWarning.value = true;
        }
      }
      screen.value = 'map';
    }

    function restart() {
      if (!window.confirm('将清除本次积分、印章和旅行记录，重新开始吗？')) return;
      Object.assign(state, emptyTrip());
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        storageWarning.value = true;
      }
      screen.value = 'start';
    }

    return { load, storageWarning, stamps, score, config, data, error, screen, speechOn, state, background, enter, completeLevel, restart };
  },
  template: `
    <div>
      <header class="topbar">
        <div class="brand">
          <h2 class="brand-title">智游拱墅</h2>
          <span class="brand-sub">杭州拱墅区 · 大运河文旅虚拟数字人</span>
        </div>
        <div class="spacer"></div>
        <div class="stamps">
          <span>印章</span>
          <span class="stamp-dot" :class="{ on: stamps[0] }">壹</span>
          <span class="stamp-dot" :class="{ on: stamps[1] }">贰</span>
          <span class="stamp-dot" :class="{ on: stamps[2] }">叁</span>
          <span style="margin-left:8px">积分 <strong style="color:var(--teal)">{{ score }}</strong></span>
        </div>
        <span class="status-pill" :class="{ warn: !config.aiEnabled }">
          {{ config.aiEnabled ? 'DeepSeek 云端' : '本地示例模式' }}
        </span>
        <button class="icon-btn" @click="speechOn = !speechOn">
          {{ speechOn ? '🔊 语音开' : '🔇 语音关' }}
        </button>
        <button class="icon-btn" v-if="screen !== 'start' && screen !== 'map'" @click="screen = 'map'">探索地图</button>
      </header>

      <div v-if="error" class="stage"><div class="stage-inner"><div class="card">{{ error }} <button class="btn btn-primary" @click="load">重新连接</button></div></div></div>
      <div v-else-if="!data" class="stage"><div class="stage-inner"><div class="card">正在载入拱墅区文旅数据…</div></div></div>
      <div v-else class="stage" :style="{ backgroundImage: 'url(' + background + ')' }">
        <div class="stage-inner">
          <p v-if="storageWarning" role="status">浏览器存储不可用，刷新后进度可能丢失。</p>
          <StartScreen v-if="screen === 'start'" :ai-enabled="config.aiEnabled" @start="screen = 'map'" />
          <MapScreen v-else-if="screen === 'map'" :stamps="stamps" @enter="enter" />
          <LevelOne v-else-if="screen === 'level1'" :quiz="data.quiz" :speech-on="speechOn"
            @toggle-speech="speechOn = !speechOn" @complete="completeLevel(1, $event)" />
          <LevelTwo v-else-if="screen === 'level2'" :speech-on="speechOn"
            @toggle-speech="speechOn = !speechOn" @complete="completeLevel(2, $event)" />
          <LevelThree v-else-if="screen === 'level3'" :traffic="data.traffic" :speech-on="speechOn"
            @toggle-speech="speechOn = !speechOn" @complete="completeLevel(3, $event)" />
          <ResultScreen v-else-if="screen === 'result'" :score="score"
            :stamps="stamps" :logs="state.logs" @restart="restart" />
        </div>
      </div>
    </div>
  `,
});
