const TRAIL_POINTS = 100;
const indices = [];
for (let i = 0; i < TRAIL_POINTS - 1; i++) {
  const v0 = i * 3;
  const v1 = i * 3 + 1;
  const v2 = i * 3 + 2;
  const v3 = (i + 1) * 3;
  const v4 = (i + 1) * 3 + 1;
  const v5 = (i + 1) * 3 + 2;
  indices.push(v0, v1, v3);
  indices.push(v1, v4, v3);
  indices.push(v1, v2, v4);
  indices.push(v2, v5, v4);
}
console.log(indices.length);
