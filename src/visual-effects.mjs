const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function makeSmokeTexture(THREE) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = context.createImageData(size, size);

  let seed = 74291;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const grids = [4, 8, 16, 32].map((resolution) => ({
    resolution,
    values: Float32Array.from({ length: resolution * resolution }, random)
  }));

  const sampleNoise = (grid, x, y) => {
    const gx = x / size * grid.resolution;
    const gy = y / size * grid.resolution;
    const x0 = Math.floor(gx) % grid.resolution;
    const y0 = Math.floor(gy) % grid.resolution;
    const x1 = (x0 + 1) % grid.resolution;
    const y1 = (y0 + 1) % grid.resolution;
    const tx = gx - Math.floor(gx);
    const ty = gy - Math.floor(gy);
    const smoothX = tx * tx * (3 - 2 * tx);
    const smoothY = ty * ty * (3 - 2 * ty);
    const at = (ix, iy) => grid.values[iy * grid.resolution + ix];
    const top = at(x0, y0) * (1 - smoothX) + at(x1, y0) * smoothX;
    const bottom = at(x0, y1) * (1 - smoothX) + at(x1, y1) * smoothX;
    return top * (1 - smoothY) + bottom * smoothY;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const noise = sampleNoise(grids[0], x, y) * 0.40
        + sampleNoise(grids[1], x, y) * 0.29
        + sampleNoise(grids[2], x, y) * 0.20
        + sampleNoise(grids[3], x, y) * 0.11;
      const radius = Math.hypot((x - size * 0.5) / (size * 0.56), (y - size * 0.5) / (size * 0.56));
      const edge = clamp((1.12 - radius) / 0.48, 0, 1);
      const cloud = clamp((noise - 0.19) * 1.85, 0, 1);
      const density = Math.pow(edge, 1.35) * cloud * 0.72;
      const tone = Math.round(132 + noise * 42);
      image.data[index] = tone - 9;
      image.data[index + 1] = tone - 2;
      image.data[index + 2] = Math.min(218, tone + 7);
      image.data[index + 3] = Math.round(density * 255);
    }
  }

  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'AETHER_SOFT_CLOUD_SMOKE';
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createCloudSmoke(THREE, scene) {
  const previous = scene.smoke;
  if (previous) {
    previous.parent?.remove(previous);
    previous.geometry?.dispose();
    previous.material?.map?.dispose();
    previous.material?.dispose();
  }

  const count = 160;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const sizeAttribute = new THREE.BufferAttribute(sizes, 1);
  const alphaAttribute = new THREE.BufferAttribute(alphas, 1);
  positionAttribute.setUsage(THREE.DynamicDrawUsage);
  sizeAttribute.setUsage(THREE.DynamicDrawUsage);
  alphaAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('aSize', sizeAttribute);
  geometry.setAttribute('aAlpha', alphaAttribute);

  const texture = makeSmokeTexture(THREE);
  const material = new THREE.ShaderMaterial({
    name: 'AETHER_REALISTIC_CLOUD_SMOKE',
    uniforms: { uSmokeMap: { value: texture } },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        float depth = max(1.0, -viewPosition.z);
        gl_PointSize = clamp(aSize * (220.0 / depth), 1.0, 76.0);
        vAlpha = aAlpha;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSmokeMap;
      varying float vAlpha;
      void main() {
        vec4 cloud = texture2D(uSmokeMap, gl_PointCoord);
        float alpha = cloud.a * vAlpha;
        if (alpha < 0.008) discard;
        vec3 lowTone = vec3(0.30, 0.34, 0.38);
        vec3 highTone = vec3(0.57, 0.62, 0.66);
        vec3 smokeColor = mix(lowTone, highTone, cloud.r);
        gl_FragColor = vec4(smokeColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'AETHER_BILLOWING_SMOKE';
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.scene.add(points);
  scene.smoke = points;

  const particles = Array.from({ length: count }, () => ({
    age: 0,
    life: 0,
    size: 0,
    growth: 0,
    opacity: 0,
    velocity: new THREE.Vector3()
  }));

  let cursor = 0;
  let driftAccumulator = 0;
  let nitroAccumulator = 0;
  let emitSide = 0;

  const spawn = (localX, localY, localZ, kind) => {
    let selected = -1;
    for (let offset = 0; offset < count; offset += 1) {
      const candidate = (cursor + offset) % count;
      if (particles[candidate].life <= 0) {
        selected = candidate;
        break;
      }
    }
    if (selected < 0) selected = cursor;
    cursor = (selected + 1) % count;

    const particle = particles[selected];
    const car = scene.car;
    const jitterX = (Math.random() - 0.5) * (kind === 'drift' ? 0.28 : 0.12);
    const jitterY = (Math.random() - 0.5) * 0.12;
    const offset = new THREE.Vector3(localX + jitterX, localY + jitterY, localZ)
      .applyQuaternion(car.quaternion);
    const origin = car.position.clone().add(offset);
    positions[selected * 3] = origin.x;
    positions[selected * 3 + 1] = origin.y;
    positions[selected * 3 + 2] = origin.z;

    const localVelocity = kind === 'drift'
      ? new THREE.Vector3((Math.random() - 0.5) * 0.70, 0.38 + Math.random() * 0.34, 0.95 + Math.random() * 0.65)
      : new THREE.Vector3((Math.random() - 0.5) * 0.22, 0.20 + Math.random() * 0.22, 1.25 + Math.random() * 0.42);
    particle.velocity.copy(localVelocity.applyQuaternion(car.quaternion));
    particle.age = 0;
    particle.life = kind === 'drift' ? 1.25 + Math.random() * 0.70 : 0.90 + Math.random() * 0.48;
    particle.size = kind === 'drift' ? 0.62 + Math.random() * 0.30 : 0.42 + Math.random() * 0.20;
    particle.growth = kind === 'drift' ? 1.25 + Math.random() * 0.45 : 0.76 + Math.random() * 0.28;
    particle.opacity = kind === 'drift' ? 0.39 + Math.random() * 0.08 : 0.27 + Math.random() * 0.04;
    sizes[selected] = particle.size;
    alphas[selected] = 0;
  };

  scene.updateSmoke = (dt, state = {}) => {
    const speed = Math.max(0, Number(state.speed) || 0);
    if (scene.mode === 'race' && state.drift && speed > 8) {
      const rate = 12 + clamp(speed / 72, 0, 1) * 10;
      driftAccumulator += dt * rate;
      while (driftAccumulator >= 1) {
        driftAccumulator -= 1;
        const side = emitSide++ % 2 === 0 ? -1 : 1;
        spawn(side * 0.96, -0.48, 1.36, 'drift');
      }
    } else {
      driftAccumulator = Math.min(driftAccumulator, 0.9);
    }

    const boost = clamp(Number(state.boost) || 0, 0, 1);
    if (scene.mode === 'race' && boost > 0.12 && speed > 12) {
      nitroAccumulator += dt * (5 + boost * 7);
      while (nitroAccumulator >= 1) {
        nitroAccumulator -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        spawn(side * 0.28, -0.31, 2.35, 'nitro');
      }
    } else {
      nitroAccumulator = Math.min(nitroAccumulator, 0.9);
    }

    for (let index = 0; index < count; index += 1) {
      const particle = particles[index];
      if (particle.life <= 0) {
        alphas[index] = 0;
        continue;
      }
      particle.age += dt;
      const progress = particle.age / particle.life;
      if (progress >= 1) {
        particle.life = 0;
        alphas[index] = 0;
        continue;
      }

      const offset = index * 3;
      const velocity = particle.velocity;
      positions[offset] += velocity.x * dt;
      positions[offset + 1] += velocity.y * dt;
      positions[offset + 2] += velocity.z * dt;
      velocity.y += dt * 0.15;
      velocity.multiplyScalar(1 - dt * 0.30);

      const fadeIn = clamp(particle.age / 0.14, 0, 1);
      const fadeOut = Math.pow(1 - progress, 1.28);
      alphas[index] = particle.opacity * fadeIn * fadeOut;
      sizes[index] = particle.size + particle.growth * progress;
    }

    positionAttribute.needsUpdate = true;
    sizeAttribute.needsUpdate = true;
    alphaAttribute.needsUpdate = true;
  };

  scene.smokeParticleState = () => ({
    mode: 'textured-expanding-cloud-points',
    active: particles.reduce((total, particle) => total + (particle.life > 0 ? 1 : 0), 0),
    capacity: count
  });

  return texture;
}

function tuneVehicleMaterials(scene) {
  const tuneRoot = (root) => {
    root?.traverse?.((object) => {
      if (!object.isMesh || !object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material.name?.includes('AETHER_BODY_PAINT')) {
          material.envMapIntensity = Math.min(Number(material.envMapIntensity) || 1, 0.84);
          material.roughness = Math.max(Number(material.roughness) || 0, 0.22);
          if ('clearcoat' in material) material.clearcoat = Math.min(material.clearcoat, 0.82);
          if ('clearcoatRoughness' in material) material.clearcoatRoughness = Math.max(material.clearcoatRoughness, 0.15);
        }
        if (material.name?.includes('Ion_Cyan_Emitter') && 'emissiveIntensity' in material) {
          material.emissiveIntensity = Math.min(material.emissiveIntensity, 0.62);
        }
      }
    });
  };

  tuneRoot(scene.car);
  scene.rivals?.forEach(tuneRoot);

  const addRival = scene.addRival.bind(scene);
  scene.addRival = (skinKey) => {
    const rival = addRival(skinKey);
    tuneRoot(rival);
    return rival;
  };
}

function tuneBloom(scene, quality = scene.quality) {
  const targetStrength = quality === 'performance' ? 0.36 : quality === 'ultra' ? 0.58 : 0.48;
  scene.bloom.strength = Math.min(scene.bloom.strength, targetStrength);
  scene.bloom.threshold = Math.max(scene.bloom.threshold, 0.88);
  scene.bloom.radius = Math.min(scene.bloom.radius, 0.42);
}

export function installVehicleVisualEffects(THREE, scene) {
  if (!scene || scene.visualEffectsInstalled) return;
  scene.visualEffectsInstalled = true;

  // Keep the metallic paint readable by reducing reflected environment energy and exposure.
  scene.renderer.toneMappingExposure = 0.98;
  scene.scene.environmentIntensity = Math.min(scene.scene.environmentIntensity, 0.90);
  tuneVehicleMaterials(scene);

  const setQuality = scene.setQuality.bind(scene);
  scene.setQuality = (quality) => {
    setQuality(quality);
    tuneBloom(scene, quality);
  };
  tuneBloom(scene, scene.quality);

  scene.ssrPass.opacity = Math.min(scene.ssrPass.opacity, 0.18);

  // Replace the old flat glow cloud with a soft, non-additive, expanding smoke volume.
  const smokeTexture = createCloudSmoke(THREE, scene);

  const update = scene.update.bind(scene);
  scene.update = (dt, state = {}) => {
    update(dt, state);
    const boost = clamp(Number(state.boost) || 0, 0, 1);
    const drifting = state.drift ? 1 : 0;
    const headlightIntensity = scene.track?.id === 'alpine' ? 78 : 92;
    scene.headlights?.forEach((light) => { light.intensity = headlightIntensity; });
    if (scene.underglow) scene.underglow.intensity = 6.5 + boost * 5.5 + drifting * 1.5;
    if (scene.boostLight) scene.boostLight.intensity = boost * 20;
  };

  scene.getVisualEffectsSnapshot = () => {
    let bodyEnvMapIntensity = null;
    scene.carAssetRoot?.traverse?.((object) => {
      if (!bodyEnvMapIntensity && object.isMesh && object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        const paint = materials.find((material) => material.name?.includes('AETHER_BODY_PAINT'));
        if (paint) bodyEnvMapIntensity = paint.envMapIntensity;
      }
    });
    return {
      exposure: scene.renderer.toneMappingExposure,
      bloom: { strength: scene.bloom.strength, threshold: scene.bloom.threshold, radius: scene.bloom.radius },
      bodyEnvMapIntensity,
      headlights: scene.headlights?.map((light) => light.intensity) || [],
      underglow: scene.underglow?.intensity ?? null,
      nitroLight: scene.boostLight?.intensity ?? null,
      smoke: scene.smokeParticleState?.() ?? null
    };
  };

  const dispose = scene.dispose.bind(scene);
  scene.dispose = () => {
    smokeTexture.dispose();
    dispose();
  };
}
