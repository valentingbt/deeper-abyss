<div align="center">

<h1>
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/logo/logo-dark.svg">
<img src="docs/logo/logo-light.svg" alt="Deeper Abyss" width="420">
</picture>
</h1>

A dark, streaming-style theme for Jellyfin 12, on desktop, phone and TV.<br>
Based on [Abyss](https://github.com/AumGupta/abyss-jellyfin) by Om Gupta.

[Install](#install) · [Customise](#customise) · [Uninstall](#uninstall) · [Report a problem](https://github.com/valentingbt/deeper-abyss/issues)

<img src="docs/screenshots/home.webp" alt="Home page with a full-window banner and the Continue Watching row over its foot" width="100%">

</div>

> [!NOTE]
> This is an unofficial, free project. It is not made or endorsed by the author of Abyss or by the Jellyfin team. Please report problems [here](https://github.com/valentingbt/deeper-abyss/issues), not to them.

## What it adds to Abyss

Abyss gives Jellyfin its dark look, its glass surfaces and its home banner. Deeper Abyss keeps all of that and reworks the pages you spend time on.

**Home page.** The banner takes turns between the Top 10 (with the optional plugins below), what is new and what you have not seen yet, and says why each title is there. On a computer it fills the window, with the first row over its foot. Stop the mouse on a poster and a larger card opens over it, with Play, Favorite, Watched and More info. Titles you have started show their logo and the time left.

<img src="docs/screenshots/hover.webp" alt="A larger card open over a poster, with Play, Favorite, Watched and More info" width="100%">

**Libraries.** A film or series library opens like the home page: a banner with titles you have not seen, then rows with the latest, the best rated and each genre. Series start with the episodes to watch next. Genres are shown in your language, and the same genre in two languages makes one row. "All movies" opens Jellyfin's own page, with its sorting and filters. On TVs and in the classic layout, libraries keep Jellyfin's page.

**Film and series pages.** The backdrop fills the page, with the title, summary and Play button on top. Quality badges (4K, HDR, 5.1), round cast portraits, an About block and similar titles come below. The previous film's image no longer flashes when you open a page.

<img src="docs/screenshots/movie.webp" alt="Film page with a full-width backdrop" width="100%">

**Episodes on the series page.** Pick a season and see its episodes right there, with their image, length and summary.

<img src="docs/screenshots/episodes.webp" alt="Series page with its list of episodes" width="100%">

**Actor and director pages.** A large portrait fades into the page, next to the name, age and biography. Their titles in your library come right below, in one row.

**Settings.** The menu and its pages are laid out like the account page of a streaming service. A Save bar appears only when you have changed something.

<img src="docs/screenshots/settings.webp" alt="Playback settings with the unsaved changes bar" width="100%">

**Phone and TV.** Both have their own layouts, and the TV one works with a remote.

<img src="docs/screenshots/phone.webp" alt="Home, rows, film and episodes on a phone" width="100%">

<img src="docs/screenshots/tv.webp" alt="Film page on a TV" width="100%">

**Top bar.** In Jellyfin's modern interface, the logo sits on the left and the tabs in a centred pill. On the page of a film or a series, the tabs make way for the picture.

**Also:** the banner speaks English, French, Spanish and German, and the highlight slides from one tab to the next.

**Home rows (optional).** This is the only part that needs other plugins. With [Home Screen Sections](https://github.com/IAmParadox27/jellyfin-plugin-home-sections), the home page gets a Top 10 with large numbers, big pictures with logos for Hidden Gems, and release dates written as "Tomorrow" or "29 December". A film you keep in both normal and 4K is shown once. See [what to install](SETUP.md#home-rows).

<img src="docs/screenshots/rows.webp" alt="Home page rows: a Top 10 with large numbers, then Hidden Gems with large pictures and logos" width="100%">

## Install

You need Jellyfin 12 and an administrator account. It works the same way on Windows, Linux, macOS and Docker.

1. In **Dashboard > Plugins**, open the repositories and add this one:

   ```text
   https://github.com/valentingbt/deeper-abyss/releases/latest/download/manifest.json
   ```

2. In the plugin catalogue, install **Deeper Abyss**.
3. Restart Jellyfin, then reload the page with **Ctrl + F5**, or close and reopen the app.

**Already using Abyss or an earlier Deeper Abyss?** Do the same. The plugin takes over from it at the restart and keeps the rest of your custom CSS.

### After installing

- In **Settings > Display**, the theme must be **Dark**. It is Jellyfin's default.
- **On each TV**, turn on **Settings > Display > Backdrops**. Jellyfin turns it off on TVs by default, and without it film pages keep Jellyfin's usual layout.
- In **Settings > Home**, this order works best: Continue Watching, Next Up, My Media, Recently Added.
- **For the Top 10 and the other extra rows**, add the [optional plugins](SETUP.md#home-rows).

### Without the plugin

An [installer](SETUP.md#installer) and [manual steps](SETUP.md#by-hand) are still there. With them, each update of the theme or of Jellyfin has to be followed by hand.

## Update

There is nothing to do: Jellyfin looks for new versions of its plugins every day and downloads them. They apply the next time Jellyfin restarts, and administrators see a notice on the home page until then.

If you used the installer, [install the plugin](#install) once to get automatic updates.

## Uninstall

In **Dashboard > Plugins**, uninstall **Deeper Abyss** and restart Jellyfin. Your other custom CSS stays in place. If you had used the installer before, run it too and choose **Uninstall**.

## Customise

The settings of the plugin, in **Dashboard > Plugins > Deeper Abyss**, let you choose the accent colour and turn on a light version for slow devices, with less blur, shadows and motion.

For anything else, add your changes in **Dashboard > Branding > Custom CSS**, after the lines of the theme:

```css
:root {
    --abyss-accent: 100, 160, 255;          /* accent colour: R, G, B */
    --abyss-accent-channel: 100 160 255;    /* the same colour, with spaces */
    --abyss-radius: 24px;                   /* rounded corners */
    --abyss-indicator: 55, 55, 55;          /* background of the small counters */
    --abyss-library: 0;                     /* libraries keep Jellyfin's own page */
}
```

**Already using Jellyfin Enhanced or Media Bar Enhanced?** Matching styles are included: turn them on in the settings of the plugin.

## Compatibility

| | |
|---|---|
| Jellyfin 12.4 | Tested |
| Jellyfin 12.0 to 12.3 | Should work, not tested |
| Jellyfin 10.11 and earlier | Not supported. Use [Abyss](https://github.com/AumGupta/abyss-jellyfin) |

It is tested in Chrome with the desktop, phone and TV layouts. It applies to the browser and to apps that display Jellyfin's web pages. Apps with their own interface, such as Swiftfin or the Android TV app, ignore custom themes. The Samsung TV app carries its own copy of the web pages, so the plugin does not reach it.

The Dark theme is required. The administration dashboard is not restyled.

## Thanks

- [Om Gupta](https://github.com/AumGupta), author of [Abyss](https://github.com/AumGupta/abyss-jellyfin), and its contributors. Most of the code here is theirs. If you like this theme, [give Abyss a star or support its author](https://github.com/AumGupta/abyss-jellyfin).
- The [Jellyfin](https://jellyfin.org) team.
- [Blender Studio](https://studio.blender.org), whose open films appear in the screenshots: see the [image credits](docs/screenshots/CREDITS.md).

## License

[MIT](LICENSE), like Abyss.
