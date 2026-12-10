import {
  AppBase,
  AppOptions,
  CameraComponentSystem,
  RenderComponentSystem,
  createGraphicsDevice,
  DEVICETYPE_WEBGL2,
  Entity,
  Color,
  Vec3
} from 'playcanvas';
async function boot() {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2] });
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [RenderComponentSystem, CameraComponentSystem];
  options.resourceHandlers = [];
  const app = new AppBase(canvas);
  app.init(options);
  app.start();
  const camera = new Entity('camera');
  camera.addComponent('camera', { clearColor: new Color(0.1, 0.1, 0.12) });
  camera.setPosition(new Vec3(0, 0, 3));
  app.root.addChild(camera);
  const box = new Entity('box');
  box.addComponent('render', { type: 'box' });
  app.root.addChild(box);
}
boot();
