// Shared by the QA scripts: run them from any folder, on any OS.
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
export { chromium } from 'playwright';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Direct3D 11 exists only on Windows; elsewhere Chromium picks its own backend.
export const GPU_ARGS = [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--enable-gpu', '--ignore-gpu-blocklist'];
export const page = (rel) => pathToFileURL(path.join(root, 'dist', rel)).href;
export const shot = (name) => path.join(root, 'qa', name);
