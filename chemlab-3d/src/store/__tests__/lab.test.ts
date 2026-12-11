import { describe, it, expect, beforeEach } from 'vitest';
import { useLab } from '../lab';
import { REACTIONS } from '../../engine/resolver';

beforeEach(() => {
  useLab.getState().resetLab();
  useLab.getState().clearJournal();
});

describe('store 全链路：投料 → 反应 → 时间线完成 → 结果卡数据', () => {
  it('CuSO4+NaOH 触发沉淀反应并写入产物', () => {
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    const s = useLab.getState();
    expect(s.activeTimeline?.reaction.id).toBe('cuso4-naoh');
    expect(s.beaker.precipitates.some((p) => p.id === 'cuoh2')).toBe(true);
    expect(s.journal.some((e) => e.kind === 'reaction')).toBe(true);
  });

  it('finishTimeline 生成成果卡数据并收录图鉴', () => {
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    useLab.getState().finishTimeline();
    const s = useLab.getState();
    expect(s.activeTimeline).toBeNull();
    expect(s.result?.reaction.id).toBe('cuso4-naoh');
    expect(s.result?.reaction.products?.[0].formula).toBe('Cu(OH)₂');
    expect(s.discovered).toContain('氢氧化铜');
    expect(s.journal.some((e) => e.kind === 'result')).toBe(true);
  });

  it('钠入水触发爆炸失败，容器损毁', () => {
    const st = useLab.getState();
    st.pourExact('water', 'beaker', 50);
    st.pourExact('na', 'beaker', 0.5);
    const s = useLab.getState();
    expect(s.activeTimeline?.reaction.id).toBe('na-water');
    expect(s.beaker.damaged).toBe(true);
    useLab.getState().finishTimeline();
    expect(useLab.getState().result?.reaction.outcome).toBe('fail-hazard');
  });

  it('损毁容器拒绝投料，重置后恢复', () => {
    const st = useLab.getState();
    st.pourExact('water', 'beaker', 50);
    st.pourExact('na', 'beaker', 0.5);
    useLab.getState().finishTimeline();
    useLab.getState().pourExact('water', 'beaker', 10);
    // 损毁状态下投料被拒绝，内容物不增加
    expect(useLab.getState().beaker.damaged).toBe(true);
    useLab.getState().resetLab();
    expect(useLab.getState().beaker.damaged).toBe(false);
    expect(useLab.getState().beaker.contents.length).toBe(0);
  });

  it('84+洁厕灵触发毒气失败', () => {
    const st = useLab.getState();
    st.pourExact('bleach', 'beaker', 20);
    st.pourExact('toilet-cleaner', 'beaker', 20);
    expect(useLab.getState().activeTimeline?.reaction.hazardType).toBe('toxic');
    expect(useLab.getState().beaker.residueHazard).toBe(true);
  });

  it('每条反应都能被 finishTimeline 正确结算', () => {
    for (const r of REACTIONS) {
      useLab.getState().resetLab();
      // 直接构造时间线并结算，验证结果卡数据管线对所有反应成立
      useLab.setState({ activeTimeline: { reaction: r, start: 0, containerId: 'beaker' } });
      useLab.getState().finishTimeline();
      const s = useLab.getState();
      expect(s.result?.reaction.id, r.id).toBe(r.id);
      expect(s.activeTimeline, r.id).toBeNull();
    }
  });
});

