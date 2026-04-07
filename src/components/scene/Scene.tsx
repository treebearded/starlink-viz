'use client';

import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import Globe from './Globe';
import Atmosphere from './Atmosphere';
import SceneSetup from './SceneSetup';
import Satellites from './Satellites';
import SatelliteTrails from './SatelliteTrails';
import ScannerSwath from './ScannerSwath';
import DemoMaritimeLayer from './DemoMaritimeLayer';
import DishMarker from './DishMarker';
import GroundStations from './GroundStations';
import GroundStationLinks from './GroundStationLinks';
import SatelliteDownlinkBeams from './SatelliteDownlinkBeams';
import ConnectionBeam from './ConnectionBeam';
import FiberBackhaul from './FiberBackhaul';
import Thor7Backhaul from './Thor7Backhaul';
import SatelliteTooltip from './SatelliteTooltip';
import GpsSatellites from './GpsSatellites';
import Sun from './Sun';
import Moon from './Moon';

export default function Scene() {
  return (
    <Canvas
      camera={{ position: [0, 0, 3], fov: 45 }}
      style={{ width: '100vw', height: '100vh' }}
      gl={{ antialias: true }}
      scene={{ background: new THREE.Color('#0a0e1a') }}
    >
      <Globe />
      <Atmosphere />
      <Sun />
      <Moon />
      <Satellites />
      <SatelliteTrails />
      <ScannerSwath />
      <DemoMaritimeLayer />
      <GpsSatellites />
      <DishMarker />
      <GroundStations />
      <GroundStationLinks />
      <SatelliteDownlinkBeams />
      <FiberBackhaul />
      <Thor7Backhaul />
      <ConnectionBeam />
      <SatelliteTooltip />
      <SceneSetup />
    </Canvas>
  );
}
