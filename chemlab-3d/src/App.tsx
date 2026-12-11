import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, SMAA, DepthOfField, SSAO } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useLab } from './store/lab';
import { setMuted } from './audio/synth';
import { REACTIONS } from './engine/resolver';
import { Lab } from './scene/Lab';
import { HUD } from './ui/HUD';

/**
 * 着色器预编译：场景挂载后一次性编译所有材质，
 * 避免首次触发特效（爆炸/烟雾/火焰）时的卡顿。
 */
function ShaderWarmup({ onReady }: { onReady: () => void }) {
  const { gl, scene, camera } = useThree();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    let cancelled = false;
    const finish = () => {
      if (!cancelled) onReady();
    };
    // 兜底：没有并行编译扩展或编译异常时，最多阻塞 2.5s 就放行
    const timeout = setTimeout(finish, 2500);
    const id = requestAnimationFrame(() => {
      const renderer = gl as unknown as {
        compileAsync?: (s: unknown, c: unknown) => Promise<void>;
      };
      const task = renderer.compileAsync?.(scene, camera);
      if (task && typeof task.then === 'function') {
        task
          .catch(() => undefined)
          .then(() => {
            clearTimeout(timeout);
            finish();
          });
      } else {
        try {
          gl.compile(scene, camera);
        } catch {
          // 预编译失败不影响运行，交给按需编译
        }
        clearTimeout(timeout);
        finish();
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      cancelAnimationFrame(id);
    };
  }, [gl, scene, camera, onReady]);
  return null;
}

const SSAO_TINT = new THREE.Color('#0b1118');

class GLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-lab-bg text-slate-300 p-8">
          <div className="max-w-md text-center space-y-3">
            <div className="text-4xl">🧪</div>
            <h1 className="text-lg font-bold text-cyan-200">无法启动 3D 实验室</h1>
            <p className="text-sm leading-relaxed">
              本应用需要支持 WebGL2 的浏览器（Chrome / Edge / Safari 最新版）。
              请更换浏览器，或在浏览器设置中开启硬件加速后重试。
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const quality = useLab((s) => s.quality);
  const [softwareGL, setSoftwareGL] = useState(false);
  const [warm, setWarm] = useState(false);
  const dof = useLab((s) => s.dof);
  const ssao = useLab((s) => s.ssao);
  const dpr: [number, number] = softwareGL
    ? [0.3, 0.3]
    : quality === 'high' ? [1, 2] : quality === 'med' ? [1, 1.5] : [0.5, 0.75];
  const skipPost = softwareGL || quality === 'low';

  useEffect(() => {
    document.getElementById('boot')?.remove();
    // 恢复持久化的静音设置（音频节点在首次交互后才创建）
    if (useLab.getState().muted) setMuted(true);
  }, []);

  // 演示参数 ?demo=<反应id>[&container=beaker|testtube|flask]：真实走 pourExact→引擎→时间线→结果卡全链路
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const demo = params.get('demo');
    if (!demo) return;
    const r = REACTIONS.find((x) => x.id === demo);
    if (!r) return;
    const raw = params.get('container');
    const cid = raw === 'testtube' || raw === 'flask' ? raw : 'beaker';
    const t = setTimeout(() => {
      const st = useLab.getState();
      st.setOnboarding(-1);
      st.select(cid);
      for (const spec of r.reactants) {
        const id = spec.reagent ?? spec.anyOf?.[0];
        if (id) useLab.getState().pourExact(id, cid, Math.max(spec.min * 2, 10));
      }
      if (r.conditions?.ignite) useLab.getState().doIgnite();
      if (r.conditions?.temperature) {
        useLab.getState().setHeat(true, r.conditions.temperature[1]);
        useLab.getState().setContainerTemp(cid, r.conditions.temperature[1]);
        useLab.getState().tick(0.1);
      }
    }, 600);
    return () => clearTimeout(t);
  }, []);

  // ?card=<反应id>：直接渲染成果卡/失败卡组件（验收 React 渲染层）
  useEffect(() => {
    const card = new URLSearchParams(window.location.search).get('card');
    if (!card) return;
    const r = REACTIONS.find((x) => x.id === card);
    if (!r) return;
    const t = setTimeout(() => {
      useLab.getState().setOnboarding(-1);
      useLab.setState({ result: { reaction: r } });
    }, 300);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="fixed inset-0 bg-lab-bg">
      <GLBoundary>
        <Canvas
          shadows
          dpr={dpr}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          camera={{ fov: 42, near: 0.05, far: 30, position: [0, 0.62, 1.28] }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.05;
            // 检测软件渲染器（无 GPU 环境），自动降分辨率保证可交互
            const ctx = gl.getContext();
            const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
            const renderer = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
            if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) setSoftwareGL(true);
          }}
        >
          <Suspense fallback={null}>
            <Lab />
            <ShaderWarmup onReady={() => setWarm(true)} />
          </Suspense>
          {!skipPost && (
            <EffectComposer>
              {[
                <Bloom key="bloom" intensity={0.65} luminanceThreshold={0.85} luminanceSmoothing={0.25} mipmapBlur />,
                ssao ? (
                  <SSAO
                    key="ssao"
                    intensity={12}
                    radius={0.06}
                    luminanceInfluence={0.55}
                    worldDistanceThreshold={1000}
                    worldDistanceFalloff={0}
                    worldProximityThreshold={0}
                    worldProximityFalloff={0}
                    color={SSAO_TINT}
                  />
                ) : null,
                <SMAA key="smaa" />,
                <Vignette key="vignette" eskil={false} offset={0.18} darkness={0.62} />,
                dof ? (
                  <DepthOfField
                    key="dof"
                    focusDistance={0.012}
                    focalLength={0.06}
                    bokehScale={3.2}
                    target={[0, 0.1, 0.2]}
                  />
                ) : null,
              ].filter(Boolean) as JSX.Element[]}
            </EffectComposer>
          )}
        </Canvas>
      </GLBoundary>
      {!warm && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="rounded-full glass px-4 py-2 text-xs text-cyan-200">⚗️ 正在预热着色器…</div>
        </div>
      )}
      <HUD />
    </div>
  );
}
