# ChemLab 3D · 3D 化学操作台

浏览器里的高仿真 3D 化学实验台：拖拽试剂倾倒投料，控制加热/搅拌/点燃，数据驱动的反应引擎判定结果，播放逼真的现象动画时间线——成功弹出新化合物成果卡，失败播放爆炸/毒气/开裂等专属动画并给出原因卡。

> 免责声明：本项目为教学娱乐向仿真，现象与比例经过艺术化简化，不构成真实实验操作指导。危险反应仅以动画呈现，现实中严禁模仿。

## 快速开始

```bash
pnpm install      # 若默认镜像超时，加 --registry=https://registry.npmjs.org
pnpm dev          # 开发服务器（默认 http://127.0.0.1:5173）
pnpm test         # 97 个单元/集成测试（引擎 + store 全链路）
pnpm build        # 生产构建（tsc 类型检查 + vite 打包）
pnpm lint         # ESLint 检查
pnpm format       # Prettier 格式化
pnpm preview      # 预览生产构建
```

纯前端单页应用，无后端、无网络请求依赖。3D 资产由两部分构成：玻璃器皿与试剂瓶为本地 Blender 生成的高精度 GLB（见「模型资产」），液体/粒子/纹理/音频仍为程序化生成。构建产物可任意静态服务器托管。

## 玩法

- **投料**：按住左侧试剂卡片或场景中的试剂瓶，拖到容器口上方松手即倾倒；倾倒时长决定用量，空格或「完成倾倒」停止。也可用右侧「精确投料」一键加入指定量。
- **滴管逐滴**：指示剂（酚酞、石蕊）使用滴管投放——竖直悬停、单液滴下落、每滴约 0.05mL 并伴随滴答声。
- **容器**：烧杯 250mL / 试管 20mL / 锥形瓶 100mL，可分别投料与反应。
- **撤销**：未触发反应的投料可点「↩ 撤销投料」逐步回退（最多 12 步）。
- **置换实验**：锌/铁/镁 + 硫酸铜溶液可置换出铜；铜片 + 硝酸银会长出「银树」；铁钉 + 稀酸产氢。
- **条件**：右侧面板控制加热（20~300℃）、搅拌、点燃（仅可燃物可用）。加入顺序与温度会影响结果。
- **结果**：成功 → 化合物成果卡（化学式/方程式/3D 产物展示/冷知识）；失败 → 专属动画 + 原因与安全提示。
- **图鉴**：顶栏「📖 图鉴」打开化合物图鉴，16 种产物中已发现的显示化学式与名称，未发现显示剪影。
- **记录**：底部「记录」抽屉保存最近 50 条实验历程（localStorage 持久化）。
- **柔和模式**：关闭爆炸闪光/相机震动/强光，默认跟随系统 `prefers-reduced-motion`。

## 演示 / 验收参数

| URL 参数 | 作用 |
|---|---|
| `?q=high\|med\|low` | 强制画质档位 |
| `?demo=<反应id>` | 自动投料触发指定反应，真实走「投料→引擎→时间线→结果卡」全链路 |
| `&container=beaker\|testtube\|flask` | 配合 demo 指定目标容器（默认烧杯） |
| `?card=<反应id>` | 直接渲染指定反应的成果卡/失败卡组件 |

例：`http://127.0.0.1:5173/?demo=cuso4-naoh`、`?demo=cuso4-naoh&container=flask`、`?card=na-water`。反应 id 见 `src/data/reactions.json`。

## 模型资产（Blender 管线）

操作台、器皿与试剂瓶均在 Blender 5.3 中参数化建模并导出 GLB：

| 模型 | 尺寸（米） | 说明 |
|---|---|---|
| `beaker.glb` | Ø0.140 × 0.155 | 250 mL 烧杯：双层玻璃壁、圆角杯底、卷边、倾倒嘴、蚀刻刻度线 + 数字 |
| `flask.glb` | Ø0.100 × 0.134 | 锥形瓶：锥身/细颈/外翻瓶口、刻度 |
| `testtube.glb` | Ø0.038 × 0.131 | 试管：半球底、卷口、磨砂书写区、刻度环 |
| `bottle.glb` | Ø0.064 × 0.099 | 试剂瓶：瓶肩、瓶颈、瓶口凸环、瓶底凹坑、**带 UV 的曲面标签** |
| `cap.glb` | Ø0.033 × 0.016 | 瓶盖：圆角顶面 + 16 条滚花竖棱（已并入单网格） |
| `stir_rod.glb` | Ø0.007 × 0.180 | 玻璃棒：圆头 |
| `bench.glb` | 3.40 × 1.65 × 0.87 | **操作台**：45mm 环氧台面（圆角+不锈钢包边）、不锈钢框架与立柱、下层置物板、后挡水板、4 位电源模块、**双层试剂架**（层高精确对齐瓶底：下层 0.054、上层 0.264） |

