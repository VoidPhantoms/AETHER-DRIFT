const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

class Descriptor {
  constructor(kind) { this.kind = kind; this.settings = {}; this.translation = { x: 0, y: 0, z: 0 }; }
  setTranslation(x, y, z) { this.translation = { x, y, z }; return this; }
  setRotation(q) { this.rotation = q; return this; }
  setLinearDamping(v) { this.settings.linearDamping = v; return this; }
  setAngularDamping(v) { this.settings.angularDamping = v; return this; }
  enabledRotations(x, y, z) { this.settings.enabledRotations = [x, y, z]; return this; }
  setCanSleep(v) { this.settings.canSleep = v; return this; }
  setCcdEnabled(v) { this.settings.ccd = v; return this; }
  setDensity(v) { this.settings.density = v; return this; }
  setFriction(v) { this.settings.friction = v; return this; }
  setRestitution(v) { this.settings.restitution = v; return this; }
}
class Body {
  constructor(desc) {
    this.desc = desc;
    this.p = { ...(desc.translation || { x: 0, y: 0, z: 0 }) };
    this.q = desc.rotation || { x: 0, y: 0, z: 0, w: 1 };
    this.v = { x: 0, y: 0, z: 0 };
    this.w = { x: 0, y: 0, z: 0 };
    this.forces = [];
  }
  translation() { return { ...this.p }; }
  rotation() { return { ...this.q }; }
  linvel() { return { ...this.v }; }
  angvel() { return { ...this.w }; }
  setTranslation(v) { this.p = { ...v }; }
  setRotation(v) { this.q = { ...v }; }
  setLinvel(v) { this.v = { ...v }; }
  setAngvel(v) { this.w = { ...v }; }
  addForce(v) { this.forces.push({ ...v }); }
}
class Controller {
  constructor() { this.wheels = Array.from({ length: 4 }, () => ({})); }
  addWheel() {}
  numWheels() { return 4; }
  setWheelSuspensionStiffness() {}
  setWheelSuspensionCompression() {}
  setWheelSuspensionRelaxation() {}
  setWheelFrictionSlip() {}
  setWheelSideFrictionStiffness() {}
  setWheelMaxSuspensionTravel() {}
  setWheelMaxSuspensionForce() {}
  setWheelEngineForce() {}
  setWheelBrake() {}
  setWheelSteering() {}
  updateVehicle() {}
  wheelRotation() { return 0; }
  wheelSuspensionLength() { return 0.4; }
  wheelSteering() { return 0; }
  wheelIsInContact() { return true; }
}
class World {
  constructor() { this.integrationParameters = {}; this.colliders = []; }
  createRigidBody(desc) { return new Body(desc); }
  createCollider(desc, body) { this.colliders.push({ desc, body }); }
  createVehicleController() { return new Controller(); }
  step() {}
}
(async () => {
  const { VehiclePhysics } = await import(pathToFileURL(path.resolve(__dirname, '../src/physics.mjs')));
  const R = {
    World,
    RigidBodyDesc: {
      fixed: () => new Descriptor('fixed'),
      dynamic: () => new Descriptor('dynamic'),
      kinematicPositionBased: () => new Descriptor('kinematic')
    },
    ColliderDesc: { cuboid: () => new Descriptor('cuboid') },
    QueryFilterFlags: { EXCLUDE_DYNAMIC: 2 }
  };
  const physics = await new VehiclePhysics(R).init({ curveA: 0, curveB: 0 }, () => 0, () => 0, 13.5);
  assert.deepEqual(physics.body.desc.settings.enabledRotations, [false, true, false],
    'the chassis must keep yaw but lock pitch and roll');
  physics.body.setLinvel({ x: 220, y: 48, z: -1400 });
  physics.body.setAngvel({ x: 11, y: 8, z: -9 });
  physics.enforceSafetyEnvelope();
  const limited = physics.body.linvel();
  assert(Math.hypot(limited.x, limited.z) <= physics.preset.maxSpeed + 2.501,
    'total planar velocity must remain inside the configured speed envelope');
  assert(Math.abs(limited.y) <= 7.001, 'vertical launch velocity must be bounded');
  const angular = physics.body.angvel();
  assert.equal(angular.x, 0, 'roll angular velocity must be removed');
  assert.equal(angular.z, 0, 'pitch angular velocity must be removed');
  assert(Math.abs(angular.y) <= 2.401, 'yaw spin must be bounded');

  physics.body.setRotation({ x: 1, y: 0, z: 0, w: 0 });
  physics.body.setLinvel({ x: 0, y: -20, z: 25 });
  physics.enforceSafetyEnvelope();
  const recovered = physics.body.translation();
  assert.equal(recovered.y, 0.90, 'an inverted or launched chassis must return to the track-aligned racing pose');
  const recoveryVelocity = physics.body.linvel();
  assert(Math.hypot(recoveryVelocity.x, recoveryVelocity.y, recoveryVelocity.z) < 1e-6,
    'recovery must clear the backward/launch velocity');
  assert.deepEqual(physics.body.rotation(), { x: 0, y: 0, z: 0, w: 1 },
    'recovery must restore the track-aligned upright pose');
  assert.equal(physics.stabilityRecoveries, 1, 'recovery must be counted exactly once');

  physics.body.setLinvel({ x: Number.POSITIVE_INFINITY, y: 0, z: 0 });
  physics.enforceSafetyEnvelope();
  assert.deepEqual(physics.body.linvel(), { x: 0, y: 0, z: 0 },
    'non-finite physics velocity must be cleared');
  physics.body.setRotation({ x: 0, y: 0, z: 0, w: 1 });
  physics.body.setTranslation({ x: 0, y: 0.90, z: 0 });
  physics.body.setLinvel({ x: 0, y: 0, z: 1421 });
  physics.steerFiltered = 0;
  physics.enforceSafetyEnvelope();
  const guardedVelocity = physics.body.linvel();
  assert(Math.hypot(guardedVelocity.x, guardedVelocity.z) <= physics.preset.maxSpeed + 2.501,
    'extreme backward impulses must be bounded before affecting the next frame');
  assert(physics.forwardSpeed() >= 0, 'race progress speed must never become negative');

  // The arcade track speed is authoritative; seed it directly rather than
  // injecting a rigid-body velocity that syncBodyToTrack intentionally overwrites.
  physics.speedMps = 20;
  physics.syncBodyToTrack();
  physics.setInput({ throttle: 1, brake: 0, steer: 1, drift: false });
  const initialDistance = physics.distance;
  for (let i = 0; i < 120; i += 1) physics.step(1 / 60);
  const leftLane = physics.snapshot();
  assert(leftLane.laneOffset < -1, 'left steering must move the car across the track');
  assert(Math.abs(leftLane.laneOffset) <= leftLane.maxLaneOffset + 0.001, 'lane offset must stay inside the road boundary');
  assert(leftLane.trackPathError < 0.001, 'vehicle position must remain on the track spline');
  assert(leftLane.distance > initialDistance, 'race progress must remain forward-only');
  assert(leftLane.speed > 15 && leftLane.progressSpeed > 15,
    'held throttle must produce predictable forward acceleration independent of body velocity');

  const distanceBeforeImpulse = physics.distance;
  physics.body.setLinvel({ x: 0, y: 0, z: 1421 });
  physics.enforceSafetyEnvelope();
  assert.equal(physics.forwardSpeed(), 0,
    'a 1421 m/s backward collision impulse must stop progress rather than reverse the car');
  assert.equal(physics.lastProgressSpeed, 0,
    'a backward impulse must not be counted as forward progress');
  assert.equal(physics.distance, distanceBeforeImpulse,
    'a backward impulse must not advance the race distance');
  assert(Math.hypot(physics.body.linvel().x, physics.body.linvel().z) <= physics.preset.maxSpeed + 2.501,
    'runaway chassis velocity must be capped');

  // An out-of-band safety-envelope check must remain pending until the next fixed step.
  // Otherwise step() can clear the rejection, reapply throttle and advance distance.
  const distanceBeforeDeferredConsume = physics.distance;
  physics.setInput({ throttle: 1, brake: 0, steer: 0, drift: false });
  physics.step(1 / 60);
  assert.equal(physics.distance, distanceBeforeDeferredConsume,
    'a pre-step backward impulse rejection must be consumed before throttle advances race progress');

  physics.speedMps = 20;
  physics.syncBodyToTrack();
  physics.setInput({ throttle: 1, brake: 0, steer: -1, drift: false });
  for (let i = 0; i < 120; i += 1) physics.step(1 / 60);
  const rightLane = physics.snapshot();
  assert(rightLane.laneOffset > leftLane.laneOffset + 1, 'right steering must move the car in the other direction');
  assert(rightLane.trackPathError < 0.001, 'right lane movement must remain on the track spline');

  const speedBeforeBrake = physics.forwardSpeed();
  physics.setInput({ throttle: 0, brake: 1, steer: 0, drift: false });
  for (let i = 0; i < 12; i += 1) physics.step(1 / 60);
  assert(physics.forwardSpeed() < speedBeforeBrake,
    'service braking must reduce forward speed without creating reverse movement');
  assert(physics.forwardSpeed() >= 0, 'braking must stop at zero instead of selecting reverse');
  assert.equal(physics.lastEngineForce, 0, 'braking must disable drive torque');
  assert(physics.lastBrakeForce > 0, 'service brake remains independent');
  assert(!Object.hasOwn(physics.input, 'reverse'), 'the input model must not expose reverse gear');
  console.log('PASS stability contract: chassis envelope, forward-only spline lanes and independent braking');
})().catch(error => { console.error(error); process.exitCode = 1; });
