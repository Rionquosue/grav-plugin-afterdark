# v0.2.10
## 12/11/2026

1. [](#improved)
    * One **After Dark** dashboard widget instead of two: the DB-IP Lite status line, then the Page Views chart with the After Dark visitors beside the page views. The separate Page Views + After Dark widget and the visitors-only chart are gone
    * The widget's sizes are medium to full width, large by default, so the chart has room

# v0.2.9
## 12/11/2026

1. [](#improved)
    * The After Dark dashboard widget shows the DB-IP Lite database on one line: whether it is up to date and when it was last checked, beside **Check now**. Hover the status for what the last check found

# v0.2.8
## 12/11/2026

1. [](#new)
    * Admin2 dashboard widgets (needs the API plugin). Their charts are copied from Admin2's Page Views widget, with After Dark in deep blue:
        * **Page Views + After Dark**: page views and the visitors who switched After Dark on, per day or month, on one chart
        * **After Dark**: the DB-IP Lite database's version and build date, when it was last checked and what was found, a **Check now** button, and the visitors who switched After Dark on
    * Visitors who switch After Dark on are counted once per browser session, as one number per day in `user/data/afterdark/activations.json`; nothing about the visitor is stored
2. [](#improved)
    * Each DB-IP Lite check, scheduled or by hand, is recorded with its result, and only one runs at a time

# v0.2.7
## 12/09/2026

1. [](#improved)
    * The switch's endpoint accepts only the exact request the switch sends: one form field, `afterdark=show|hide|check`, with no files, no query string and no other fields, from the same site. Anything else naming `afterdark` gets a 400 and sets no cookie
    * Cookie values longer than a Unix time are refused
    * The switch posts to the page's path without its query string

# v0.2.6
## 12/09/2026

1. [](#bugfix)
    * While the age or location dialog is open, the page keeps its scrollbar's space so it doesn't shift sideways

# v0.2.5
## 12/07/2026

1. [](#improved)
    * Center the Yes/No age verification bar vertically while preserving its width.

# v0.2.4
## 12/06/2026

1. [](#new)
    * **Toggle Colours** settings: the label (off and on), the switch (off and on), its knob, its glow and its focus ring, written as `--afterdark-*` CSS variables that the built-in CSS and themes use. The defaults follow the Wingspread palette

# v0.1.0
##  11/12/2024

1. [](#new)
    * ChangeLog started...
