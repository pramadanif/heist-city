import { Suspense, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, PerformanceMonitor, Stars } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { ambience } from '../game/ambience';
import { Bloom, EffectComposer, HueSaturation, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { FOG_COLOR, Ground, Lights, River } from './Landscape';
import { Landmarks } from './Landmarks';
import { ChampDeMars, Etoile, EtoileDressing, Skyline, StreetFurniture, Streets } from './Paris';
import { initAssetLoaders } from './assets';
import { Buildings } from './Buildings';
import { Vaults } from './Vaults';
import { VaultLandmarks } from './VaultLandmarks';
import { Jumbotron } from './Jumbotron';
import { AudioDirector } from './AudioDirector';
import { CafeTerrace, StreetLamps, Trees } from './Props';
import { Npcs } from './Npcs';
import { Player } from './Player';
import { ExitBeacons, PingFx, RevealFx } from './Fx';
import { Guide } from './Guide';
import { HeistCutscene } from './Heist';
import { ChaseCinematic } from './Chase';
import { TyreFx } from './Tyres';
import { ExitRoads } from './Exits';
import { PrologueScene } from './Prologue';

// Rotates the morning HDRI so its sun (28° high) matches SUN_DIR.
const HDRI_ROTATION: [number, number, number] = [0, -1.306, 0];


/** Blends the whole scene between the title screen's blue-hour dusk and the in-game morning. */
function Ambience() {
  const { scene } = useThree();
  const stars = useRef<THREE.Group>(null);
  const dayFog = new THREE.Color(FOG_COLOR), duskFog = new THREE.Color('#1c2740');
  useFrame((_, dt) => {
    const target = useGame.getState().phase === 'start' ? 1 : 0.92; // night in game too, a touch brighter than the title
    ambience.dusk += (target - ambience.dusk) * (1 - Math.exp(-dt * 0.9));
    const d = ambience.dusk;
    scene.backgroundIntensity = THREE.MathUtils.lerp(1, 0.16, d);
    scene.environmentIntensity = THREE.MathUtils.lerp(1, 0.3, d);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) fog.color.copy(dayFog).lerp(duskFog, d);
    if (stars.current) stars.current.visible = true;
  });
  return <group ref={stars}><Stars radius={700} depth={80} count={2500} factor={6} saturation={0} fade speed={0.4} /></group>;
}

/** Mounted inside the Suspense boundary, so it runs only once every asset has loaded. */
function ReadySignal() {
  const n = useRef(0);
  const { gl, scene, camera } = useThree();
  useFrame(() => {
    n.current++;
    if (n.current === 3) {
      // Compile every material now, including ones the title camera never sees, so nothing compiles mid-game.
      // Render into a linear target like the post-processing chain does, or the programs would not match.
      // Hidden meshes are shown for the compile; lights are left alone because their count is part of each program.
      const shown: THREE.Object3D[] = [];
      scene.traverse(o => { if (!o.visible && !(o as THREE.Light).isLight) { o.visible = true; shown.push(o); } });
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
      rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(rt);
      gl.compile(scene, camera);
      // compile() does not upload textures; do that too, or each one uploads the first time it comes into view
      const seen = new Set<THREE.Texture>();
      scene.traverse(o => {
        const mats = (o as THREE.Mesh).material; if (!mats) return;
        for (const m of Array.isArray(mats) ? mats : [mats]) for (const v of Object.values(m)) {
          if (v instanceof THREE.Texture && !seen.has(v)) { seen.add(v); gl.initTexture(v); }
        }
      });
      gl.setRenderTarget(prev);
      rt.dispose();
      for (const o of shown) o.visible = false;
    }
    if (n.current === 10) useGame.getState().set({ ready: true });
  });
  return null;
}

function RevealMount() {
  const show = useGame(s => s.phase === 'reveal' || s.phase === 'done');
  return show ? <RevealFx /> : null;
}

/**
 * Renders at most 60 frames a second. On 120 Hz screens the browser would otherwise draw twice as often for no
 * visible gain, doubling the load on the GPU and CPU (heat, fan, and audio crackle when the machine is busy).
 */
const offline = { on: false, t: 0 };

