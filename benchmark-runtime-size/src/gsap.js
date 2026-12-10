import { gsap } from 'gsap';
const el = document.createElement('div');
document.body.appendChild(el);
gsap.to(el, { x: 100, duration: 1 });