**运行时约定**
- 1 Blender 单位 = 1 米；物体原点在底面中心，导出自动转 Y-up。
- 玻璃网格在加载时替换为运行时材质（`createGlassMaterial`，随画质降级）。
  试剂瓶改用轻量透明玻璃（不开 transmission），避免 27 个瓶子同时透射拖慢帧率。
- 标签网格带 UV，纹理在运行时按试剂绘制（Canvas 标签：名称/化学式/浓度/GHS 标记）。
  Blender 导出的 UV 为 V 翻转，纹理已显式 `flipY = false`。
- 模型原朝向使标签/壶嘴朝 -Z，加载时统一旋转 180° 面向相机。

**重新生成模型**
```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P assets/blender/build_models.py      # 器皿/试剂瓶 → public/models/*.glb
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P assets/blender/build_bench.py       # 操作台 → public/models/bench.glb + bench.meta.json
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P assets/blender/render_previews.py    # 输出 assets/blender/previews/*.png
```
调整器皿尺寸时需同步修改 `src/store/lab.ts` 的 `CONTAINER_DIMS` 与 `src/scene/Glassware.tsx` 的
`LIQUID`（液体半径/底部高度/锥形瓶液位上限）。

操作台的关键锚点写在 `public/models/bench.meta.json` 并由脚本校验：
台面上表面 y=0、下层架面 0.054、上层架面 0.264。修改架子布局时必须同步
`src/scene/ReagentBottle.tsx` 的 `bottlePosition()`，否则瓶子会浮空或穿模。

## 技术栈

React 18 + TypeScript + Vite 5 + three + @react-three/fiber + @react-three/drei + @react-three/postprocessing + zustand + TailwindCSS + vitest。

## 架构（三层分离）

```
src/
  data/        reagents.json (27 种试剂)  reactions.json (25 条反应)   # 内容即数据
  engine/      纯函数反应引擎（零 three 依赖，可单测）
               types / color / containerState / presetResolver / ruleResolver(占位) / resolver
  effects/     现象特效组件 + 时间线播放器 + 事件总线
               Bubbles / Precipitate / Smoke / Flame / Explosion / Misc / TimelinePlayer / bus
  scene/       场景与材质：Lab / Bench / Glassware / ReagentBottle / Lighting / CameraRig
               LiquidMaterial（深度吸收+弯月面+波动）/ glass / textures（程序化纹理）
               modelAssets.ts（GLB 加载、材质替换、标签/瓶盖运行时着色）
  interaction/ DragController / PourController / dragState
  ui/          HUD：ReagentPanel / ContainerPanel / ResultCard / JournalDrawer / Overlays / BottomBar
  store/       zustand 状态与动作（lab.ts）
  audio/       WebAudio 程序合成音效（synth.ts）
```

**新增一条化学反应 = 只改 `reactions.json`**，不改引擎与特效代码。反应引擎按「反应物集合+最小量 / 温度区间 / 搅拌 / 点燃 / 加入顺序 / 特异性」匹配，兜底规则处理溢出/干烧/危险残留/损毁。规则引擎（自由混合沙盒）已留 `RuleResolver` 接口占位（P2）。

## 高仿真度要点

- 玻璃：`MeshPhysicalMaterial` transmission/ior 1.5/厚度折射；低档降级为半透明近似。
- 液体：自定义 shader，Beer–Lambert 深度吸收、弯月面、表面波动、浑浊度。
- 气泡：成核→上升摆动→液面破裂全程（instanced）。
- 沉淀：浑浊→絮状/颗粒悬浮翻滚→沉降堆积三阶段，沉积层持久保留。
- 火焰：噪声 shader 内外焰分层 + 闪烁点光源；爆炸：白闪+冲击波+玻璃碎片抛射+火球+浓烟+焦痕。
- 后期：Bloom + SMAA + Vignette，ACES Filmic 色调映射。

## 性能与兼容

- 三档画质自动定档（启动 3s 基准测试），可手动覆盖；`?q=` 强制。
- 检测软件渲染器（SwiftShader/llvmpipe）自动降分辨率，保证无 GPU 环境可交互。
- 低档跳过后期处理与阴影、降低渲染分辨率与粒子预算。
- 目标：独显 1080p 60fps；中档 ≥30fps；粒子总量 ≤20k，draw call ≤300。
- 需 WebGL2（Chrome/Edge/Safari 最新版）；不支持时显示友好降级页。

