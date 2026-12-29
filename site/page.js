"use strict";
(() => {
  // src/web/site-page.ts
  var findLastIndex = (list, fn) => {
    for (let i = list.length - 1; i >= 0; i--) {
      if (fn(list[i], i)) return i;
    }
    return -1;
  };
  var scene = document.getElementById("scene");
  var hold = document.getElementById("hold");
  var $ = (s) => scene.querySelector(s);
  var $$ = (s) => [...scene.querySelectorAll(s)];
  var beats = [...document.querySelectorAll(".beats li button")];
  var sheet = $(".sheet");
  var view = $(".view");
  var OLD = [26, 21.4, 48, 17.6];
  var WORDS = [33, 21.6, 34, 9.8];
  var FOUND = [[0.4, 0.6, 99.2, 7.4], OLD, [38.4, 50.8, 23.2, 8], [7.4, 65, 85.2, 28.6]];
  var MARKS = [
    {
      type: 1.5,
      zoom: 1.12,
      box: [17, 14, 66, 38],
      pin: [
        [83, 14],
        [96, 9]
      ],
      eye: [34, 26],
      note: "Make it feel like a night out. Dark, with big type",
      answer: "Night colours, and the city in large type.",
      at: 0,
      from: 0,
      drawn: 0,
      ask: 0,
      typed: 0,
      added: 0,
      near: 0,
      redraw: 0,
      done: 0
    },
    {
      type: 1.3,
      zoom: 1.12,
      box: [7, 56, 86, 30],
      pin: [
        [93, 56],
        [96, 38]
      ],
      eye: [40, 66],
      note: "Show tonight’s gigs here, as a wall of posters",
      answer: "Four gigs, each with its time, place and price.",
      at: 0,
      from: 0,
      drawn: 0,
      ask: 0,
      typed: 0,
      added: 0,
      near: 0,
      redraw: 0,
      done: 0
    }
  ];
  var SWEEP = [0.4, 2.6];
  var READ = 3.6;
  var clock = READ;
  for (const m of MARKS) {
    m.at = clock;
    m.from = m.at + 0.8;
    m.drawn = m.from + 0.8;
    m.ask = m.drawn + 0.1;
    m.typed = m.ask + 0.25 + m.type;
    m.added = m.typed + 0.75;
    clock = m.added + 0.45;
  }
  var EDIT = clock;
  var CLICK = EDIT + 0.9;
  var CLEAR = CLICK + 0.7;
  var TYPED = CLEAR + 1.3;
  var EDITED = TYPED + 0.6;
  var SEND = EDITED + 0.7;
  clock = SEND + 0.5;
  for (const m of MARKS) {
    m.near = clock;
    m.redraw = clock + 0.6;
    m.done = m.redraw + 1.7;
    clock = m.done + 1.1;
  }
  var CHECKED = clock;
  var OK = CHECKED + 1.6;
  var BUILT = OK + 1.3;
  var END = BUILT + 3;
  var STEPS = [0, READ, EDIT, SEND, CHECKED, BUILT];
  var part = (t2, a, b) => {
    const n = Math.min(1, Math.max(0, (t2 - a) / (b - a)));
    return n * n * (3 - 2 * n);
  };
  var mix = (a, b, n) => a.map((v, i) => v + (b[i] - v) * n);
  var show = (el, n) => {
    el.style.opacity = String(n);
    el.style.visibility = n > 0 ? "visible" : "hidden";
  };
  var place = (el, [x, y, w, h]) => {
    Object.assign(el.style, { left: x + "%", top: y + "%", width: w + "%", height: h + "%" });
  };
  $(".told .mine").after($(".mine").cloneNode(true));
  var parts = $$(".new");
  var found = $$(".found");
  var rows = $$(".first li");
  var fills = beats.map((b) => b.querySelector("i i"));
  var mine = $$(".mine");
  var tools = $$(".tools b");
  var pins = MARKS.map((_m, i) => {
    const b = document.createElement("b");
    b.className = "pin";
    b.textContent = String(i + 1);
    sheet.append(b);
    return b;
  });
  FOUND.forEach((f, i) => place(found[i], f));
  MARKS.forEach((m, i) => {
    const [note, , answer] = mine[i].children;
    const n = document.createElement("b");
    n.textContent = String(i + 1);
    note.append(n, m.note);
    answer.textContent = m.answer;
  });
  var W = 0;
  var H = 0;
  var vw = 0;
  var vh = 0;
  var far = 0;
  var camera = ([x, y, w, h], z) => {
    const clamp = (v, low) => Math.min(0, Math.max(low, v));
    return [
      clamp(vw / 2 - z * W * (x + w / 2) / 100, vw - z * W),
      clamp(vh / 2 - z * H * (y + h / 2) / 100, vh - z * H),
      z
    ];
  };
  var along = (list, t2) => {
    const i = Math.max(
      1,
      list.findIndex(([when]) => when >= t2)
    );
    const [t0, p] = list[i - 1];
    const [t1, q] = list[i];
    return mix(p, q, part(t2, t0, t1));
  };
  var hands = [];
  var views = [];
  var measure = () => {
    W = sheet.offsetWidth;
    H = sheet.offsetHeight;
    vw = view.clientWidth;
    vh = view.clientHeight;
    const o = scene.getBoundingClientRect();
    const v = view.getBoundingClientRect();
    const mid = (el) => {
      const r = el.getBoundingClientRect();
      return [r.left - o.left + r.width * 0.6, r.top - o.top + r.height * 0.6];
    };
    const small = W > vw * 1.1;
    const page = (c, px, py) => [
      Math.min(v.right - o.left - 12, Math.max(v.left - o.left + 6, v.left - o.left + c[0] + c[2] * W * px / 100)),
      v.top - o.top + c[1] + c[2] * H * py / 100
    ];
    const add = mid($(".add"));
    const button = mid($(".approve"));
    const head = camera(OLD, small ? 1 : 1.45);
    const all = (m) => camera([small ? 0 : m.eye[0], small ? 0 : m.eye[1], 0, 0], 1);
    far = Math.hypot(W, H) * 1.02;
    const start = camera([0, 0, 0, 0], 1);
    const from = page(start, small ? 40 : 60, 50);
    hands = [
      [0, from],
      [READ, from]
    ];
    views = [
      [0, start],
      [SWEEP[0], start],
      [READ - 0.2, camera([small ? 100 : 0, 0, 0, 0], 1)]
    ];
    for (const m of MARKS) {
      const [x, y, w, h] = m.box;
      const c = camera(m.box, small ? 1 : m.zoom);
      hands.push(
        [m.from - 0.1, page(c, x, y)],
        [m.from, page(c, x, y)],
        [m.drawn, page(c, x + w, y + h)],
        [m.typed, page(c, x + w, y + h)],
        [m.added - 0.15, add],
        [m.added + 0.2, add]
      );
      views.push([m.at, views.at(-1)[1]], [m.at + 0.6, c]);
    }
    hands.push([CLICK - 0.1, page(head, 60, 33)], [EDITED, page(head, 60, 33)]);
    views.push([EDIT, views.at(-1)[1]], [EDIT + 0.7, head]);
    hands.push([SEND - 0.15, button], [END, button]);
    views.push([MARKS[0].near, views.at(-1)[1]]);
    for (const m of MARKS) views.push([m.near + 0.6, all(m)], [m.done + 1, all(m)]);
    const last2 = camera([small ? 0 : 50, small ? 0 : 60, 0, 0], 1);
    views.push([CHECKED + 0.7, last2], [END - 0.7, last2], [END, start]);
  };
  var draw = (t2) => {
    const end = 1 - part(t2, END - 0.7, END - 0.1);
    const k = Math.max(
      0,
      findLastIndex(MARKS, (m2) => t2 >= m2.at)
    );
    const m = MARKS[k];
    const sent = t2 >= SEND;
    const first = MARKS[0];
    const cam = along(views, t2);
    sheet.style.transform = `translate(${cam[0]}px,${cam[1]}px) scale(${cam[2]})`;
    const press = (c) => 1 - Math.min(1, Math.abs(t2 - c) / 0.16);
    const added = Math.max(...MARKS.map((n2) => press(n2.added)));
    const pressed = Math.max(press(SEND), press(OK));
    const hand = $(".hand");
    const [x, y] = along(hands, t2);
    hand.style.transform = `translate(${x}px,${y}px) scale(${1 - Math.max(added, pressed, press(CLICK)) * 0.16})`;
    show(
      hand,
      part(t2, READ - 0.1, READ + 0.3) * (1 - part(t2, SEND + 0.2, SEND + 0.5)) + part(t2, OK - 0.9, OK - 0.5) * (1 - part(t2, OK + 0.4, OK + 0.8))
    );
    const down = (t2 - SWEEP[0]) / (SWEEP[1] - SWEEP[0]) * 100;
    const left = 1 - part(t2, READ - 0.5, READ - 0.1);
    $(".sweep").style.top = down + "%";
    show($(".sweep"), down > 0 && down < 100 ? 1 : 0);
    FOUND.forEach((f, j) => show(found[j], part(down, f[1], f[1] + 8) * left));
    rows.forEach((r, j) => show(r, part(t2, 0.6 + j * 0.45, 0.85 + j * 0.45)));
    const letters = 16;
    const n = t2 < CLEAR ? 0 : Math.min(letters, Math.floor((t2 - CLEAR) / (TYPED - CLEAR) * letters)) / letters;
    const typing = t2 >= CLICK && t2 < EDITED;
    show($(".blank"), t2 >= CLEAR ? end : 0);
    show($(".words"), n ? end : 0);
    $(".words").style.clipPath = n < 1 ? `inset(0 ${100 - WORDS[0] - WORDS[2] * n}% 0 0)` : "none";
    place($(".pick"), t2 < CLEAR ? OLD : [WORDS[0] - 1, WORDS[1], WORDS[2] + 2, WORDS[3]]);
    $(".pick").style.background = t2 > CLICK + 0.4 && t2 < CLEAR ? "#2f6fed33" : "none";
    show($(".pick"), typing ? 1 - part(t2, EDITED - 0.2, EDITED) : 0);
    Object.assign($(".caret").style, { left: WORDS[0] + WORDS[2] * n + "%", top: WORDS[1] + 1 + "%", height: WORDS[3] - 2 + "%" });
    show($(".caret"), t2 >= CLEAR && typing && (n < 1 || t2 % 0.8 < 0.5) ? 1 : 0);
    tools.forEach((b, j) => b.classList.toggle("on", j === (t2 >= READ && t2 < EDIT ? 1 : 0)));
    const drawn = part(t2, m.from, m.drawn);
    const [bx, by, bw, bh] = m.box;
    place($(".box"), [bx, by, bw * drawn, bh * drawn]);
    show($(".box"), drawn ? 1 - part(t2, m.added, m.added + 0.25) : 0);
    const lens = $(".lens");
    let ring = 0;
    MARKS.forEach((n2, j) => {
      const [ex, ey] = n2.eye;
      const r = part(t2, n2.redraw, n2.done) * far;
      parts[j].style.clipPath = t2 >= n2.done ? "none" : `circle(${r}px at ${ex}% ${ey}%)`;
      show(parts[j], r ? end : 0);
      const [px, py] = n2.pin[t2 >= (first.redraw + first.done) / 2 ? 1 : 0];
      Object.assign(pins[j].style, { left: px + "%", top: py + "%" });
      show(pins[j], part(t2, n2.added, n2.added + 0.3) * (1 - part(t2, OK, OK + 0.4)));
      pins[j].classList.toggle("done", t2 >= n2.done);
      const seen2 = part(t2, n2.redraw, n2.redraw + 0.2) * (1 - part(t2, n2.done - 0.2, n2.done));
      if (seen2) {
        ring = seen2;
        Object.assign(lens.style, { left: ex + "%", top: ey + "%", width: r * 2 + "px" });
      }
      const [, busy, answer] = mine[j].children;
      const next = MARKS[j + 1];
      const now2 = t2 >= n2.near && (!next || t2 < next.near);
      mine[j].hidden = t2 < n2.added;
      mine[j].classList.toggle("done", t2 >= n2.done);
      busy.hidden = !now2 || t2 >= n2.done;
      answer.hidden = !now2 || t2 < n2.done;
      show(answer, part(t2, n2.done, n2.done + 0.25));
    });
    show(lens, ring);
    const asking = part(t2, m.ask, m.ask + 0.2) * (1 - part(t2, m.added + 0.05, m.added + 0.2));
    const edit = part(t2, CLICK, CLICK + 0.2) * (1 - part(t2, EDITED - 0.2, EDITED));
    show($(".first"), t2 < first.added ? 1 - part(t2, first.ask - 0.2, first.ask) : 0);
    show($(".edit"), edit);
    show($(".ask"), t2 >= first.ask ? asking : 0);
    show(
      $(".told"),
      t2 < first.added ? 0 : t2 >= m.added ? part(t2, m.added + 0.2, m.added + 0.35) * end * (t2 < CLICK ? 1 - part(t2, CLICK - 0.2, CLICK) : part(t2, EDITED, EDITED + 0.2)) : 1 - part(t2, m.ask - 0.2, m.ask)
    );
    const said = m.note.slice(0, Math.max(0, Math.round((t2 - m.ask - 0.25) / m.type * m.note.length)));
    const field = $(".field span");
    if (field.textContent !== said) field.textContent = said;
    show($(".good"), part(t2, CHECKED, CHECKED + 0.3));
    const button = $(".approve");
    const says = [
      [first.added + 0.2, SEND + 0.25],
      [CHECKED + 0.2, OK],
      [OK, BUILT],
      [BUILT, END]
    ];
    $(".add").style.scale = String(1 - added * 0.05);
    button.style.scale = String(1 - pressed * 0.03);
    says.forEach(([from, to], j) => {
      ;
      button.children[j].hidden = t2 < from || t2 >= to;
    });
    show(
      button,
      sent && t2 < CHECKED + 0.2 ? 1 - part(t2, SEND + 0.05, SEND + 0.25) : t2 < SEND ? part(t2, says[0][0], says[0][0] + 0.3) : part(t2, says[1][0], says[1][0] + 0.3) * end
    );
    const now = findLastIndex(STEPS, (s) => t2 >= s);
    beats.forEach((b, j) => {
      if (j === now) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
      fills[j].style.scale = `${Math.min(1, Math.max(0, (t2 - STEPS[j]) / ((STEPS[j + 1] ?? END) - STEPS[j])))} 1`;
    });
  };
  var t = 0;
  var last = 0;
  var seen = false;
  var playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  var going = false;
  var tick = (now) => {
    if (!playing || !seen) {
      going = false;
      last = 0;
      return;
    }
    t = (t + (last ? Math.min(60, now - last) / 1e3 : 0)) % END;
    last = now;
    draw(t);
    requestAnimationFrame(tick);
  };
  var go = () => {
    hold.textContent = playing ? "Pause" : "Play";
    if (playing && seen && !going) {
      going = true;
      requestAnimationFrame(tick);
    }
  };
  hold.hidden = false;
  hold.onclick = () => {
    playing = !playing;
    go();
  };
  var calm = matchMedia("(prefers-reduced-motion: reduce)");
  beats.forEach(
    (b, i) => b.onclick = () => {
      if (calm.matches) {
        playing = false;
        t = [READ - 0.6, MARKS[1].typed + 0.1, TYPED + 0.3, CHECKED - 0.1, OK - 0.2, BUILT + 1][i];
      } else {
        playing = true;
        t = STEPS[i];
      }
      draw(t);
      go();
    }
  );
  if (!playing) t = BUILT + 1;
  new ResizeObserver(() => {
    measure();
    draw(t);
  }).observe(scene);
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    go();
  }).observe(scene);
  measure();
  draw(t);
  for (const pre of document.querySelectorAll(".install pre")) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "Copy";
    const labelId = pre.getAttribute("aria-labelledby");
    const labelText = labelId ? document.getElementById(labelId)?.textContent ?? "" : "";
    b.setAttribute("aria-label", "Copy: " + labelText);
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText);
        b.textContent = "Copied";
      } catch {
        getSelection()?.selectAllChildren(pre);
        b.textContent = "Selected, now copy it";
      }
      setTimeout(() => b.textContent = "Copy", 2200);
    };
    const box = document.createElement("div");
    box.className = "copy";
    box.setAttribute("aria-live", "polite");
    box.append(b);
    pre.after(box);
  }
})();
