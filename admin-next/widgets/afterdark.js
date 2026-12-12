// Admin2 dashboard widgets for After Dark. One script draws both; the `widget-id` attribute says which:
//   afterdark.views   Page Views + After Dark: Admin2's Page Views widget with the visitors who switched
//                     After Dark on added to the chart, in deep blue
//   afterdark.status  After Dark: the DB-IP Lite database (version, build date, last check, Check now)
//                     and the same chart for the After Dark visitors alone
// A visitor counts once per browser session.
//
// The chart, the time frame switch and their markup are cloned from Admin2's Page Views widget
// (grav-admin-next: src/lib/components/dashboard/widgets/PopularityWidget.svelte and
// src/lib/components/ui/SegmentedToggle.svelte), MIT licence, Copyright (c) 2026 Trilby Media, LLC.
// They keep its Tailwind classes, and the element renders without a shadow root, so Admin2's own
// stylesheet styles it exactly as it styles Page Views.
//
// Admin2 sets window.__GRAV_WIDGET_TAG to the element name it mounts, and provides the signed-in API
// client (window.__GRAV_API) and toasts (window.__GRAV_TOAST).

const TAG = window.__GRAV_WIDGET_TAG;

// After Dark's colour in the charts.
const AFTER_DARK = '#2563EB';

const RANGES = [
  { key: '7d', short: '7D', label: 'Last 7 days', unit: 'day', length: 7 },
  { key: '14d', short: '14D', label: 'Last 14 days', unit: 'day', length: 14 },
  { key: '30d', short: '30D', label: 'Last 30 days', unit: 'day', length: 30 },
  { key: '90d', short: '90D', label: 'Last 90 days', unit: 'day', length: 90 },
  { key: '12m', short: '12M', label: 'Last 12 months', unit: 'month', length: 12 },
];

// Chart geometry in viewBox units, as in PopularityWidget.svelte.
const VB_W = 700;
const VB_H = 275;
const X0 = 45;
const PLOT_W = 650;

const SVG_NS = 'http://www.w3.org/2000/svg';

