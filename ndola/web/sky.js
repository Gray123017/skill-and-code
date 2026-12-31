// Sun, moon, sky and haze through the day. North is -z, and at this latitude the sun crosses the
// northern sky.
import * as THREE from 'three';
import { Sky } from './vendor/jsm/objects/Sky.js';

const mix = THREE.MathUtils.lerp, step = THREE.MathUtils.smoothstep;
const HAZE = [[-14, 0x0c1530], [-4, 0x2a2c48], [1, 0xc98a62], [8, 0xe3bd93], [22, 0xc9d3d8], [90, 0xbcd0de]].map(([a, c]) => [a, new THREE.Color(c)]);

export class Heaven {
  constructor(scene, renderer) {
    this.scene = scene; this.sky = new Sky(); this.sky.scale.setScalar(6000); this.sky.frustumCulled = false; scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); scene.add(this.sun, this.sun.target);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06; this.sun.shadow.radius = 3;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x80583c, 1); scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xffffff, 60, 1500); this.dir = new THREE.Vector3(); this.haze = new THREE.Color();
    this.pmrem = new THREE.PMREMGenerator(renderer); this.room = new THREE.Scene(); this.copy = new Sky(); this.copy.scale.setScalar(6000); this.room.add(this.copy);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(3000, 24).rotateX(-Math.PI / 2).translate(0, -250, 0), new THREE.MeshBasicMaterial({ color: 0x6d5a42 })); this.room.add(this.floor); this.lastEnv = -99;
    // The sky model has no night of its own, so a dark dome fades in over it.
    this.night = new THREE.Mesh(new THREE.SphereGeometry(2900, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0b1430, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false })); this.night.renderOrder = -30; scene.add(this.night);
    const pos = []; for (let i = 0; i < 1400; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y > 0.03) pos.push(v.x * 2600, v.y * 2600, v.z * 2600); }
    this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); this.stars.frustumCulled = false; this.stars.renderOrder = -29; scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(42, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf4efdf, fog: false, transparent: true })); scene.add(this.moon);
    this.span(95, 4096);
  }

  span(size, pixels) {
    const c = this.sun.shadow.camera; c.left = c.bottom = -size; c.right = c.top = size; c.near = 1; c.far = 500; c.updateProjectionMatrix(); this.size = size;
    if (this.pixels !== pixels) { this.pixels = pixels; this.sun.shadow.mapSize.set(pixels, pixels); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
  }

  /** `hour` runs from 0 to 24. Returns how dark it is, from 0 to 1. */
  update(hour, x, z, camera) {
    const a = (hour - 6) / 12 * Math.PI, high = Math.sin(a) * 74, elev = THREE.MathUtils.degToRad(high);
    this.dir.set(Math.cos(a), Math.sin(elev), -0.42 * Math.cos(elev)).normalize();
    const dark = 1 - step(high, -5, 9), day = step(high, -3, 24), low = 1 - step(high, 3, 30);
    for (const s of [this.sky, this.copy]) { const u = s.material.uniforms; u.sunPosition.value.copy(this.dir); u.turbidity.value = mix(3.2, 7, low); u.rayleigh.value = mix(1.1, 2.4, low); u.mieCoefficient.value = mix(0.004, 0.006, low); u.mieDirectionalG.value = 0.8; }
    this.sky.position.set(camera.position.x, 0, camera.position.z); this.stars.position.copy(this.sky.position); this.night.position.copy(this.sky.position); this.night.material.opacity = 0.96 * step(-high, -4, 9); this.night.visible = high < 4;
    let i = 0; while (i < HAZE.length - 2 && high > HAZE[i + 1][0]) i++;
    this.haze.copy(HAZE[i][1]).lerp(HAZE[i + 1][1], THREE.MathUtils.clamp((high - HAZE[i][0]) / (HAZE[i + 1][0] - HAZE[i][0]), 0, 1));
    this.scene.fog.color.copy(this.haze);
    const moonlit = high < -3, light = this.sun, dir = moonlit ? new THREE.Vector3(-this.dir.x * 0.6 + 0.3, 0.8, -0.35).normalize() : this.dir;
    light.color.set(moonlit ? 0x8fa8e8 : 0xffffff); if (!moonlit) light.color.lerp(new THREE.Color(0xff8a3c), low * 0.85);
    light.intensity = moonlit ? 1.5 * step(-high, 3, 9) : 3.6 * step(high, -2, 14);
    // Snap to shadow pixels, so that shadow edges do not crawl as the player moves.
    const px = this.size * 2 / this.pixels, right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right), p = new THREE.Vector3(x, 0, z), r = Math.round(p.dot(right) / px) * px, u = Math.round(p.dot(up) / px) * px;
    light.target.position.copy(right).multiplyScalar(r).addScaledVector(up, u).addScaledVector(dir, p.dot(dir)); light.position.copy(light.target.position).addScaledVector(dir, 220);
    this.hemi.intensity = mix(0.85, 0.75, day); this.hemi.color.set(0x8fa6d8).lerp(new THREE.Color(0xdfeaff), day); this.hemi.groundColor.set(0x2c2830).lerp(new THREE.Color(0xa87a55), day);
    this.stars.material.opacity = step(-high, 2, 12); this.moon.visible = moonlit; this.moon.position.copy(dir).multiplyScalar(2500).add(this.sky.position); this.moon.material.opacity = step(-high, 3, 9);
    if (Math.abs(high - this.lastEnv) > 2.5) {
      this.lastEnv = high; this.floor.material.color.set(0x15120f).lerp(new THREE.Color(0x7a5e42), day);
      const old = this.env; this.env = this.pmrem.fromScene(this.room, 0, 1, 7000); this.scene.environment = this.env.texture; old?.dispose();
    }
    this.noon = step(high, 8, 40);
    this.scene.environmentIntensity = mix(0.3, 0.55, day);
    return dark;
  }
}
