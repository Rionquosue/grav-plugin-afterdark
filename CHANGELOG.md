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
