import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { AetherScene } from './scene.mjs';
import { VehiclePhysics } from './physics.mjs';
import { TRACKS, SKINS, PRESETS, SAVE_KEY, LEGACY_SAVE_KEY, RACE_DISTANCE, ROAD_HALF_WIDTH, clamp, formatClock, formatInt, safeLoad, trackCenter, trackYaw, buildRivalGrid } from './core.mjs';
import { AetherAudio } from './audio.mjs';
import { installVehicleVisualEffects } from './visual-effects.mjs';

window.__AETHER_BOOT_STARTED = true;
if (window.__AETHER_BOOT_WATCHDOG) clearTimeout(window.__AETHER_BOOT_WATCHDOG);
const e2eEnabled = new URLSearchParams(location.search).get('e2e') === '1';

const $ = (id) => document.getElementById(id);
const el = {
  canvas: $('world'), loading: $('loadingScreen'), loadingBar: $('loadingBar'), loadingText: $('loadingText'),
  home: $('homeScreen'), hud: $('raceHud'), touch: $('touchControls'), footer: $('gameFooter'),
  start: $('startBtn'), briefStart: $('briefStartBtn'), how: $('howBtn'), settings: $('settingsBtn'),
  pause: $('pauseBtn'), sound: $('soundBtn'), soundIcon: $('soundIcon'),
  platformLabel: $('platformLabel'), toast: $('toast'),
  howModal: $('howModal'), settingsModal: $('settingsModal'), pauseModal: $('pauseModal'), finishModal: $('finishModal'),
  best: $('bestValue'), races: $('racesValue'), wins: $('winsValue'),
  speed: $('speedValue'), gear: $('gearValue'), distance: $('distanceValue'), position: $('positionValue'),
  rpm: $('rpmFill'), progress: $('raceProgress'), time: $('timeValue'), boost: $('boostValue'), boostFill: $('boostFill'), drift: $('driftStatus'), damage: $('damageFill'),
  raceName: $('raceName'), finalTime: $('finalTime'), finalDistance: $('finalDistance'), finalSpeed: $('finalSpeed'), finishMessage: $('finishMessage'),
  musicToggle: $('musicToggle'), shakeToggle: $('shakeToggle'), gyroToggle: $('gyroToggle'), gyroStatus: $('gyroStatus'), gyroCalibrate: $('gyroCalibrateBtn'), soundStatus: $('soundStatus')
};

const defaultSave = () => safeLoad('{}');
let save = defaultSave();
let selectedTrack = 'neon';
let selectedSkin = 'ion';
let selectedPreset = 'pro';
let selectedQuality = 'high';
let scene = null;
let physics = null;
let audio = new AetherAudio();
let saveQueue = Promise.resolve();
let mode = 'home';
let paused = false;
let finishing = false;
let raceClock = 0;
let topSpeed = 0;
let lastCollisionImpulse = 0;
let boostReserve = 100;
let boostHeld = false;
let boostCooldown = 0;
let lastBoostFx = 0;
let raceRivals = [];
let gyroEnabled = false;
let gyroBias = 0;
let gyroValue = 0;
let gyroListener = null;
let shakeEnabled = true;
let soundEnabled = true;
let lastFrame = performance.now();
let frameAccumulator = 0;
let toastTimer = 0;
let keys = new Set();
const touchPointers = new WeakMap();
const input = { throttle: 0, brake: 0, steer: 0, drift: false };
const touchState = { left: false, right: false, brake: false, drift: false, boost: false, throttle: false };

function setLoading(percent, message) {
  el.loadingBar.style.width = `${clamp(percent, 0, 100)}%`;
  el.loadingText.textContent = message;
}

function showToast(message, duration = 2300) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), duration);
}

function showModal(which) {
  for (const node of [el.howModal, el.settingsModal, el.pauseModal, el.finishModal]) node.hidden = node !== which;
}
function closeModals() { for (const node of [el.howModal, el.settingsModal, el.pauseModal, el.finishModal]) node.hidden = true; }

