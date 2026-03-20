const THREE = require('three');
const coneGeo = new THREE.ConeGeometry(1, 1, 32);
coneGeo.rotateX(-Math.PI / 2);
coneGeo.translate(0, 0, 0.5);
console.log(coneGeo.attributes.position.array.slice(0, 9));
