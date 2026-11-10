// One GLTF loading path for every asset: Draco, meshopt and KTX2 decoders are served locally
// from /decoders so the game works offline and under cross-origin isolation.
import { useGLTF } from '@react-three/drei';
import type * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let ktx2: KTX2Loader | null = null;

/** Call once with the renderer (Canvas onCreated) so KTX2 can pick a supported GPU format. */
export function initAssetLoaders(gl: THREE.WebGLRenderer) {
  if (ktx2) return;
  ktx2 = new KTX2Loader().setTranscoderPath('/decoders/basis/').detectSupport(gl);
}

const extend = (loader: GLTFLoader) => { if (ktx2) loader.setKTX2Loader(ktx2); };

export function useAsset(url: string) {
  return useGLTF(url, '/decoders/draco/', true, extend as never);
}

export const preloadAsset = (url: string) => useGLTF.preload(url, '/decoders/draco/', true, extend as never);
