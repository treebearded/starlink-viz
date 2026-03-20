const fs = require('fs');
let code = fs.readFileSync('src/components/scene/ScannerSwath.tsx', 'utf8');

// remove the "if (now - lastTrailUpdateRef.current >= TRAIL_UPDATE_MS) {"
code = code.replace(
  /const now = performance\.now\(\);\n    if \(now - lastTrailUpdateRef\.current >= TRAIL_UPDATE_MS\) {\n      lastTrailUpdateRef\.current = now;\n      const currentMs = Date\.now\(\);/g,
  `const currentMs = Date.now();`
);

// find the closing brace of that block and remove it
// The block ends at:
//       for (let s = numSats; s < MAX_SATS; s++) {
//         swathMeshes[s].visible = false;
//       }
//     }
//   });
code = code.replace(
  /      for \(let s = numSats; s < MAX_SATS; s\+\+\) {\n        swathMeshes\[s\]\.visible = false;\n      }\n    }\n  }\);/g,
  `      for (let s = numSats; s < MAX_SATS; s++) {\n        swathMeshes[s].visible = false;\n      }\n  });`
);

fs.writeFileSync('src/components/scene/ScannerSwath.tsx', code);