class GitHubEditionBridge {
  async init() {
    el.platformLabel.textContent = 'GITHUB EDITION';
    return true;
  }
  loadingStop() {}
  gameplayStart() {}
  gameplayStop() {}
  async get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  async set(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  }
}
const platform = new GitHubEditionBridge();

async function loadSave() {
  const raw = await platform.get(SAVE_KEY) || await platform.get(LEGACY_SAVE_KEY);
  if (raw) save = safeLoad(raw);
  else save = defaultSave();
  selectedTrack = save.settings.track;
  selectedSkin = save.settings.skin;
  selectedPreset = save.settings.preset;
  selectedQuality = save.settings.quality;
  shakeEnabled = save.settings.shake;
  soundEnabled = save.settings.sound;
  gyroEnabled = false;
  audio.setEnabled(soundEnabled);
  updateGarageUI();
}

function persist() {
  save.settings = { skin: selectedSkin, track: selectedTrack, preset: selectedPreset, quality: selectedQuality, shake: shakeEnabled, sound: soundEnabled, gyro: false };
  const snapshot = JSON.stringify(save);
  saveQueue = saveQueue.then(() => platform.set(SAVE_KEY, snapshot)).catch((error) => console.warn('[AETHER] Save queue error', error));
  return saveQueue;
}

function updateGarageUI() {
  el.best.innerHTML = `${formatInt(save.best, 5)} <small>M</small>`;
  el.races.textContent = String(save.races);
  el.wins.textContent = String(save.wins);
  document.querySelectorAll('[data-track]').forEach((button) => {
    const active = button.dataset.track === selectedTrack;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-skin]').forEach((button) => {
    const active = button.dataset.skin === selectedSkin;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-preset]').forEach((button) => {
    const active = button.dataset.preset === selectedPreset;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-quality]').forEach((button) => {
    const active = button.dataset.quality === selectedQuality;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  el.musicToggle.classList.toggle('active', soundEnabled); el.musicToggle.setAttribute('aria-pressed', String(soundEnabled));
  el.shakeToggle.classList.toggle('active', shakeEnabled); el.shakeToggle.setAttribute('aria-pressed', String(shakeEnabled));
  el.gyroToggle.classList.toggle('active', gyroEnabled); el.gyroToggle.setAttribute('aria-pressed', String(gyroEnabled));
  el.soundIcon.textContent = soundEnabled ? '♫' : '×';
  el.soundStatus.textContent = soundEnabled ? 'Engine and atmosphere enabled' : 'Audio disabled';
}

function setTrack(id) {
  if (!TRACKS[id]) return;
  selectedTrack = id;
  scene?.setTrack(id);
  el.raceName.textContent = TRACKS[id].name;
  updateGarageUI(); persist();
}
function setSkin(id) {
  if (!SKINS[id]) return;
  selectedSkin = id;
  scene?.setSkin(id);
  updateGarageUI(); persist();
}
function setPreset(id) {
  if (!PRESETS[id]) return;
  selectedPreset = id;
  physics?.setPreset(id);
  updateGarageUI(); persist();
}
function setQuality(id) {
  if (!['performance', 'high', 'ultra'].includes(id)) return;
  selectedQuality = id;
  scene?.setQuality(id);
  updateGarageUI(); persist();
}

function resetInput() {
  input.throttle = 0; input.brake = 0; input.steer = 0; input.drift = false;
  boostHeld = false;
  keys.clear();
  for (const key of Object.keys(touchState)) touchState[key] = false;
  document.querySelectorAll('[data-control]').forEach((button) => {
    touchPointers.get(button)?.clear();
    button.classList.remove('pressed');
  });
  physics?.setInput(input);
}

