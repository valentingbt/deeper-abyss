using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>The choices made on the settings page of the plugin.</summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>Gets or sets the accent colour as #rrggbb. Empty: the one of the theme.</summary>
    public string AccentColor { get; set; } = string.Empty;

    /// <summary>Gets or sets a value indicating whether blur, shadows and motion are reduced.</summary>
    public bool Lite { get; set; }

    /// <summary>Gets or sets a value indicating whether the Jellyfin Enhanced styles are added.</summary>
    public bool JellyfinEnhanced { get; set; }

    /// <summary>Gets or sets a value indicating whether the Media Bar Enhanced styles are added.</summary>
    public bool MediaBarEnhanced { get; set; }
}
