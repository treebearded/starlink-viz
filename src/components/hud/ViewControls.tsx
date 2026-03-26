'use client';

import { setSimulationScale } from '@/lib/sim-time';
import { useAppStore } from '@/stores/app-store';

export default function ViewControls() {
  const autoRotate = useAppStore((s) => s.autoRotate);
  const setAutoRotate = useAppStore((s) => s.setAutoRotate);
  const focusDish = useAppStore((s) => s.focusDish);
  const speedup10x = useAppStore((s) => s.speedup10x);
  const setSpeedup10x = useAppStore((s) => s.setSpeedup10x);
  const hideAisVessels = useAppStore((s) => s.hideAisVessels);
  const setHideAisVessels = useAppStore((s) => s.setHideAisVessels);
  const followMaritimeDetections = useAppStore((s) => s.followMaritimeDetections);
  const setFollowMaritimeDetections = useAppStore((s) => s.setFollowMaritimeDetections);

  const toggleSpeed = () => {
    const next = !speedup10x;
    setSpeedup10x(next);
    setSimulationScale(next ? 10 : 1);
  };

  return (
    <div className="hud-panel p-3 w-[280px]">
      <div className="text-[10px] uppercase tracking-[0.15em] text-cyan-400/60 mb-2">
        Controls
      </div>

      {/* 1x/10x speed toggle */}
      <button
        onClick={toggleSpeed}
        className="flex items-center gap-2 w-full text-left mb-2 group"
      >
        <div
          className={`w-7 h-3.5 rounded-full transition-colors duration-200 flex items-center ${
            speedup10x ? 'bg-yellow-500/40 justify-end' : 'bg-cyan-500/35 justify-start'
          }`}
        >
          <div
            className={`w-2.5 h-2.5 rounded-full mx-0.5 transition-colors duration-200 ${
              speedup10x ? 'bg-yellow-400' : 'bg-cyan-400'
            }`}
          />
        </div>
        <div>
          <span className="text-[11px] text-white/70 group-hover:text-white/90 transition-colors">
            {speedup10x ? '10x Simulation Speed' : '1x Simulation Speed'}
          </span>
          <div className="text-[9px] text-white/45 leading-tight">
            Accelerates orbital motion, scanner passes, and vessel tracks
          </div>
        </div>
      </button>

      {/* Hide cooperative AIS traffic */}
      <button
        onClick={() => setHideAisVessels(!hideAisVessels)}
        className="flex items-center gap-2 w-full text-left mb-2 group"
      >
        <div
          className={`w-7 h-3.5 rounded-full transition-colors duration-200 flex items-center ${
            hideAisVessels ? 'bg-amber-500/40 justify-end' : 'bg-cyan-500/35 justify-start'
          }`}
        >
          <div
            className={`w-2.5 h-2.5 rounded-full mx-0.5 transition-colors duration-200 ${
              hideAisVessels ? 'bg-amber-400' : 'bg-cyan-400'
            }`}
          />
        </div>
        <div>
          <span className="text-[11px] text-white/70 group-hover:text-white/90 transition-colors">
            Hide AIS traffic
          </span>
          <div className="text-[9px] text-white/45 leading-tight">
            Dark vessels still appear after detection
          </div>
        </div>
      </button>

      {/* Maritime camera follow (optional) */}
      <button
        onClick={() => setFollowMaritimeDetections(!followMaritimeDetections)}
        className="flex items-center gap-2 w-full text-left mb-2 group"
      >
        <div
          className={`w-7 h-3.5 rounded-full transition-colors duration-200 flex items-center ${
            followMaritimeDetections ? 'bg-fuchsia-500/40 justify-end' : 'bg-cyan-500/35 justify-start'
          }`}
        >
          <div
            className={`w-2.5 h-2.5 rounded-full mx-0.5 transition-colors duration-200 ${
              followMaritimeDetections ? 'bg-fuchsia-400' : 'bg-cyan-400'
            }`}
          />
        </div>
        <div>
          <span className="text-[11px] text-white/70 group-hover:text-white/90 transition-colors">
            Follow dark detections
          </span>
          <div className="text-[9px] text-white/45 leading-tight">
            Orbit the globe to the vessel side and rotate; stops when none under the beam
          </div>
        </div>
      </button>

      {/* Auto-rotate toggle */}
      <button
        onClick={() => setAutoRotate(!autoRotate)}
        className="flex items-center gap-2 w-full text-left mb-2 group"
      >
        <div
          className={`w-7 h-3.5 rounded-full transition-colors duration-200 flex items-center ${
            autoRotate ? 'bg-cyan-500/40 justify-end' : 'bg-white/10 justify-start'
          }`}
        >
          <div
            className={`w-2.5 h-2.5 rounded-full mx-0.5 transition-colors duration-200 ${
              autoRotate ? 'bg-cyan-400' : 'bg-white/40'
            }`}
          />
        </div>
        <div>
          <span className="text-[11px] text-white/70 group-hover:text-white/90 transition-colors">
            Rotate
          </span>
          <div className="text-[9px] text-white/45 leading-tight">Auto-rotate the globe</div>
        </div>
      </button>

      <hr className="hud-divider my-2" />

      {/* Focus Kongsberg / mission control */}
      <button
        onClick={focusDish}
        className="flex items-center gap-2 w-full text-left group"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="text-cyan-400/60 group-hover:text-cyan-400 transition-colors"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
        </svg>
        <div>
          <span className="text-[11px] text-white/70 group-hover:text-white/90 transition-colors">
            Center on Kongsberg
          </span>
          <div className="text-[9px] text-white/45 leading-tight">Pan camera to Kongsberg (mission control)</div>
        </div>
      </button>
      <hr className="hud-divider my-2" />

      {/* Interaction legend */}
      <div className="space-y-1 text-[10px] text-white/40">
        <div className="flex justify-between">
          <span>Drag</span><span>Rotate</span>
        </div>
        <div className="flex justify-between">
          <span>Scroll</span><span>Zoom</span>
        </div>
        <div className="flex justify-between">
          <span>Double-click</span><span>Focus</span>
        </div>
      </div>
    </div>
  );
}
