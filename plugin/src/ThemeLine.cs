using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Model.Branding;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>Puts the line of the theme in the custom CSS when Jellyfin starts, and takes over from an older installation.</summary>
public class ThemeLine(IServerConfigurationManager server, ILogger<ThemeLine> logger) : IHostedService
{
    private const string Key = "branding";

    public static void RemoveFrom(IServerConfigurationManager server)
    {
        var branding = server.GetConfiguration<BrandingOptions>(Key);
        var css = CustomCss.Remove(branding.CustomCss);
        if (css != (branding.CustomCss ?? string.Empty))
        {
            branding.CustomCss = css;
            server.SaveConfiguration(Key, branding);
        }
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        try
        {
            Apply();
        }
        catch (Exception ex)
        {
            // A theme must never keep the server from starting
            logger.LogError(ex, "Deeper Abyss could not update the custom CSS");
        }

        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private void Apply()
    {
        var plugin = Plugin.Instance;
        if (plugin is null)
        {
            return;
        }

        var branding = server.GetConfiguration<BrandingOptions>(Key);
        var before = branding.CustomCss ?? string.Empty;
        var result = CustomCss.Install(before);
        if (result.Css == before)
        {
            return;
        }

        if (result.HadOldInstall)
        {
            Directory.CreateDirectory(plugin.DataFolderPath);
            var copy = Path.Combine(plugin.DataFolderPath, $"custom-css-{DateTime.UtcNow:yyyyMMdd-HHmmss}.css");
            File.WriteAllText(copy, before);
            logger.LogInformation("Deeper Abyss takes over from the installed theme. The previous custom CSS is kept in {Path}", copy);

            // The extra styles become settings of the plugin
            var options = plugin.Configuration;
            options.Lite |= result.Styles.Contains("lite");
            options.JellyfinEnhanced |= result.Styles.Contains("je");
            options.MediaBarEnhanced |= result.Styles.Contains("mbe");
            plugin.SaveConfiguration();
        }

        branding.CustomCss = result.Css;
        server.SaveConfiguration(Key, branding);
    }
}
