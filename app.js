(() => {
  const { FORMATS, detect } = WPFormats;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const FT = 3.28084;

  let wps = [], sources = [], baseName = "waypoints", selFmt = "cup", markers = [];
  const EXT_RE = /(\.(gpx|wpt|cup|kml|dat|csv|geojson|json|txt|xml))+$/i;

  // ---------- map ----------
  const map = L.map("map", { zoomControl: false, worldCopyJump: true }).setView([30, 10], 3);
  L.control.zoom({ position: "topright" }).addTo(map);
  const dark = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", { maxZoom: 19, subdomains: "abcd", attribution: "© OpenStreetMap © CARTO" });
  const topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "© OpenStreetMap, SRTM · OpenTopoMap" });
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Esri World Imagery" });
  dark.addTo(map);

  // Live cloud layers from RainViewer (no API key); populated on first show
  function rainviewerLayer(kind) {
    const group = L.layerGroup();
    let loaded = false;
    group.on("add", async () => {
      if (loaded) return;
      try {
        const j = await (await fetch("https://api.rainviewer.com/public/weather-maps.json")).json();
        const frames = kind === "radar" ? j.radar.past : j.satellite.infrared;
        const f = frames[frames.length - 1];
        const url = kind === "radar" ? `${j.host}${f.path}/256/{z}/{x}/{y}/6/1_1.png` : `${j.host}${f.path}/256/{z}/{x}/{y}/0/0_0.png`;
        group.addLayer(L.tileLayer(url, { opacity: kind === "radar" ? 0.7 : 0.6, maxNativeZoom: 7, maxZoom: 19, attribution: "RainViewer" }));
        loaded = true;
      } catch { $("msg").textContent = "Couldn't load live cloud layer (offline?)."; }
    });
    return group;
  }
  L.control.layers({ "Dark": dark, "Terrain": topo, "Satellite": sat },
    { "☁ Cloud cover (infrared satellite)": rainviewerLayer("sat"), "🌧 Rain radar": rainviewerLayer("radar") },
    { position: "topright", collapsed: true }).addTo(map);

  // ---------- cloud forecast for a waypoint (Open-Meteo, no key) ----------
  async function cloudInfo(w, box) {
    box.innerHTML = '<p class="muted">Fetching cloud forecast…</p>';
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}` +
        `&current=temperature_2m,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m` +
        `&hourly=cloud_cover&forecast_days=1&timezone=auto&wind_speed_unit=kmh`;
      const j = await (await fetch(u)).json();
      const c = j.current, ground = w.ele ?? j.elevation ?? 0;
      const agl = Math.max(0, Math.round(125 * (c.temperature_2m - c.dew_point_2m) / 10) * 10);
      const bar = (label, v) => `<div class="kv"><span>${label}</span><b>${v}%</b></div><div class="bar"><i style="width:${v}%"></i></div>`;
      const tl = j.hourly.cloud_cover.map((v, i) => `<i title="${i}:00 ${v}%" style="height:${Math.max(v, 4)}%"></i>`).join("");
      box.innerHTML = `<div class="base">☁ Base ≈ ${Math.round(ground + agl)} m <span class="muted">(${Math.round((ground + agl) * FT)} ft)</span></div>
        <div class="muted">${agl} m above this point · estimate from temp − dew point</div>
        ${bar("Low cloud", c.cloud_cover_low)}${bar("Mid cloud", c.cloud_cover_mid)}${bar("High cloud", c.cloud_cover_high)}
        <div class="kv"><span>Temp / dew point</span><b>${c.temperature_2m}° / ${c.dew_point_2m}°C</b></div>
        <div class="kv"><span>Wind</span><b>${Math.round(c.wind_speed_10m)} km/h @ ${c.wind_direction_10m}°</b></div>
        <div class="timeline">${tl}</div><div class="legend"><span>00:00</span><span>cloud cover today</span><span>23:00</span></div>`;
    } catch { box.innerHTML = '<p class="muted">Cloud forecast unavailable (offline?).</p>'; }
  }

  function popupHtml(w, i) {
    return `<div class="pop"><h4>${esc(w.name || "(unnamed)")}</h4>
      <p class="muted">${w.lat.toFixed(5)}, ${w.lon.toFixed(5)}${w.ele != null ? ` · ${Math.round(w.ele)} m / ${Math.round(w.ele * FT)} ft` : ""}</p>
      ${w.desc ? `<p>${esc(w.desc)}</p>` : ""}
      <div class="cloudbox" data-i="${i}"><button type="button">☁ Cloud forecast</button></div></div>`;
  }
  map.on("popupopen", e => {
    const box = e.popup.getElement().querySelector(".cloudbox");
    if (box) box.querySelector("button").onclick = () => cloudInfo(wps[+box.dataset.i], box);
  });

  // ---------- data ----------
  function render() {
    markers.forEach(m => m.remove()); markers = [];
    const has = wps.length > 0;
    document.body.classList.toggle("empty", !has);
    $("results").hidden = !has;
    $("dropTitle").textContent = has ? "Add more waypoints" : "Drop waypoint files";
    $("dropHint").textContent = has ? "Files are merged with the ones already loaded" : "or tap to choose · GPX, WPT, CUP, KML, DAT, CSV, GeoJSON";
    if (!has) return;
    map.invalidateSize();
    wps.forEach((w, i) => {
      const m = L.marker([w.lat, w.lon], { icon: L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [16, 16] }), title: w.name })
        .bindPopup(() => popupHtml(w, i))
        .bindTooltip(`<span class="lbl">${esc(w.name)}</span>`, { permanent: true, direction: "right", className: "wl", offset: [8, 0] })
        .addTo(map);
      markers.push(m);
    });
    map.fitBounds(L.latLngBounds(wps.map(w => [w.lat, w.lon])), { padding: [50, 50], maxZoom: 13 });
    updateLabels();
    $("count").textContent = wps.length;
    $("sources").textContent = sources.join(" · ");
    renderChips(); renderList(); updatePreview();
  }

  // Labels fade in once the visible map is about 20 km wide or less
  function updateLabels() {
    const b = map.getBounds(), c = b.getCenter();
    const widthKm = map.distance([c.lat, b.getWest()], [c.lat, b.getEast()]) / 1000;
    $("map").classList.toggle("show-labels", widthKm <= 20);
  }
  map.on("zoomend moveend", updateLabels);

  function renderList() {
    const q = $("search").value.trim().toLowerCase();
    $("list").innerHTML = wps.map((w, i) => ({ w, i })).filter(({ w }) => !q || (w.name + " " + w.desc).toLowerCase().includes(q))
      .map(({ w, i }) => `<li data-i="${i}"><span>${esc(w.name || "(unnamed)")}</span><em>${w.ele != null ? Math.round(w.ele) + " m" : ""}</em></li>`).join("");
  }

  function renderChips() {
    $("formats").innerHTML = Object.entries(FORMATS).map(([id, f]) => {
      const [main, ...rest] = f.label.split(" (");
      return `<button class="chip ${id === selFmt ? "sel" : ""}" data-id="${id}"><b>${esc(main)} <small>.${f.ext}</small></b><span>${esc(rest.join(" (").replace(/\)$/, ""))}</span></button>`;
    }).join("");
    $("download").textContent = `⬇ Download as ${FORMATS[selFmt].label.split(" (")[0]} (.${FORMATS[selFmt].ext})`;
  }
  function outputFor(id) { return FORMATS[id].write(wps); }
  function updatePreview() { $("preview").value = wps.length ? outputFor(selFmt) : ""; }
  function download(id) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([outputFor(id)], { type: "text/plain;charset=utf-8" }));
    a.download = baseName + "." + FORMATS[id].ext;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function loadFiles(files) {
    $("msg").textContent = "";
    for (const f of files) {
      try {
        const text = await f.text();
        const id = detect(text, f.name);
        const got = FORMATS[id].parse(text);
        if (!got.length) throw new Error("no waypoints found");
        if (!wps.length) baseName = f.name.replace(EXT_RE, "") || "waypoints";
        else baseName = "waypoints";
        wps = wps.concat(got);
        sources.push(`${f.name}: ${FORMATS[id].label.split(" (")[0]} (${got.length})`);
      } catch (e) { $("msg").textContent = `${f.name}: ${e.message}`; }
    }
    render();
  }

  // ---------- events ----------
  const drop = $("drop");
  $("file").onchange = e => { loadFiles([...e.target.files]); e.target.value = ""; };
  drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } };
  ["dragover", "dragenter"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); loadFiles([...e.dataTransfer.files]); });
  document.addEventListener("dragover", e => e.preventDefault());
  document.addEventListener("drop", e => { e.preventDefault(); if (e.target !== drop && !drop.contains(e.target)) loadFiles([...e.dataTransfer.files]); });

  $("formats").onclick = e => {
    const c = e.target.closest(".chip"); if (!c) return;
    selFmt = c.dataset.id; renderChips(); updatePreview();
  };
  $("download").onclick = () => download(selFmt);
  $("copy").onclick = () => navigator.clipboard && navigator.clipboard.writeText($("preview").value);
  $("clear").onclick = () => {
    if (!confirm(`Clear all ${wps.length} loaded waypoints? This can't be undone.`)) return;
    wps = []; sources = []; render();
  };
  $("search").oninput = renderList;
  $("list").onclick = e => {
    const li = e.target.closest("li"); if (!li) return;
    const i = +li.dataset.i;
    map.flyTo([wps[i].lat, wps[i].lon], Math.max(map.getZoom(), 12), { duration: 0.8 });
    markers[i].openPopup();
    $("panel").classList.remove("open");
  };
  $("handle").onclick = () => $("panel").classList.toggle("open");
})();
