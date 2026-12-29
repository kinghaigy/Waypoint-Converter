/* Waypoint formats used by hang gliding / paragliding instruments and software.
   Internal waypoint: { name, code, lat, lon, ele (metres|null), desc, style, country, rwdir, rwlen, freq } */
(function (root) {
  const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const unesc = s => String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
  const oneLine = s => String(s ?? "").replace(/[\r\n]+/g, " ");
  const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };
  const FT = 0.3048;
  const lines = t => t.replace(/^\uFEFF/, "").split(/\r?\n/);

  // --- coordinate helpers ---
  function dmsParts(v) { // -> {d, m} with m rounded to 3 decimals
    v = Math.abs(v);
    let d = Math.floor(v), m = +((v - d) * 60).toFixed(3);
    if (m >= 60) { d++; m = 0; }
    return { d, m };
  }
  function toDDM(v, isLat) { // CUP style DDMM.mmmH
    const { d, m } = dmsParts(v);
    return String(d).padStart(isLat ? 2 : 3, "0") + m.toFixed(3).padStart(6, "0") + (isLat ? (v < 0 ? "S" : "N") : (v < 0 ? "W" : "E"));
  }
  function toColonDDM(v, isLat) { // DD:MM.mmmH (WinPilot/Cambridge decimal minutes, ~1.85m step)
    const { d, m } = dmsParts(v);
    return String(d).padStart(isLat ? 2 : 3, "0") + ":" + m.toFixed(3).padStart(6, "0") + (isLat ? (v < 0 ? "S" : "N") : (v < 0 ? "W" : "E"));
  }
  function toGeoDMS(v, isLat) { // H DD MM SS.ss ($FormatGEO, ~0.3m step)
    const h = isLat ? (v < 0 ? "S" : "N") : (v < 0 ? "W" : "E");
    let tot = Math.round(Math.abs(v) * 360000) / 100;
    const d = Math.floor(tot / 3600), m = Math.floor(tot % 3600 / 60), s = (tot % 60).toFixed(2).padStart(5, "0");
    return h + " " + String(d).padStart(isLat ? 2 : 3, " ") + " " + String(m).padStart(2, "0") + " " + s;
  }
  // Parses "DDMM.mmmN", "DD:MM:SS N", "DD:MM.mmmN", "45.5°N", "N45.5", "-45.5"
  function parseCoord(str) {
    str = String(str).trim();
    const hemi = (str.match(/[NSEW]/i) || [""])[0].toUpperCase();
    const sign = (hemi === "S" || hemi === "W" || str.startsWith("-")) ? -1 : 1;
    const body = str.replace(/[NSEW°'"]/gi, " ").replace(/^-/, "").trim();
    if (body.includes(":")) {
      const p = body.split(/[:\s]+/).map(Number);
      return sign * (p[0] + (p[1] || 0) / 60 + (p[2] || 0) / 3600);
    }
    return sign * parseFloat(body);
  }

  // --- CSV helpers ---
  function splitCSV(line) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  const qcsv = s => '"' + oneLine(s).replace(/"/g, "'") + '"';

  const F = {};

  // ---------- GPX ----------
  F.gpx = {
    label: "GPX (Garmin, Flymaster, Skytraxx, XCTrack…)", ext: "gpx",
    parse(text) {
      const out = [];
      const re = /<wpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/gi;
      let m;
      while ((m = re.exec(text))) {
        const lat = num((/\blat\s*=\s*["']([^"']+)["']/i.exec(m[1]) || [])[1]);
        const lon = num((/\blon\s*=\s*["']([^"']+)["']/i.exec(m[1]) || [])[1]);
        if (lat == null || lon == null) continue;
        const body = m[2] || "";
        const tag = t => { const r = new RegExp("<" + t + "\\b[^>]*>([\\s\\S]*?)</" + t + ">", "i").exec(body); return r ? unesc(r[1]) : ""; };
        out.push({ name: tag("name"), lat, lon, ele: num(tag("ele")), desc: tag("desc") || tag("cmt") });
      }
      if (!out.length && !/<gpx\b/i.test(text)) throw new Error("Not a GPX file.");
      return out;
    },
    write(w) {
      const rows = w.map(p => `  <wpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">\n` +
        (p.ele != null ? `    <ele>${p.ele.toFixed(1)}</ele>\n` : "") +
        `    <name>${esc(p.name)}</name>\n` + (p.desc ? `    <desc>${esc(p.desc)}</desc>\n` : "") + `  </wpt>`);
      return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Waypoint Converter" xmlns="http://www.topografix.com/GPX/1/1">\n${rows.join("\n")}\n</gpx>\n`;
    }
  };

  // ---------- KML ----------
  F.kml = {
    label: "KML (Google Earth)", ext: "kml",
    parse(text) {
      const out = [];
      const re = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
      let m;
      while ((m = re.exec(text))) {
        const c = /<Point\b[\s\S]*?<coordinates>([^<]+)<\/coordinates>/i.exec(m[1]);
        if (!c) continue;
        const [lon, lat, ele] = c[1].trim().split(/[,\s]+/).map(num);
        if (lat == null || lon == null) continue;
        const tag = t => { const r = new RegExp("<" + t + "\\b[^>]*>([\\s\\S]*?)</" + t + ">", "i").exec(m[1]); return r ? unesc(r[1]) : ""; };
        out.push({ name: tag("name"), lat, lon, ele: ele != null ? ele : null, desc: tag("description") });
      }
      if (!out.length && !/<kml\b/i.test(text)) throw new Error("Not a KML file.");
      return out;
    },
    write(w) {
      const rows = w.map(p => `    <Placemark><name>${esc(p.name)}</name>` + (p.desc ? `<description>${esc(p.desc)}</description>` : "") +
        `<Point><coordinates>${p.lon.toFixed(6)},${p.lat.toFixed(6)},${(p.ele ?? 0).toFixed(1)}</coordinates></Point></Placemark>`);
      return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n${rows.join("\n")}\n  </Document>\n</kml>\n`;
    }
  };

  // ---------- GeoJSON ----------
  F.geojson = {
    label: "GeoJSON", ext: "geojson",
    parse(text) {
      let j; try { j = JSON.parse(text); } catch { throw new Error("Not a GeoJSON file."); }
      const feats = j.type === "FeatureCollection" ? j.features : j.type === "Feature" ? [j] : [];
      return feats.filter(f => f.geometry && f.geometry.type === "Point").map(f => {
        const [lon, lat, ele] = f.geometry.coordinates, pr = f.properties || {};
        return { name: pr.name || "", lat, lon, ele: ele != null ? ele : num(pr.ele), desc: pr.desc || pr.description || "" };
      });
    },
    write(w) {
      return JSON.stringify({
        type: "FeatureCollection", features: w.map(p => ({
          type: "Feature", properties: { name: p.name, desc: p.desc || "", ele: p.ele },
          geometry: { type: "Point", coordinates: p.ele != null ? [p.lon, p.lat, p.ele] : [p.lon, p.lat] }
        }))
      }, null, 1) + "\n";
    }
  };

  // ---------- Generic CSV ----------
  F.csv = {
    label: "CSV (name, lat, lon, elevation, description)", ext: "csv",
    parse(text) {
      const ls = lines(text).filter(l => l.trim());
      if (!ls.length) return [];
      const head = splitCSV(ls[0]).map(s => s.trim().toLowerCase());
      const idx = (...names) => head.findIndex(h => names.includes(h));
      const iN = idx("name", "title"), iLa = idx("lat", "latitude"), iLo = idx("lon", "lng", "long", "longitude");
      const iE = idx("elevation_m", "elevation", "ele", "alt", "altitude"), iD = idx("description", "desc", "comment");
      if (iLa < 0 || iLo < 0) throw new Error("CSV needs lat and lon columns.");
      return ls.slice(1).map(l => {
        const f = splitCSV(l);
        return { name: (f[iN] || "").trim(), lat: num(f[iLa]), lon: num(f[iLo]), ele: iE >= 0 ? num(f[iE]) : null, desc: iD >= 0 ? (f[iD] || "").trim() : "" };
      }).filter(p => p.lat != null && p.lon != null);
    },
    write(w) {
      return "name,lat,lon,elevation_m,description\r\n" + w.map(p =>
        [qcsv(p.name), p.lat.toFixed(6), p.lon.toFixed(6), p.ele == null ? "" : p.ele.toFixed(1), qcsv(p.desc)].join(",")).join("\r\n") + "\r\n";
    }
  };

  // ---------- SeeYou CUP ----------
  F.cup = {
    label: "SeeYou CUP (XCSoar, LK8000, Flymaster, XCTrack, Skytraxx…)", ext: "cup",
    parse(text) {
      const out = [];
      for (const l of lines(text)) {
        if (/^-+Related Tasks/i.test(l)) break;
        if (!l.trim() || /^name\s*,/i.test(l)) continue;
        const f = splitCSV(l);
        if (f.length < 6) continue;
        const lat = parseCupCoord(f[3]), lon = parseCupCoord(f[4]);
        if (isNaN(lat) || isNaN(lon)) continue;
        const e = /^(-?[\d.]+)\s*(m|ft)?/i.exec((f[5] || "").trim());
        out.push({
          name: f[0].trim(), code: f[1].trim(), country: f[2].trim(), lat, lon,
          ele: e ? (/ft/i.test(e[2] || "") ? +e[1] * FT : +e[1]) : null,
          style: parseInt(f[6]) || 1, rwdir: f[7] || "", rwlen: f[8] || "", freq: f[9] || "", desc: (f[10] || "").trim()
        });
      }
      return out;
    },
    write(w) {
      return "name,code,country,lat,lon,elev,style,rwdir,rwlen,freq,desc\r\n" + w.map(p => [
        qcsv(p.name), qcsv(p.code || p.name.replace(/\s+/g, "").slice(0, 8)), p.country || "",
        toDDM(p.lat, true), toDDM(p.lon, false), p.ele == null ? "" : p.ele.toFixed(1) + "m",
        p.style || 1, p.rwdir || "", p.rwlen || "", p.freq || "", qcsv(p.desc)].join(",")).join("\r\n") + "\r\n";
    }
  };
  function parseCupCoord(s) {
    s = s.trim();
    const m = /^(\d{2,3})(\d{2}\.\d+)([NSEW])$/i.exec(s);
    if (!m) return NaN;
    const v = +m[1] + +m[2] / 60;
    return /[SW]/i.test(m[3]) ? -v : v;
  }

  // ---------- OziExplorer WPT ----------
  F.ozi = {
    label: "OziExplorer WPT (Flymaster, Skytraxx, many GPS units)", ext: "wpt",
    parse(text) {
      const ls = lines(text);
      if (!/OziExplorer Waypoint File/i.test(ls[0] || "")) throw new Error("Not an OziExplorer WPT file.");
      const out = [];
      for (const l of ls.slice(4)) {
        if (!l.trim()) continue;
        const f = l.split(",").map(s => s.trim());
        const lat = num(f[2]), lon = num(f[3]);
        if (lat == null || lon == null) continue;
        const ft = num(f[14]);
        out.push({ name: f[1], lat, lon, ele: ft == null || ft <= -777 ? null : ft * FT, desc: f[10] || "" });
      }
      return out;
    },
    write(w) {
      const head = "OziExplorer Waypoint File Version 1.1\r\nWGS 84\r\nReserved 2\r\nReserved 3\r\n";
      return head + w.map((p, i) => [i + 1, oneLine(p.name).replace(/,/g, " "), p.lat.toFixed(6), p.lon.toFixed(6), "40000.0000000", 0, 1, 3, 0, 65535,
        oneLine(p.desc).replace(/,/g, " "), 0, 0, 0, p.ele == null ? -777 : Math.round(p.ele / FT), 6, 0, 17].join(",")).join("\r\n") + "\r\n";
    }
  };

  // ---------- CompeGPS WPT ----------
  F.compe = {
    label: "CompeGPS WPT (Flytec, Brauniger, Flymaster via GPSDump/CompeGPS)", ext: "wpt",
    parse(text) {
      const out = [];
      for (const l of lines(text)) {
        const m = /^W\s+(\S+)\s+\S\s+(\S+)\s+(\S+)\s+\S+\s+\S+\s+(\S+)\s*(.*)$/.exec(l);
        if (!m) continue;
        const lat = parseCoord(m[2]), lon = parseCoord(m[3]);
        if (isNaN(lat) || isNaN(lon)) continue;
        const alt = num(m[4]);
        out.push({ name: m[1], lat, lon, ele: alt == null || alt <= -9999 ? null : alt, desc: m[5].trim() });
      }
      return out;
    },
    write(w) {
      const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const d = new Date(), date = String(d.getUTCDate()).padStart(2, "0") + "-" + MON[d.getUTCMonth()] + "-" + String(d.getUTCFullYear()).slice(2) + " 00:00:00";
      const h = (v, lat) => Math.abs(v).toFixed(8) + "\u00B0" + (lat ? (v < 0 ? "S" : "N") : (v < 0 ? "W" : "E"));
      return "G  WGS 84\r\nU  1\r\n" + w.map(p => `W  ${oneLine(p.name).replace(/\s+/g, "_") || "WPT"} A ${h(p.lat, true)} ${h(p.lon, false)} ${date} ${(p.ele ?? -9999).toFixed(6)} ${oneLine(p.desc)}`.trimEnd()).join("\r\n") + "\r\n";
    }
  };

  // ---------- WinPilot / Cambridge DAT ----------
  F.winpilot = {
    label: "WinPilot / Cambridge DAT (XCSoar, LK8000, Naviter)", ext: "dat",
    parse(text) {
      const out = [];
      for (const l of lines(text)) {
        if (!l.trim() || l.startsWith("*")) continue;
        const f = l.split(",");
        if (f.length < 6 || !/^\d{1,3}:/.test(f[1].trim())) continue;
        const lat = parseCoord(f[1]), lon = parseCoord(f[2]);
        if (isNaN(lat) || isNaN(lon)) continue;
        const e = /^(-?[\d.]+)\s*(M|F)?/i.exec(f[3].trim());
        out.push({ name: f[5].trim(), lat, lon, ele: e ? (/F/i.test(e[2] || "") ? +e[1] * FT : +e[1]) : null, desc: f.slice(6).join(",").trim() });
      }
      return out;
    },
    write(w) {
      return w.map((p, i) => [i + 1, toColonDDM(p.lat, true), toColonDDM(p.lon, false), (p.ele == null ? 0 : Math.round(p.ele)) + "M", "T",
        oneLine(p.name).replace(/,/g, " "), oneLine(p.desc).replace(/,/g, " ")].join(",").replace(/,$/, "")).join("\r\n") + "\r\n";
    }
  };

  // ---------- FormatGEO WPT (GPSDump) ----------
  F.geo = {
    label: "FormatGEO WPT (GPSDump, Flytec, Bräuniger)", ext: "wpt",
    parse(text) {
      const out = [];
      for (const l of lines(text)) {
        const s = l.trim();
        if (!s || /^\$FormatGEO\b/i.test(s)) continue;
        const m = /^(\S+)\s+([NS])\s+(\d+)\s+(\d+)\s+([\d.]+)\s+([EW])\s+(\d+)\s+(\d+)\s+([\d.]+)(?:\s+(-?\d+(?:\.\d+)?))?(?:\s+(.*))?$/i.exec(s);
        if (!m) continue;
        const lat = (m[2].toUpperCase() === "S" ? -1 : 1) * (+m[3] + +m[4] / 60 + +m[5] / 3600);
        const lon = (m[6].toUpperCase() === "W" ? -1 : 1) * (+m[7] + +m[8] / 60 + +m[9] / 3600);
        if (isNaN(lat) || isNaN(lon)) continue;
        out.push({ name: m[1], lat, lon, ele: m[10] != null ? +m[10] : null, desc: (m[11] || "").trim() });
      }
      return out;
    },
    write(w) {
      return "$FormatGEO\r\n" + w.map(p => {
        const name = (oneLine(p.name).replace(/\s+/g, "_") || "WPT").padEnd(9);
        const ele = String(p.ele == null ? 0 : Math.round(p.ele)).padStart(5);
        const desc = oneLine(p.desc || p.name);
        return `${name} ${toGeoDMS(p.lat, true)}    ${toGeoDMS(p.lon, false)}  ${ele}  ${desc}`.trimEnd();
      }).join("\r\n") + "\r\n";
    }
  };

  function detect(text, filename) {
    const t = text.replace(/^\uFEFF/, "").trimStart(), name = (filename || "").toLowerCase();
    if (/^\$FormatGEO\b/i.test(t)) return "geo";
    if (/^OziExplorer Waypoint/i.test(t)) return "ozi";
    if (/^G\s+WGS/m.test(t.slice(0, 200)) || /^W\s+\S+\s+\S\s+[\d.]+\u00B0?[NS]/m.test(t)) return "compe";
    if (t[0] === "{") return "geojson";
    if (/<gpx\b/i.test(t)) return "gpx";
    if (/<kml\b/i.test(t)) return "kml";
    if (/^name\s*,\s*code\s*,/i.test(t) || name.endsWith(".cup")) return "cup";
    if (/^\d+,\d{1,3}:\d/m.test(t)) return "winpilot";
    return "csv";
  }

  const EXT_MAP = {
    gpx: ["gpx"], kml: ["kml"], geojson: ["geojson"], json: ["geojson"],
    cup: ["cup"], dat: ["winpilot"], wpt: ["ozi", "geo", "compe"],
    csv: ["csv"], txt: ["csv"], xml: ["gpx", "kml"]
  };
  const shortLabel = id => F[id].label.split(" (")[0];

  function parseAuto(text, filename) {
    const extM = /\.([a-z0-9]+)$/i.exec(filename || "");
    const ext = extM ? extM[1].toLowerCase() : "";
    const extIds = EXT_MAP[ext] || [];
    const detected = detect(text, filename);

    if (extIds.length) {
      const orderedExt = extIds.includes(detected) ? [detected, ...extIds.filter(x => x !== detected)] : extIds;
      for (const id of orderedExt) {
        try {
          const wps = F[id].parse(text);
          if (wps.length) return { id, wps, warning: null };
        } catch {}
      }
    } else {
      try {
        const wps = F[detected].parse(text);
        if (wps.length) return { id: detected, wps, warning: null };
      } catch {}
    }

    const tried = extIds[0] || detected;
    const candidates = [detected, ...Object.keys(F)].filter((id, i, a) => a.indexOf(id) === i && !extIds.includes(id));
    for (const id of candidates) {
      try {
        const wps = F[id].parse(text);
        if (wps.length) {
          return {
            id, wps,
            warning: `Tried to read as ${shortLabel(tried)}${ext ? ` (.${ext})` : ""} but matched ${shortLabel(id)}. Make sure all positions look correct.`
          };
        }
      } catch {}
    }
    throw new Error("No waypoints found in any supported format.");
  }

  function convert(text, filename, toId) {
    const { id: from, wps } = parseAuto(text, filename);
    return { from, wps, out: F[toId].write(wps) };
  }

  const api = { FORMATS: F, detect, parseAuto, convert, parseCoord };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WPFormats = api;
})(typeof window !== "undefined" ? window : globalThis);
