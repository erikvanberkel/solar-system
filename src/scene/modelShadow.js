import * as THREE from 'three';
import { addShaderPatch } from './atmosphere.js';
import { shadowFrame } from './shadowFrame.js';

const SHADOW_LAYER = 1; // what is drawn into the shadow picture
const MIN_RADIUS_PX = 12; // a model drawn smaller than this has no shadows worth working out
const MARGIN = 1.05; // the picture is this much wider than the model
const NORMAL_OFFSET_TEXELS = 2; // a lit point is looked up this far off its own surface, so a surface does not shade itself
const DEPTH_BIAS_TEXELS = 0.5;

/**
 * The uniforms of a model's light: `modelSunlight`, the sunlight left by the
 * globes before the Sun (per colour, see sunlightPast), and the shadow the
 * model casts on itself (and on the ground it stands on): `modelShadowMap`, its
 * depths seen from the Sun; `modelShadowMatrix`, from the scene to that picture
 * (see shadowFrame); `modelShadowFit`: whether there is a shadow at all, a
 * texel of the picture, and the offsets that keep a surface out of its own shadow.
 */
export function createModelLight() {
  return {
    modelSunlight: { value: new THREE.Vector3(1, 1, 1) },
    modelShadowMap: { value: null },
    modelShadowMatrix: { value: new THREE.Matrix4() },
    modelShadowFit: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
}

/**
 * Lights a material by `light` (createModelLight): the Sun's direct light on
 * it is dimmed by the model's shadow and, unless `sunlight` is false (the
 * ground under a rover), by the globes before the Sun. `skylight` is the share
 * of that light which still reaches a shaded place, from a sky with air in it.
 */
export function addModelLight(material, light, { sunlight = true, skylight = 0 } = {}) {
  addShaderPatch(material, `modelLight:${sunlight}:${skylight}`, (shader) => {
    Object.assign(shader.uniforms, light);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vModelShadowPos;')
      // In the scene, from its floating origin.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvModelShadowPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 modelSunlight;
        uniform sampler2DShadow modelShadowMap;
        uniform mat4 modelShadowMatrix;
        uniform vec4 modelShadowFit;
        varying vec3 vModelShadowPos;
        // The share of the Sun's light that the model lets through to this point; n is the surface's normal in the scene.
        float modelShadowLight(vec3 n) {
          if (modelShadowFit.x < 0.5) return 1.0;
          vec3 at = (modelShadowMatrix * vec4(vModelShadowPos + n * modelShadowFit.z, 1.0)).xyz;
          if (at.x <= 0.0 || at.x >= 1.0 || at.y <= 0.0 || at.y >= 1.0) return 1.0;
          // Ground beyond the picture's far side is still behind whatever the picture holds.
          float depth = min(at.z - modelShadowFit.w, 0.9999);
          float lit = 0.0;
          for (int i = -1; i <= 1; i++) {
            for (int j = -1; j <= 1; j++) {
              lit += texture(modelShadowMap, vec3(at.xy + vec2(float(i), float(j)) * modelShadowFit.y, depth));
            }
          }
          return lit / 9.0;
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 ml = ${sunlight ? 'modelSunlight' : 'vec3(1.0)'} * mix(${skylight.toFixed(3)}, 1.0, modelShadowLight(inverseTransformDirection(normal, viewMatrix)));
          reflectedLight.directDiffuse *= ml;
          reflectedLight.directSpecular *= ml;
        }`,
      );
  });
}

/** Whether everything an object hangs from, up to the scene, is shown. */
function shownIn(scene, object) {
  let o = object.parent;
  for (; o && o !== scene; o = o.parent) if (!o.visible) return false;
  return o === scene;
}

/**
 * The shadows of spacecraft models: each frame the model that is largest on
 * screen is drawn from the Sun into one picture of depths, which its materials
 * (and those of the ground under it) read to see whether the model stands
 * between them and the Sun. `size` is the picture's width in texels.
 *
 * A view takes part by having `modelLight` (createModelLight, which its materials
 * were given with addModelLight) and `shadowCaster`: { root, centre, radius },
 * the model's top object and a sphere round the model in that object's frame.
 */
export function createModelShadows(renderer, { size = 2048 } = {}) {
  const target = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, generateMipmaps: false });
  target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  target.depthTexture.format = THREE.DepthFormat;
  // Read as "is this depth lit?", smoothed between texels.
  target.depthTexture.compareFunction = THREE.LessEqualCompare;
  target.depthTexture.minFilter = THREE.LinearFilter;
  target.depthTexture.magFilter = THREE.LinearFilter;

  // Depth alone, straight down the sunlight (not the scene's logarithmic depth).
  const depthMaterial = new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    side: THREE.DoubleSide,
  });
  const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  eye.layers.set(SHADOW_LAYER);

  const centre = new THREE.Vector3(), bestCentre = new THREE.Vector3(), toSun = new THREE.Vector3();
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const basis = new THREE.Matrix4();

  return {
    /**
     * Draws this frame's shadow picture, once everything stands where it will
     * be drawn. `views` are the world's; `sunPosUnits` the Sun in the scene;
     * `heightPx` the height of the picture on screen.
     */
    update({ scene, camera, views, sunPosUnits, heightPx }) {
      const pxPerRadian = heightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
      let best = null, bestRadius = 0, bestPx = MIN_RADIUS_PX;
      for (const view of views.values()) {
        if (!view.modelLight) continue;
        view.modelLight.modelShadowFit.value.x = 0;
        const caster = view.shadowCaster;
        if (!caster || !shownIn(scene, caster.root)) continue;
        caster.root.updateWorldMatrix(true, false);
        centre.copy(caster.centre).applyMatrix4(caster.root.matrixWorld);
        const radius = caster.radius * caster.root.matrixWorld.getMaxScaleOnAxis();
        const px = (pxPerRadian * radius) / Math.max(camera.position.distanceTo(centre), radius);
        if (px <= bestPx) continue;
        best = view;
        bestPx = px;
        bestRadius = radius * MARGIN;
        bestCentre.copy(centre);
      }
      if (!best) return;

      const frame = shadowFrame(bestCentre.toArray(), toSun.copy(sunPosUnits).sub(bestCentre).toArray(), bestRadius);
      eye.position.fromArray(frame.eye);
      eye.quaternion.setFromRotationMatrix(basis.makeBasis(x.fromArray(frame.x), y.fromArray(frame.y), z.fromArray(frame.z)));
      eye.left = eye.bottom = -bestRadius;
      eye.right = eye.top = bestRadius;
      eye.far = 2 * bestRadius;
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld();

      // The model alone, whether or not it is shown itself: ridden on board, it still shades the ground.
      const { root } = best.shadowCaster;
      root.traverse((o) => o.layers.enable(SHADOW_LAYER));
      const shown = root.visible, background = scene.background, drawnInto = renderer.getRenderTarget();
      root.visible = true;
      scene.background = null;
      scene.overrideMaterial = depthMaterial;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, eye);
      renderer.setRenderTarget(drawnInto);
      scene.overrideMaterial = null;
      scene.background = background;
      root.visible = shown;

      const light = best.modelLight;
      light.modelShadowMap.value = target.depthTexture;
      light.modelShadowMatrix.value.fromArray(frame.matrix);
      light.modelShadowFit.value.set(1, 1 / size, (NORMAL_OFFSET_TEXELS * 2 * bestRadius) / size, DEPTH_BIAS_TEXELS / size);
    },
  };
}
