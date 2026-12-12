// Admin2 dashboard widget: the DB-IP Lite database After Dark uses for blocked locations (its release,
// when DB-IP built it, when it was last checked, and a Check now button), and the visitors who switched
// After Dark on per day, as a bar chart, and a second chart setting them beside the site's page views
// per day (the Page Views widget's data). A visitor counts once per browser session.
// Admin2 sets window.__GRAV_WIDGET_TAG to the element name it mounts, and provides the signed-in API
// client (window.__GRAV_API) and toasts (window.__GRAV_TOAST).

const TAG = window.__GRAV_WIDGET_TAG;

const RANGES = [7, 14, 30, 90];

const STYLE = `
  :host { display: block; height: 100%; }
  .card {
    box-sizing: border-box; height: 100%; display: flex; flex-direction: column; gap: .75rem;
    padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius, .5rem);
    background: var(--card); color: var(--foreground); font-size: .8125rem; min-width: 0;
  }
  .head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; flex-wrap: wrap; }
  h3 { margin: 0; font-size: .875rem; font-weight: 600; }
  h4 { margin: 0; font-size: .75rem; font-weight: 600; color: var(--muted-foreground); text-transform: uppercase; letter-spacing: .04em; }
  section { display: flex; flex-direction: column; gap: .5rem; min-width: 0; }
  section + section { border-top: 1px solid var(--border); padding-top: .75rem; }
  button {
    font: inherit; font-size: .75rem; font-weight: 500; cursor: pointer; padding: .375rem .75rem;
    min-height: 1.5rem; border: 0; border-radius: calc(var(--radius, .5rem) - 2px);
    background: var(--primary); color: var(--primary-foreground);
  }
  button:disabled { opacity: .5; cursor: default; }
  button:focus-visible { outline: 2px solid var(--ring, var(--primary)); outline-offset: 2px; }
  .ranges { display: inline-flex; border: 1px solid var(--border); border-radius: calc(var(--radius, .5rem) - 2px); overflow: hidden; }
  .ranges button { border-radius: 0; background: transparent; color: var(--muted-foreground); padding: .25rem .5rem; }
  .ranges button[aria-pressed="true"] { background: var(--muted, var(--border)); color: var(--foreground); }
  dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: .25rem .75rem; }
  dt { color: var(--muted-foreground); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(4.5rem, 1fr)); gap: .5rem; }
  .stat { display: flex; flex-direction: column; }
  .stat strong { font-size: 1.125rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .stat span { color: var(--muted-foreground); font-size: .75rem; }
  .chart {
    list-style: none; margin: 0; padding: 0; height: 6rem; display: grid; grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr); align-items: end; gap: 1px; border-bottom: 1px solid var(--border);
  }
  .chart li { height: 100%; display: flex; align-items: flex-end; min-width: 0; }
  .bar { display: block; width: 100%; min-height: 1px; background: var(--primary); border-radius: 2px 2px 0 0; }
  .bar.zero { background: var(--border); }
  .axis { display: flex; justify-content: space-between; gap: .5rem; color: var(--muted-foreground); font-size: .6875rem; }
  .pairs li { gap: 1px; }
  .pairs .bar.views { background: var(--muted-foreground); opacity: .45; }
  .legend { display: flex; flex-wrap: wrap; gap: .25rem .75rem; color: var(--muted-foreground); font-size: .75rem; }
  .legend span { display: inline-flex; align-items: center; gap: .375rem; }
  .swatch { width: .625rem; height: .625rem; border-radius: 2px; background: var(--primary); }
  .swatch.views { background: var(--muted-foreground); opacity: .45; }
  .note { margin: 0; color: var(--muted-foreground); }
  .error { color: var(--destructive); }
  .warn { color: var(--warning, #d97706); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

const ago = (seconds) => {
  const s = Math.max(0, Math.round(Date.now() / 1000 - seconds));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// A YYYY-MM-DD key as a short local date; parsed as local midnight so the day doesn't shift.
const dayLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

class AfterdarkWidget extends HTMLElement {
  #data = null;
  #error = '';
  #days = 30;
  #checking = false;
  #loading = true;

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
    }
    this.#render();
    this.#load();
  }

  async #load() {
    try {
      this.#data = await window.__GRAV_API.get(`/afterdark/dashboard?days=${this.#days}`);
      this.#error = '';
    } catch (e) {
      this.#error = e?.message ?? String(e);
    }
    this.#loading = false;
    this.#render();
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

  #range(days) {
    if (days === this.#days) return;
    this.#days = days;
    this.#load();
  }

  #geoSection(geo) {
    const section = el('section');
    const head = el('div', 'head');
    head.append(el('h4', '', 'DB-IP Lite database'));
    const check = el('button', '', this.#checking ? 'Checking…' : 'Check now');
    check.type = 'button';
    check.title = 'Check DB-IP for a newer database and download it if one is out';
    check.disabled = this.#checking;
    check.addEventListener('click', () => this.#check());
    head.append(check);
    section.append(head);

    const list = el('dl');
    const row = (term, value, className) => {
      list.append(el('dt', '', term), el('dd', className ?? '', value));
    };
    row('Version', geo.installed ? (geo.release ?? 'Unknown release') : 'Not downloaded');
    if (geo.built) {
      row('Built', new Date(geo.built * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }));
    }
    row('Last checked', geo.checked ? ago(geo.checked) : 'Never');
    if (geo.error) {
      row('Last result', geo.error, 'error');
    } else if (geo.result) {
      row('Last result', geo.result);
    }
    row('Schedule', geo.schedule || 'Off');
    section.append(list);

    if (!geo.enabled) {
      section.append(el('p', 'note', 'GeoIP is off in the plugin settings, so no location is blocked.'));
    } else if (!geo.locations) {
      section.append(el('p', 'note', 'No blocked locations are set, so the scheduler doesn’t check for updates.'));
    } else if (!geo.installed) {
      section.append(el('p', 'note warn', 'No location is blocked until the database is downloaded.'));
    }
    return section;
  }

  #activationSection(activations) {
    const section = el('section');
    const head = el('div', 'head');
    head.append(el('h4', '', 'Visitors who switched it on'));
    const ranges = el('div', 'ranges');
    ranges.setAttribute('role', 'group');
    ranges.setAttribute('aria-label', 'Chart range');
    for (const days of RANGES) {
      const button = el('button', '', `${days}d`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(days === this.#days));
      button.title = `Last ${days} days`;
      button.addEventListener('click', () => this.#range(days));
      ranges.append(button);
    }
    head.append(ranges);
    section.append(head);

    const stats = el('div', 'stats');
    const summary = activations.summary;
    for (const [label, value] of [['Today', summary.today], ['7 days', summary.week], ['30 days', summary.month], ['12 months', summary.year]]) {
      const stat = el('div', 'stat');
      stat.append(el('strong', '', String(value)), el('span', '', label));
      stats.append(stat);
    }
    section.append(stats);

    const rows = activations.chart;
    const max = Math.max(1, ...rows.map((row) => row.visitors));
    const chart = el('ul', 'chart');
    chart.setAttribute('aria-label', `Visitors who switched After Dark on, per day, last ${rows.length} days`);
    for (const row of rows) {
      const item = el('li');
      const text = `${dayLabel(row.date)}: ${row.visitors} visitor${row.visitors === 1 ? '' : 's'}`;
      item.title = text;
      const bar = el('span', `bar${row.visitors ? '' : ' zero'}`);
      bar.setAttribute('aria-hidden', 'true');
      bar.style.height = `${(100 * row.visitors) / max}%`;
      item.append(bar, el('span', 'sr-only', text));
      chart.append(item);
    }
    section.append(chart);

    if (rows.length) {
      const axis = el('div', 'axis');
      axis.setAttribute('aria-hidden', 'true');
      axis.append(el('span', '', dayLabel(rows[0].date)), el('span', '', `Peak ${Math.max(0, ...rows.map((r) => r.visitors))}`), el('span', '', dayLabel(rows[rows.length - 1].date)));
      section.append(axis);
    }
    section.append(el('p', 'note', 'Each visitor counts once per browser session, the first time they confirm their age.'));
    return section;
  }

  // Page views (the Page Views widget's data) and After Dark visitors per day, side by side on one scale.
  #viewsSection(activations) {
    const section = el('section');
    const head = el('div', 'head');
    head.append(el('h4', '', 'Page views and After Dark'));
    section.append(head);

    const rows = activations.chart;
    const views = rows.reduce((total, row) => total + row.views, 0);
    const visitors = rows.reduce((total, row) => total + row.visitors, 0);
    const stats = el('div', 'stats');
    const per100 = views ? ((100 * visitors) / views).toFixed(1) : '0.0';
    for (const [label, value] of [[`Page views, ${rows.length} days`, views], [`After Dark visitors, ${rows.length} days`, visitors], ['Visitors per 100 views', per100]]) {
      const stat = el('div', 'stat');
      stat.append(el('strong', '', String(value)), el('span', '', label));
      stats.append(stat);
    }
    section.append(stats);

    const legend = el('div', 'legend');
    legend.setAttribute('aria-hidden', 'true');
    for (const [className, label] of [['swatch views', 'Page views'], ['swatch', 'After Dark visitors']]) {
      const item = el('span');
      item.append(el('i', className), document.createTextNode(label));
      legend.append(item);
    }
    section.append(legend);

    const max = Math.max(1, ...rows.map((row) => Math.max(row.views, row.visitors)));
    const chart = el('ul', 'chart pairs');
    chart.setAttribute('aria-label', `Page views and After Dark visitors, per day, last ${rows.length} days`);
    for (const row of rows) {
      const item = el('li');
      const text = `${dayLabel(row.date)}: ${row.views} page view${row.views === 1 ? '' : 's'}, ${row.visitors} After Dark visitor${row.visitors === 1 ? '' : 's'}`;
      item.title = text;
      for (const [value, className] of [[row.views, 'views'], [row.visitors, '']]) {
        const bar = el('span', `bar ${className}${value ? '' : ' zero'}`);
        bar.setAttribute('aria-hidden', 'true');
        bar.style.height = `${(100 * value) / max}%`;
        item.append(bar);
      }
      item.append(el('span', 'sr-only', text));
      chart.append(item);
    }
    section.append(chart);

    if (rows.length) {
      const axis = el('div', 'axis');
      axis.setAttribute('aria-hidden', 'true');
      axis.append(el('span', '', dayLabel(rows[0].date)), el('span', '', `Peak ${max}`), el('span', '', dayLabel(rows[rows.length - 1].date)));
      section.append(axis);
    }
    return section;
  }

  #render() {
    const card = el('div', 'card');
    const head = el('div', 'head');
    head.append(el('h3', '', 'After Dark'));
    card.append(head);

    if (this.#loading) {
      card.append(el('p', 'note', 'Loading…'));
    } else if (this.#error) {
      card.append(el('p', 'note error', this.#error));
    } else {
      card.append(
        this.#geoSection(this.#data.geo),
        this.#activationSection(this.#data.activations),
        this.#viewsSection(this.#data.activations),
      );
    }

    this.shadowRoot.replaceChildren(el('style', '', STYLE), card);
  }
}

if (TAG && !customElements.get(TAG)) {
  customElements.define(TAG, AfterdarkWidget);
}
