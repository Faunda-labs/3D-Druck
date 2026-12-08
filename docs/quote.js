/* Schichthaus Kostenvoranschlag: liest STL im Browser (Datei verlässt das Gerät nicht)
   und schätzt Gewicht, Druckzeit und Richtpreis. Unverbindliche Schätzung,
   verbindlich ist der Preis nach unserer eigenen Prüfung der Datei. */
(function (root) {
  "use strict";

  const MATS = {
    PLA:  { rate: 0.09, dens: 1.24, flow: 13.8 }, // flow = mittlerer Durchsatz mm³/s (P2S), kalibriert 08.12.2026 mit Bambu-Studio-Slices:
    PETG: { rate: 0.10, dens: 1.27, flow: 10.3 }, // Espresso-Station PLA 258 g / 5,0 h, PETG 252 g / 6,4 h
    ASA:  { rate: 0.12, dens: 1.07, flow: 10.3 }
  };
  const BED = 256;            // mm Bauraum je Achse (Bambu Lab P2S)
  const LAYER = 0.2;          // mm
  const MAX_TRI = 3000000;

  // STL (binär oder ASCII) -> Float32Array mit 9 Werten je Dreieck
  function parseSTL(buf) {
    const dv = new DataView(buf);
    if (buf.byteLength >= 84) {
      const n = dv.getUint32(80, true);
      if (84 + n * 50 === buf.byteLength) {
        if (n > MAX_TRI) throw new Error("Datei hat zu viele Dreiecke");
        const out = new Float32Array(n * 9);
        for (let i = 0; i < n; i++) {
          const o = 84 + i * 50 + 12;
          for (let k = 0; k < 9; k++) out[i * 9 + k] = dv.getFloat32(o + k * 4, true);
        }
        return out;
      }
    }
    const txt = new TextDecoder().decode(new Uint8Array(buf));
    if (!/^\s*solid/i.test(txt) || !/vertex/i.test(txt)) throw new Error("Keine gültige STL-Datei");
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi, v = [];
    let m;
    while ((m = re.exec(txt))) {
      v.push(+m[1], +m[2], +m[3]);
      if (v.length > MAX_TRI * 9) throw new Error("Datei hat zu viele Dreiecke");
    }
    if (!v.length || v.length % 9) throw new Error("STL unvollständig");
    return Float32Array.from(v);
  }

  // Geometrie-Kennzahlen in mm / mm² / mm³
  function measure(t) {
    const n = t.length / 9;
    let vol = 0, area = 0, ovArea = 0, ovH = 0;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const o = i * 9;
      const ax = t[o], ay = t[o + 1], az = t[o + 2], bx = t[o + 3], by = t[o + 4], bz = t[o + 5], cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
      for (let k = 0; k < 3; k++) {
        for (let j = 0; j < 3; j++) {
          const c = t[o + k * 3 + j];
          if (!isFinite(c)) throw new Error("Datei enthält ungültige Werte");
          if (c < mn[j]) mn[j] = c;
          if (c > mx[j]) mx[j] = c;
        }
      }
      vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz), a = len / 2;
      area += a;
      if (len > 0 && nz / len < -0.75) { // nach unten zeigende Fläche (45° zählt nicht)
        ovArea += a;
        ovH += a * ((az + bz + cz) / 3);
      }
    }
    return { n, vol: Math.abs(vol), area, size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], min: mn, ovArea, ovH };
  }

  // Schätzung. opts: {mat, count}
  function estimate(g, opts) {
    const mat = MATS[opts.mat] || MATS.PLA, count = Math.max(1, Math.min(200, opts.count | 0 || 1));
    const warn = [];
    const vol = g.vol, size = g.size;
    if (!(vol > 0)) throw new Error("Das Modell hat kein Volumen (Datei nicht geschlossen?)");
    if (g.n < 4) throw new Error("Zu wenige Flächen");
    const maxS = Math.max(size[0], size[1]);
    if (maxS > BED || size[2] > BED) warn.push("Das Teil ist größer als unser Bauraum (256 mm). Wir teilen es in Einzelteile, wenn sich die Teile fest verbinden lassen (Zapfen, Steckverbindung oder Klebefläche), oder liefern es als Einzelteile. Der Aufwand kommt zum Preis dazu, das Angebot nennt ihn vor dem Druck.");
    if (maxS < 3 && size[2] < 3) warn.push("Das Teil ist sehr klein. Prüfe, ob die Datei in Millimetern ist.");
    if (maxS > 1000) warn.push("Das Teil ist riesig. Prüfe, ob die Datei in Millimetern ist.");
    // Wände, Boden, Deckel ≈ 0,8 mm Haut (Bambu-Standard 2 Wände), Rest 15 % Füllung – kalibriert 08.12.2026
    const shell = Math.min(vol, g.area * 0.8);
    const inner = vol - shell;
    let ext = shell + 0.15 * inner;
    // Stützen grob: Fläche nach unten über dem Druckbett
    const ovMeanH = g.ovArea > 0 ? (g.ovH / g.ovArea - g.min[2]) : 0;
    const support = g.ovArea > 20 && ovMeanH > 1 ? Math.min(0.15 * g.ovArea * ovMeanH, vol) : 0;
    if (support > 0.1 * ext) warn.push("Das Teil braucht vermutlich Stützmaterial. Das erhöht Preis und Zeit.");
    ext += support;
    ext *= 1.05; // Randlinie, Reinigung
    const grams = ext / 1000 * mat.dens;
    const layers = size[2] / LAYER;
    const hours = (ext / mat.flow / 3600 + layers * 6 / 3600 + 0.1);
    // Untergrenze: sehr hohe/dünne Teile werden nicht schneller als ihre Schichtzeit
    const hoursF = Math.max(hours, layers * 10 / 3600);
    const price = Math.max(9.90, 3.50 + count * (grams * mat.rate + hoursF * 0.90));
    return {
      grams: grams, hours: hoursF, count: count, price: price,
      low: price * 0.8, high: price * 1.35,
      warn: warn, supportsLikely: support > 0.1 * ext
    };
  }

  const api = { parseSTL: parseSTL, measure: measure, estimate: estimate, MATS: MATS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SchichtQuote = api;
})(typeof window !== "undefined" ? window : globalThis);
