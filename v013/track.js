export const LANE_SPACING = 1.86;
export const PIT_HALF = 1.36;
export const SHOULDER = 3.72;
export const LOG_CLEARANCE = 0.38;

export function centerLine(distance) {
  return 1.65 * Math.sin(distance * 0.036) + 0.63 * Math.sin(distance * 0.079);
}

export function roadWidth(distance) {
  return (
    3.43 + 0.16 * Math.sin(distance * 0.16) + 0.1 * Math.sin(distance * 0.37)
  );
}

export function jumpHeight(progress, motion) {
  const u = Math.max(
    0,
    Math.min(
      1,
      (progress - motion.takeoff) / (motion.landing - motion.takeoff),
    ),
  );
  return 4 * motion.jumpHeight * u * (1 - u);
}

export function damp(value, velocity, goal, omega, dt) {
  const error = value - goal;
  const lead = velocity + omega * error;
  const decay = Math.exp(-omega * dt);
  return [
    goal + (error + lead * dt) * decay,
    (velocity - omega * lead * dt) * decay,
  ];
}