function readGamepadInput() {
  const pads = navigator.getGamepads?.() || [];
  const pad = Array.from(pads).find((candidate) => candidate?.connected && candidate.mapping === 'standard');
  if (!pad) return { steer: 0, throttle: 0, brake: 0, drift: false, boost: false };
  const axis = Number(pad.axes?.[0]) || 0;
  const deadzone = 0.14;
  const steer = Math.abs(axis) <= deadzone ? 0 : -Math.sign(axis) * (Math.abs(axis) - deadzone) / (1 - deadzone);
  const trigger = (index) => clamp(Number(pad.buttons?.[index]?.value) || 0, 0, 1);
  return {
    steer: clamp(steer, -1, 1),
    brake: trigger(6),
    throttle: trigger(7),
    drift: Boolean(pad.buttons?.[0]?.pressed),
    boost: Boolean(pad.buttons?.[1]?.pressed)
  };
}

function updateInput() {
  const left = keys.has('arrowleft') || keys.has('a') || touchState.left;
  const right = keys.has('arrowright') || keys.has('d') || touchState.right;
  const gamepad = readGamepadInput();
  const gyroSteer = gyroEnabled ? gyroValue : 0;
  // Simultaneous LEFT + RIGHT is an explicit neutral command, even when
  // another input device or tilt sensor is connected at the same time.
  input.steer = left && right ? 0 : clamp(Number(left) - Number(right) + gamepad.steer - gyroSteer, -1, 1);
  input.throttle = Math.max(Number(keys.has('arrowup') || keys.has('w') || touchState.throttle), gamepad.throttle);
  input.brake = Math.max(Number(keys.has('arrowdown') || keys.has('s') || touchState.brake), gamepad.brake);
  input.drift = keys.has('c') || touchState.drift || gamepad.drift;
  // Keys are stored in lower-case; using 'Shift' here silently disabled keyboard nitro.
  boostHeld = keys.has('shift') || keys.has('x') || touchState.boost || gamepad.boost;
  physics?.setInput(input);
}

async function startRace() {
  if (mode === 'race' || mode === 'loading') return;
  mode = 'loading'; paused = false; finishing = false; raceClock = 0; topSpeed = 0; boostReserve = 100; boostCooldown = 0; lastCollisionImpulse = 0;
  resetInput(); closeModals();
  el.home.hidden = true; el.hud.hidden = true; el.touch.hidden = true; el.pause.hidden = true;
  el.loading.hidden = false; setLoading(15, 'BUILDING THE GRID');
  try {
    if (physics?.world) { physics.controller?.free?.(); physics.world.free?.(); }
    removeRivals();
    physics = await new VehiclePhysics(RAPIER).init(TRACKS[selectedTrack], trackCenter, trackYaw, ROAD_HALF_WIDTH);
    physics.setPreset(selectedPreset);
    setLoading(57, 'CALIBRATING SUSPENSION');
    raceRivals = buildRivalGrid(2026).map((rival) => ({
      ...rival,
      gap: Math.abs(rival.startZ),
      body: physics.addRival(trackCenter(-Math.abs(rival.startZ), TRACKS[selectedTrack]) + rival.lane, -Math.abs(rival.startZ), rival.speed),
      mesh: scene.addRival(rival.skin)
    }));
    setLoading(78, 'SYNCHRONIZING VEHICLE');
    scene.setTrack(selectedTrack); scene.setSkin(selectedSkin); scene.setMode('race');
    audio.setRunning(true);
    void audio.unlock().catch(() => false);
    mode = 'race';
    el.loading.hidden = true; el.hud.hidden = false; el.touch.hidden = false; el.pause.hidden = false;
    el.footer.hidden = true;
    platform.gameplayStart();
    audio.boost();
    showToast('GRID CLEAR — DRIVE');
  } catch (error) {
    console.error('[AETHER] Race initialization failed.', error);
    mode = 'home';
    el.loading.hidden = true; el.home.hidden = false;
    showToast('3D systems could not initialize. Check the network connection.');
  }
}

