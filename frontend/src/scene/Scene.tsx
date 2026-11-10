import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import { Bloom, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { FOG_COLOR, Ground, Lights, River } from './Landscape';
import { Landmarks } from './Landmarks';
import { ChampDeMars, Etoile, Skyline, StreetFurniture, Streets } from './Paris';
import { initAssetLoaders } from './assets';
import { Buildings } from './Buildings';
import { Vaults } from './Vaults';
import { CafeTerrace, StreetLamps, Trees } from './Props';
import { Npcs } from './Npcs';
import { Player } from './Player';
import { ExitBeacons, PingFx, RevealFx } from './Fx';

// Rotates the morning HDRI so its sun (28° high) matches SUN_DIR.
const HDRI_ROTATION: [number, number, number] = [0, -1.306, 0];


export function Scene() {
  const phase = useGame(s => s.phase);
  const quality = useGame(s => s.quality);
  const dpr: [number, number] = quality === 'high' ? [1, 1.5] : quality === 'medium' ? [1, 1] : [0.7, 0.8];
  return (
    <Canvas
      shadows={quality === 'low' ? false : 'soft'}
      dpr={dpr}
      camera={{ fov: 55, near: 0.1, far: 3000, position: [-20, 8, 220] }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NoToneMapping; initAssetLoaders(gl); }}
    >
      <fog attach="fog" args={[FOG_COLOR, 320, 2000]} />
      <Suspense fallback={null}>
        <Environment files="/hdri/rustig_koppie_puresky_2k.hdr" background backgroundIntensity={1} environmentIntensity={1}
          backgroundRotation={HDRI_ROTATION} environmentRotation={HDRI_ROTATION} />
        <Lights quality={quality} />
        <River />
        <Landmarks />
        <Etoile />
        <ChampDeMars />
        <Skyline />
        <StreetFurniture />
        <Streets />
        <Ground />
        <Buildings />
        <Vaults />
        <StreetLamps />
        <Trees />
        <CafeTerrace />
        <Npcs />
        <ExitBeacons />
        <PingFx />
        <Player />
        {(phase === 'reveal' || phase === 'done') && <RevealFx />}
      </Suspense>
      {quality === 'high' ? (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <N8AO aoRadius={2} distanceFalloff={1.2} intensity={1.6} halfRes quality="performance" />
          <SMAA />
          <Bloom mipmapBlur intensity={0.3} luminanceThreshold={1.3} luminanceSmoothing={0.2} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <HueSaturation saturation={0.1} />
          <Vignette offset={0.3} darkness={0.4} />
        </EffectComposer>
      ) : quality === 'medium' ? (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <SMAA />
          <Bloom mipmapBlur intensity={0.3} luminanceThreshold={1.3} luminanceSmoothing={0.2} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <HueSaturation saturation={0.1} />
          <Vignette offset={0.3} darkness={0.4} />
        </EffectComposer>
      ) : (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
