'use client';

const ITEMS: { color: string; label: string; desc: string; opacity?: number }[] = [
  { color: '#00bbff', label: 'KDA satellite', desc: 'N3X constellation (ARVAKER)' },
  { color: '#dd55ff', label: 'KSAT visibility', desc: 'Satellite above min elevation from at least one gateway' },
  {
    color: '#ff3366',
    label: 'Active feeder',
    desc: 'Space-to-ground link in use for selected ARVAKER pass',
  },
  { color: '#66ccb3', label: 'Fiber backhaul', desc: 'Gateway → Kongsberg (except TrollSat)', opacity: 0.9 },
  { color: '#33ddaa', label: 'AIS vessel', desc: 'Visible cooperative traffic' },
  { color: '#7f1d1d', label: 'Dark vessel', desc: 'No AIS, detected by ARVAKER' },
  { color: '#ff9933', label: 'KSAT station', desc: 'Ground station' },
  { color: '#44ff44', label: 'GPS', desc: 'Navigation constellation (MEO)' },
  {
    color: '#9ee5ff',
    label: 'Thor-7 (GEO)',
    desc: 'Uplink from TrollSat',
    opacity: 0.95,
  },
];

export default function ColorLegend() {
  return (
    <div className="hud-panel p-3 w-[160px]">
      <div className="text-[10px] uppercase tracking-[0.15em] text-cyan-400/60 mb-2">
        Legend
      </div>
      <div className="space-y-1">
        {ITEMS.map(({ color, label, desc, opacity }) => (
          <div key={label} className="flex items-start gap-2">
            <div
              className="w-2 h-2 rounded-full flex-shrink-0 mt-[3px]"
              style={{ backgroundColor: color, opacity: opacity ?? 1, boxShadow: `0 0 4px ${color}80` }}
            />
            <div className="flex flex-col">
              <span className="text-[10px] text-white/60">{label}</span>
              <span className="text-[9px] text-white/45 leading-tight">{desc}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
