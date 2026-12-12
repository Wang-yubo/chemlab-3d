# ChemLab 3D · 浏览器里的 3D 化学操作台

[![Deploy to GitHub Pages](https://github.com/Wang-yubo/chemlab-3d/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/Wang-yubo/chemlab-3d/actions/workflows/deploy-pages.yml)

**在线演示：<https://wang-yubo.github.io/chemlab-3d/>**

拖拽试剂、倾倒投料、控制加热/搅拌/点燃，由数据驱动的反应引擎判定结果，播放现象动画——成功得到化合物成果卡，失败播放爆炸/毒气/开裂等动画并给出原因。

![操作台](chemlab-3d/assets/blender/previews/bench.png)

> 教学娱乐向仿真，现象与比例经过艺术化简化，不构成真实实验操作指导；危险反应仅以动画呈现，现实中严禁模仿。

## 功能

- **29 种试剂 / 26 条预设反应 + 规则引擎动态推演**（沉淀、气体、双水解、金属置换、中和、氧化还原、络合溶解）
- **高仿真场景**：Blender 建模的烧杯/锥形瓶/试管/试剂瓶/操作台，双层玻璃壁、蚀刻刻度、倾倒嘴、图集标签
- **真实操作**：拖拽倾倒（液流/颗粒/滴管逐滴）、加热、搅拌、点燃、精确投料、撤销
- **现象动画**：气泡成核-上升-破裂、沉淀浑浊-悬浮-沉降、烟雾/蒸汽、火焰、爆炸分镜、毒气警报、热浪
- **结果与记录**：成果卡（3D 产物）、失败原因卡、实验记录、化合物图鉴（3D 预览）、19 个挑战、Markdown/PDF 实验报告
- **工程化**：纯前端、离线可托管、89+ 单测、ESLint/Prettier、三档画质与资源降级

## 快速开始

```bash
cd chemlab-3d
pnpm install          # 镜像超时可用 --registry=https://registry.npmjs.org
pnpm dev              # http://127.0.0.1:5173
pnpm test             # 114 个单元/集成测试
pnpm build            # 生产构建
```

演示参数：`?demo=cuso4-naoh`（自动跑反应全链路）、`?card=na-water`（直接看失败卡）、`?q=low`（低画质）。

## 目录

```
chemlab-3d/            应用工程
  src/engine/          纯函数反应引擎（预设解析 + 规则推演）
  src/scene/           场景、材质、Blender 模型加载
  src/effects/         现象特效与时间线调度
  src/ui/              HUD / 图鉴 / 挑战 / 记录 / 报告
  assets/blender/      参数化建模与预览渲染脚本
  public/models/       Blender 导出的 GLB
需求文档.md            PRD（功能编号、验收标准、数据模型）
开发提示词.md          分阶段开发提示词
```

## 文档

- [需求文档](需求文档.md)
- [开发提示词](开发提示词.md)
- [工程说明](chemlab-3d/README.md)

## 许可

代码 MIT；GLB 模型与预览图由本仓库内 Blender 脚本生成，其余纹理/粒子/音频程序化生成。