function FrameCap() {
  const advance = useThree(s => s.advance);
  useFrame(() => { if (import.meta.env.DEV) rt.frames++; });
  useEffect(() => {
    const STEP = 1000 / 60;
    let raf = 0, next = 0;
    // R3F's own loop is off (frameloop="never"); this one steps the scene, with the time in seconds. Frames are
    // due every STEP on a fixed schedule (half a display tick early is fine), so 90, 120 or 144 Hz screens all get 60.
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (offline.on || t < next - 4) return;
      next = (t - next > STEP ? t : next) + STEP;
      last = t / 1000;
      advance(last, true);
    };
    raf = requestAnimationFrame(loop);
    // dev only, for filming: with offline.on the scene stops following the clock and steps exactly 1/60 s per call,
    // so a machine that renders 30 fps still films a smooth 60 (video/take.mjs screenshots every step)
    if (import.meta.env.DEV) Object.assign(window, {
      __offline: (on: boolean) => { offline.on = on; offline.t = Math.max(offline.t, last); },
      __step: (n = 1) => { for (let i = 0; i < n; i++) { offline.t += 1 / 60; advance(offline.t, true); } },
    });
    return () => cancelAnimationFrame(raf);
  }, [advance]);
  return null;
}

export function Scene() {
  const quality = useGame(s => s.quality);
  const base = quality === 'high' ? 1.5 : quality === 'medium' ? 1 : 0.8;
  // automatic quality: on a busy or slower machine the render resolution steps down until frames are smooth again
  const [scale, setScale] = useState(1);
  // dev only, for filming: back to full resolution (loading on a busy machine may have stepped it down)
  useEffect(() => { if (import.meta.env.DEV) Object.assign(window, { __fullRes: () => setScale(1) }); }, []);
  const dpr = Math.max(0.6, base * scale);
  return (
    <Canvas
      shadows={quality === 'low' ? false : 'soft'}
      dpr={dpr}
      frameloop="never"
      camera={{ fov: 55, near: 0.1, far: 3000, position: [-20, 8, 220] }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl, scene, camera }) => { gl.toneMapping = THREE.NoToneMapping; gl.debug.checkShaderErrors = false; initAssetLoaders(gl); if (import.meta.env.DEV) Object.assign(window, { __gl: gl, __scene: scene, __cam: camera, __rt: rt, __game: useGame, __THREE: THREE }); }}
    >
      <FrameCap />
      <PerformanceMonitor bounds={() => [50, 58]} flipflops={4} onDecline={() => { if (!offline.on) setScale(k => Math.max(0.6, k - 0.15)); }} onIncline={() => setScale(k => Math.min(1, k + 0.1))} />
      <fog attach="fog" args={[FOG_COLOR, 320, 2000]} />
      <Suspense fallback={null}>
        <Environment files="/hdri/rustig_koppie_puresky_2k.hdr" background backgroundIntensity={1} environmentIntensity={1}
          backgroundRotation={HDRI_ROTATION} environmentRotation={HDRI_ROTATION} />
        <Lights quality={quality} />
        <Ambience />
        <group name="River"><River /></group>
        <group name="Landmarks"><Landmarks /></group>
        <group name="Etoile"><Etoile /></group>
        <group name="EtoileDressing"><EtoileDressing /></group>
        <group name="ChampDeMars"><ChampDeMars /></group>
        <group name="Skyline"><Skyline /></group>
        <group name="StreetFurniture"><StreetFurniture /></group>
        <group name="Streets"><Streets /></group>
        <group name="Ground"><Ground /></group>
        <group name="Buildings"><Buildings /></group>
        <group name="Vaults"><Vaults /></group>
        <group name="VaultLandmarks"><VaultLandmarks /></group>
        <group name="Jumbotron"><Jumbotron /></group>
        <group name="StreetLamps"><StreetLamps /></group>
        <group name="Trees"><Trees /></group>
        <group name="CafeTerrace"><CafeTerrace /></group>
        <group name="Npcs"><Npcs /></group>
        <group name="ExitBeacons"><ExitBeacons /></group>
        <group name="ExitRoads"><ExitRoads /></group>
        <PingFx />
        <group name="Guide"><Guide /></group>
        <Player />
        <group name="HeistCutscene"><HeistCutscene /></group>
        <ChaseCinematic />
        <TyreFx />
        <group name="PrologueScene"><PrologueScene /></group>
        <RevealMount />
        <ReadySignal />
        <AudioDirector />
      </Suspense>
      {/* no N8AO on High: with this camera's depth range it drew an upside-down copy of the street into the road */}
      {quality === 'high' ? (
        <EffectComposer multisampling={0} enableNormalPass={false}>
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
