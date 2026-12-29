// Round-trip every format to every other format: node test.js
const { FORMATS: F, detect } = require("./formats.js");
const base = [
  { name: "Forbes", lat: -33.3645, lon: 148.01, ele: 220.1, desc: "Launch & landing <ok>" },
  { name: "Bright", lat: -36.7, lon: 146.96, ele: 1200, desc: "" },
  { name: "Alps", lat: 45.9239, lon: 6.868, ele: 3300.5, desc: "north east" },
];
const tol = { cup: 1e-4, winpilot: 3e-4 }; // DDM 0.001' ~ 1.7e-5 deg; DMS 1" ~ 2.8e-4 deg
let fail = 0;
for (const a of Object.keys(F)) for (const b of Object.keys(F)) {
  try {
    const t1 = F[a].write(base);
    if (detect(t1, "x." + F[a].ext) !== a && !(a === "compe" || a === "ozi" || a === "csv")) throw new Error("detect gave " + detect(t1));
    const w1 = F[a].parse(t1);
    const w2 = F[b].parse(F[b].write(w1));
    if (w2.length !== 3) throw new Error("count " + w2.length);
    w2.forEach((p, i) => {
      const e = Math.max(tol[a] || 1e-6, tol[b] || 1e-6) * 1.5 + 1e-6;
      if (Math.abs(p.lat - base[i].lat) > e || Math.abs(p.lon - base[i].lon) > e) throw new Error(`coord ${p.lat},${p.lon}`);
      if (p.ele != null && Math.abs(p.ele - base[i].ele) > 1.1) throw new Error(`ele ${p.ele}`);
      if (p.name.replace(/_/g, " ") !== base[i].name) throw new Error("name " + p.name);
    });
  } catch (e) { fail++; console.log(`FAIL ${a} -> ${b}: ${e.message}`); }
}
console.log(fail ? fail + " failures" : "all " + Object.keys(F).length ** 2 + " conversions OK");
process.exit(fail ? 1 : 0);
