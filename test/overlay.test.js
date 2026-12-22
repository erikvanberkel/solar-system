import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { asOverlay, showOverlays } from '../src/scene/overlay.js';

/** Would this camera draw the object? (What three.js asks before drawing it.) */
const draws = (camera, object) => object.layers.test(camera.layers);

test('a camera draws an overlay until overlays are turned off, and again once they are back on', () => {
  const camera = new THREE.PerspectiveCamera();
  const line = asOverlay(new THREE.Mesh());
  showOverlays(camera, true);
  assert.equal(draws(camera, line), true);
  showOverlays(camera, false);
  assert.equal(draws(camera, line), false);
  showOverlays(camera, true);
  assert.equal(draws(camera, line), true);
});

test('turning overlays off leaves everything else drawn', () => {
  const camera = new THREE.PerspectiveCamera();
  const planet = new THREE.Mesh();
  showOverlays(camera, true);
  assert.equal(draws(camera, planet), true);
  showOverlays(camera, false);
  assert.equal(draws(camera, planet), true);
});

test('everything inside an overlay goes with it', () => {
  const camera = new THREE.PerspectiveCamera();
  const route = new THREE.Group();
  const marks = new THREE.Points();
  const legs = new THREE.Mesh();
  route.add(marks, legs);
  asOverlay(route);
  showOverlays(camera, false);
  assert.equal(draws(camera, marks), false);
  assert.equal(draws(camera, legs), false);
});

test('an overlay keeps its own say over whether it shows', () => {
  const camera = new THREE.PerspectiveCamera();
  const line = asOverlay(new THREE.Mesh());
  line.visible = false;
  showOverlays(camera, false);
  showOverlays(camera, true);
  assert.equal(line.visible, false);
});
