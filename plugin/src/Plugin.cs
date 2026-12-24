using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>Deeper Abyss as a Jellyfin plugin: the theme and its scripts in one piece, always of the same version.</summary>
public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    private readonly IServerConfigurationManager _server;

    public Plugin(IApplicationPaths paths, IXmlSerializer xml, IServerConfigurationManager server)
        : base(paths, xml)
    {
        _server = server;
        Instance = this;
    }

    public static Plugin? Instance { get; private set; }

    public override string Name => "Deeper Abyss";

    public override string Description => "A dark, streaming-style theme for Jellyfin 12.";

    public override Guid Id => new("6d0b7c0e-3f0a-4f0e-9a51-2c1de0a7b355");

    /// <summary>Gets the version as in the addresses of the files: 1.2.0.</summary>
    public static string ShortVersion { get; } = typeof(Plugin).Assembly.GetName().Version!.ToString(3);

    public IEnumerable<PluginPageInfo> GetPages() =>
        [new PluginPageInfo { Name = Name, EmbeddedResourcePath = "settings.html" }];

    public override void OnUninstalling()
    {
        ThemeLine.RemoveFrom(_server);
        base.OnUninstalling();
    }
}