## 测试覆盖

- `engine.test.ts`（67）：数据完整性、匹配/最小量/温度/顺序/特异性、兜底失误规则、颜色与指示剂、状态变换、锥形瓶轮廓几何、滴管投放元数据。
- `lab.test.ts`（30）：store 全链路（投料→反应→时间线完成→成果卡数据/图鉴/记录），并对全部 25 条反应验证结算管线；P1 撤销回退、锥形瓶独立投料与参与反应、重置清理、AgCl 变色时间线；P2 规则引擎离子推演、挑战判定与持久化、报告生成、记录 id 唯一性；P3 金属置换与活动性顺序、离子上标排版、置换类挑战。

## P1 增强（已完成）

| 项 | 实现 |
|---|---|
| 滴管逐滴（FR-12） | 指示剂竖直滴管投放，单液滴下落动画 + 每滴 0.05mL + 滴答音 |
| 化合物图鉴（FR-34） | 独立弹窗网格，16 种产物，未发现显示「?」剪影与进度条 |
| 撤销投料（FR-15） | 投料前快照栈（最多 12 步），已发生反应则拒绝并提示清洗 |
| 锥形瓶（FR-04） | LatheGeometry 锥身/细颈轮廓，100mL，独立状态+反应+特效 |
| AgCl 见光变色 | 沉淀 5s 后由白渐变为灰紫（precipitateColor 时间线） |
| 蒸发结晶完善（FR-29） | 30 颗晶体：杯壁晶簇拉长 + 底部堆积，生长延迟错峰，结晶音效 |

## P2 扩展（已完成）

| 项 | 实现 |
|---|---|
| **规则引擎（FR-20）** | 试剂拆解为离子 → 溶解性表 / 气体表 / 双水解表推演，生成动态反应与净离子方程式。预设库优先，未覆盖的任意组合由规则引擎接管（如 BaCl₂+Na₂CO₃→BaCO₃、CuSO₄+石灰水→Cu(OH)₂、FeCl₃+Na₂CO₃ 双水解、84+稀盐酸→Cl₂） |
| **关卡挑战** | 可判定挑战（沉淀/气体/变色/结晶/爆炸/毒气/置换/规则发现），反应结算时自动判定，进度持久化，达成写入记录 |
| **实验报告导出** | 记录抽屉内「⬇ 导出报告」下载 Markdown；「🖨 PDF」打开打印视图可另存为 PDF（含概览/化合物/挑战/记录明细，带免责声明） |
| **图鉴 3D 预览** | 点击已解锁产物，弹出球棍分子模型或晶簇 3D 预览（含分子式、方程式、首次来源） |

**降级说明**：多语言 i18n 按需求方决定**不做**。

## P3 扩展（已完成）

| 项 | 实现 |
|---|---|
| **金属置换规则** | 活动性顺序 K Ca Na Mg Al Zn Fe Sn Pb (H) Cu Hg Ag Pt Au；Zn/Fe/Mg 置换 Cu²⁺、Zn/Fe/Cu 置换 Ag⁺，并按生成离子给出溶液变色（析铜变浅、银树转蓝）；铁钉等与稀酸产氢（补足预设未覆盖的酸） |
| **deposit 沉积特效** | 实例化晶粒在金属表面逐渐生长，析出铜/银，与溶液变色联动 |
| **挑战扩充** | 新增「湿法炼铜」「银树」「铁的氢气」，共 16 个挑战 |
| **热浪扭曲（FR-25）** | 高档专属开关（默认关）：容器上方程序化上升热气流 + 朝相机 billboard，65℃ 起随温度增强 |
| **首帧预编译** | 场景挂载后调用 `gl.compile(scene, camera)` 预热材质，减少首次触发特效的卡顿 |

**实现取舍说明**：
- 热浪采用「场景内程序化热扰动」而非屏幕空间折射。真实折射需要独立后期 pass 与颜色/深度缓冲采样（自定义 Effect）；当前软件渲染环境无法目视验证其正确性，故选择零风险、帧率友好的近似方案。若需真实折射，可在高档专属 pass 中整体替换该组件。

## P4 收尾（已完成）

