# Progress bars

Use `.progression_bar` on an element with a unitless `--percentage` from 0 to 100:

```html
<div class="progression_bar" style="--percentage: 50"></div>
```

The class is visual only; add appropriate accessibility attributes when the bar conveys progress.
Add `progress_bar fancy` for a subtle animated fill. The animation respects reduced-motion settings.