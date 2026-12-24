// @ts-check
/** 在瀏覽器裡執行的假 Google 地圖：只有投影、標記、路線與鏡頭，供 HIG 場景檢查標記（#1931）。 */
function installFakeGoogleMaps() {
  const maps = /** @type {any} */ (window).google.maps;
  const project = ({ lat, lng }, zoom) => {
    const scale = 256 * 2 ** zoom;
    const s = Math.sin((lat * Math.PI) / 180);
    return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
  };

  class FakeMap {
    constructor(el, opts) {
      this.zoom = opts.zoom;
      this.center = opts.center;
      this.maxZoom = opts.maxZoom;
      this.items = new Set();
      this.handlers = {};
      this.root = document.createElement('div');
      this.root.className = 'gm-style';
      this.root.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#ece6da';
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
      this.root.append(this.svg);
      this.root.addEventListener('pointerdown', (e) => this.startDrag(e));
      el.append(this.root);
      this.changed();
    }
    addListener(name, fn) {
      const set = (this.handlers[name] ??= new Set());
      set.add(fn);
      return { remove: () => set.delete(fn) };
    }
    changed() {
      this.draw();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.handlers.idle?.forEach((fn) => fn()), 30);
    }
    getCenter() { const { lat, lng } = this.center; return { lat: () => lat, lng: () => lng }; }
    startDrag(e) {
      const start = { x: e.clientX, y: e.clientY };
      const from = project(this.center, this.zoom);
      let moved = false;
      const move = (ev) => {
        if (!moved) this.handlers.dragstart?.forEach((fn) => fn());
        moved = true;
        const scale = 256 * 2 ** this.zoom;
        const x = from.x - (ev.clientX - start.x);
        const y = from.y - (ev.clientY - start.y);
        this.setCenter({ lng: (x / scale) * 360 - 180, lat: (Math.atan(Math.sinh((0.5 - y / scale) * 2 * Math.PI)) * 180) / Math.PI });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', () => window.removeEventListener('pointermove', move), { once: true });
    }
    getZoom() { return this.zoom; }
    setZoom(z) { this.zoom = Math.min(z, this.maxZoom); this.changed(); }
    setCenter(c) { this.center = c; this.changed(); }
    panTo(c) { this.setCenter(c); }
    setOptions() {}
    setMapTypeId() {}
    fitBounds(b, padding) {
      const p = typeof padding === 'number' ? { top: padding, bottom: padding, left: padding, right: padding } : padding;
      const w = this.root.clientWidth - p.left - p.right;
      const h = this.root.clientHeight - p.top - p.bottom;
      let z = this.maxZoom;
      let sw = project(b.sw, z);
      let ne = project(b.ne, z);
      while (z > 3 && (ne.x - sw.x > w || sw.y - ne.y > h)) {
        z -= 1;
        sw = project(b.sw, z);
        ne = project(b.ne, z);
      }
      const scale = 256 * 2 ** z;
      const x = (sw.x + ne.x) / 2 + (p.right - p.left) / 2;
      const y = (sw.y + ne.y) / 2 + (p.bottom - p.top) / 2;
      this.zoom = z;
      this.setCenter({ lng: (x / scale) * 360 - 180, lat: (Math.atan(Math.sinh((0.5 - y / scale) * 2 * Math.PI)) * 180) / Math.PI });
    }
    at(coord) {
      const c = project(this.center, this.zoom);
      const p = project(coord, this.zoom);
      return { x: p.x - c.x + this.root.clientWidth / 2, y: p.y - c.y + this.root.clientHeight / 2 };
    }
    draw() { this.items.forEach((i) => i.draw()); }
  }

  class FakeMarker {
    constructor(opts) {
      this.el = document.createElement('div');
      this.el.style.position = 'absolute';
      this.el.setAttribute('aria-label', opts.title ?? '');
      if (opts.gmpClickable) {
        this.el.setAttribute('role', 'button');
        this.el.tabIndex = 0;
      }
      this._map = null;
      Object.assign(this, opts);
    }
    addListener(_name, fn) {
      this.el.addEventListener('click', fn);
      return { remove: () => this.el.removeEventListener('click', fn) };
    }
    get map() { return this._map; }
    set map(m) {
      this._map?.items.delete(this);
      this.el.remove();
      this._map = m ?? null;
      if (!m) return;
      m.items.add(this);
      m.root.append(this.el);
      this.draw();
    }
    get content() { return this.el.firstElementChild; }
    set content(node) { this.el.replaceChildren(node); }
    set zIndex(z) { this.el.style.zIndex = z ?? ''; }
    get position() { return this._position; }
    set position(p) { this._position = p; this.draw(); }
    draw() {
      if (!this._map) return;
      const { x, y } = this._map.at(this._position);
      this.el.style.left = `${x}px`;
      this.el.style.top = `${y}px`;
      this.el.style.transform = 'translate(-50%, -100%)';
    }
  }

  class FakePolyline {
    constructor({ map, path, ...style }) {
      this.path = path;
      this.line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      this.line.setAttribute('fill', 'none');
      this.setOptions(style);
      this.setMap(map);
    }
    setOptions({ strokeColor, strokeWeight, icons }) {
      this.line.setAttribute('stroke', strokeColor);
      this.line.setAttribute('stroke-width', strokeWeight);
      this.line.setAttribute('stroke-dasharray', icons ? '6 6' : '');
    }
    setMap(m) {
      this.map?.items.delete(this);
      this.line.remove();
      this.map = m;
      if (!m) return;
      m.items.add(this);
      m.svg.append(this.line);
      this.draw();
    }
    draw() {
      this.line.setAttribute('points', this.path.map((c) => this.map.at(c)).map((p) => `${p.x},${p.y}`).join(' '));
    }
  }

  class FakeBounds {
    extend({ lat, lng }) {
      this.sw = { lat: Math.min(lat, this.sw?.lat ?? lat), lng: Math.min(lng, this.sw?.lng ?? lng) };
      this.ne = { lat: Math.max(lat, this.ne?.lat ?? lat), lng: Math.max(lng, this.ne?.lng ?? lng) };
      return this;
    }
  }

  Object.assign(maps, {
    Map: FakeMap,
    Polyline: FakePolyline,
    LatLngBounds: FakeBounds,
    ControlPosition: {},
    event: { trigger() {} },
    marker: { AdvancedMarkerElement: FakeMarker },
    importLibrary: async (name) => (name === 'marker' ? maps.marker : maps),
  });
  maps.__ib__();
}

module.exports = { FAKE_GOOGLE_MAPS_SCRIPT: `(${installFakeGoogleMaps})()` };
