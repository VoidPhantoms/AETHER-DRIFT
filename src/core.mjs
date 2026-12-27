export const SAVE_KEY = 'aether-drift-save-v2';
export const LEGACY_SAVE_KEY = 'aether-drift-save-v1';
export const FIXED_DT = 1 / 60;
export const RACE_DISTANCE = 2200;
export const ROAD_HALF_WIDTH = 13.5;

export const TRACKS = {
  neon: {
    id: 'neon', name: 'NEON SKYLINE', subtitle: 'A city built from light.', palette: { sky: 0x061024, fog: 0x07162b, road: 0x101c30, rail: 0x24dfff, accent: 0xff35c8, windows: [0x25cfff, 0xff46c9, 0xffb35c] },
    rain: 0.28, storm: 0.22, city: true, mountains: true, forest: false, curveA: 4.2, curveB: 2.4, speed: 1
  },
  storm: {
    id: 'storm', name: 'STORM HIGHWAY', subtitle: 'Ride the edge of the storm.', palette: { sky: 0x071222, fog: 0x0a1d32, road: 0x0a182b, rail: 0x55d9ff, accent: 0xff435e, windows: [0x3ad8ff, 0xff536c, 0xffd78d] },
    rain: 0.9, storm: 1, city: true, mountains: true, forest: false, curveA: 4.2, curveB: 2.4, speed: 1.05
  },
  alpine: {
    id: 'alpine', name: 'ALPINE TEMPEST', subtitle: 'A wet ribbon through the peaks.', palette: { sky: 0x172636, fog: 0x8297a5, road: 0x16232d, rail: 0x8eeaff, accent: 0xffa65d, windows: [0x80dfff, 0xffd19a, 0xc2f3ff] },
    rain: 0.62, storm: 0.45, city: false, mountains: true, forest: true, curveA: 4.2, curveB: 2.4, speed: 0.95
  }
};

export const SKINS = {
  ion: { name: 'ION BLUE', paint: 0x087de8, accent: 0x20dfff, underglow: 0x08bfff },
  solar: { name: 'SOLAR FLARE', paint: 0xf4772b, accent: 0xffd18a, underglow: 0xff702e },
  amethyst: { name: 'AMETHYST', paint: 0x7854da, accent: 0xd8bdff, underglow: 0x925cff },
  verdant: { name: 'VERDANT', paint: 0x4b9e54, accent: 0xbaff98, underglow: 0x57d87a },
  ember: { name: 'EMBER RED', paint: 0xd52c49, accent: 0xffb2bd, underglow: 0xff3158 }
};

export const PRESETS = {
  rookie: { name: 'ROOKIE', engine: 5600, brake: 1450, steering: 0.33, grip: 3.5, driftGrip: 1.25, maxSpeed: 62, maxReverseSpeed: 14 },
  pro: { name: 'PRO', engine: 7000, brake: 1900, steering: 0.37, grip: 3.1, driftGrip: 0.92, maxSpeed: 72, maxReverseSpeed: 18 },
  elite: { name: 'ELITE', engine: 8400, brake: 2450, steering: 0.43, grip: 2.8, driftGrip: 0.72, maxSpeed: 82, maxReverseSpeed: 20 }
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
export const formatInt = (n, digits = 3) => Math.max(0, Math.floor(n)).toString().padStart(digits, '0');
export const formatClock = (seconds) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}.${Math.floor((seconds % 1) * 10)}`;

export function trackCenter(z, track = TRACKS.neon) {
  return track.curveA * Math.sin(z * 0.00215) + track.curveB * Math.sin(z * 0.0049 + 0.7);
}
export function trackSlope(z, track = TRACKS.neon) {
  return track.curveA * 0.00215 * Math.cos(z * 0.00215) + track.curveB * 0.0049 * Math.cos(z * 0.0049 + 0.7);
}
export function trackYaw(z, track = TRACKS.neon) {
  return Math.atan(trackSlope(z, track));
}

// Wheel and chassis telemetry normalization. Rapier reports speed in m/s.
export function makeTelemetry(speedMps, distance, lapTime, boost, drift, damage) {
  return {
    speedKmh: Math.round(Math.abs(speedMps) * 3.6),
    distance: Math.max(0, distance),
    time: Math.max(0, lapTime),
    boost: clamp(boost, 0, 100),
    drift: Boolean(drift),
    damage: clamp(damage, 0, 100)
  };
}

export function safeLoad(raw) {
  try {
    const parsed = JSON.parse(raw || '{}');
    return {
      best: Math.max(0, Number(parsed.best) || 0),
      totalDistance: Math.max(0, Number(parsed.totalDistance) || 0),
      races: Math.max(0, Number(parsed.races) || 0),
      wins: Math.max(0, Number(parsed.wins) || 0),
      settings: {
        skin: SKINS[parsed.settings?.skin] ? parsed.settings.skin : 'ion',
        track: TRACKS[parsed.settings?.track] ? parsed.settings.track : 'neon',
        preset: PRESETS[parsed.settings?.preset] ? parsed.settings.preset : 'pro',
        quality: ['performance', 'high', 'ultra'].includes(parsed.settings?.quality) ? parsed.settings.quality : 'high',
        shake: parsed.settings?.shake !== false,
        sound: parsed.settings?.sound !== false,
        gyro: false
      }
    };
  } catch {
    return { best: 0, totalDistance: 0, races: 0, wins: 0, settings: { skin: 'ion', track: 'neon', preset: 'pro', quality: 'high', shake: true, sound: true, gyro: false } };
  }
}

export function buildRivalGrid(seed = 17) {
  let x = seed >>> 0;
  const rand = () => { x = (1664525 * x + 1013904223) >>> 0; return x / 4294967296; };
  return Array.from({ length: 5 }, (_, i) => ({
    id: i, lane: [-7.1, -3.6, 0, 3.6, 7.1][i],
    startZ: -34 - i * 35 - rand() * 16,
    speed: 42 + rand() * 20,
    phase: rand() * Math.PI * 2,
    skin: ['ember', 'solar', 'verdant', 'amethyst', 'ion'][i]
  }));
}