| 项 | 实现 |
|---|---|
| **景深 DoF / SSAO 开关** | 设置面板「高档专属」分组，默认关；接入 EffectComposer，切换即时生效 |
| **烟雾遮挡降透明度（FR-24）** | 相机贴近烟雾团时线性降低粒子 alpha（0.2~1.0），避免糊屏 |
| **成果卡「收入图鉴」（FR-31）** | 成功且有产物时显示按钮：关闭成果卡并直接打开化合物图鉴 |
| **资源释放（附录 C）** | 玻璃仪器/液体的几何与材质、试剂瓶几何与标签材质在卸载或切换画质时 dispose，避免 GPU 内存泄漏 |

## 第一批优化（P0/P1，已完成）

| 项 | 做法 |
|---|---|
| **模型加载兜底** | 新增 `ModelBoundary`：GLB 缺失/解析失败时回退到程序化模型（烧杯/锥形瓶/试管/试剂瓶/操作台/玻璃棒均有备用），并 toast 提示，不再整页报错 |
| **锥形瓶液位** | 液体由圆柱改为**截锥几何**，与锥身内壁同斜率；满液位到瓶颈（clamp 0.6875），消除"读数满但液面 40%" |
| **设置持久化** | 画质/柔和模式/静音/自动推镜/热雾/DoF/SSAO 写入 `chemlab-settings`，刷新后恢复；`?q=` 调试参数仍优先 |
| **异步预热** | `ShaderWarmup` 移到 Suspense 内（模型挂载后），改用 `compileAsync` + 2.5s 兜底，避免首帧长时间阻塞 |
| **货架瓶降载** | 27 个瓶子的玻璃/瓶盖/危险环合并为静态网格（玻璃 1 + 瓶盖按类别 + 环 1），draw call 约 145 → 90；瓶子不再逐个悬浮，交互命中体保留 |
| **工程化** | git 仓库 + .gitignore、ESLint（flat config）+ Prettier、`lint/format` 脚本 |

## 第二批优化（已完成）

| 项 | 做法 |
|---|---|
| **化学规则修正** | 气体/沉淀/双水解要求两个离子来自**不同试剂**，修复"氨水单独投加被判为氨气逸出"；新增**通用强酸+强碱中和**规则（H⁺+OH⁻，覆盖 H₂SO₄/醋酸等预设未收录的组合，HCl+NaOH 仍走预设） |
| **标签/液体合并** | 21 个液瓶的液体合并为 1 个顶点色网格、27 个标签保持独立；配合上一批的玻璃/瓶盖/环合并，货架部分 draw call 约 145 → **约 38** |
| **粒子池 free-list** | 气泡/烟雾/沉淀改用 `IndexPool` 空闲栈，分配/回收 O(1)，消除每帧 `pool.find` 与沉淀的 O(n²) 扫描 |
| **GLB 体积** | 文字网格曲线精度 12→4：beaker 338→173KB、flask 235→162KB，模型总量约 880KB → **520KB** |
| **弹窗可访问性** | 图鉴/挑战/引导/强光确认/成果卡/记录/设置支持 **Esc 关闭**；模态框补 `role="dialog"` + `aria-modal` + `aria-label` |
| **按容器解锁** | 反应进行中仍可操作**其他容器**（同容器保持锁定）；跨容器若会触发第二个反应则拒绝且不消耗试剂；倒计时/加热/点燃同样按容器判定 |

## 已知限制

- 无头/软件渲染环境下，帧驱动的动画时间线推进受 RAF 节流影响（真实 GPU 正常）；逻辑已由单测覆盖。
- P1~P4 范围的功能均已实现（见上表）。
- 以下验收项因本机只有软件渲染（SwiftShader）而**未完成实测**：Chrome/Edge/Safari 三浏览器兼容性、20 轮连续实验内存曲线、首屏 ≤5s 计时、真机触摸与窄屏布局、热浪扭曲视觉验收、DoF/SSAO 视觉验收。这些不阻塞功能，但属于 M6 交付验收的剩余部分。
- 热浪扭曲与 DoF/SSAO 的视觉效果仅在真实 GPU + 高档画质 + 设置开启时可见，尚未在真实显卡上做视觉验收。
- Blender 模型已完成几何/材质/UV 的程序化校验（法线朝向、UV 翻转、包围盒、三角面数），
  但本机为软件渲染且无法目视截图，最终外观需在真实 GPU 上人工确认。
- 27 个试剂瓶各含瓶身/标签/瓶盖/液体，draw call 约 4~5 个/瓶；若需进一步降载，
  可把货架上的瓶子改为 InstancedMesh + 图集标签（当前未做）。

## 许可

代码 MIT；GLB 模型与预览图由本仓库内 Blender 脚本生成（自有资产，随 MIT），其余纹理/粒子/音频程序化生成，无第三方二进制资源。