function pauseRace() {
  if (mode !== 'race' || paused) return;
  paused = true; resetInput(); audio.setRunning(false); platform.gameplayStop();
  showModal(el.pauseModal);
}
function resumeRace() {
  if (mode !== 'race' || !paused) return;
  paused = false; closeModals(); audio.setRunning(true); platform.gameplayStart();
}
function removeRivals() {
  scene?.clearRivals?.();
  raceRivals = [];
}
async function returnToHangar() {
  if (mode === 'race') platform.gameplayStop();
  resetInput(); paused = false; finishing = false; mode = 'home';
  physics?.controller?.free?.(); physics?.world?.free?.(); physics = null;
  removeRivals();
  scene?.setMode('home');
  audio.setRunning(false); closeModals();
  el.home.hidden = false; el.hud.hidden = true; el.touch.hidden = true; el.pause.hidden = true; el.footer.hidden = false;
  await persist();
}

async function finishRace() {
  if (finishing || mode !== 'race') return;
  finishing = true; paused = false; resetInput(); audio.setRunning(false); platform.gameplayStop(); audio.finish();
  const distance = Math.max(0, Math.min(RACE_DISTANCE, physics?.distance || 0));
  const raceWon = distance >= RACE_DISTANCE;
  save.races += 1; save.totalDistance += distance;
  const newBest = distance > save.best;
  if (newBest) save.best = distance;
  if (raceWon) save.wins += 1;
  await persist(); updateGarageUI();
  el.finalTime.textContent = formatClock(raceClock);
  el.finalDistance.textContent = `${Math.round(distance)} M`;
  el.finalSpeed.textContent = String(topSpeed);
  el.finishMessage.textContent = raceWon ? (newBest ? 'New personal record. The skyline is yours.' : 'Circuit complete. Clean lines, clean finish.') : 'The car is back in the hangar. Refine the line and try again.';
  scene?.setMode('home');
  showModal(el.finishModal); el.hud.hidden = true; el.touch.hidden = true; el.pause.hidden = true;
  mode = 'finish';
}

function tickRace(dt) {
  if (!physics || mode !== 'race' || paused || finishing) return;
  updateInput();
  raceClock += dt;
  const player = physics.step(dt);
  const playerSpeed = Math.abs(player.speed);
  const forwardSpeed = Math.max(0, Number.isFinite(player.forwardSpeed) ? player.forwardSpeed : playerSpeed);
  if (boostHeld && boostReserve > 0) {
    boostReserve = Math.max(0, boostReserve - dt * 34);
    boostCooldown -= dt;
    if (boostCooldown <= 0) { physics.triggerBoost(); audio.boost(); boostCooldown = 0.92; }
  } else {
    boostReserve = Math.min(100, boostReserve + dt * 9);
    boostCooldown = Math.min(boostCooldown, 0);
  }
  const currentBoost = clamp(physics.boostPulse / 1.2, 0, 1);
  topSpeed = Math.max(topSpeed, Math.round(forwardSpeed * 3.6));
  const playerZ = player.position.z;
  const rivalStates = raceRivals.map((rival, index) => {
    rival.gap = clamp(rival.gap + (rival.speed - forwardSpeed) * dt, -145, RACE_DISTANCE + 220);
    const z = playerZ - rival.gap;
    const x = trackCenter(z, TRACKS[selectedTrack]) + rival.lane;
    const yaw = trackYaw(z, TRACKS[selectedTrack]);
    physics.updateRival(rival.body, x, z, yaw);
    return { x, z, y: 0.96, yaw, speed: rival.speed, skin: rival.skin, index };
  });
  const relativeRank = 1 + raceRivals.filter((r) => r.gap > 0).length;
  if (player.contactImpulse > lastCollisionImpulse + 1.5 && player.contactImpulse > 2) {
    audio.collision(); if (shakeEnabled) scene.shake(0.18);
  }
  if (player.contactImpulse > 3 && shakeEnabled) scene.shake(Math.min(.28, player.contactImpulse * .025));
  lastCollisionImpulse = player.contactImpulse;
  scene.update(dt, { ...player, speed: playerSpeed, steer: input.steer, drift: input.drift, boost: currentBoost, rivals: rivalStates });
  audio.update(playerSpeed, input.throttle, currentBoost, input.drift);

  el.speed.textContent = formatInt(playerSpeed * 3.6, 3);
  el.gear.textContent = `GEAR ${Math.max(1, Math.min(8, Math.floor(playerSpeed / 8.7) + 1))}`;
  el.distance.textContent = formatInt(player.distance, 4);
  el.position.textContent = `P ${relativeRank}/6`;
  el.rpm.style.width = `${clamp(19 + playerSpeed / 75 * 81, 0, 100)}%`;
  el.progress.style.width = `${clamp(player.distance / RACE_DISTANCE * 100, 0, 100)}%`;
  el.time.textContent = formatClock(raceClock);
  el.boost.textContent = `${Math.round(boostReserve)}%`;
  el.boostFill.style.width = `${boostReserve}%`;
  el.drift.textContent = input.drift ? 'REAR GRIP / SLIDING' : 'GRIP / ACTIVE';
  el.damage.style.width = `${100 - player.damage}%`;
  if (player.distance >= RACE_DISTANCE) finishRace();
}

