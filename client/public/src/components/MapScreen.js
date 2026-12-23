import { defineComponent } from 'vue';

export default defineComponent({
  name: 'MapScreen',
  props: { stamps: Array },
  emits: ['enter'],
  setup(props, { emit }) {
    const unlocked = id => id === 1 || props.stamps[id - 2];
    function visit(id) {
      if (unlocked(id)) emit('enter', id);
    }
    const levels = [
      {
        id: 1, title: '第一关 · 拱宸桥入口', ability: '大模型知识问答',
        desc: '向「小文」提问拱墅区运河知识，回答三道文旅题，集齐第一枚智慧印章。',
        img: '/assets/scene_gongchenqiao.png',
      },
      {
        id: 2, title: '第二关 · 桥西驿站', ability: '大模型文本生成',
        desc: '选关键词与风格，让「小文」写一张拱墅运河明信片，挑出最喜欢的一版。',
        img: '/assets/scene_qiaoxi.png',
      },
      {
        id: 3, title: '第三关 · 运河数据中心', ability: '大模型数据分析',
        desc: '核对四个点位的周末客流，找出异常并制定运营方案，听取模型解读。',
        img: '/assets/scene_datacenter.png',
      },
    ];
    return { levels, unlocked, visit };
  },
  template: `
    <div>
      <h1 class="stage-title">拱墅运河探索地图</h1>
      <p class="stage-desc">已收集 {{ stamps.filter(Boolean).length }} / 3 枚印章 · 依次解锁三关，重玩保留单关最高分。</p>
      <div class="level-grid">
        <div class="level-card" v-for="lv in levels" :key="lv.id" :class="{ locked: !unlocked(lv.id) }" @click="visit(lv.id)">
          <img :src="lv.img" :alt="lv.title" />
          <div class="body">
            <span class="level-badge" :class="{ done: stamps[lv.id - 1] }">
              {{ stamps[lv.id - 1] ? '✓ 已通关' : lv.ability }}
            </span>
            <h3>{{ lv.title }}</h3>
            <p>{{ lv.desc }}</p>
            <button :disabled="!unlocked(lv.id)" class="btn btn-sm" :class="stamps[lv.id - 1] ? 'btn-ghost' : 'btn-primary'">
              {{ stamps[lv.id - 1] ? '再次体验' : unlocked(lv.id) ? '进入关卡 →' : '请先完成上一关' }}
            </button>
          </div>
        </div>
      </div>
      <div style="margin-top:24px">
        <button class="btn btn-primary" :disabled="!unlocked(4)" @click="visit(4)">查看通关报告 →</button>
      </div>
    </div>
  `,
});
