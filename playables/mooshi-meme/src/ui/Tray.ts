/** Inventory tray: six slots with the rendered tool icons. Selection logic arrives in M4. */
import { TOOL_ORDER, type ToolId } from '../world/Tools.ts';

export const TOOL_LABEL: Record<ToolId, string> = { hammer: 'Hammer', axe: 'Axe', bomb: 'Bomb', wand: 'Magic wand', feather: 'Feather', ice: 'Ice cube' };

export function buildTray(host: HTMLElement, icons: Record<string, string>): HTMLElement {
  const tray = document.createElement('div');
  tray.className = 'tray';
  tray.id = 'tray';
  for (const id of TOOL_ORDER) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slot';
    b.dataset.tool = id;
    b.setAttribute('aria-label', TOOL_LABEL[id]);
    const img = document.createElement('img');
    img.src = icons[id];
    img.alt = '';
    img.draggable = false;
    b.appendChild(img);
    tray.appendChild(b);
  }
  host.appendChild(tray);
  return tray;
}