function onKeyDown(event) {
  const key = event.key;
  if (event.repeat && (key === 'Escape' || key === 'p' || key === 'P')) return;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(key)) event.preventDefault();
  if (key === 'Escape' || key === 'p' || key === 'P') {
    if (mode === 'race' && !paused) pauseRace(); else if (mode === 'race' && paused) resumeRace();
    else if (!el.settingsModal.hidden || !el.howModal.hidden) closeModals();
    return;
  }
  keys.add(key.toLowerCase());
}
function onKeyUp(event) { keys.delete(event.key.toLowerCase()); }

if (e2eEnabled) {
  window.__AETHER_CONTROL_STATE = () => ({ ...input, ...touchState, gyroEnabled, gyroValue });
  window.__AETHER_VISUAL_STATE = () => scene?.getVisualEffectsSnapshot?.() ?? null;
  window.__AETHER_VEHICLE_STATE = () => physics?.snapshot() || null;
  window.__AETHER_E2E_INPUT_STATE = () => ({ ...touchState, ...input, touchThrottle: touchState.throttle, physicsInput: physics?.input ? { ...physics.input } : null });
  window.__AETHER_E2E_SET_VELOCITY = (velocity) => {
    if (!physics?.body || !velocity || ![velocity.x, velocity.y, velocity.z].every(Number.isFinite)) return false;
    physics.body.setLinvel({ x: velocity.x, y: velocity.y, z: velocity.z }, true);
    return true;
  };
  window.__AETHER_E2E_SET_LANE_OFFSET = (offset) => {
    if (!physics || !Number.isFinite(offset)) return false;
    physics.laneOffset = clamp(offset, -physics.maxLaneOffset, physics.maxLaneOffset);
    return true;
  };
  window.__AETHER_DEBUG_STATE = () => ({
    mode, paused, finishing, raceClock, boostHeld, input: { ...input }, touch: { ...touchState },
    physicsInput: physics?.input ? { ...physics.input } : null,
    vehicle: physics?.snapshot() || null, fixedStepCount: physics?.fixedStepCount ?? 0,
    chassisMass: physics?.body?.mass?.() ?? null,
    speedLimit: physics?.preset?.maxSpeed ?? null,
    selectedQuality,
    sceneQuality: scene?.quality ?? null,
    mobileBudget: scene?.mobileBudget ?? null,
    rivals: raceRivals.map(r => ({ gap: r.gap, lane: r.lane, speed: r.speed })),
    ssrEnabled: scene?.ssrPass?.enabled ?? false,
    ssrScale: scene?.ssrPass?.resolutionScale ?? 0
  });
}
function bindTouchControls() {
  document.querySelectorAll('[data-control]').forEach((button) => {
    const key = button.dataset.control;
    // Capture each pointer independently: multi-touch must not release another finger.
    const activePointers = new Set();
    touchPointers.set(button, activePointers);
    const down = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      if (activePointers.has(event.pointerId)) return;
      activePointers.add(event.pointerId);
      try { button.setPointerCapture(event.pointerId); } catch { /* synthetic/unsupported pointer */ }
      touchState[key] = true;
      button.classList.add('pressed');
      updateInput();
    };
    const up = (event) => {
      event.preventDefault();
      activePointers.delete(event.pointerId);
      touchState[key] = activePointers.size > 0;
      button.classList.toggle('pressed', touchState[key]);
      updateInput();
    };
    button.addEventListener('pointerdown', down, { passive: false });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(name, up, { passive: false });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  });
}

