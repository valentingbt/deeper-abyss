using System.Security.Cryptography;
using System.Text;
using MediaBrowser.Common.Plugins;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>Serves the theme. The files are public: the sign-in page needs them.</summary>
[ApiController]
[Route("DeeperAbyss")]
public class DeeperAbyssController(IPluginManager plugins) : ControllerBase
{
    /// <summary>The theme with the chosen settings. The browser asks each time whether its copy is still good.</summary>
    [HttpGet("theme.css")]
    [AllowAnonymous]
    public ActionResult Theme() =>
        Send(ThemeFiles.Theme(Plugin.Instance?.Configuration ?? new PluginConfiguration()), "text/css; charset=utf-8", "no-cache");

    [HttpGet("ui/{name}")]
    [AllowAnonymous]
    public ActionResult Ui(string name, [FromQuery] string? v) =>
        ThemeFiles.Ui.TryGetValue(name, out var type)
            // The address changes with each version, so the copy of the browser can stay
            ? Send(ThemeFiles.Read(name), type, v == Plugin.ShortVersion ? "public, max-age=31536000, immutable" : "no-cache")
            : NotFound();

    /// <summary>The fonts, so that no page has to ask another server for them. A changed font gets a new name.</summary>
    [HttpGet("fonts/{name}")]
    [AllowAnonymous]
    public ActionResult Font(string name)
    {
        if (!ThemeFiles.Fonts.Contains(name))
        {
            return NotFound();
        }

        var isFont = name.EndsWith(".woff2", StringComparison.Ordinal);
        Response.Headers.CacheControl = isFont ? "public, max-age=31536000, immutable" : "no-cache";
        return File(ThemeFiles.OpenFont(name), isFont ? "font/woff2" : "text/css; charset=utf-8");
    }

    /// <summary>The version that waits for a restart of Jellyfin, if there is one.</summary>
    [HttpGet("Update")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult<object> Update()
    {
        var running = typeof(Plugin).Assembly.GetName().Version!;
        var newest = plugins.Plugins.Where(p => p.Id == Plugin.Instance?.Id && p.IsEnabledAndSupported).Select(p => p.Version).Max();
        return new { Pending = newest > running ? newest.ToString(3) : null };
    }

    private FileContentResult Send(string text, string type, string cache)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        Response.Headers.CacheControl = cache;
        // Compares with the copy of the browser, and answers 304 by itself
        return File(bytes, type, null, new EntityTagHeaderValue($"\"{Convert.ToHexString(SHA256.HashData(bytes))[..16]}\""));
    }
}
