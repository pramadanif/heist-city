import { LoadingScreen } from './ui/Loading';
import { Phone } from './ui/Phone';
import { CutsceneOverlay, SkipReveal } from './ui/Cutscene';
import { Casebook } from './ui/Casebook';
import { LockCracker } from './ui/LockCracker';
import { CityMap } from './ui/CityMap';
import { PrologueOverlay } from './ui/PrologueOverlay';
import { TutorialCoach } from './ui/Tutorial';
import { Scene } from './scene/Scene';
import { Hud, Stepper } from './ui/Hud';
import { HowToPlay } from './ui/HowToPlay';
import { InformantDialog, PlanBoard, ResultPanel, StartScreen, TimeUp } from './ui/Overlays';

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
      <Casebook />
      <TimeUp />
      <HowToPlay />
      <LockCracker />
      <SkipReveal />
      <Phone />
      <CutsceneOverlay />
      <CityMap />
      <PrologueOverlay />
      <TutorialCoach />
      <LoadingScreen />
    </>
  );
}
