// LOD « anneau » pour PC faibles : près de la caméra, maillages instanciés détaillés remplis dynamiquement ;
// au-delà, un seul maillage fusionné par carré (1 appel de rendu) dont les objets proches sont escamotés dans le
// vertex shader (centre d'objet < uNearR de uNearC) -> aucun doublon ni trou à la frontière.
import * as THREE from 'three';

// Fusion de géométries transformées (indexées ou non) -> position, normal, color (couleur de sommet × couleur d'objet), aCenter
export function bakeMerged(items, geoOf, matrixOf, colorOf) {
  let nv = 0, ni = 0;
  for (const it of items) { const g = geoOf(it); nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), CT = new Float32Array(nv * 2);
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(); let ov = 0, oi = 0;
  for (const it of items) {
    const g = geoOf(it), m = matrixOf(it), c = colorOf(it), n = g.attributes.position.count;
    nm.getNormalMatrix(m);
    const pa = g.attributes.position, na = g.attributes.normal, ca = g.attributes.color;
    const cx = m.elements[12], cz = m.elements[14];
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(m); P.set([v.x, v.y, v.z], (ov + i) * 3);
      if (na) { v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], (ov + i) * 3); }
      const r = ca ? ca.getX(i) : 1, gg = ca ? ca.getY(i) : 1, b = ca ? ca.getZ(i) : 1;
      C.set([r * c.r, gg * c.g, b * c.b], (ov + i) * 3); CT.set([cx, cz], (ov + i) * 2);
    }
    if (g.index) { const ix = g.index.array; for (let k = 0; k < ix.length; k++) I[oi + k] = ix[k] + ov; oi += ix.length; }
    else { for (let k = 0; k < n; k++) I[oi + k] = ov + k; oi += n; }
    ov += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.setAttribute('aCenter', new THREE.BufferAttribute(CT, 2));
  out.setIndex(new THREE.BufferAttribute(I, 1)); out.computeBoundingSphere();
  return out;
}

// Ajoute l'escamotage « proche » à un matériau (après son éventuel onBeforeCompile)
export function withNearCollapse(mat, U, key) {
  const ob = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob(sh, r);
    sh.uniforms.uNearC = U.c; sh.uniforms.uNearR = U.r;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCenter; uniform vec2 uNearC; uniform float uNearR;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  if (distance(aCenter, uNearC) < uNearR) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);');
  };
  const k0 = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => `${k0}|near:${key}`;
  return mat;
}

export const nearUniforms = () => ({ c: { value: new THREE.Vector2(1e9, 1e9) }, r: { value: 0 } });
