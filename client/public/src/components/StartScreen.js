import { defineComponent } from 'vue';

export default defineComponent({
  name: 'StartScreen',
  emits: ['start'],
  props: { aiEnabled: Boolean },
  template: `
    <div class="hero">
      <div>
        <p class="hero-kicker">浙江树人学院 · 《人工智能》课程大作业</p>
        <h1>智游拱墅<br>运河文旅探索</h1>
        <p class="hero-lead">
          以杭州拱墅区大运河沿线为场景，由虚拟数字人向导「小文」带你完成三关：
          在拱宸桥问答运河历史，于桥西驿站生成文旅明信片，去运河数据中心解读客流。
          三关分别体验大模型的<strong>知识问答、文本生成与数据分析</strong>能力。
        </p>
        <div class="chips">
          <span class="chip">📍 杭州拱墅区</span>
          <span class="chip">🧭 虚拟数字人</span>
          <span class="chip">🤖 DeepSeek API</span>
          <span class="chip">🎯 3 个核心关卡</span>
        </div>
        <button class="btn btn-primary" @click="$emit('start')">开始探索 →</button>
        <p class="muted" style="margin-top:14px">
          当前模型模式：{{ aiEnabled ? 'DeepSeek 云端 API（已配置密钥）' : '本地示例降级（未配置密钥，流程可完整演示）' }}
        </p>
      </div>
      <div class="hero-guide">
        <img src="/assets/guide_xiaowen.png" alt="数字人小文" />
      </div>
    </div>
  `,
});
