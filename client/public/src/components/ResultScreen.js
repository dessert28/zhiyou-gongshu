import { defineComponent } from 'vue';

export default defineComponent({
  name: 'ResultScreen',
  props: { score: Number, stamps: Array, logs: Object },
  emits: ['restart'],
  setup() {
    const rank = (score) => {
      if (score >= 100) return '运河探秘大师';
      if (score >= 70) return '拱墅文旅达人';
      if (score >= 40) return '大运河探索者';
      return '初识拱墅的旅人';
    };
    const source = key => key === 'deepseek' ? 'DeepSeek 生成' : '本地示例';
    return { rank, source, printReport: () => window.print() };
  },
  template: `
    <div>
      <h1 class="stage-title">通关报告 · 个人文旅探索档案</h1>
      <p class="stage-desc">恭喜完成杭州拱墅区大运河三关探索，以下为本次旅行的问答、明信片与客流分析。</p>
      <div class="grid-2">
        <div class="card">
          <div class="score-big">{{ score }}</div>
          <div class="score-label">满分 130 · 称号：<strong style="color:var(--gold)">{{ rank(score) }}</strong></div>
          <div class="stamps" style="margin-top:18px">
            <span>获得印章：</span>
            <span class="stamp-dot" :class="{ on: stamps[0] }">壹</span>
            <span class="stamp-dot" :class="{ on: stamps[1] }">贰</span>
            <span class="stamp-dot" :class="{ on: stamps[2] }">叁</span>
          </div>
          <div class="divider"></div>
          <p class="muted">
            本系统为浙江树人学院《人工智能》课程大作业演示系统，
            知识库资料与客流数据为教学整理与程序生成，不代表官方发布信息。
          </p>
          <button class="btn btn-ghost" @click="printReport">打印 / 保存为 PDF</button>
          <button class="btn btn-primary" style="margin-top:14px" @click="$emit('restart')">重新开始探索 ↺</button>
        </div>

        <div class="card">
          <span class="label">① 拱宸桥问答记录</span>
          <div class="log-list" style="max-height:150px">
            <div class="log-item" v-for="(it, i) in logs.qa" :key="i">
              <b>{{ it.type === 'ask' ? '问' : '答' }}</b> {{ it.q }}
              <div>{{ it.a }} · {{ it.type === 'ask' ? source(it.source) : (it.ok ? '正确' : '答错') }}</div>
            </div>
            <div class="log-item" v-if="!logs.qa.length">本关暂无交互记录</div>
          </div>
          <div class="divider"></div>
          <span class="label">② 桥西驿站明信片</span>
          <div class="postcard" v-if="logs.postcard" style="padding:18px 20px">
            <h3 style="font-size:18px">{{ logs.postcard.title }} · {{ source(logs.postcard.source) }}</h3>
            <p style="font-size:13px">{{ logs.postcard.body }}</p>
            <p class="wish">{{ logs.postcard.wish }}</p>
          </div>
          <div class="muted" v-else>尚未生成明信片</div>
          <div class="divider"></div>
          <span class="label">③ 运河数据分析结论</span>
          <p class="muted" v-if="logs.analysis" style="line-height:1.8">{{ source(logs.analysis.source) }} · {{ logs.analysis.analysis }}</p>
          <p class="muted" v-else>尚未完成数据分析</p>
        </div>
      </div>
    </div>
  `,
});