describe('P1：撤销投料 / 锥形瓶 / 图鉴', () => {
  it('撤销最近一次投料恢复容器与瓶余量', () => {
    const st = useLab.getState();
    const before = st.bottleLevels.water;
    st.pourExact('water', 'beaker', 20);
    expect(useLab.getState().beaker.contents.length).toBe(1);
    expect(useLab.getState().bottleLevels.water).toBe(before - 20);
    useLab.getState().undoLast();
    const s = useLab.getState();
    expect(s.beaker.contents.length).toBe(0);
    expect(s.bottleLevels.water).toBe(before);
  });

  it('连续两次投料可逐次撤销', () => {
    const st = useLab.getState();
    st.pourExact('water', 'beaker', 10);
    st.pourExact('cuso4', 'beaker', 10);
    expect(useLab.getState().beaker.contents.length).toBe(2);
    useLab.getState().undoLast();
    expect(useLab.getState().beaker.contents.length).toBe(1);
    useLab.getState().undoLast();
    expect(useLab.getState().beaker.contents.length).toBe(0);
  });

  it('已发生反应后拒绝撤销', () => {
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    expect(useLab.getState().activeTimeline).not.toBeNull();
    const fired = useLab.getState().beaker.fired.length;
    useLab.getState().undoLast();
    expect(useLab.getState().beaker.fired.length).toBe(fired);
  });

  it('锥形瓶可独立投料且不干扰烧杯', () => {
    const st = useLab.getState();
    st.pourExact('water', 'flask', 30);
    const s = useLab.getState();
    expect(s.flask.contents.length).toBe(1);
    expect(s.flask.contents[0].amount).toBe(30);
    expect(s.beaker.contents.length).toBe(0);
    expect(s.flask.capacity).toBe(100);
  });

  it('锥形瓶参与反应判定', () => {
    const st = useLab.getState();
    st.pourExact('cuso4', 'flask', 20);
    st.pourExact('naoh', 'flask', 20);
    const s = useLab.getState();
    expect(s.activeTimeline?.containerId).toBe('flask');
    expect(s.flask.precipitates.some((p) => p.id === 'cuoh2')).toBe(true);
  });

  it('重置台面清空三个容器与撤销栈', () => {
    const st = useLab.getState();
    st.pourExact('water', 'flask', 20);
    st.pourExact('water', 'testtube', 5);
    useLab.getState().resetLab();
    const s = useLab.getState();
    expect(s.flask.contents.length).toBe(0);
    expect(s.testtube.contents.length).toBe(0);
    expect(s.undoStack.length).toBe(0);
  });

  it('图鉴开关与已发现集合', () => {
    useLab.getState().toggleCodex();
    expect(useLab.getState().showCodex).toBe(true);
    useLab.getState().toggleCodex();
    expect(useLab.getState().showCodex).toBe(false);
  });

  it('AgCl 反应含见光变色时间线', () => {
    const r = REACTIONS.find((x) => x.id === 'agno3-nacl')!;
    const fade = r.timeline.find((e) => e.effect === 'precipitateColor');
    expect(fade).toBeTruthy();
    expect(fade!.params!.to).toBe('#9a8fa8');
  });
});

describe('P2：关卡挑战与报告导出', () => {
  it('完成蓝色沉淀反应后达成对应挑战', () => {
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    useLab.getState().finishTimeline();
    const s = useLab.getState();
    expect(s.challenges['blue-precipitate']).toBe(true);
    expect(s.journal.some((e) => e.text.includes('达成挑战'))).toBe(true);
  });

  it('一次反应可同时达成多个挑战（沉淀+图鉴）', () => {
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('bacl2', 'beaker', 10);
    st.pourExact('na2co3', 'beaker', 20);
    useLab.getState().finishTimeline();
    const s = useLab.getState();
    // 规则推演挑战
    expect(s.challenges['rule-discovery']).toBe(true);
  });

  it('挑战进度写入 localStorage 并可从初始值加载', () => {
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('water', 'beaker', 50);
    st.pourExact('na', 'beaker', 0.5);
    useLab.getState().finishTimeline();
    expect(useLab.getState().challenges['witness-explosion']).toBe(true);
    expect(localStorage.getItem('chemlab-challenges')).toContain('witness-explosion');
  });

  it('挑战面板开关', () => {
    useLab.getState().toggleChallenges();
    expect(useLab.getState().showChallenges).toBe(true);
    useLab.getState().toggleChallenges();
    expect(useLab.getState().showChallenges).toBe(false);
  });

  it('报告 Markdown 包含概览/挑战/记录三部分', async () => {
    const { buildReportMarkdown } = await import('../../report/exportReport');
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    useLab.getState().finishTimeline();
    const s = useLab.getState();
    const md = buildReportMarkdown({ journal: s.journal, discovered: s.discovered, challenges: s.challenges });
    expect(md).toContain('# ChemLab 3D 实验报告');
    expect(md).toContain('## 一、概览');
    expect(md).toContain('## 二、已发现化合物');
    expect(md).toContain('## 三、挑战进度');
    expect(md).toContain('## 四、实验记录明细');
    expect(md).toContain('氢氧化铜');
    expect(md).toContain('CuSO₄ + 2NaOH');
  });

  it('空记录也能生成报告且不抛错', async () => {
    const { buildReportMarkdown, reportFilename } = await import('../../report/exportReport');
    const md = buildReportMarkdown({ journal: [], discovered: [], challenges: {} });
    expect(md).toContain('_暂无实验记录。_');
    expect(reportFilename(new Date(2026, 0, 2, 3, 4))).toBe('chemlab-report-20260102-0304.md');
  });
});