async function enableGyro() {
  if (gyroEnabled) {
    disableGyro(); showToast('TILT STEERING DISABLED'); return;
  }
  try {
    if (!('DeviceOrientationEvent' in window)) throw new Error('Sensor unavailable');
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const permission = await DeviceOrientationEvent.requestPermission();
      if (permission !== 'granted') throw new Error('Permission denied');
    }
    gyroListener = (event) => {
      if (typeof event.gamma !== 'number') return;
      gyroValue = clamp(-(event.gamma - gyroBias) / 28, -1, 1);
    };
    window.addEventListener('deviceorientation', gyroListener, true);
    gyroEnabled = true; el.gyroStatus.textContent = 'Tilt sensor active';
    updateGarageUI(); showToast('TILT STEERING ENABLED');
  } catch (error) {
    el.gyroStatus.textContent = 'Sensor not available — use touch controls';
    showToast('Tilt steering unavailable on this device/browser.');
  }
}
function disableGyro() {
  if (gyroListener) window.removeEventListener('deviceorientation', gyroListener, true);
  gyroListener = null; gyroEnabled = false; gyroValue = 0;
  el.gyroStatus.textContent = 'Sensor not enabled'; updateGarageUI();
}
function calibrateGyro() {
  if (!gyroEnabled) { showToast('ENABLE TILT STEERING FIRST'); return; }
  // DeviceOrientation emits gamma continuously; sample a short neutral average.
  let samples = 0, sum = 0;
  const sample = (event) => { if (typeof event.gamma === 'number') { sum += event.gamma; samples += 1; } };
  window.addEventListener('deviceorientation', sample, true);
  showToast('HOLD DEVICE LEVEL / CALIBRATING', 900);
  setTimeout(() => {
    window.removeEventListener('deviceorientation', sample, true);
    if (samples) { gyroBias = sum / samples; gyroValue = 0; el.gyroStatus.textContent = 'Tilt calibrated'; showToast('TILT CALIBRATED'); }
  }, 650);
}

