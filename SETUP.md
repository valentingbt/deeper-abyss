# Setup guide

The [plugin](README.md#install) is the simplest way to install the theme, and the only one that updates itself. Use this page for the optional home rows, or if you cannot use the plugin.

- [Installer](#installer)
- [Docker with the linuxserver image](#docker-with-the-linuxserver-image)
- [Docker with another image](#docker-with-another-image)
- [By hand](#by-hand)
- [Plugins](#plugins)
- [Home rows](#home-rows)
- [Test another branch](#test-another-branch)

> [!IMPORTANT]
> Without the plugin, the CSS address and the script files contain a version number. Both must be the same version.

## Installer

It asks for your server address and an administrator account. It sends them only to your own server and does not store them. To update the theme, or after an update of Jellyfin, run it again. To remove the theme, run it and choose **Uninstall**.

On Linux and macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/setup.sh -o setup.sh
sudo bash setup.sh
```

On Windows, in PowerShell opened with **Run as administrator**:

```powershell
irm https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/setup.ps1 | iex
```

## Docker with the linuxserver image

Changes made inside a container are lost when it is updated. This script puts the files back each time `linuxserver/jellyfin` starts.

1. Download the script into your Jellyfin folder:

   ```bash
   mkdir -p ./jellyfin/custom-cont-init.d
   curl -fsSL https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/scripts/docker/abyss-spotlight.sh \
     -o ./jellyfin/custom-cont-init.d/abyss-spotlight.sh
   chmod +x ./jellyfin/custom-cont-init.d/abyss-spotlight.sh
   ```

2. Add it to `docker-compose.yml`:

   ```yaml
   services:
     jellyfin:
       image: lscr.io/linuxserver/jellyfin:latest
       volumes:
         - ./jellyfin/config:/config
         - ./jellyfin/custom-cont-init.d:/custom-cont-init.d:ro
   ```

3. In Jellyfin, open **Dashboard > Branding > Custom CSS** and add:

   ```css
   @import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.4.1/abyss.css');
   ```

4. Run `docker compose up -d`, then follow [the last steps](#3-last-steps).

To update, repeat steps 1 and 3 with the new version number, then recreate the container.

## Docker with another image

For `jellyfin/jellyfin` and others, run the installer inside the container as root. It needs `curl` and `python3`. If your image does not have them, install by hand.

```bash
curl -fsSL https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/setup.sh -o setup.sh
docker cp setup.sh jellyfin:/tmp/setup.sh
docker exec -it -u root jellyfin bash /tmp/setup.sh
```

Replace `jellyfin` with the name of your container. Do this again each time the container is recreated.

## By hand

### 1. Add the CSS

Open **Dashboard > Branding > Custom CSS**, add this line at the top and save:

```css
@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.4.1/abyss.css');
```

If the original Abyss is there, remove its line.

### 2. Add the scripts

They provide the home banner, the episode list, the quality badges and the Save bar.

1. Find Jellyfin's web folder:

   | System | Usual location |
   |---|---|
   | Windows | `C:\Program Files\Jellyfin\Server\jellyfin-web` |
   | Linux | `/usr/share/jellyfin/web` |
   | macOS | `/Applications/Jellyfin.app/Contents/Resources/jellyfin-web` |
   | Docker (`jellyfin/jellyfin`) | `/jellyfin/jellyfin-web`, inside the container |

2. Create a folder named `ui` in it, and put these three files there:
   [spotlight.html](https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/scripts/spotlight/spotlight.html),
   [spotlight.css](https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/scripts/spotlight/spotlight.css),
   [spotlight-loader.js](https://raw.githubusercontent.com/valentingbt/deeper-abyss/v1.4.1/scripts/spotlight/spotlight-loader.js).

3. Open `index.html` in the web folder and add this just before `</body>`. When you update, change the version in this line too, otherwise browsers may keep the old files:

   ```html
   <script src="ui/spotlight-loader.js?v=1.4.1" data-abyss-spotlight></script>
   ```

### 3. Last steps

- In **Settings > Display**, set the theme to **Dark**. On each TV, also turn on **Backdrops**.
- In **Settings > Home**, this order works best: Continue Watching, Next Up, My Media, Recently Added.
- Reload the page with **Ctrl + F5**.

## Plugins

If you installed Deeper Abyss as a plugin, turn these styles on in its settings instead. Otherwise, add the matching line after the theme, in the custom CSS.

Jellyfin Enhanced 11.3:

```css
@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.4.1/styles/abyss-je.css');
```

Media Bar Enhanced 1.9:

```css
@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.4.1/styles/abyss-mbe.css');
```

Other versions of these plugins may look slightly off.

For slow devices, a light version reduces blur, shadows and motion:

```css
@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.4.1/styles/abyss-lite.css');
```

## Home rows

Optional. Without these plugins, the home page keeps Jellyfin's own rows and everything else in the theme works the same.

### 1. Install Home Screen Sections

1. In **Dashboard > Plugins**, add this repository:

   ```text
   https://www.iamparadox.dev/jellyfin/plugins/manifest.json
   ```

2. Install **Home Screen Sections**, and the two plugins it needs: **File Transformation** and **Plugin Pages**.
3. Restart Jellyfin, then follow [the plugin's own guide](https://github.com/IAmParadox27/jellyfin-plugin-home-sections#installation) to turn it on.

Each version of these plugins is made for one version of Jellyfin. After a Jellyfin update, wait until they are updated too. Deeper Abyss is tested with Home Screen Sections 3.0.4.

### 2. Choose the rows

| Row | What it needs |
|---|---|
| Hidden Gems, with large pictures | Turn on **Hidden Gems** in the settings of Home Screen Sections |
| Best of the 1990s, and other decades | Turn on **Decade** in the same place |
| Upcoming films and episodes, with dates in words | Sonarr or Radarr, connected in the same place |
| Top 10 right now | [Jellyfin Enhanced](https://github.com/n00bcodr/Jellyfin-Enhanced), connected to Seerr (formerly Jellyseerr) |

The Top 10 has no setting: it shows up on its own. It lists what is trending, limited to what each user can already play, and needs at least five such titles.

The plugin keeps the list of rows in memory: restart Jellyfin after changing it.

To hide the Top 10, add this after the theme in the custom CSS:

```css
.AbyssTopTen { display: none !important; }
```

## Test another branch

```bash
sudo ABYSS_REPO=valentingbt/deeper-abyss ABYSS_BRANCH=my-branch bash setup.sh
```

The Windows installer reads the same two variables. The branch name cannot contain a `/`.
