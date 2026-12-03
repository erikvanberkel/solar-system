import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { screenRadiusPx } from './screen.js';
import { moonShows } from './inSystem.js';
import { KM_PER_UNIT } from './units.js';

const HIDE_ABOVE_PX = 40;
export const MOON_MIN_SEPARATION_PX = 28;

/** A body's name tag: a ring at its place and its name beside it; clicking it calls onPick. */
export function createTag({ name, color, onPick, canvas }) {
  const el = document.createElement('div');
  el.className = 'label';
  el.style.setProperty('--c', color);
  el.innerHTML = `<span class="dot"></span><span class="name">${name}</span>`;
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  // Scrolling over a label still zooms the view.
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      canvas?.dispatchEvent(new WheelEvent('wheel', e));
    },
    { passive: false },
  );
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onPick();
  });
  const obj = new CSS2DObject(el);
  obj.center.set(0, 0.5);
  return obj;
}

/**
 * Fits a tag to its body's radius on screen: a body that shows as a disc gets
 * its name beside the disc instead of the ring. Returns whether the name should
 * show at all: not once the body is big enough to be seen for itself.
 */
export function fitTag(tag, radiusPx) {
  tag.element.classList.toggle('disc', radiusPx > 4);
  tag.element.style.setProperty('--offset', `${Math.max(0, radiusPx - 4).toFixed(1)}px`);
  return radiusPx <= HIDE_ABOVE_PX;
}

/** Name tags with a dot at every body; click one to fly there. */
export function createLabels(container, world, { onPick, canvas }) {
  const renderer = new CSS2DRenderer();
  renderer.domElement.className = 'labels-layer';
  container.appendChild(renderer.domElement);

  const labels = new Map();
  function add(id, view) {
    const obj = createTag({ name: view.body.name, color: view.body.color, onPick: () => onPick(id), canvas });
    view.group.add(obj);
    labels.set(id, obj);
  }
  for (const [id, view] of world.views) add(id, view);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const d = new THREE.Vector3();

  function toScreen(v, camera, out) {
    out.copy(v).project(camera);
    return { x: (out.x * 0.5 + 0.5) * container.clientWidth, y: (-out.y * 0.5 + 0.5) * container.clientHeight };
  }

  /** Is world point p hidden behind the focused body (a sphere at the origin)? */
  function behindFocus(p, camera, focusRadius) {
    const c = camera.position;
    d.copy(p).sub(c);
    const A = d.dot(d);
    const B = 2 * c.dot(d);
    const C = c.dot(c) - focusRadius * focusRadius;
    const disc = B * B - 4 * A * C;
    if (disc < 0) return false;
    const s = (-B - Math.sqrt(disc)) / (2 * A);
    return s > 0 && s < 1;
  }

  let visible = true;
  function resize() {
    renderer.setSize(container.clientWidth, container.clientHeight);
  }
  resize();
  window.addEventListener('resize', resize);

  return {
    get visible() {
      return visible;
    },
    setVisible(v) {
      visible = v;
      renderer.domElement.style.display = v ? '' : 'none';
    },
    resize,
    /** Labels something added to the world after start-up. */
    add,
    update(camera, focusId) {
      if (!visible) return;
      const h = container.clientHeight;
      const focusRadius = world.radiusKm(focusId) / KM_PER_UNIT;
      const focusPos = world.views.get(focusId)?.group.position;
      for (const [id, obj] of labels) {
        if (world.views.get(id).hidden) {
          obj.visible = false;
          continue;
        }
        const pos = world.views.get(id).group.position;
        const dist = camera.position.distanceTo(pos);
        const rpx = screenRadiusPx(world.radiusKm(id) / KM_PER_UNIT, dist, camera.fov, h);
        let show = fitTag(obj, rpx);
        if (show && id !== focusId) show = !behindFocus(pos, camera, focusRadius);
        // A moon's name gives way to its planet's when the two sit on top of each other.
        const parent = world.views.get(id).body.parent;
        if (show && parent && parent !== 'sun') {
          const planetPos = world.views.get(parent).group.position;
          show = moonShows({
            moonId: id,
            focusId,
            focusToPlanetKm: focusPos ? focusPos.distanceTo(planetPos) * KM_PER_UNIT : Infinity,
            moonToPlanetKm: pos.distanceTo(planetPos) * KM_PER_UNIT,
          });
        }
        if (show && parent && parent !== 'sun') {
          const sm = toScreen(pos, camera, a);
          const sp = toScreen(world.views.get(parent).group.position, camera, b);
          show = Math.hypot(sm.x - sp.x, sm.y - sp.y) >= MOON_MIN_SEPARATION_PX;
        }
        obj.visible = show;
      }
    },
    render(scene, camera) {
      if (visible) renderer.render(scene, camera);
    },
  };
}
