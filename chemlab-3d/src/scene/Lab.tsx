import { Lighting } from './Lighting';
import { CameraRig } from './CameraRig';
import { Bench } from './Bench';
import { Glassware } from './Glassware';
import { ReagentBottle } from './ReagentBottle';
import { ShelfBottles } from './ShelfBottles';
import { PerformanceGovernor } from './PerformanceGovernor';
import { REAGENTS } from '../engine/resolver';
import { CONTAINER_POS, type ContainerId } from '../store/lab';
import { Bubbles } from '../effects/Bubbles';
import { Precipitate } from '../effects/Precipitate';
import { Smoke } from '../effects/Smoke';
import { Flame } from '../effects/Flame';
import { Explosion } from '../effects/Explosion';
import { Overflow, Crack, Crystal, Diffusion, Glow, Deposit } from '../effects/Misc';
import { TimelinePlayer } from '../effects/TimelinePlayer';
import { HeatHaze } from '../effects/HeatHaze';
import { DragController, GhostBottle, DropZones } from '../interaction/DragController';
import { PourController } from '../interaction/PourController';
import { preloadLabModels } from './modelAssets';

preloadLabModels();

/** 场景总装。 */
export function Lab() {
  return (
    <>
      <color attach="background" args={['#0d141b']} />
      <fog attach="fog" args={['#0d141b', 3.4, 7]} />
      <Lighting />
      <CameraRig />
      <Bench />
      <ShelfBottles />
      {REAGENTS.map((r, i) => (
        <ReagentBottle key={r.id} reg={r} index={i} />
      ))}
      <Glassware id="beaker" />
      <Glassware id="testtube" />
      <Glassware id="flask" />
      <ContainerEffects id="beaker" />
      <ContainerEffects id="testtube" />
      <ContainerEffects id="flask" />
      <DropZones />
      <GhostBottle />
      <DragController />
      <PourController />
      <TimelinePlayer />
      <HeatHaze />
      <PerformanceGovernor />
    </>
  );
}

function ContainerEffects({ id }: { id: ContainerId }) {
  return (
    <group position={CONTAINER_POS[id]}>
      <Bubbles containerId={id} />
      <Precipitate containerId={id} />
      <Smoke containerId={id} />
      <Flame containerId={id} />
      <Explosion containerId={id} />
      <Overflow containerId={id} />
      <Crack containerId={id} />
      <Crystal containerId={id} />
      <Deposit containerId={id} />
      <Diffusion containerId={id} />
      <Glow containerId={id} />
    </group>
  );
}
