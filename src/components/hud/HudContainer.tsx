'use client';

import { useState } from 'react';
import { useAppStore } from '@/stores/app-store';
import ConstellationPanel from './ConstellationPanel';
import HandoffPanel from './HandoffPanel';
import EventLog from './EventLog';
import ViewControls from './ViewControls';
import ColorLegend from './ColorLegend';

export default function HudContainer() {
  const hudVisible = useAppStore((s) => s.hudVisible);
  const setHudVisible = useAppStore((s) => s.setHudVisible);
  const [mobilePanel, setMobilePanel] = useState<'none' | 'constellation' | 'controls'>('none');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div
      className="fixed inset-0 pointer-events-none z-10 p-4 md:p-6"
      style={{ fontFamily: "'JetBrains Mono', monospace" }}
    >
      {/* Desktop HUD toggle */}
      <button
        onClick={() => setHudVisible(!hudVisible)}
        className="hidden md:flex absolute top-4 right-4 md:top-6 md:right-6 pointer-events-auto z-20 w-8 h-8 items-center justify-center rounded bg-black/40 border border-white/10 hover:border-white/30 transition-colors text-white/50 hover:text-white/80"
        title={hudVisible ? 'Hide HUD' : 'Show HUD'}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          {hudVisible ? (
            <>
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </>
          ) : (
            <>
              <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
              <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </>
          )}
        </svg>
      </button>

      {/* Mobile interface menu (starts minimized) */}
      <div className="md:hidden absolute top-4 right-4 pointer-events-auto z-20">
        <button
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="w-8 h-8 flex items-center justify-center rounded bg-black/40 border border-white/10 hover:border-white/30 transition-colors text-white/60 hover:text-white/90"
          title="Open menu"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        {mobileMenuOpen && (
          <div className="mt-2 w-44 rounded border border-white/15 bg-black/80 backdrop-blur-sm p-1.5 space-y-1">
            <button
              onClick={() => {
                setMobilePanel('none');
                setMobileMenuOpen(false);
              }}
              className={`w-full text-left px-2 py-1.5 text-[11px] rounded transition-colors ${
                mobilePanel === 'none' ? 'bg-cyan-500/25 text-cyan-200' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              Minimized
            </button>
            <button
              onClick={() => {
                setMobilePanel('constellation');
                setMobileMenuOpen(false);
              }}
              className={`w-full text-left px-2 py-1.5 text-[11px] rounded transition-colors ${
                mobilePanel === 'constellation'
                  ? 'bg-cyan-500/25 text-cyan-200'
                  : 'text-white/75 hover:bg-white/10'
              }`}
            >
              KDA Constellation
            </button>
            <button
              onClick={() => {
                setMobilePanel('controls');
                setMobileMenuOpen(false);
              }}
              className={`w-full text-left px-2 py-1.5 text-[11px] rounded transition-colors ${
                mobilePanel === 'controls'
                  ? 'bg-cyan-500/25 text-cyan-200'
                  : 'text-white/75 hover:bg-white/10'
              }`}
            >
              Controls
            </button>
          </div>
        )}
      </div>

      {/* Mobile: one interface at a time */}
      {mobilePanel === 'constellation' && (
        <div className="md:hidden absolute top-4 left-4 pointer-events-auto space-y-2">
          <ConstellationPanel />
          <HandoffPanel />
        </div>
      )}
      {mobilePanel === 'controls' && (
        <div className="md:hidden absolute top-14 right-4 pointer-events-auto">
          <ViewControls />
        </div>
      )}

      {/* Use CSS visibility to hide HUD without unmounting, preserving component state */}
      <div className={`hidden md:block ${hudVisible ? '' : 'invisible'}`}>

        {/* Top-left: Constellation overview + Network info stacked */}
        <div className="absolute top-4 left-4 md:top-6 md:left-6 pointer-events-auto space-y-2">
          <ConstellationPanel />
          <HandoffPanel />
        </div>

        {/* Top-right: View controls (offset below toggle button) */}
        <div className="absolute top-14 right-4 md:top-16 md:right-6 pointer-events-auto">
          <ViewControls />
        </div>

        {/* Bottom-right: Color legend (hidden on small screens) */}
        <div className="hidden md:block absolute bottom-4 right-4 md:bottom-6 md:right-6 pointer-events-auto">
          <ColorLegend />
        </div>

        {/* Bottom-center: Event log (hidden on small screens) */}
        <div className="hidden sm:block absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-auto">
          <EventLog />
        </div>
      </div>
    </div>
  );
}
