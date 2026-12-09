// The plane lives outside the chapters. Scene transitions never recreate it.
window.PaperFlight = class PaperFlight {
  constructor(stage) {
    this.stage = stage;
    this.plane = stage.querySelector("#paper-plane");
    this.svg = stage.querySelector("#flight-line");
    this.idle = stage.querySelector("#idle-trail");
    this.trail = stage.querySelector("#live-trail");
    this.mobile = matchMedia("(max-width: 840px)");
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)");
    this.running = null;
    this.scene = null;
    this.readSize();
    this.observer = new ResizeObserver(() => {
      if (!this.readSize()) return;
      if (this.running) this.finish();
      else if (this.scene) this.place(this.scene);
    });
    this.observer.observe(stage);
    this.reduced.addEventListener("change", () => {
      if (this.reduced.matches) this.finish();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.finish();
    });
  }

  readSize() {
    const { clientWidth: w, clientHeight: h } = this.stage;
    const small = this.mobile.matches;
    if (w === this.w && h === this.h && small === this.small) return false;
    Object.assign(this, { w, h, small });
    this.svg.setAttribute("viewBox", `0 0 ${Math.max(w, 1)} ${Math.max(h, 1)}`);
    return true;
  }

  point(x, y) {
    return { x: x * this.w, y: y * this.h };
  }

  anchor(scene) {
    const [x, y] = this.small ? scene.mobile : scene.desktop;
    return this.point(x, y);
  }

  transform({ x, y }, angle = -24, scale = 1) {
    return `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%) rotate(${angle.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  }

  place(scene) {
    this.scene = scene;
    const { x, y } = this.anchor(scene);
    const size = Math.min(this.w, this.h);
    this.plane.style.transform = this.transform({ x, y });
    this.plane.classList.add("is-placed");
    this.idle.setAttribute("d", `M${x - .31 * size},${y + .145 * size} C${x - .23 * size},${y + .17 * size} ${x - .15 * size},${y + .1 * size} ${x - .055 * size},${y + .035 * size}`);
    this.idle.style.opacity = scene.id === "takeoff" || scene.id === "tomorrow" ? ".88" : "0";
  }

  path(from, to) {
    const a = this.anchor(from);
    const b = this.anchor(to);
    const size = Math.min(this.w, this.h);
    const lift = { x: Math.min(this.w - .13 * size, Math.max(a.x, b.x) + .055 * size), y: Math.min(a.y, b.y) - .19 * size };
    const turn = { x: Math.min(a.x, b.x) - .17 * size, y: Math.min(a.y, b.y) - .085 * size };
    // Neighboring curves share tangent vectors, keeping speed and bank continuous.
    const A = { x: .12 * size, y: -.0534 * size };
    const L = { x: -.09 * size, y: -.014 * size };
    const T = { x: -.015 * size, y: .09 * size };
    const B = { x: .095 * size, y: -.0423 * size };
    const pair = (p, v, sign) => `${p.x + sign * v.x},${p.y + sign * v.y}`;
    return `M${a.x},${a.y} C${pair(a, A, 1)} ${pair(lift, L, -1)} ${lift.x},${lift.y}`
      + ` C${pair(lift, L, 1)} ${pair(turn, T, -1)} ${turn.x},${turn.y}`
      + ` C${pair(turn, T, 1)} ${pair(b, B, -1)} ${b.x},${b.y}`;
  }

  fly(from, to, onArtwork, onContent, onDone) {
    const run = { to, onArtwork, onContent, onDone, artwork: false, content: false };
    this.running = run;
    if (this.reduced.matches || document.hidden) {
      this.finish();
      return;
    }
    this.idle.style.opacity = "0";
    this.trail.setAttribute("d", this.path(from, to));
    const length = this.trail.getTotalLength();
    const count = 128;
    const points = Array.from({ length: count + 1 }, (_, i) => this.trail.getPointAtLength(length * i / count));
    const sample = (position) => {
      const at = Math.min(count, Math.max(0, position));
      const index = Math.min(count - 1, Math.floor(at));
      const a = points[index];
      const b = points[index + 1];
      const mix = at - index;
      return { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix };
    };
    const duration = this.small ? 1030 : 1200;
    const planeFrames = [];
    const trailFrames = [];
    let lastAngle = -24;
    // Compile keyframes once so the browser can move the plane without layout reads.
    for (let frame = 0; frame <= 72; frame++) {
      const p = frame / 72;
      // Distance, rather than Bézier parameter, determines the rate of travel.
      const progress = p - Math.sin(2 * Math.PI * p) / (2 * Math.PI);
      const at = progress * count;
      const point = sample(at);
      const before = sample(at - .6);
      const after = sample(at + .6);
      const angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
      lastAngle = angle + 360 * Math.round((lastAngle - angle) / 360);
      const arc = Math.sin(p * Math.PI);
      planeFrames.push({ offset: p, transform: this.transform(point, lastAngle, 1 + .045 * arc) });
      trailFrames.push({ offset: p, strokeDashoffset: String(.105 - progress), opacity: .72 * arc });
    }
    run.plane = this.plane.animate(planeFrames, { duration, fill: "both" });
    run.trail = this.trail.animate(trailFrames, { duration, fill: "both" });
    run.artworkTimer = setTimeout(() => { run.artwork = true; onArtwork(); }, .29 * duration);
    run.contentTimer = setTimeout(() => { run.content = true; onContent(); }, .55 * duration);
    run.plane.onfinish = () => { if (this.running === run) this.finish(); };
  }

  finish() {
    const run = this.running;
    if (!run) return;
    this.running = null;
    clearTimeout(run.artworkTimer);
    clearTimeout(run.contentTimer);
    if (!run.artwork) run.onArtwork();
    if (!run.content) run.onContent();
    this.place(run.to);
    run.plane?.cancel();
    run.trail?.cancel();
    run.onDone();
  }
};
