import { Application, Entity, Color, Vec3 } from 'playcanvas';
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const app = new Application(canvas);
app.start();
const camera = new Entity('camera');
camera.addComponent('camera', { clearColor: new Color(0.1, 0.1, 0.12) });
camera.setPosition(new Vec3(0, 0, 3));
app.root.addChild(camera);
