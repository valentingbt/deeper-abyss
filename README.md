<div align="center">

# Deeper Abyss

A dark, streaming-style theme for Jellyfin 12, on desktop, phone and TV.<br>
Based on [Abyss](https://github.com/AumGupta/abyss-jellyfin) by Om Gupta.

[Install](#install) · [Customise](#customise) · [Uninstall](#uninstall) · [Report a problem](https://github.com/valentingbt/deeper-abyss/issues)

<img src="docs/screenshots/home.webp" alt="Home page with a full-width banner and the Continue Watching row" width="100%">

</div>

> [!NOTE]
> This is an unofficial, free project. It is not made or endorsed by the author of Abyss or by the Jellyfin team. Please report problems [here](https://github.com/valentingbt/deeper-abyss/issues), not to them.

## What it adds to Abyss

Abyss gives Jellyfin its dark look, its glass surfaces and its home banner. Deeper Abyss keeps all of that and reworks the pages you spend time on.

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

**Top bar.** In Jellyfin's modern interface, the logo sits on the left and the tabs in a centred pill.

**Also:** the banner speaks English, French, Spanish and German, and the highlight slides from one tab to the next.

**Home rows (optional).** This is the only part that needs plugins. With [Home Screen Sections](https://github.com/IAmParadox27/jellyfin-plugin-home-sections), the home page gets a Top 10 with large numbers, big pictures with logos for Hidden Gems, and release dates written as "Tomorrow" or "29 December". A film you keep in both normal and 4K is shown once. See [what to install](SETUP.md#home-rows).

<img src="docs/screenshots/rows.webp" alt="Home page rows: a Top 10 with large numbers, then Hidden Gems with large pictures and logos" width="100%">

## Install

You need Jellyfin 12 and access to the machine it runs on. No plugin is required. The installer asks for your server address and an administrator account. It sends them only to your own server and does not store them.

If you already use Abyss, run this installer on top of it: it replaces Abyss and keeps the rest of your custom CSS.

### Linux and macOS

```bash
curl -fsSL https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.1.2/setup.sh -o setup.sh
sudo bash setup.sh
```

### Windows

In PowerShell, opened with **Run as administrator**:

```powershell
irm https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.1.2/setup.ps1 | iex
```

### Docker, or by hand

See the [setup guide](SETUP.md).

### After installing

- Reload the page with **Ctrl + F5**, or close and reopen the app.
- **On each TV**, turn on **Settings > Display > Backdrops**. Jellyfin turns it off on TVs by default, and without it film pages keep Jellyfin's usual layout.
- **For the Top 10 and the other extra rows**, add the [optional plugins](SETUP.md#home-rows). The installer does not install them.
- A Jellyfin update removes the scripts. Run the installer again afterwards.

## Update

Run the install command of the [latest release](https://github.com/valentingbt/deeper-abyss/releases/latest). Administrators also see a notice on the home page when a new version is out.

The theme has two parts, the CSS and three script files, and **both must be the same version**. That is why the address contains a version number instead of always following the latest changes.

## Uninstall

Run the installer again and choose **Uninstall**. It removes the theme and leaves your other custom CSS in place.

## Customise

Add your changes in **Dashboard > Branding > Custom CSS**, after the theme:

```css
:root {
    --abyss-accent: 100, 160, 255;          /* accent colour: R, G, B */
    --abyss-accent-channel: 100 160 255;    /* the same colour, with spaces */
    --abyss-radius: 24px;                   /* rounded corners */
    --abyss-indicator: 55, 55, 55;          /* background of the small counters */
}
```

**Slow device?** Add the light version on the line after the theme. It reduces blur, shadows and motion:

```css
@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.1.2/styles/abyss-lite.css');
```

**Already using Jellyfin Enhanced or Media Bar Enhanced?** [Matching styles](SETUP.md#plugins) are included.

## Compatibility

| | |
|---|---|
| Jellyfin 12.4 | Tested |
| Jellyfin 12.0 to 12.3 | Should work, not tested |
| Jellyfin 10.11 and earlier | Not supported. Use [Abyss](https://github.com/AumGupta/abyss-jellyfin) |

It is tested in Chrome with the desktop, phone and TV layouts. It applies to the browser and to apps that display Jellyfin's web pages. Apps with their own interface, such as Swiftfin or the Android TV app, ignore custom themes.

The Dark theme is required, and the installer selects it. The administration dashboard is not restyled.

## Thanks

- [Om Gupta](https://github.com/AumGupta), author of [Abyss](https://github.com/AumGupta/abyss-jellyfin), and its contributors. Most of the code here is theirs. If you like this theme, [give Abyss a star or support its author](https://github.com/AumGupta/abyss-jellyfin).
- The [Jellyfin](https://jellyfin.org) team.
- [Blender Studio](https://studio.blender.org), whose open films appear in the screenshots: see the [image credits](docs/screenshots/CREDITS.md).

## License

[MIT](LICENSE), like Abyss.
