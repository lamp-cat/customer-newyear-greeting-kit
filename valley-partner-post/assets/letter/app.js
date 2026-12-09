(() => {
  const data = window.PARTNERSHIP_STORY;
  const el = id => document.getElementById(id);
  const stage = el("stage");
  const button = el("advance");
  const article = el("story-page");
  const heading = el("page-title");
  const signature = typeof data.signedBy === "string" ? data.signedBy.trim() : "";
  const flight = new PaperFlight(stage);
  const media = document.currentScript?.dataset.art || "assets/";
  const marks = document.currentScript?.dataset.brands || "assets/brands/";
  function placeBrand(role) {
    const name = data[role];
    const slot = el(`${role}-brand`);
    const fallback = document.createElement("span");
    fallback.className = "brand-name";
    fallback.textContent = name;
    slot.replaceChildren(fallback);
    slot.setAttribute("title",name);
    const result = window.ValleyBrand.match(name, window.BRAND_LIBRARY || [], data.example === true);
    slot.dataset.match = result.state;
    if (result.state !== "matched") return;
    const filename = result.brand.file;
    if (typeof filename !== "string" || /[/\\]/.test(filename) || !/\.(png|svg|webp|jpe?g)$/i.test(filename)) return;
    const logo = new Image();
    logo.alt = `${name} Logo`;
    logo.onload = () => slot.replaceChildren(logo);
    logo.onerror = () => { slot.dataset.match = "unavailable"; };
    logo.src = `${marks}${encodeURIComponent(filename)}`;
  }

  // Art direction belongs to the template, not to the customer copy.
  const art = {
    takeoff:  {desktop: [.44,.43], mobile: [.45,.44], crop:"54% 48%", caption:"满城花灯"},
    journey:  {desktop: [.54,.47], mobile: [.55,.48], crop:"55% 56%", caption:"春水过桥"},
    together: {desktop: [.42,.39], mobile: [.43,.40], crop:"60% 49%", caption:"携手挂灯"},
    handbook: {desktop: [.59,.34], mobile: [.60,.34], crop:"74% 61%", caption:"窗下成书"},
    tomorrow: {desktop: [.50,.47], mobile: [.51,.47], crop:"50% 44%", caption:"灯火团圆"}
  };
  const moments = (data.moments || []).filter(m => m && m.title?.length && m.paragraphs?.some(Boolean));
  const pages = [
    {...data.cover, id:"takeoff", art:"takeoff", kind:"cover", label:"启封", dateline:data.toName ? `致 ${data.recipient} · ${data.toName}` : `致 ${data.recipient}的伙伴们`},
    ...moments.map((m,i) => ({...m, id:`memory-${i+1}`, kind:"moment",
      art:Object.hasOwn(art, m.art) ? m.art : ["journey","together","handbook"][i % 3],
      dateline:[m.date, m.label].filter(Boolean).join("  ·  ")})),
    {...data.closing, id:"tomorrow", art:"tomorrow", kind:"closing", label:"落款", dateline:"写在年末"}
  ].map(p => ({...p, ...art[p.art]}));

  const images = new Map();
  for (const p of pages) {
    if (images.has(p.art)) continue;
    const img = new Image();
    img.alt = "";
    img.className = "scene-art";
    img.decoding = "async";
    if (!images.size) img.fetchPriority = "high";
    img.style.setProperty("--crop", p.crop);
    img.src = `${media}${p.art}.jpg`;
    el("scenery").append(img);
    images.set(p.art, img);
  }
  let index = 0;
  let busy = false;
  const pad = n => String(n).padStart(2,"0");
  const textNode = (tag,text) => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  function showBackground(page) {
    const relevant = images.get(page.art);
    for (const image of images.values()) {
      image.classList.toggle("visible", image === relevant);
    }
    stage.dataset.art = page.art;
  }
  function showPage(i) {
    const p = pages[i];
    article.dataset.kind = p.kind;
    el("dateline").textContent = p.dateline;
    const lines = Array.isArray(p.title) ? p.title : [p.title];
    heading.replaceChildren(...lines.map(line => textNode("span",line)));
    el("letter-body").replaceChildren(...p.paragraphs.filter(Boolean).map(t => textNode("p", t)));
    el("signature").hidden = p.kind !== "closing" || !signature;
    el("signature").textContent = p.kind === "closing" && signature ? `${signature} 敬上` : "";
    el("folio-count").textContent = `${pad(i+1)} / ${pad(pages.length)}`;
    el("folio-label").textContent = p.label || "沿途记事";
    el("folio-label").hidden = p.kind === "moment";
    el("plate-name").textContent = p.caption;
    el("action-label").textContent = i === 0 ? "展开这封信" : i === pages.length-1 ? "重读这封信" : "翻到下一页";
    el("action-icon").setAttribute("href", i === pages.length-1 ? "#i-restart" : "#i-right");
    article.classList.remove("leaving");
  }
  function advance() {
    if (busy) return;
    busy = true;
    button.setAttribute("aria-disabled","true");
    const to = (index + 1) % pages.length;
    article.classList.add("leaving");
    flight.fly(pages[index], pages[to],
      () => showBackground(pages[to]),
      () => showPage(to),
      () => {
        index = to;
        busy = false;
        button.removeAttribute("aria-disabled");
        heading.focus({preventScroll:true});
        if (window.scrollY > 0) window.scrollTo({top:0,behavior:"instant"});
      });
  }
  if (data.toName) document.title = data.cardName || `致${data.toName}的新春贺卡`;
  el("edition-year").textContent = data.year;
  placeBrand("sender");
  placeBrand("recipient");
  el("demo-badge").hidden = data.example !== true;
  showBackground(pages[0]);
  showPage(0);
  flight.place(pages[0]);
  button.addEventListener("click", advance);
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    if (event.key !== "ArrowRight" && !(document.activeElement === heading && (event.key === "Enter" || event.key === " "))) return;
    event.preventDefault();
    if (!event.repeat) advance();
  });
})();
