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
  const dark = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, className: "dark-tiles", attribution: "© OpenStreetMap contributors" });
  const topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "© OpenStreetMap, SRTM · OpenTopoMap" });
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Esri World Imagery" });
  dark.addTo(map);

  L.control.layers({ "Dark": dark, "Terrain": topo, "Satellite": sat }, null, { position: "topright", collapsed: true }).addTo(map);

  function popupHtml(w) {
    return `<div class="pop"><h4>${esc(w.name || "(unnamed)")}</h4>
      <p class="muted">${w.lat.toFixed(5)}, ${w.lon.toFixed(5)}${w.ele != null ? ` · ${Math.round(w.ele)} m / ${Math.round(w.ele * FT)} ft` : ""}</p>
      ${w.desc ? `<p>${esc(w.desc)}</p>` : ""}</div>`;
  }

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
        .bindPopup(() => popupHtml(w))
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

  // Labels fade in once the visible map is about 30 km wide or less
  function updateLabels() {
    const b = map.getBounds(), c = b.getCenter();
    const widthKm = map.distance([c.lat, b.getWest()], [c.lat, b.getEast()]) / 1000;
    $("map").classList.toggle("show-labels", widthKm <= 30);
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