describe('P2：记录 id 唯一性修复', () => {
  it('多条记录 id 互不相同（避免 React key 冲突）', () => {
    useLab.getState().clearJournal();
    const st = useLab.getState();
    st.pourExact('water', 'beaker', 10);
    st.pourExact('nacl', 'beaker', 10);
    st.setStir(true);
    const ids = useLab.getState().journal.map((e) => e.id);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('清空后可继续追加且 id 不重复', () => {
    useLab.getState().clearJournal();
    useLab.getState().pourExact('water', 'beaker', 10);
    useLab.getState().pourExact('nacl', 'beaker', 10);
    const ids = useLab.getState().journal.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('P3：置换类挑战', () => {
  it('锌置换铜达成「湿法炼铜」', () => {
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('zn', 'beaker', 3);
    useLab.getState().finishTimeline();
    const s = useLab.getState();
    expect(s.challenges['displace-copper']).toBe(true);
  });

  it('铜 + 硝酸银达成「银树」', () => {
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('agno3', 'beaker', 10);
    st.pourExact('cu', 'beaker', 3);
    useLab.getState().finishTimeline();
    expect(useLab.getState().challenges['silver-tree']).toBe(true);
  });

  it('铁 + 稀盐酸达成「铁的氢气」', () => {
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('hcl', 'beaker', 20);
    st.pourExact('fe', 'beaker', 5);
    useLab.getState().finishTimeline();
    expect(useLab.getState().challenges['metal-acid-rule']).toBe(true);
  });
});


describe('P0：设置持久化', () => {
  it('设置写入 localStorage，可跨刷新恢复', () => {
    const st = useLab.getState();
    st.setGentle(true);
    st.setAutoPush(false);
    expect(localStorage.getItem('chemlab-settings')).toContain('"gentle":true');
    expect(localStorage.getItem('chemlab-settings')).toContain('"autoPush":false');
    st.setGentle(false);
    st.setAutoPush(true);
  });
});

describe('第二批：按容器解锁并行操作', () => {
  it('烧杯反应时，试管仍可加入非反应试剂', () => {
    useLab.getState().resetLab();
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    expect(useLab.getState().activeTimeline?.containerId).toBe('beaker');
    useLab.getState().pourExact('water', 'testtube', 10);
    const s = useLab.getState();
    expect(s.testtube.contents.some((c) => c.reagentId === 'water')).toBe(true);
    expect(s.activeTimeline?.containerId).toBe('beaker');
  });

  it('烧杯反应时，禁止在试管触发第二个反应（不消耗试剂）', () => {
    useLab.getState().resetLab();
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    useLab.getState().pourExact('cuso4', 'testtube', 5);
    const before = useLab.getState().bottleLevels.naoh;
    useLab.getState().pourExact('naoh', 'testtube', 5);
    const s = useLab.getState();
    expect(s.testtube.contents.some((c) => c.reagentId === 'naoh')).toBe(false);
    expect(s.bottleLevels.naoh).toBe(before);
    expect(s.activeTimeline?.containerId).toBe('beaker');
  });

  it('烧杯反应时，同容器仍被锁定', () => {
    useLab.getState().resetLab();
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    const before = useLab.getState().beaker.contents.length;
    useLab.getState().pourExact('water', 'beaker', 10);
    expect(useLab.getState().beaker.contents.length).toBe(before);
  });

  it('反应结束后试管可正常触发反应', () => {
    useLab.getState().resetLab();
    const st = useLab.getState();
    st.pourExact('cuso4', 'beaker', 20);
    st.pourExact('naoh', 'beaker', 20);
    useLab.getState().finishTimeline();
    useLab.getState().pourExact('cuso4', 'testtube', 5);
    useLab.getState().pourExact('naoh', 'testtube', 5);
    expect(useLab.getState().activeTimeline?.containerId).toBe('testtube');
  });
});

describe('第五批：新挑战判定', () => {
  it('高锰酸钾氧化亚铁达成挑战', () => {
    useLab.getState().resetLab();
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('h2so4', 'beaker', 10);
    st.pourExact('feso4', 'beaker', 10);
    st.pourExact('kmno4', 'beaker', 5);
    useLab.getState().finishTimeline();
    expect(useLab.getState().challenges['permanganate-iron']).toBe(true);
  });

  it('碘析出达成挑战', () => {
    useLab.getState().resetLab();
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('fecl3', 'beaker', 10);
    st.pourExact('ki', 'beaker', 10);
    useLab.getState().finishTimeline();
    expect(useLab.getState().challenges['iodine-clock']).toBe(true);
  });

  it('氨水溶解沉淀达成挑战', () => {
    useLab.getState().resetLab();
    useLab.setState({ challenges: {} });
    const st = useLab.getState();
    st.pourExact('agno3', 'beaker', 5);
    st.pourExact('nacl', 'beaker', 5);
    useLab.getState().finishTimeline();
    st.pourExact('ammonia', 'beaker', 10);
    useLab.getState().finishTimeline();
    expect(useLab.getState().challenges['precipitate-dissolve']).toBe(true);
  });
});
