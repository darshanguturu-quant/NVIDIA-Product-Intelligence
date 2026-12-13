import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { BELT, armYaw, cameraPositions, partPositions, sensorTripped, type CellConfig } from "@/lib/twin";

const GREEN = "#76b900";

function Block({ at, size, color, emissive = 0 }: { at: [number, number, number]; size: [number, number, number]; color: string; emissive?: number }) {
  return (
    <mesh position={at}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} roughness={0.6} metalness={0.25} />
    </mesh>
  );
}

function Cell({ config, clock }: { config: CellConfig; clock: { current: number } }) {
  const parts = useRef<THREE.Group>(null), arm = useRef<THREE.Group>(null), elbow = useRef<THREE.Group>(null), lamp = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const t = clock.current;
    partPositions(t, config.speed).forEach((x, i) => { const m = parts.current?.children[i]; if (m) m.position.x = x; });
    const yaw = armYaw(t, config.speed);
    if (arm.current) arm.current.rotation.y = yaw;
    if (elbow.current) elbow.current.rotation.x = 0.5 + Math.abs(yaw) * 0.5;
    if (lamp.current) lamp.current.emissiveIntensity = sensorTripped(t, config.speed) ? 2 : 0.1;
  });
  return (
    <group>
      <Block at={[0, -0.05, 0]} size={[10, 0.1, 6]} color="#1b1d21" />
      <Block at={[0, 0.6, 0]} size={[BELT.length, 0.2, 0.9]} color="#3a3d45" />
      {[-3.6, -1.2, 1.2, 3.6].map((x) => <Block key={x} at={[x, 0.25, 0]} size={[0.12, 0.5, 0.8]} color="#2a2d33" />)}
      <group ref={parts}>
        {partPositions(0, config.speed).map((x, i) => (
          <mesh key={i} position={[x, 0.85, 0]}><boxGeometry args={[0.35, 0.3, 0.35]} /><meshStandardMaterial color="#c9a36a" roughness={0.8} /></mesh>
        ))}
      </group>
      {/* robot arm */}
      <Block at={[BELT.pickX, 0.3, -1.3]} size={[0.6, 0.6, 0.6]} color="#4b4f58" />
      <group ref={arm} position={[BELT.pickX, 0.6, -1.3]}>
        <Block at={[0, 0.5, 0]} size={[0.18, 1, 0.18]} color="#d4d4d8" />
        <group ref={elbow} position={[0, 1, 0]}>
          <Block at={[0, 0, 0.55]} size={[0.15, 0.15, 1.1]} color="#d4d4d8" />
          <Block at={[0, -0.12, 1.1]} size={[0.22, 0.16, 0.22]} color={GREEN} emissive={0.4} />
        </group>
      </group>
      {/* proximity sensor */}
      <mesh position={[BELT.pickX, 0.85, 0.6]}><boxGeometry args={[0.12, 0.3, 0.12]} /><meshStandardMaterial ref={lamp} color={GREEN} emissive={GREEN} /></mesh>
      {/* cameras with field-of-view cones */}
      {cameraPositions(config.cameras).map((p, i) => (
        <group key={i} position={p}>
          <Block at={[0, 0, 0]} size={[0.22, 0.14, 0.18]} color="#e4e4e7" />
          <mesh position={[0, -0.75, -p[2] * 0.4]} rotation={[p[2] * 0.3, 0, 0]}><coneGeometry args={[0.6, 1.5, 24, 1, true]} /><meshBasicMaterial color={GREEN} transparent opacity={0.09} depthWrite={false} /></mesh>
        </group>
      ))}
      {/* edge computer cabinet */}
      <Block at={[-3.6, 0.7, -2]} size={[0.8, 1.4, 0.6]} color="#23262c" />
      <Block at={[-3.6, 1.1, -1.69]} size={[0.6, 0.06, 0.02]} color={GREEN} emissive={1.2} />
    </group>
  );
}

/** Advances the shared clock only while running, so pause freezes the whole cell. */
function Ticker({ clock, running }: { clock: { current: number }; running: boolean }) {
  useFrame((_, dt) => { if (running) clock.current += Math.min(dt, 0.1); });
  return null;
}

export default function TwinScene({ config, clock, running }: { config: CellConfig; clock: { current: number }; running: boolean }) {
  return (
    <Canvas camera={{ position: [5.5, 4.6, 6], fov: 42 }} dpr={[1, 1.5]} onCreated={({ camera }) => camera.lookAt(0, 0.6, 0)}>
      <ambientLight intensity={0.9} />
      <directionalLight position={[4, 8, 3]} intensity={1.6} />
      <pointLight position={[-4, 3, -2]} intensity={8} color={GREEN} />
      <Ticker clock={clock} running={running} />
      <Cell config={config} clock={clock} />
    </Canvas>
  );
}
