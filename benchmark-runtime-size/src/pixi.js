import { Application, Sprite, Text, Texture } from 'pixi.js';
const app = new Application();
async function boot() {
  await app.init({ width: 320, height: 480, background: 0x181820 });
  document.body.appendChild(app.canvas);
  const sprite = new Sprite(Texture.WHITE);
  sprite.width = 100;
  sprite.height = 100;
  const label = new Text({ text: 'hello', style: { fill: 0xffffff, fontSize: 24 } });
  app.stage.addChild(sprite, label);
}
boot();
