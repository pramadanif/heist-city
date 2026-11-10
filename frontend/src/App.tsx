import { LoadingScreen } from './ui/Loading';
import { Phone } from './ui/Phone';
import { CutsceneOverlay } from './ui/Cutscene';
import { CityMap } from './ui/CityMap';
import { PrologueOverlay } from './ui/PrologueOverlay';
import { TutorialCoach } from './ui/Tutorial';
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
      <Phone />
      <CutsceneOverlay />
      <CityMap />
      <PrologueOverlay />
      <TutorialCoach />
      <LoadingScreen />
    </>
  );
}
