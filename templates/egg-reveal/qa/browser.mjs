/**
 * Chromium for QA on this machine's real GPU (ANGLE over Direct3D 11): ~60 fps instead of ~2 with
 * SwiftShader, so screenshots and timings are close to a device. GPU=0 forces SwiftShader.
 */
import { chromium } from 'playwright';
export const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
export const CPU_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
export function launch() {
  return chromium.launch({ args: process.env.GPU === '0' ? CPU_ARGS : GPU_ARGS });
}
