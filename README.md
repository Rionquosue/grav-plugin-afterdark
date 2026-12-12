# After Dark Plugin

The **After Dark** Plugin is an extension for [Grav CMS](https://github.com/getgrav/grav). It hides pages and markup flagged as after-dark content until the visitor switches the After Dark toggle on.

## Installation

### Manual Installation

To install the plugin manually, download the zip-version of this repository and unzip it under `your-site-grav/user/plugins`. Then rename the folder to `afterdark`. You can find these files on [GitHub](https://github.com/Rionquosue/grav-plugin-afterdark).

You should now have all the plugin files under

```bash
    /your/site/grav/user/plugins/afterdark
```

After installation, it's recommended to **copy** the configuration file `user/plugins/afterdark/afterdark.yaml` to `user/config/plugins/` and the template file `user/plugins/afterdark/templates/partials/afterdark-toggle.html.twig` to `user/themes/your-theme/templates/partials/` to prevent them from being overwritten by future plugin updates.

## Usage

The plugin provides a slide toggle with two radio options, **Hide** and **Show**, as a block for the theme's navigation bar. After-dark content is not sent to the browser until the visitor selects **Show**. Selecting **Hide** clears the choice and removes the content again. Neither change reloads the page.

### Placing the toggle

Include the block where it should appear in the theme's navigation bar, including in the template used for 404 pages:

```twig
<nav class="navbar">
    {# ... menu items ... #}
    {% include 'partials/afterdark-toggle.html.twig' %}
</nav>
```

Each include can override the configured toggle text and CSS class:

```twig
{% include 'partials/afterdark-toggle.html.twig' with {
    label: '18+ content',
    hide: 'Off',
    show: 'On',
    class: 'navbar-afterdark'
} %}
```

### Age confirmation

Switching the toggle on first opens a frame in the middle of the screen with the confirmation text and **Yes** and **No** buttons. While the frame is open the rest of the page cannot be used. After Dark is switched on only when the visitor selects **Yes**; **No** or the Escape key closes the frame and leaves it off. Switching After Dark off does not ask. Once a visitor selects **Yes**, they are not asked again for the rest of the browser session, even after switching After Dark off; a second session cookie, `<cookie_name>_confirmed`, records this and follows the same `max_lifetime` limit.

The frame is a self-declaration. It does not meet laws that require a visitor's age to be verified, such as the UK Online Safety Act or US state laws like Texas HB 1181.

The frame is part of `partials/afterdark-toggle.html.twig`. A copy of that template made before this version has no frame, and the toggle then refuses to switch on; copy the template again.

### Blocked locations

Location blocking is off until **Enable GeoIP** (`geo_enabled`) is switched on in the plugin settings. With it on, visitors in a blocked location cannot switch After Dark on. Switching the toggle on shows them a frame with the blocked text and only an **OK** button, and the server refuses to set the After Dark cookie for them. A visitor who switched After Dark on and is later in a blocked location loses it.

Each entry in `geo_blocked` is a country ISO code (`GB`), or a country code, a slash and the English name of a state or province (`US/Texas`). Leaving the list empty turns location blocking off.

Locations come from the free [DB-IP IP to City Lite](https://db-ip.com/db/download/ip-to-city-lite) database, published monthly under the Creative Commons Attribution 4.0 licence. The blocked frame carries the `IP Geolocation by DB-IP` link the licence requires. The database is looked up only when a visitor switches After Dark on, and on requests that carry the After Dark cookie. An address the database has no location for, such as a private network address, is not blocked.

While GeoIP is enabled and blocked locations are set, the Grav scheduler job `afterdark-geoip` downloads the database to `user/data/afterdark/` and checks for each new month's file on the `geo_update_schedule` schedule. The Grav scheduler must be running. To download the database straight away:

```bash
bin/grav scheduler -r afterdark-geoip
```

With Admin2, the **Check now** button on the After Dark dashboard widget does the same.

Until the database has been downloaded, or if it cannot be read, no location is blocked: After Dark works on the visitor's word alone, with the age confirmation frame.

Behind a proxy or CDN, the visitor's address must reach Grav: enable the matching `system.http_x_forwarded` setting so Grav reads it from the forwarded header.

### Dashboard widgets

With Admin2 and the API plugin, the dashboard gets two widgets, for accounts with the System read permission. Their charts are copied from Admin2's Page Views widget (curved line over a fading fill, dashed line for the day or month still running, the 7D to 12M time frames, the change against the period before, hover and arrow-key readouts). After Dark is drawn in deep blue.

- **Page Views + After Dark:** the Page Views chart, with the visitors who switched After Dark on drawn beside the page views on the same scale.
- **After Dark:**
  - **DB-IP Lite database**, on one line: whether it is up to date (with its release month; hover for what the last check found), when it was last checked by the scheduler or by hand, and **Check now**. **Check now** (System write permission) checks DB-IP straight away and downloads a newer database if one is out. Only one check runs at a time.
  - **Visitors who switched it on:** the same chart for those visitors alone.

A visitor counts once per browser session, the first time they confirm their age; switching off and on again doesn't count twice. Visitors in a blocked location aren't counted. Only a number per day is stored, in `user/data/afterdark/activations.json`, kept for 400 days. Each widget remembers its time frame in the browser.

The widgets' data comes from `GET /api/v1/afterdark/dashboard`, and Check now posts to `/api/v1/afterdark/geoip/check`.

### Marking pages as after-dark

Add `afterdark: true` to a page's frontmatter:

```yaml
---
title: Card 5
afterdark: true
---
```

Until the visitor switches the toggle on, these pages are unpublished for the request: they are left out of `page.collection()`, `.published()` filters and menus, and their own URL returns 404.

### Marking arbitrary markup as after-dark

The Twig variable `afterdark_shown` is `true` once the visitor has switched the toggle on:

```twig
{% if afterdark_shown %}
    <div class="card">...</div>
{% endif %}
```

### Regions updated by the toggle

Wrap every part of the theme that contains after-dark content in an element with a `data-afterdark-region` attribute. Each name must be unique on the page. When the toggle changes, the plugin fetches the current URL again and replaces each region with the region of the same name from the response.

```twig
<div class="cards" data-afterdark-region="cards">
    {% for card in page.collection() %}
        {% include 'partials/card.html.twig' with { page: card } %}
    {% endfor %}
</div>
```

On the URL of an after-dark page itself, the toggle replaces the whole `<body>`, switching between the page and the 404 page.

After each swap the plugin dispatches an `afterdark:change` event on `document`, with `event.detail.shown` set to `true` or `false`, so the theme can re-initialise scripts on the new markup:

```js
document.addEventListener('afterdark:change', () => initGallery());
```

## Why Server-Side Filtering

After-dark content is filtered server-side, so it is never present in the HTML sent to a visitor who has not switched the toggle on and cannot be revealed by inspecting the page or manipulating client-side scripts.

## Configuration

You can customize the plugin by editing the `afterdark.yaml` file. The following options are available:

- **enabled**:  
  Enables or disables the plugin.  
  **Default:** `true` 

- **built_in_css**:  
  Determines if the plugin's default CSS styling is applied.  
  **Default:** `enabled` 

- **max_lifetime**:  
  The After Dark cookie is a session cookie, so it ends when the browser session ends. The server also stops honouring it this many seconds after it was set, even if the browser restores the session.  
  **Default:** `57600` (16 hours)

- **cookie_name**:  
  Sets the name of the After Dark cookie. The age confirmation cookie uses this name followed by `_confirmed`.  
  **Default:** `afterdark_shown`

- **toggle_label**:  
  Text shown before the toggle. Empty uses the translated default.  
  **Default:** `''`

- **toggle_hide_text**:  
  Text for the Hide option. Empty uses the translated default.  
  **Default:** `''`

- **toggle_show_text**:  
  Text for the Show option. Empty uses the translated default.  
  **Default:** `''`

- **toggle_class**:  
  Extra CSS class added to the toggle block, alongside `afterdark-toggle`, for styling it independently.  
  **Default:** `''`

- **colors** (Toggle Colours):  
  The toggle's colours. They're written as CSS variables on `:root` (`--afterdark-label`, `--afterdark-label-on`, `--afterdark-track`, `--afterdark-track-on`, `--afterdark-knob`, `--afterdark-glow`, `--afterdark-focus`), with or without the built-in CSS, so a theme can use them too. An empty value uses the default.  
  **Defaults:** label `#FEE78A`, label when on `#EAB308`, switch `#D9BF9738`, switch when on `#EAB308`, knob `#D9BF97`, glow when on `#EAB30873`, focus ring `#EAB308`

- **confirm_title**:  
  Heading of the age confirmation frame. Empty uses the translated default.  
  **Default:** `''`

- **confirm_text**:  
  Text of the age confirmation frame. A blank line starts a new paragraph. Empty uses the translated default.  
  **Default:** `''`

- **confirm_yes_text**:  
  Text for the button that switches After Dark on. Empty uses the translated default.  
  **Default:** `''`

- **confirm_no_text**:  
  Text for the button that leaves After Dark off. Empty uses the translated default.  
  **Default:** `''`

- **geo_enabled**:  
  Looks visitors up in the DB-IP Lite database and applies `geo_blocked`.  
  **Default:** `false`

- **geo_blocked**:  
  Locations where After Dark cannot be switched on: country ISO codes (`GB`) or `country/state or province` (`US/Texas`). Empty turns location blocking off.  
  **Default:** `[]`

- **geo_update_schedule**:  
  When the scheduler checks for the month's DB-IP Lite database.  
  **Default:** `'@daily'`

- **geo_blocked_title**:  
  Heading of the frame shown in a blocked location. Empty uses the translated default.  
  **Default:** `''`

- **geo_blocked_text**:  
  Text of the frame shown in a blocked location. A blank line starts a new paragraph. Empty uses the translated default.  
  **Default:** `''`

- **geo_blocked_ok_text**:  
  Text for the button that closes the blocked frame. Empty uses the translated default.  
  **Default:** `''`

**Example**

```yaml
enabled: true
built_in_css: true
max_lifetime: 28800 # 8 hours in seconds
cookie_name: 'user-afterdark'
toggle_label: 'Mature content'
toggle_hide_text: 'Off'
toggle_show_text: 'On'
toggle_class: 'navbar-afterdark'
```

## Default Styling

The plugin includes a default CSS file located in the `user/plugins/afterdark/assets` directory. This file defines the basic styling for the slide toggle and the age confirmation frame. If `built_in_css` is set to `true` in the configuration file, these styles will be automatically applied. You can modify this file directly or add custom CSS in your theme to override the default styles as needed.

## Credits

After Dark is maintained by [Rionquosue](https://github.com/Rionquosue). It began as a fork of [grav-plugin-age-verification](https://github.com/nmorajda/grav-plugin-age-verification) by n.morajda (abmstudio.pl), released under the MIT licence.
