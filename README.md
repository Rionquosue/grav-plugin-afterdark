# Age Verification Plugin

The **Age Verification** Plugin is an extension for [Grav CMS](https://github.com/getgrav/grav). 

## Installation

### Manual Installation

To install the plugin manually, download the zip-version of this repository and unzip it under `your-site-grav/user/plugins`. Then rename the folder to `age-verification`. You can find these files on [GitHub](https://github.com/nmorajda/grav-plugin-age-verification).

You should now have all the plugin files under

```bash
    /your/site/grav/user/plugins/age-verification
```

After installation, it's recommended to **copy** the configuration file `user/plugins/age-verification/age-verification.yaml` to `user/config/plugins/` and the template file `user/plugins/age-verification/templates/partials/age-verification-bar.html.twig` to `user/themes/your-theme/templates/partials/` to prevent them from being overwritten by future plugin updates.

## Usage

The plugin provides a slide toggle with two radio options, **Hide** and **Show**, as a block for the theme's navigation bar. Age-restricted content is not sent to the browser until the visitor selects **Show**. Selecting **Hide** clears the verification and removes the content again. Neither change reloads the page.

### Placing the toggle

Include the block where it should appear in the theme's navigation bar, including in the template used for 404 pages:

```twig
<nav class="navbar">
    {# ... menu items ... #}
    {% include 'partials/age-verification-bar.html.twig' %}
</nav>
```

Each include can override the configured toggle text and CSS class:

```twig
{% include 'partials/age-verification-bar.html.twig' with {
    label: '18+ content',
    hide: 'Off',
    show: 'On',
    class: 'navbar-age-toggle'
} %}
```

### Marking pages as age-restricted

Add `age_verification: true` to a page's frontmatter:

```yaml
---
title: Card 5
age_verification: true
---
```

Until the visitor is verified, these pages are unpublished for the request: they are left out of `page.collection()`, `.published()` filters and menus, and their own URL returns 404.

### Marking arbitrary markup as age-restricted

The Twig variable `age_verified` is `true` once the visitor is verified:

```twig
{% if age_verified %}
    <div class="card">...</div>
{% endif %}
```

### Regions updated by the toggle

Wrap every part of the theme that contains age-restricted content in an element with a `data-age-verification-region` attribute. Each name must be unique on the page. When the toggle changes, the plugin fetches the current URL again and replaces each region with the region of the same name from the response.

```twig
<div class="cards" data-age-verification-region="cards">
    {% for card in page.collection() %}
        {% include 'partials/card.html.twig' with { page: card } %}
    {% endfor %}
</div>
```

On the URL of an age-restricted page itself, the toggle replaces the whole `<body>`, switching between the page and the 404 page.

## Why Server-Side Verification

Age-restricted content is filtered server-side, so it is never present in the HTML sent to an unverified visitor and cannot be revealed by inspecting the page or manipulating client-side scripts.

## Configuration

You can customize the plugin by editing the `age-verification.yaml` file. The following options are available:

- **enabled**:  
  Enables or disables the age verification plugin functionality.  
  **Default:** `true` 

- **built_in_css**:  
  Determines if the plugin's default CSS styling is applied.  
  **Default:** `enabled` 

- **cookie_duration**:  
  Defines the duration (in seconds) for which the age verification cookie remains valid.  
  **Default:** `60` (60 seconds)

- **cookie_name**:  
  Sets the name of the age verification cookie.  
  **Default:** `age_verified`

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
  Extra CSS class added to the toggle block, alongside `age-verification-bar`, for styling it independently.  
  **Default:** `''`

**Example**

```yaml
enabled: true
built_in_css: true
cookie_duration: 86400 # 1 day in seconds (60 seconds * 60 minuts * 24 hours)
cookie_name: 'user-age-verified'
toggle_label: 'Mature content'
toggle_hide_text: 'Off'
toggle_show_text: 'On'
toggle_class: 'navbar-age-toggle'
```

## Default Styling

The plugin includes a default CSS file located in the `user/plugins/age-verification/assets` directory. This file defines the basic styling for the slide toggle. If `built_in_css` is set to `true` in the configuration file, these styles will be automatically applied. You can modify this file directly or add custom CSS in your theme to override the default styles as needed.
