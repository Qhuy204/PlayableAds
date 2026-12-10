import 'pixi.js/text';
import { WebGLRenderer, Container, Sprite, Text, Texture } from 'pixi.js';
async function boot() {
  const renderer = new WebGLRenderer();
  await renderer.init({ width: 320, height: 480, background: 0x181820, manageImports: false });
  document.body.appendChild(renderer.canvas);
  const stage = new Container();
  const sprite = new Sprite(Texture.WHITE);
  sprite.width = 100;
  sprite.height = 100;
  const label = new Text({ text: 'hello', style: { fill: 0xffffff, fontSize: 24 } });
  stage.addChild(sprite, label);
  renderer.render({ container: stage });
}
boot();