// Lucide icons at Admin2's sizes.
const ICONS = {
  trendingUp: '<path d="M16 7h6v6"></path><path d="m22 7-8.5 8.5-5-5L2 17"></path>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>',
  arrowUpRight: '<path d="M7 7h10v10"></path><path d="M7 17 17 7"></path>',
  arrowDownRight: '<path d="m7 7 10 10"></path><path d="M17 7v10H7"></path>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"></path>',
};
const icon = (name, size, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="lucide-icon lucide ${extra}">${ICONS[name]}</svg>`;

// formatNumber from grav-admin-next's src/lib/dashboard/format.ts.
const formatNumber = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const ago = (seconds) => {
  const s = Math.max(0, Math.round(Date.now() / 1000 - seconds));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

// cubicOut, as svelte/easing has it.
const cubicOut = (t) => {
  const f = t - 1;
  return f * f * f + 1;
};

/**
 * Indexes that get an axis label: every point up to 7, otherwise up to 5
 * at an even step counted back from the latest point, so the gaps match.
 */
function tickIndexes(count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const step = Math.ceil((count - 1) / 4);
  const ticks = [];
  for (let i = count - 1; i >= 0; i -= step) ticks.unshift(i);
  return ticks;
}

class AfterdarkWidget extends HTMLElement {
  #data = null;
  #failed = false;
  #range = '14d';
  #active = null;
  #progress = 0;
  #checking = false;

  connectedCallback() {
    // Fills the widget slot like the core widgets do.
    this.classList.add('block', 'h-full');
    this.#range = this.#storedRange() ?? '14d';
    this.#render();
    this.#load();
  }

  get #views() {
    return this.getAttribute('widget-id') === 'afterdark.views';
  }

  #storedRange() {
    try {
      const value = localStorage.getItem(`afterdark.${this.getAttribute('widget-id')}.range`);
      return RANGES.some((r) => r.key === value) ? value : null;
    } catch {
      return null;
    }
  }

  async #load() {
    try {
      this.#data = await window.__GRAV_API.get('/afterdark/dashboard');
      this.#failed = false;
    } catch {
      this.#failed = true;
    }
    this.#render();
    this.#animate();
  }

  // The chart rises from the baseline over 900ms, as the tweened `progress` in PopularityWidget.svelte.
  #animate() {
    const start = performance.now();
    const frame = (now) => {
      const t = Math.min(1, (now - start) / 900);
      this.#progress = cubicOut(t);
      this.#renderChart();
      if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  async #check() {
    this.#checking = true;
    this.#render();
    try {
      const { message, geo } = await window.__GRAV_API.post('/afterdark/geoip/check');
      if (this.#data) this.#data.geo = geo;
      if (message) {
        window.__GRAV_TOAST?.success(message);
      } else {
        window.__GRAV_TOAST?.error(geo?.error ?? 'The DB-IP Lite check failed');
      }
    } catch (e) {
      window.__GRAV_TOAST?.error(e?.message ?? String(e));
    }
    this.#checking = false;
    this.#render();
  }

  #setRange(key) {
    this.#range = key;
    this.#active = null;
    try {
      localStorage.setItem(`afterdark.${this.getAttribute('widget-id')}.range`, key);
    } catch {
      // Private browsing: the choice lasts until the dashboard reloads.
    }
    this.#render();
  }

  // The rows for the chosen time frame, and the time frame before it for the change badge.
  #rows() {
    const range = RANGES.find((r) => r.key === this.#range);
    const source = range.unit === 'month' ? this.#data.monthly : this.#data.daily;
    const rows = source.slice(-range.length);
    const before = source.slice(-2 * range.length, -range.length);
    return { range, rows, before: before.length === range.length ? before : null };
  }

  // The series on the chart: page views and After Dark visitors, or the visitors alone.
  #series() {
    const visitors = { key: 'visitors', color: AFTER_DARK, id: 'visitors', one: 'After Dark visitor', many: 'After Dark visitors' };
    return this.#views
      ? [{ key: 'views', color: 'var(--primary)', id: 'views', one: 'view', many: 'views' }, visitors]
      : [{ ...visitors, one: 'visitor', many: 'visitors' }];
  }

  // SegmentedToggle.svelte, size "sm".
  #toggleHtml() {
    const count = RANGES.length;
    const activeIndex = Math.max(0, RANGES.findIndex((r) => r.key === this.#range));
    const buttons = RANGES.map((r) => `<button type="button" data-range="${r.key}" class="relative z-10 rounded-md font-medium transition-colors duration-200
				px-2.5 py-1 text-xs tabular-nums
				${r.key === this.#range ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}" aria-pressed="${r.key === this.#range}">${r.short}</button>`).join('');
    return `<div role="group" aria-label="Time frame" class="relative isolate inline-grid rounded-lg border border-input bg-muted/30 p-0.5" style="grid-template-columns: repeat(${count}, minmax(0, 1fr));">
	<div class="absolute top-0.5 bottom-0.5 rounded-md bg-primary shadow-sm transition-all duration-200 ease-out" style="inset-inline-start: calc(${activeIndex} * (100% / ${count}) + 2px); width: calc(100% / ${count} - 4px);"></div>
	${buttons}
</div>`;
  }

  // The total, its change against the time frame before, and Today, as in PopularityWidget.svelte.
  #summaryHtml() {
    const { range, rows, before } = this.#rows();
    const series = this.#series();
    const today = this.#data.daily[this.#data.daily.length - 1];
    const blocks = series.map((s, i) => {
      const total = rows.reduce((sum, row) => sum + row[s.key], 0);
      const previous = before ? before.reduce((sum, row) => sum + row[s.key], 0) : null;
      // No percentage against an empty earlier period: "+∞%" says nothing.
      const change = previous ? (total - previous) / previous : null;
      const badge = change === null ? '' : `<span class="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[0.6875rem] font-medium tabular-nums
								${change > 0 ? 'bg-success/15 text-success' : change < 0 ? 'bg-destructive/15 text-destructive' : 'bg-muted text-muted-foreground'}" title="${escapeHtml(`Previous period: ${previous}`)}">${change > 0 ? icon('arrowUpRight', 12) : change < 0 ? icon('arrowDownRight', 12) : ''}${percent.format(change)}<span class="sr-only">vs previous period</span></span>`;
      const label = this.#failed ? 'Couldn’t load this time frame' : (i === 0 ? range.label : `After Dark visitors, ${range.label.toLowerCase()}`);
      const style = s.id === 'visitors' ? ` style="color: ${AFTER_DARK}"` : '';
      return `<div>
				<div class="flex items-center gap-2">
					<span class="text-2xl font-semibold tabular-nums text-foreground"${style}>${formatNumber(total)}</span>${badge}
				</div>
				<div class="text-[0.6875rem] text-muted-foreground">${escapeHtml(label)}</div>
			</div>`;
    });
    const todayText = series.map((s) => formatNumber(today[s.key])).join(' / ');
    const todayLabel = this.#views ? 'Today: views / After Dark' : 'Today';
    return `<div class="flex flex-wrap items-end gap-x-6 gap-y-2" aria-live="polite">
			${blocks.join('')}
			<div class="h-8 w-px bg-border"></div>
			<div>
				<div class="text-lg font-semibold tabular-nums text-foreground">${todayText}</div>
				<div class="text-[0.6875rem] text-muted-foreground">${todayLabel}</div>
			</div>
		</div>`;
  }

  // The DB-IP Lite database, laid out like the core widgets' lists.
  #geoHtml() {
    const geo = this.#data.geo;
    const rows = [
      ['Version', geo.installed ? (geo.release ?? 'Unknown release') : 'Not downloaded'],
      ...(geo.built ? [['Built', new Date(geo.built * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })]] : []),
      ['Last checked', geo.checked ? ago(geo.checked) : 'Never'],
      ...(geo.error ? [['Last result', geo.error, 'text-destructive']] : geo.result ? [['Last result', geo.result]] : []),
      ['Schedule', geo.schedule || 'Off'],
    ];
    let note = '';
    if (!geo.enabled) note = 'GeoIP is off in the plugin settings, so no location is blocked.';
    else if (!geo.locations) note = 'No blocked locations are set, so the scheduler doesn’t check for updates.';
    else if (!geo.installed) note = 'No location is blocked until the database is downloaded.';

    return `<div class="mb-4">
		<div class="mb-2 flex items-center justify-between gap-2">
			<h3 class="text-[0.75rem] font-medium text-muted-foreground">DB-IP Lite database</h3>
			<button type="button" data-check class="inline-flex h-6 items-center gap-1 rounded-md bg-primary px-2 text-[0.6875rem] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60" ${this.#checking ? 'disabled' : ''}>
				${this.#checking ? icon('loader', 11, 'animate-spin') : ''}${this.#checking ? 'Checking…' : 'Check now'}
			</button>
		</div>
		<dl class="grid gap-x-3 gap-y-1 text-[0.75rem]" style="grid-template-columns: auto minmax(0, 1fr)">
			${rows.map(([term, value, extra]) => `<dt class="text-muted-foreground">${term}</dt><dd class="min-w-0 break-words ${extra ?? 'text-foreground'}">${escapeHtml(value)}</dd>`).join('')}
		</dl>
		${note ? `<p class="mt-2 text-[0.6875rem] text-muted-foreground">${note}</p>` : ''}
	</div>
	<h3 class="mb-2 text-[0.75rem] font-medium text-muted-foreground">Visitors who switched it on</h3>`;
  }

  #render() {
    const title = this.#views ? 'Page Views + After Dark' : 'After Dark';
    const headIcon = this.#views ? icon('trendingUp', 15, 'lucide-trending-up') : icon('moon', 15, 'lucide-moon');
    const legend = this.#views && this.#data
      ? `<div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-muted-foreground" aria-hidden="true">
			<span class="inline-flex items-center gap-1.5"><span class="inline-block h-0.5 w-3 rounded-full bg-primary"></span>Page views</span>
			<span class="inline-flex items-center gap-1.5"><span class="inline-block h-0.5 w-3 rounded-full" style="background: ${AFTER_DARK}"></span>After Dark visitors</span>
		</div>`
      : '';

    this.innerHTML = `<div class="flex h-full min-h-[300px] flex-col rounded-lg border border-border bg-card p-5">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
		<h2 class="flex items-center gap-2 text-sm font-semibold text-foreground">${headIcon}${title}</h2>
		${this.#data ? this.#toggleHtml() : ''}
	</div>
	${this.#data && !this.#views ? this.#geoHtml() : ''}
	${this.#data ? this.#summaryHtml() : (this.#failed ? '<p class="text-[0.8125rem] text-muted-foreground">Couldn’t load the After Dark figures.</p>' : '')}
	${legend}
	<div data-chart style="display: contents"></div>
</div>`;

    this.querySelectorAll('[data-range]').forEach((button) => {
      button.addEventListener('click', () => this.#setRange(button.dataset.range));
    });
    this.querySelector('[data-check]')?.addEventListener('click', () => this.#check());
    this.#renderChart();
  }

  // The chart part of PopularityWidget.svelte, with one path set per series.
  #renderChart() {
    const host = this.querySelector('[data-chart]');
    if (!host || !this.#data) return;

    const { range, rows: chartData } = this.#rows();
    const series = this.#series();
    const chartMax = Math.max(...chartData.flatMap((p) => series.map((s) => p[s.key])), 1);
    const step = PLOT_W / Math.max(chartData.length - 1, 1);
    const ptsFor = (s) => chartData.map((p, i) => {
      const targetY = 250 - (chartMax > 0 ? (p[s.key] / chartMax) * 220 : 0);
      return { x: X0 + i * step, y: 250 + (targetY - 250) * this.#progress };
    });
    const paths = series.map((s) => {
      const pts = ptsFor(s);
      const curve = (i) => {
        const prev = pts[i - 1];
        const p = pts[i];
        const cpx = (prev.x + p.x) / 2;
        return `C ${cpx},${prev.y} ${cpx},${p.y} ${p.x},${p.y}`;
      };
      const linePath = pts.map((p, i) => (i === 0 ? `M ${p.x},${p.y}` : curve(i))).join(' ');
      const last = pts.length - 1;
      const settledPath = pts.slice(0, last).map((p, i) => (i === 0 ? `M ${p.x},${p.y}` : curve(i))).join(' ');
      const openPath = last > 0 ? `M ${pts[last - 1].x},${pts[last - 1].y} ${curve(last)}` : '';
      const areaPath = `${linePath} L ${pts[pts.length - 1].x},250 L ${pts[0].x},250 Z`;
      return { s, pts, linePath, last, settledPath, openPath, areaPath };
    });
    const pts = paths[0].pts;
    const hit = this.#active !== null && this.#active < pts.length ? this.#active : null;
    const caption = `${this.#views ? 'Page views and After Dark visitors' : 'After Dark visitors'}, ${range.label}`;

    const gradients = paths.map(({ s }) => `<linearGradient id="afterdark-${this.getAttribute('widget-id')}-${s.id}" x1="0" x2="0" y1="0" y2="1">
						<stop offset="0%" style="stop-color: ${s.color}" stop-opacity="0.3"></stop>
						<stop offset="100%" style="stop-color: ${s.color}" stop-opacity="0.02"></stop>
					</linearGradient>`).join('');
    const grid = [0, 0.25, 0.5, 0.75, 1].map((tick) => `<line x1="40" y1="${250 - tick * 220}" x2="695" y2="${250 - tick * 220}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3 3"></line>`).join('');
    const crosshair = hit !== null ? `<line x1="${pts[hit].x}" y1="20" x2="${pts[hit].x}" y2="250" stroke="currentColor" stroke-opacity="0.3" vector-effect="non-scaling-stroke"></line>` : '';
    const drawn = paths.map(({ s, pts: p, linePath, last, settledPath, openPath, areaPath }) => {
      const area = `<path d="${areaPath}" fill="url(#afterdark-${this.getAttribute('widget-id')}-${s.id})"></path>`;
      // The last point is today (or this month) and still filling up, so its segment is dashed.
      const line = last > 0
        ? `<path d="${settledPath}" fill="none" stroke="${s.color}" stroke-width="2"></path><path d="${openPath}" fill="none" stroke="${s.color}" stroke-width="2" stroke-dasharray="5 4" stroke-opacity="0.7"></path>`
        : `<path d="${linePath}" fill="none" stroke="${s.color}" stroke-width="2"></path>`;
      // Past a month of points the dots crowd into a bead line; hover still marks the point.
      const dots = p.length <= 31 ? p.map((q) => `<circle cx="${q.x}" cy="${q.y}" r="3" fill="${s.color}"></circle>`).join('') : '';
      return area + line + dots;
    }).join('');

    let readout = '';
    if (hit !== null) {
      const left = (pts[hit].x / VB_W) * 100;
      // Drawn in HTML rather than SVG so the stretched viewBox doesn't turn them into ellipses.
      const markers = paths.map(({ s, pts: p }) => `<span class="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card${s.id === 'views' ? ' bg-primary' : ''}" style="left: ${left}%; top: ${(p[hit].y / VB_H) * 100}%;${s.id === 'views' ? '' : ` background: ${s.color};`}"></span>`).join('');
      const top = (Math.min(...paths.map(({ pts: p }) => p[hit].y)) / VB_H) * 100;
      const lines = paths.map(({ s }) => `<div class="text-sm font-semibold tabular-nums text-popover-foreground"${s.id === 'visitors' ? ` style="color: ${s.color}"` : ''}>${plural(chartData[hit][s.key], s.one, s.many)}</div>`).join('');
      // Readout sits beside the point, never over it, clamped so it stays inside the plot.
      readout = `${markers}<div class="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 shadow-md" style="left: ${left}%; top: clamp(0px, calc(${top}% - 1.5rem), calc(100% - ${2.25 + paths.length}rem)); transform: translateX(${left > 55 ? 'calc(-100% - 0.75rem)' : '0.75rem'})">
					${lines}
					<div class="text-[0.6875rem] text-muted-foreground">${escapeHtml(chartData[hit].date)}${hit === pts.length - 1 ? ' · so far' : ''}</div>
				</div>`;
    }

    const rowsHtml = chartData.map((day) => `<tr><th scope="row">${escapeHtml(day.date)}</th><td>${series.map((s) => plural(day[s.key], s.one, s.many)).join(', ')}</td></tr>`).join('');
    const ticks = tickIndexes(chartData.length);
    const tickHtml = ticks.map((i, n) => `<span class="absolute whitespace-nowrap" style="left: ${(pts[i].x / VB_W) * 100}%; transform: translateX(${n === ticks.length - 1 ? '-100%' : '-50%'})">${escapeHtml(chartData[i].date)}</span>`).join('');

    // The plot element and its listeners stay in place, and only its contents are redrawn, so the
    // pointer never "leaves" a replaced element while it moves over the chart.
    let target = host.querySelector('[data-plot]');
    if (!target) {
      host.innerHTML = `<div data-plot class="relative mt-4 flex-1 cursor-crosshair touch-none rounded-md transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="group" tabindex="0"></div>
		<div data-ticks class="relative mt-1.5 h-4 text-[0.625rem] tabular-nums text-muted-foreground" aria-hidden="true"></div>`;
      target = host.querySelector('[data-plot]');
      this.#listen(target);
    }
    this.#count = chartData.length;
    this.#step = step;
    target.setAttribute('aria-label', caption);
    target.innerHTML = `<svg viewBox="0 0 ${VB_W} ${VB_H}" class="h-full w-full" preserveAspectRatio="none" aria-hidden="true">
				<defs>${gradients}</defs>
				${grid}${crosshair}${drawn}
			</svg>
			${readout}
			<table class="sr-only"><caption>${escapeHtml(caption)}</caption><tbody>${rowsHtml}</tbody></table>`;
    host.querySelector('[data-ticks]').innerHTML = tickHtml;
  }

  #count = 0;
  #step = 1;

  // Pointer and keyboard handling from PopularityWidget.svelte: the crosshair snaps to the nearest point.
  #listen(target) {
    const nearestIndex = (e) => {
      const rect = target.getBoundingClientRect();
      const vx = ((e.clientX - rect.left) / rect.width) * VB_W;
      return Math.min(this.#count - 1, Math.max(0, Math.round((vx - X0) / this.#step)));
    };
    const set = (value) => {
      if (value === this.#active) return;
      this.#active = value;
      this.#renderChart();
    };
    target.addEventListener('pointermove', (e) => set(nearestIndex(e)));
    target.addEventListener('pointerdown', (e) => set(nearestIndex(e)));
    target.addEventListener('pointerleave', () => set(null));
    target.addEventListener('focus', () => set(this.#active ?? this.#count - 1));
    target.addEventListener('blur', () => set(null));
    target.addEventListener('keydown', (e) => {
      const count = this.#count;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        set(Math.min(count - 1, Math.max(0, (this.#active ?? count - 1) + delta)));
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        set(e.key === 'Home' ? 0 : count - 1);
      } else if (e.key === 'Escape') {
        set(null);
      }
    });
  }
}

if (TAG && !customElements.get(TAG)) {
  customElements.define(TAG, AfterdarkWidget);
}
