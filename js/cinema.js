import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Un singur pixel invalid (împărțire la zero, putere negativă) ar fi întins de strălucire ca o pată neagră pe tot ecranul.
const CLEAN = 'float ok1(float v) { return v >= 0.0 && v <= 200.0 ? v : (v > 200.0 ? 200.0 : 0.0); } vec3 ok(vec3 c) { return vec3(ok1(c.r), ok1(c.g), ok1(c.b)); }';

// Imagine „de film”: strălucire în jurul luminii, raze de soare, culori corectate și margini întunecate.
export function createCinema(renderer, scene, camera, sunDir, light, tint) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: light ? 2 : 4 });
  const composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .5, .65, 1);
  const high = bloom.materialHighPassFilter, read = 'vec4 texel = texture2D( tDiffuse, vUv );';
  high.fragmentShader = high.fragmentShader.replace('void main()', `${CLEAN}\nvoid main()`).replace(read, `${read} texel = vec4(ok(texel.rgb), 1.0);`);
  const film = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, sun: { value: new THREE.Vector2() }, rays: { value: 0 }, hit: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 sun; uniform float rays, hit, time; varying vec2 vUv; ${CLEAN}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 mid = vUv - 0.5; float edge = dot(mid, mid), split = edge * (0.003 + hit * 0.05);
        vec3 c = ok(vec3(texture2D(tDiffuse, vUv + mid * split).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - mid * split).b));
        if (rays > 0.01) {
          vec2 stepUv = (sun - vUv) / ${light ? '8.0' : '14.0'} * 0.8; vec2 p = vUv + stepUv * hash(gl_FragCoord.xy + time); vec3 sum = vec3(0.0); float w = 1.0;
          for (int i = 0; i < ${light ? 8 : 14}; i++) { vec3 q = ok(texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb); sum += min(max(q - 0.9, 0.0), vec3(1.6)) * vec3(${tint.map(t => t.toFixed(2)).join(', ')}) * w; w *= 0.93; p += stepUv; }
          c += sum * ${light ? '0.085' : '0.05'} * rays;
        }
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(mix(vec3(l), c, 1.14), 0.0);
        c = mix(c * vec3(0.93, 0.95, 1.14), c, smoothstep(0.0, 0.22, l));
        c *= 1.0 - smoothstep(0.14, 0.62, edge) * 0.55; c += hit * vec3(0.35, 0.03, 0.0) * edge * 2.0;
        c += (hash(gl_FragCoord.xy + fract(time) * 91.0) - 0.5) * 0.012;
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(film);
  const p = new THREE.Vector3(), forward = new THREE.Vector3();
  return {
    resize(w, h) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
      if (light) { const k = renderer.getPixelRatio() / 2; bloom.setSize(w * k, h * k); } },
    // Compilează din timp toate materialele, pentru imaginea intermediară în care se desenează.
    warm() { renderer.setRenderTarget(composer.renderTarget1); renderer.compile(scene, camera); renderer.setRenderTarget(null); this.render({ time: 0, hit: 0, storm: 0 }); },
    dispose() { bloom.dispose(); film.dispose(); composer.dispose(); },
    render({ time, hit, storm }) {
      camera.updateMatrixWorld(); camera.getWorldDirection(forward);
      p.copy(sunDir).multiplyScalar(400).add(camera.position).project(camera);
      film.uniforms.sun.value.set(p.x * .5 + .5, p.y * .5 + .5);
      film.uniforms.rays.value = Math.max(0, forward.dot(sunDir)) ** 4 * (1 - storm * .4);
      film.uniforms.hit.value = hit; film.uniforms.time.value = time % 10; composer.render();
    },
  };
}
