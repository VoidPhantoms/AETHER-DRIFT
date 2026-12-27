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
    this.speedMps = 0;
    this.laneOffset = 0;
    this.lateralSpeed = 0;
    this.lastProgressSpeed = 0;
    this.lastSpeed = 0;
    this.damage = 0;
    this.steerFiltered = 0;
    this.lastEngineForce = 0;
    this.lastBrakeForce = 0;
    this.lastSteerAngle = 0;
    this.contactImpulse = 0;
    this.rivals = [];
    this.stabilityRecoveries = 0;
    this.progressBlockedThisStep = false;
    this.trackCenterAt = null;
    this.trackYawAt = null;
    this.roadHalfWidth = 13.5;
    this.maxLaneOffset = 10.9;
  }

  async init(track, trackCenter, trackYaw, roadHalfWidth = 13.5) {
    const R = this.R;
    this.trackCenterAt = (z) => trackCenter(z, track);
    this.trackYawAt = (z) => trackYaw(z, track);
    this.roadHalfWidth = roadHalfWidth;
    this.maxLaneOffset = Math.max(1, roadHalfWidth - 2.6);

    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.integrationParameters.dt = FIXED_DT;
    this.world.integrationParameters.numSolverIterations = 10;
    this.world.integrationParameters.numInternalPgsIterations = 2;

    // Collision geometry follows the same curve as the rendered circuit.
    const ground = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.32, -1080));
    this.world.createCollider(
      R.ColliderDesc.cuboid(22, 0.32, 1160).setFriction(1.35).setRestitution(0.03),
      ground
    );
    for (let z = 24; z >= -2240; z -= 18) {
      const cx = trackCenter(z, track);
      const yaw = trackYaw(z, track);
      const rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
      const floor = this.world.createRigidBody(
        R.RigidBodyDesc.fixed().setTranslation(cx, -0.025, z).setRotation(rotation)
      );
      this.world.createCollider(
        R.ColliderDesc.cuboid(roadHalfWidth, 0.09, 9.35).setFriction(1.6).setRestitution(0.02),
        floor
      );
      for (const side of [-1, 1]) {
        const edgeOffset = side * (roadHalfWidth + 0.5);
        const edge = this.world.createRigidBody(
          R.RigidBodyDesc.fixed()
            .setTranslation(cx + edgeOffset * Math.cos(yaw), 0.52, z - edgeOffset * Math.sin(yaw))
            .setRotation(rotation)
        );
        this.world.createCollider(
          R.ColliderDesc.cuboid(0.22, 0.54, 9.5).setFriction(0.85).setRestitution(0.12),
          edge
        );
      }
    }

    this.body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(trackCenter(0, track), 0.90, 0)
        .setRotation({ x: 0, y: Math.sin(trackYaw(0, track) / 2), z: 0, w: Math.cos(trackYaw(0, track) / 2) })
        .setLinearDamping(0.06)
        .setAngularDamping(0.9)
        .enabledRotations(false, true, false)
        .setCanSleep(false)
        .setCcdEnabled(true)
    );
    this.world.createCollider(
      R.ColliderDesc.cuboid(1.03, 0.62, 2.12)
        .setDensity(130)
        .setFriction(0.82)
        .setRestitution(0.025),
      this.body
    );

    this.controller = this.world.createVehicleController(this.body);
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
    this.syncBodyToTrack();
    return this;
  }

  setPreset(key) {
    this.preset = PRESETS[key] || PRESETS.pro;
    this.speedMps = clamp(this.speedMps, 0, this.preset.maxSpeed);
  }

  setInput(next = {}) {
    // Inputs are track-relative; unknown fields such as "reverse" are ignored.
    this.input = {
      throttle: clamp(Number(next.throttle) || 0, 0, 1),
      brake: clamp(Number(next.brake) || 0, 0, 1),
      steer: clamp(Number(next.steer) || 0, -1, 1),
      drift: next.drift ? 1 : 0
    };
  }

  triggerBoost() {
    this.boostPulse = Math.min(1.2, this.boostPulse + 0.78);
  }

  trackFrame(distance = this.distance) {
    const z = -distance;
    const yaw = this.trackYawAt ? this.trackYawAt(z) : 0;
    const center = this.trackCenterAt ? this.trackCenterAt(z) : 0;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    return {
      z, yaw, center,
      forwardX: -sin, forwardZ: -cos,
      sideX: cos, sideZ: -sin
    };
  }

  forwardSpeed() {
    return Number.isFinite(this.speedMps) ? clamp(this.speedMps, 0, this.preset.maxSpeed) : 0;
  }

  syncBodyToTrack() {
    if (!this.body) return;
    const frame = this.trackFrame();
    this.laneOffset = clamp(this.laneOffset, -this.maxLaneOffset, this.maxLaneOffset);
    const position = {
      x: frame.center + this.laneOffset * frame.sideX,
      y: 0.90,
      z: frame.z + this.laneOffset * frame.sideZ
    };
    const velocityX = frame.forwardX * this.speedMps + frame.sideX * this.lateralSpeed;
    const velocityZ = frame.forwardZ * this.speedMps + frame.sideZ * this.lateralSpeed;
    const velocity = {
      x: velocityX === 0 ? 0 : velocityX,
      y: 0,
      z: velocityZ === 0 ? 0 : velocityZ
    };
    this.body.setTranslation(position, true);
    this.body.setRotation({
      x: 0, y: Math.sin(frame.yaw / 2), z: 0, w: Math.cos(frame.yaw / 2)
    }, true);
    this.body.setLinvel(velocity, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  addRival(laneX, z, speedMps) {
    const R = this.R;
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(laneX, 0.90, z).setCanSleep(false)
    );
    this.world.createCollider(
      R.ColliderDesc.cuboid(1.03, 0.62, 2.12).setDensity(30).setFriction(0.65).setRestitution(0.06),
      body
    );
    const rival = { body, laneX, z, speed: speedMps, damage: 0 };
    this.rivals.push(rival);
    return rival;
  }

  updateRival(rival, x, z, yaw) {
    rival.body.setNextKinematicTranslation({ x, y: 0.90, z });
    rival.body.setNextKinematicRotation({
      x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2)
    });
    rival.z = z;
  }

  enforceSafetyEnvelope() {
    if (!this.body) return;
    const position = this.body.translation();
    const rotation = this.body.rotation();
    const velocity = this.body.linvel();
    const values = [
      position.x, position.y, position.z,
      rotation.x, rotation.y, rotation.z, rotation.w
    ];
    const velocityValid = [velocity.x, velocity.y, velocity.z].every(Number.isFinite);
    const rotationNorm = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
    const upY = 1 - 2 * (rotation.x * rotation.x + rotation.z * rotation.z);
    const frame = this.trackFrame();
    const forwardX = -2 * (rotation.x * rotation.z + rotation.w * rotation.y);
    const forwardZ = -1 + 2 * (rotation.x * rotation.x + rotation.y * rotation.y);
    const headingAlignment = forwardX * frame.forwardX + forwardZ * frame.forwardZ;
    const invalidPose = !values.every(Number.isFinite) || rotationNorm < 0.5 ||
      position.y < 0.2 || position.y > 3.0 || upY < 0.55 || headingAlignment < 0.25;

    if (invalidPose || !velocityValid) {
      this.progressBlockedThisStep = true;
      this.speedMps = 0;
      this.laneOffset = 0;
      this.lateralSpeed = 0;
      this.stabilityRecoveries += 1;
      this.syncBodyToTrack();
      return;
    }

    // Lane position is authoritative track-space state. Do not project the
    // solver's post-step world position back to lane space here: the solver has
    // already advanced along -Z while race distance is advanced later in step().
    // Treating that expected forward displacement as a lane change erases steering.
    this.laneOffset = clamp(this.laneOffset, -this.maxLaneOffset, this.maxLaneOffset);
    const backwardSpeed = velocity.x * frame.forwardX + velocity.z * frame.forwardZ;
    const reverseTolerance = Math.max(4.5, this.preset.maxSpeed * 0.075);
    const runawayReverse = backwardSpeed < -Math.max(24, this.preset.maxSpeed * 0.85);
    const reverseMotion = backwardSpeed < -reverseTolerance;
    if (runawayReverse || reverseMotion) {
      // Reject significant backward solver motion regardless of steering state.
      // A small tolerance prevents ordinary cornering/solver noise from triggering recovery.
      this.progressBlockedThisStep = true;
      this.speedMps = 0;
      this.lastProgressSpeed = 0;
      this.lateralSpeed = 0;
    }
    // Lateral speed is track-relative controller state. The body velocity above
    // was synchronized before the solver step, so copying it back here would erase
    // this frame's steering input. Lane position remains collision-bounded below.
    this.lateralSpeed = clamp(this.lateralSpeed, -8, 8);
    // Forward speed is an independent arcade state, never copied from solver velocity.
    this.syncBodyToTrack();
  }

  step(dt) {
    if (!this.world || !this.controller) return this.snapshot();
    const frameDt = clamp(dt, 0, 0.25);
    this.accumulator = Math.min(this.accumulator + frameDt, FIXED_DT * 15);

    while (this.accumulator >= FIXED_DT) {
      // Inspect any previous-frame collision impulse before synchronizing the chassis.
      // A detected reverse/recovery frame is consumed without advancing race progress.
      this.enforceSafetyEnvelope();
      if (this.progressBlockedThisStep) {
        // Consume pending recovery flags raised either inside or immediately before step().
        this.progressBlockedThisStep = false;
        this.speedMps = 0;
        this.lastProgressSpeed = 0;
        this.lateralSpeed = 0;
        this.boostPulse = Math.max(0, this.boostPulse - FIXED_DT * 0.72);
        this.syncBodyToTrack();
        this.accumulator -= FIXED_DT;
        continue;
      }
      this.syncBodyToTrack();
      const speedBeforeStep = this.speedMps;

      this.steerFiltered += (this.input.steer - this.steerFiltered) * (1 - Math.exp(-14 * FIXED_DT));
      const steeringFactor = clamp(speedBeforeStep / 9, 0, 1);
      const lateralTarget = this.steerFiltered * (this.input.drift ? 7.4 : 5.6) * steeringFactor;
      // Arcade lane guidance follows the filtered steering input directly; no spring oscillation.
      this.lateralSpeed = lateralTarget;

      this.lastSteerAngle = this.steerFiltered * this.preset.steering;
      let speed = this.speedMps;
      const speedBlend = clamp((this.preset.maxSpeed - speed) / 10, 0, 1);
      const braking = this.input.brake > 0;
      const engineForce = braking ? 0 : this.input.throttle * this.preset.engine * speedBlend;
      const brakeForce = this.input.brake * this.preset.brake;
      this.lastEngineForce = engineForce;
      this.lastBrakeForce = brakeForce;
      for (let i = 0; i < this.controller.numWheels(); i += 1) {
        this.controller.setWheelEngineForce(i, engineForce * (i >= 2 ? 1 : 0.28));
        this.controller.setWheelBrake(i, brakeForce);
        this.controller.setWheelFrictionSlip(
          i, i >= 2 && this.input.drift ? this.preset.driftGrip : this.preset.grip
        );
        this.controller.setWheelSideFrictionStiffness(
          i, i >= 2 && this.input.drift ? 0.82 : 1.15
        );
        if (i < 2) this.controller.setWheelSteering(i, this.lastSteerAngle);
      }

      this.controller.updateVehicle(FIXED_DT, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC);
      const before = this.body.linvel();
      this.world.step();
      this.fixedStepCount += 1;
      const after = this.body.linvel();
      const impact = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);

      if (Number.isFinite(impact) && impact > 2.2 && speedBeforeStep > 7) {
        this.contactImpulse = Math.max(this.contactImpulse, impact);
        this.damage = clamp(this.damage + Math.min(7, impact * 0.48), 0, 100);
      }

      this.enforceSafetyEnvelope();
      if (this.progressBlockedThisStep) {
        this.progressBlockedThisStep = false;
        this.speedMps = 0;
        this.lastProgressSpeed = 0;
        this.lateralSpeed = 0;
        this.boostPulse = Math.max(0, this.boostPulse - FIXED_DT * 0.72);
        this.syncBodyToTrack();
        this.accumulator -= FIXED_DT;
        continue;
      }

      speed = this.speedMps;
      const throttleAcceleration = 8.4 * (this.preset.engine / PRESETS.pro.engine) *
        this.input.throttle * speedBlend;
      const boostAcceleration = this.boostPulse > 0 && this.input.throttle > 0 ? 3.6 : 0;
      const rollingDrag = 0.28 + speed * 0.0025;

      if (braking) {
        this.speedMps = Math.max(0, speed - 17.5 * this.input.brake * FIXED_DT);
      } else {
        this.speedMps = clamp(
          speed + (throttleAcceleration + boostAcceleration - rollingDrag) * FIXED_DT,
          0,
          this.preset.maxSpeed
        );
      }

      const proposedLane = this.laneOffset - this.lateralSpeed * FIXED_DT;
      this.laneOffset = clamp(proposedLane, -this.maxLaneOffset, this.maxLaneOffset);
      if (this.laneOffset !== proposedLane) this.lateralSpeed = 0;

      this.lastProgressSpeed = this.speedMps;
      this.distance += this.speedMps * FIXED_DT;
      this.boostPulse = Math.max(0, this.boostPulse - FIXED_DT * 0.72);
      this.syncBodyToTrack();
      this.accumulator -= FIXED_DT;
    }

    this.lastSpeed = this.speedMps;
    this.contactImpulse = Math.max(0, this.contactImpulse - frameDt * 4.5);
    return this.snapshot();
  }

  snapshot() {
    if (!this.body || !this.controller) return {
      position: { x: 0, y: 1, z: 0 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      velocity: { x: 0, y: 0, z: 0 },
      speed: 0, forwardSpeed: 0, damage: 0, distance: 0,
      boost: this.boostPulse, laneOffset: 0, maxLaneOffset: this.maxLaneOffset
    };

    const p = this.body.translation();
    const r = this.body.rotation();
    const v = this.body.linvel();
    const frame = this.trackFrame();
    const targetX = frame.center + this.laneOffset * frame.sideX;
    const targetZ = frame.z + this.laneOffset * frame.sideZ;
    return {
      position: { x: p.x, y: p.y, z: p.z },
      rotation: { x: r.x, y: r.y, z: r.z, w: r.w },
      velocity: { x: v.x, y: v.y, z: v.z },
      speed: this.speedMps,
      forwardSpeed: this.speedMps,
      damage: this.damage,
      distance: this.distance,
      progressSpeed: this.lastProgressSpeed,
      boost: this.boostPulse,
      engineForce: this.lastEngineForce,
      brakeForce: this.lastBrakeForce,
      steerAngle: this.lastSteerAngle,
      contactImpulse: this.contactImpulse,
      stabilityRecoveries: this.stabilityRecoveries,
      laneOffset: this.laneOffset,
      maxLaneOffset: this.maxLaneOffset,
      trackPathError: Math.hypot(p.x - targetX, p.z - targetZ),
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