function bindUI() {
  el.start.addEventListener('click', startRace);
  el.briefStart.addEventListener('click', startRace);
  el.how.addEventListener('click', () => showModal(el.howModal));
  $('viewBtn')?.addEventListener('click', () => { const view=scene.cycleShowcase(); showToast(['FRONT THREE-QUARTER','REAR AERO DETAIL','REFLECTIVE STUDIO'][view]); });
  el.settings.addEventListener('click', () => showModal(el.settingsModal));
  el.pause.addEventListener('click', pauseRace);
  el.sound.addEventListener('click', () => { soundEnabled = !soundEnabled; audio.setEnabled(soundEnabled); updateGarageUI(); persist(); });
  $('resumeBtn').addEventListener('click', resumeRace);
  $('restartBtn').addEventListener('click', async () => { mode='home'; await startRace(); });
  $('homeBtn').addEventListener('click', returnToHangar);
  $('againBtn').addEventListener('click', startRace);
  $('finishHomeBtn').addEventListener('click', returnToHangar);
  $('cameraBtn').addEventListener('click', () => {
    const camera = scene.toggleCamera(); $('cameraBtn').innerHTML = `CAM <b>0${camera + 1}</b>`;
    showToast(camera ? 'COCKPIT CAMERA' : 'CHASE CAMERA');
  });
  document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeModals));
  document.querySelectorAll('[data-track]').forEach((button) => button.addEventListener('click', () => setTrack(button.dataset.track)));
  document.querySelectorAll('[data-skin]').forEach((button) => button.addEventListener('click', () => setSkin(button.dataset.skin)));
  document.querySelectorAll('[data-preset]').forEach((button) => button.addEventListener('click', () => setPreset(button.dataset.preset)));
  document.querySelectorAll('[data-quality]').forEach((button) => button.addEventListener('click', () => setQuality(button.dataset.quality)));
  el.musicToggle.addEventListener('click', () => { soundEnabled = !soundEnabled; audio.setEnabled(soundEnabled); updateGarageUI(); persist(); });
  el.shakeToggle.addEventListener('click', () => { shakeEnabled = !shakeEnabled; updateGarageUI(); persist(); });
  el.gyroToggle.addEventListener('click', enableGyro);
  el.gyroCalibrate.addEventListener('click', calibrateGyro);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', resetInput);
  window.addEventListener('gamepaddisconnected', () => { if (mode === 'race') showToast('CONTROLLER DISCONNECTED — TOUCH / KEYBOARD READY'); });
  window.addEventListener('gamepadconnected', () => { if (mode === 'race') showToast('CONTROLLER CONNECTED — LEFT STICK / TRIGGERS ACTIVE'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
  window.addEventListener('resize', () => scene?.resize());
  bindTouchControls();
}

async function boot() {
  setLoading(4, 'INITIALIZING PLATFORM');
  await platform.init();
  setLoading(12, 'RESTORING DRIVER PROFILE');
  await loadSave();
  setLoading(24, 'INITIALIZING RIGID-BODY PHYSICS');
  await RAPIER.init();
  setLoading(38, 'LOADING PHYSICALLY BASED VEHICLE');
  const loader = new GLTFLoader();
  const assetUrl = new URL('../assets/models/aether_gt_rs.glb', import.meta.url).href;
  const gltf = await loader.loadAsync(assetUrl);
  setLoading(48, 'BUILDING THE WORLD');
  scene = new AetherScene(THREE, el.canvas, gltf.scene);
  installVehicleVisualEffects(THREE, scene);
  scene.setTrack(selectedTrack); scene.setSkin(selectedSkin);
  // The selected label and the active renderer profile must always match.
  // setQuality applies mobile-specific budgets internally without silently changing the profile.
  scene.setQuality(selectedQuality); scene.setMode('home');
  setLoading(82, 'CALIBRATING LIGHTING AND REFLECTIONS');
  bindUI();
  // Audio autoplay policy must never block the initial game screen.
  const unlockAudio = () => {
    void audio.unlock().then((ok) => {
      if (ok !== false) {
        window.removeEventListener('pointerdown', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
      }
    }).catch(() => {});
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio);
  audio.setEnabled(soundEnabled);
  el.raceName.textContent = TRACKS[selectedTrack].name;
  setLoading(100, 'SYSTEMS READY');
  platform.loadingStop();
  await new Promise((resolve) => setTimeout(resolve, 300));
  el.loading.hidden = true;
  el.home.hidden = false;
  scene.update(0, {}); scene.render();
  requestAnimationFrame(frame);
}

let gamepadMenuWasDown = false;
function pollGamepadMenu() {
  const pads = navigator.getGamepads?.() || [];
  const pad = Array.from(pads).find((candidate) => candidate?.connected && candidate.mapping === 'standard');
  const down = Boolean(pad?.buttons?.[9]?.pressed);
  if (down && !gamepadMenuWasDown) {
    if (mode === 'race' && paused) resumeRace();
    else if (mode === 'race' && !paused) pauseRace();
  }
  gamepadMenuWasDown = down;
}

function frame(now) {
  pollGamepadMenu();
  const dt = clamp((now - lastFrame) / 1000, 0, 0.25);
  lastFrame = now;
  if (scene) {
    if (mode === 'race' && !paused) tickRace(dt);
    else scene.update(dt, {});
    scene.render();
  }
  requestAnimationFrame(frame);
}

boot().catch((error) => {
  console.error('[AETHER] Startup failed.', error);
  platform.loadingStop();
  el.loadingText.textContent = '3D SYSTEMS FAILED TO START';
  el.loadingBar.style.width = '100%';
  showToast('Unable to load the 3D engine or vehicle. Check CDN access and retry.', 6000);
});
