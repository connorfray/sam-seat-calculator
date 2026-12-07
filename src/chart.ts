import { money, moneyCompact } from "./format";

/** A small stacked bar chart drawn as SVG. One bar per month of the term. */

export interface Series {
  name: string;
  color: string;
  values: number[];
}

export interface Chart {
  update(series: Series[]): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const HEIGHT = 300;
const MARGIN = { top: 12, right: 8, bottom: 44, left: 58 };

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

/** Round axis steps: 1, 2 or 5 times a power of ten. */
function niceStep(max: number, targetTicks: number): number {
  if (max <= 0) return 1;
  const rough = max / targetTicks;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const ratio = rough / power;
  const factor = ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10;
  return factor * power;
}

export function createChart(host: HTMLElement): Chart {
  const legend = document.createElement("ul");
  legend.className = "legend";
  const frame = document.createElement("div");
  frame.className = "chart-frame";
  const readout = document.createElement("p");
  readout.className = "chart-readout";
  readout.id = "chart-readout";
  readout.setAttribute("aria-live", "polite");
  const note = document.createElement("p");
  note.className = "muted small";
  note.textContent =
    "Seat cost by tier plus usage overage, month by month. The prepaid credit amount is paid up front in month 1 and is left out so the monthly pattern stays readable.";
  host.append(legend, frame, readout, note);

  let series: Series[] = [];
  let selected: number | null = null;
  let width = 0;

  const monthCount = () => (series[0] ? series[0].values.length : 0);
  const monthTotal = (i: number) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0);

  function describe(i: number): string {
    const parts = series.map((s) => `${s.name} ${money(s.values[i] ?? 0)}`);
    return `Month ${i + 1}: ${parts.join(", ")}. Total ${money(Math.round(monthTotal(i) * 100) / 100)}.`;
  }

  function select(i: number | null): void {
    selected = i;
    draw();
  }

  function draw(): void {
    const n = monthCount();
    legend.replaceChildren(
      ...series.map((s) => {
        const li = document.createElement("li");
        const swatch = document.createElement("span");
        swatch.className = "swatch";
        swatch.style.background = s.color;
        li.append(swatch, s.name);
        return li;
      }),
    );
    if (selected !== null && selected >= n) selected = null;
    readout.textContent =
      selected === null
        ? "Point at a bar, tap it, or focus the chart and use the left and right arrow keys to read a month."
        : describe(selected);

    if (width <= 0 || n === 0) return;
    const plotW = Math.max(40, width - MARGIN.left - MARGIN.right);
    const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
    const max = Math.max(1, ...Array.from({ length: n }, (_, i) => monthTotal(i)));
    const step = niceStep(max, 4);
    const top = Math.ceil(max / step) * step;
    const y = (v: number) => MARGIN.top + plotH - (v / top) * plotH;
    const band = plotW / n;
    const barW = band >= 6 ? band * 0.76 : Math.max(1, band - 0.6);

    const root = svg("svg", {
      width,
      height: HEIGHT,
      viewBox: `0 0 ${width} ${HEIGHT}`,
      role: "group",
      tabindex: 0,
      "aria-label": `Stacked bar chart of the monthly bill over ${n} months. Use the left and right arrow keys to read each month.`,
      "aria-describedby": "chart-readout",
    });

    for (let v = 0; v <= top + step / 2; v += step) {
      root.append(
        svg("line", {
          x1: MARGIN.left,
          x2: MARGIN.left + plotW,
          y1: y(v),
          y2: y(v),
          stroke: v === 0 ? "#64748b" : "#e2e8f0",
          "stroke-width": 1,
        }),
      );
      const label = svg("text", {
        x: MARGIN.left - 8,
        y: y(v) + 4,
        "text-anchor": "end",
        class: "axis-text",
      });
      label.textContent = moneyCompact(v);
      root.append(label);
    }

    if (selected !== null) {
      root.append(
        svg("rect", {
          x: MARGIN.left + selected * band,
          y: MARGIN.top,
          width: band,
          height: plotH,
          fill: "#dbeafe",
        }),
      );
    }

    for (let i = 0; i < n; i++) {
      let base = 0;
      const x = MARGIN.left + i * band + (band - barW) / 2;
      for (const s of series) {
        const value = s.values[i] ?? 0;
        if (value <= 0) continue;
        const yTop = y(base + value);
        const h = y(base) - yTop;
        // Leave a thin gap between stacked segments so they read as separate.
        const gap = h > 3 && base > 0 ? 1 : 0;
        root.append(
          svg("rect", { x, y: yTop, width: barW, height: Math.max(0.5, h - gap), fill: s.color }),
        );
        base += value;
      }
    }

    const labelSteps = [1, 2, 3, 6, 12, 24];
    const labelStep = labelSteps.find((s) => band * s >= 30) ?? 24;
    for (let i = 0; i < n; i++) {
      const month = i + 1;
      if (month !== 1 && month % labelStep !== 0) continue;
      const label = svg("text", {
        x: MARGIN.left + i * band + band / 2,
        y: MARGIN.top + plotH + 16,
        "text-anchor": "middle",
        class: "axis-text",
      });
      label.textContent = String(month);
      root.append(label);
    }
    const axisTitle = svg("text", {
      x: MARGIN.left + plotW / 2,
      y: HEIGHT - 6,
      "text-anchor": "middle",
      class: "axis-text",
    });
    axisTitle.textContent = "Month of term";
    root.append(axisTitle);

    const monthAt = (clientX: number): number => {
      const box = root.getBoundingClientRect();
      const i = Math.floor((clientX - box.left - MARGIN.left) / band);
      return Math.min(n - 1, Math.max(0, i));
    };
    root.addEventListener("pointermove", (e) => {
      const i = monthAt(e.clientX);
      if (i !== selected) {
        const hadFocus = document.activeElement === root;
        select(i);
        if (hadFocus) frame.querySelector("svg")?.focus();
      }
    });
    root.addEventListener("pointerdown", (e) => {
      const i = monthAt(e.clientX);
      if (i !== selected) select(i);
    });
    root.addEventListener("keydown", (e) => {
      let next: number | null = null;
      if (e.key === "ArrowRight") next = selected === null ? 0 : Math.min(n - 1, selected + 1);
      else if (e.key === "ArrowLeft") next = selected === null ? 0 : Math.max(0, selected - 1);
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = n - 1;
      if (next === null) return;
      e.preventDefault();
      select(next);
      frame.querySelector("svg")?.focus();
    });

    frame.replaceChildren(root);
  }

  new ResizeObserver((entries) => {
    const next = Math.floor(entries[0].contentRect.width);
    if (next !== width) {
      width = next;
      draw();
    }
  }).observe(frame);

  return {
    update(next: Series[]) {
      series = next;
      draw();
    },
  };
}
