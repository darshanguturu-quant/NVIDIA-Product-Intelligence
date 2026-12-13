/** Digital-twin logic: deterministic, illustrative kinematics (no physics engine) and hardware requirements. */
import type { Requirements } from "@/types/api";

export type CameraLink = "gmsl" | "mipi" | "poe";
export interface CellConfig {
  cameras: number;
  link: CameraLink;
  minAmbientC: number | null;
  minMemoryGb: number | null;
  speed: number; // conveyor metres per second
}
export const DEFAULT_CELL: CellConfig = { cameras: 4, link: "gmsl", minAmbientC: -20, minMemoryGb: null, speed: 0.6 };

export const BELT = { length: 8, pickX: 1.2, spacing: 2 } as const;

/** What the cell needs from an edge computer, expressed as catalog requirements. */
export function requirementsFor(c: CellConfig): Requirements {
  const r: Requirements = { category: ["system"] };
  if (c.link === "gmsl") r.min_gmsl_inputs = c.cameras;
  if (c.link === "mipi") r.min_mipi_inputs = c.cameras;
  if (c.link === "poe") { r.features = ["poe"]; r.min_ethernet_ports = c.cameras; }
  if (c.minAmbientC !== null) r.min_temp_c_lte = c.minAmbientC;
  if (c.minMemoryGb !== null) r.min_ram_gb = c.minMemoryGb;
  return r;
}

/** Positions of the parts on the belt at time t (seconds). */
export function partPositions(t: number, speed: number): number[] {
  const n = Math.floor(BELT.length / BELT.spacing);
  return Array.from({ length: n }, (_, i) => ((i * BELT.spacing + t * speed) % BELT.length) - BELT.length / 2);
}
/** Parts that have passed the pick station since t = 0. */
export function partsPicked(t: number, speed: number): number {
  const n = Math.floor(BELT.length / BELT.spacing);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const start = i * BELT.spacing, pick = BELT.pickX + BELT.length / 2;
    total += Math.floor((start + t * speed - pick) / BELT.length) - Math.floor((start - pick) / BELT.length);
  }
  return total;
}
export const sensorTripped = (t: number, speed: number) => partPositions(t, speed).some((x) => Math.abs(x - BELT.pickX) < 0.25);
/** Robot base yaw (radians): swings from the belt to the bin once per part. */
export function armYaw(t: number, speed: number): number {
  const period = BELT.spacing / Math.max(speed, 0.01);
  return Math.sin((t / period) * Math.PI * 2) * 0.9;
}

export function cameraPositions(count: number): [number, number, number][] {
  return Array.from({ length: count }, (_, i) => {
    const x = count === 1 ? 0 : -2.4 + (4.8 * i) / (count - 1);
    return [x, 2.4, i % 2 ? 0.9 : -0.9] as [number, number, number];
  });
}

/** Plain-text OpenUSD (.usda) of the cell layout. Not validated with USD tooling and not an Omniverse integration. */
export function toUsda(c: CellConfig): string {
  const box = (name: string, t: number[], s: number[]) => `    def Cube "${name}"
    {
        double size = 1
        double3 xformOp:translate = (${t.join(", ")})
        float3 xformOp:scale = (${s.join(", ")})
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:scale"]
    }
`;
  const cameras = cameraPositions(c.cameras).map((p, i) => `    def Camera "Camera_${i + 1}"
    {
        double3 xformOp:translate = (${p.map((v) => Number(v.toFixed(3))).join(", ")})
        float3 xformOp:rotateXYZ = (-90, 0, 0)
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateXYZ"]
    }
`);
  return `#usda 1.0
(
    defaultPrim = "Cell"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Cell"
{
${box("Floor", [0, -0.05, 0], [10, 0.1, 6])}${box("Conveyor", [0, 0.6, 0], [BELT.length, 0.2, 0.9])}${box("RobotBase", [BELT.pickX, 0.3, -1.3], [0.6, 0.6, 0.6])}${box("EdgeComputer", [-3.6, 0.7, -2], [0.8, 1.4, 0.6])}${box("ProximitySensor", [BELT.pickX, 0.85, 0.6], [0.12, 0.3, 0.12])}${cameras.join("")}}
`;
}
