import { FIXED_DT, PRESETS, clamp } from './core.mjs';

export class VehiclePhysics {
  constructor(RAPIER) {
    this.R = RAPIER;
    this.world = null;
    this.body = null;
    this.controller = null;
    this.accumulator = 0;
    this.fixedStepCount = 0;
    this.input = { throttle: 0, brake: 0, steer: 0, drift: 0 };
    this.boostPulse = 0;
    this.preset = PRESETS.pro;
    this.distance = 0;
    this.lastProgressSpeed = 0;
    this.damage = 0;
    this.lastSpeed = 0;
    this.steerFiltered = 0;
    this.lastEngineForce = 0;
    this.lastBrakeForce = 0;
    this.lastSteerAngle = 0;
    this.contactImpulse = 0;
    this.rivals = [];
  }

  async init(track, trackCenter, trackYaw, roadHalfWidth = 13.5) {
    const R = this.R;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.integrationParameters.dt = FIXED_DT;
    this.world.integrationParameters.numSolverIterations = 10;
    this.world.integrationParameters.numInternalPgsIterations = 2;

    // A continuous static ground plane supports the vehicle controller's suspension rays.
    const ground = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.32, -1080));
    this.world.createCollider(R.ColliderDesc.cuboid(22, 0.32, 1160).setFriction(1.35).setRestitution(0.03), ground);

    // Curved road collision strips and rigid edge barriers; visuals use a matching spline.
    for (let z = 24; z >= -2240; z -= 18) {
      const cx = trackCenter(z, track);
      const yaw = trackYaw(z, track);
      const rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
      const floor = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx, -0.025, z).setRotation(rot));
      this.world.createCollider(R.ColliderDesc.cuboid(roadHalfWidth, 0.09, 9.35).setFriction(1.6).setRestitution(0.02), floor);
      for (const side of [-1, 1]) {
        const edgeOffset = side * (roadHalfWidth + 0.5);
        const edge = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx + edgeOffset * Math.cos(yaw), 0.52, z - edgeOffset * Math.sin(yaw)).setRotation(rot));
        this.world.createCollider(R.ColliderDesc.cuboid(0.22, 0.54, 9.5).setFriction(0.85).setRestitution(0.18), edge);
      }
    }

    this.body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(trackCenter(0, track), 0.90, 0).setRotation({ x: 0, y: Math.sin(trackYaw(0, track) / 2), z: 0, w: Math.cos(trackYaw(0, track) / 2) })
        .setLinearDamping(0.035)
        .setAngularDamping(0.62)
        .setCanSleep(false)
        .setCcdEnabled(true)
    );
    this.world.createCollider(
      R.ColliderDesc.cuboid(1.03, 0.62, 2.12)
        .setDensity(130)
        .setFriction(0.82)
        .setRestitution(0.045),
      this.body
    );

    this.controller = this.world.createVehicleController(this.body);
    // AETHER GT-RS is authored facing local -Z; positive Rapier engine force propels it down-track.
    this.controller.setIndexForwardAxis = 2;
    const wheelPositions = [
      { x: -1.02, y: -0.05, z: -1.48 },
      { x: 1.02, y: -0.05, z: -1.48 },
      { x: -1.02, y: -0.05, z: 1.47 },
      { x: 1.02, y: -0.05, z: 1.47 }
    ];
    wheelPositions.forEach((position) => {
      this.controller.addWheel(position, { x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 }, 0.40, 0.445);
    });
    for (let i = 0; i < this.controller.numWheels(); i += 1) {
      this.controller.setWheelSuspensionStiffness(i, 84);
      this.controller.setWheelSuspensionCompression(i, 12.5);
      this.controller.setWheelSuspensionRelaxation(i, 10.5);
      this.controller.setWheelFrictionSlip(i, 2.65);
      this.controller.setWheelSideFrictionStiffness(i, 1.15);
      this.controller.setWheelMaxSuspensionTravel(i, 0.28);
      this.controller.setWheelMaxSuspensionForce(i, 16000);
    }
    return this;
  }

  setPreset(key) { this.preset = PRESETS[key] || PRESETS.pro; }
  setInput(next) {
    this.input = {
      throttle: clamp(Number(next.throttle) || 0, 0, 1),
      brake: clamp(Number(next.brake) || 0, 0, 1),
      steer: clamp(Number(next.steer) || 0, -1, 1),
      drift: next.drift ? 1 : 0
    };
  }
  triggerBoost() { this.boostPulse = Math.min(1.2, this.boostPulse + 0.78); }

  forwardSpeed() {
    if (!this.body) return 0;
    const q = this.body.rotation();
    const v = this.body.linvel();
    const forwardX = -2 * (q.x * q.z + q.w * q.y);
    const forwardY = -2 * (q.y * q.z - q.w * q.x);
    const forwardZ = -1 + 2 * (q.x * q.x + q.y * q.y);
    return v.x * forwardX + v.y * forwardY + v.z * forwardZ;
  }

  addRival(laneX, z, speedMps) {
    const R = this.R;
    const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(laneX, 0.90, z).setCanSleep(false));
    this.world.createCollider(R.ColliderDesc.cuboid(1.03, 0.62, 2.12).setDensity(30).setFriction(0.65).setRestitution(0.08), body);
    const rival = { body, laneX, z, speed: speedMps, damage: 0 };
    this.rivals.push(rival);
    return rival;
  }

  updateRival(rival, x, z, yaw) {
    const y = 0.90;
    const rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    rival.body.setNextKinematicTranslation({ x, y, z });
    rival.body.setNextKinematicRotation(rot);
    rival.z = z;
  }

  step(dt) {
    if (!this.world || !this.controller) return this.snapshot();
    const frameDt = clamp(dt, 0, 0.25);
    this.accumulator = Math.min(this.accumulator + frameDt, FIXED_DT * 15);
    while (this.accumulator >= FIXED_DT) {
      const signedForwardSpeed = this.forwardSpeed();
      const speed = Math.max(0, signedForwardSpeed);
      const capBlend = clamp((this.preset.maxSpeed - speed) / 10, 0, 1);
      let engine = this.input.throttle * Math.abs(this.preset.engine) * capBlend;
      if (this.boostPulse > 0) engine *= 1.38;
      const brakeForce = this.input.brake * this.preset.brake;
      // Smooth steering at the fixed simulation rate; reduce lock progressively at speed.
      this.steerFiltered += (this.input.steer - this.steerFiltered) * (1 - Math.exp(-14 * FIXED_DT));
      const steerAngle = this.steerFiltered * this.preset.steering * clamp(32 / (speed + 18), 0.38, 1.1);
      this.lastEngineForce = engine;
      this.lastBrakeForce = brakeForce;
      this.lastSteerAngle = steerAngle;
      const rearSlip = this.input.drift ? this.preset.driftGrip : this.preset.grip;

      for (let i = 0; i < 4; i += 1) {
        this.controller.setWheelEngineForce(i, engine * (i >= 2 ? 1 : 0.28));
        this.controller.setWheelBrake(i, brakeForce);
        this.controller.setWheelFrictionSlip(i, i >= 2 ? rearSlip : this.preset.grip + 0.35);
        this.controller.setWheelSideFrictionStiffness(i, i >= 2 && this.input.drift ? 0.72 : 1.15);
        if (i < 2) this.controller.setWheelSteering(i, steerAngle);
      }
      this.controller.updateVehicle(this.world.integrationParameters.dt, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC);
      // Aero forces follow the car's heading, not its total 3D velocity. Keep them modest
      // so downforce cannot overpower the suspension at normal race speeds.
      const q = this.body.rotation();
      const forwardX = -2 * (q.x * q.z + q.w * q.y);
      const forwardY = -2 * (q.y * q.z - q.w * q.x);
      const forwardZ = -1 + 2 * (q.x * q.x + q.y * q.y);
      const dragMagnitude = Math.min(2200, speed * speed * 0.34);
      if (speed > 0.05) {
        this.body.addForce({ x: -forwardX * dragMagnitude, y: 0, z: -forwardZ * dragMagnitude }, true);
      }
      this.body.addForce({ x: 0, y: -Math.min(2800, speed * speed * 0.45), z: 0 }, true);
      const before = this.body.linvel();
      this.world.step();
      this.fixedStepCount += 1;
      let after = this.body.linvel();
      // Enforce the selected preset's speed ceiling while preserving lateral and vertical
      // velocity. This also prevents a fall or wall impact from masquerading as top speed.
      const postForwardSpeed = after.x * forwardX + after.y * forwardY + after.z * forwardZ;
      if (postForwardSpeed > this.preset.maxSpeed) {
        const excess = postForwardSpeed - this.preset.maxSpeed;
        this.body.setLinvel({
          x: after.x - forwardX * excess,
          y: after.y - forwardY * excess,
          z: after.z - forwardZ * excess
        }, true);
        after = this.body.linvel();
      }
      // Only forward motion advances race distance; reverse and lateral motion do not.
      this.lastProgressSpeed = Math.max(0, after.x * forwardX + after.y * forwardY + after.z * forwardZ);
      this.distance += this.lastProgressSpeed * FIXED_DT;
      const impulse = Math.abs(after.x - before.x) + Math.abs(after.y - before.y) + Math.abs(after.z - before.z);
      if (impulse > 1.45 && speed > 7) {
        this.contactImpulse = Math.max(this.contactImpulse, impulse);
        this.damage = clamp(this.damage + Math.min(7, impulse * 0.55), 0, 100);
      }
      this.boostPulse = Math.max(0, this.boostPulse - FIXED_DT * 0.72);
      this.accumulator -= FIXED_DT;
    }
    this.lastSpeed = Math.max(0, this.forwardSpeed());
    this.contactImpulse = Math.max(0, this.contactImpulse - frameDt * 4.5);
    return this.snapshot();
  }

  snapshot() {
    if (!this.body || !this.controller) return { position: { x: 0, y: 1, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 }, speed: 0, damage: 0, distance: 0, boost: this.boostPulse };
    const p = this.body.translation();
    const r = this.body.rotation();
    const v = this.body.linvel();
    return {
      position: { x: p.x, y: p.y, z: p.z },
      rotation: { x: r.x, y: r.y, z: r.z, w: r.w },
      velocity: { x: v.x, y: v.y, z: v.z },
      speed: Math.abs(this.forwardSpeed()),
      damage: this.damage,
      distance: this.distance,
      progressSpeed: this.lastProgressSpeed,
      boost: this.boostPulse,
      engineForce: this.lastEngineForce,
      brakeForce: this.lastBrakeForce,
      steerAngle: this.lastSteerAngle,
      contactImpulse: this.contactImpulse,
      wheelCount: this.controller.numWheels(),
      wheels: Array.from({ length: this.controller.numWheels() }, (_, i) => ({
        rotation: this.controller.wheelRotation(i),
        suspensionLength: this.controller.wheelSuspensionLength(i),
        steering: this.controller.wheelSteering(i),
        inContact: this.controller.wheelIsInContact(i)
      }))
    };
  }
}
