import { Loader } from '@react-three/drei';
import { Scene } from './scene/Scene';
import { Hud, Stepper } from './ui/Hud';
import { InformantDialog, PlanBoard, ResultPanel, StartScreen } from './ui/Overlays';

export default function App() {
  return (
    <>
      <Scene />
      <Hud />
      <Stepper />
      <StartScreen />
      <PlanBoard />
      <InformantDialog />
      <ResultPanel />
      <Loader containerStyles={{ background: '#13213a' }} barStyles={{ background: '#d9b45a' }} dataInterpolation={p => `Loading the city ${p.toFixed(0)}%`} />
    </>
  );
}
