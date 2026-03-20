const fs = require('fs');
let code = fs.readFileSync('src/components/scene/SatelliteTrails.tsx', 'utf8');

code = code.replace(
  /const now = performance\.now\(\);\n    if \(now - lastUpdateRef\.current < TRAIL_UPDATE_MS\) return;\n    lastUpdateRef\.current = now;/g,
  ``
);

fs.writeFileSync('src/components/scene/SatelliteTrails.tsx', code);
