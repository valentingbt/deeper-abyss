using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>The files of the theme, which the plugin carries.</summary>
public static partial class ThemeFiles
{
    private static readonly ConcurrentDictionary<string, string> _files = new();

    /// <summary>Gets the files the page may ask for, with their type.</summary>
    public static IReadOnlyDictionary<string, string> Ui { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["spotlight-loader.js"] = "text/javascript; charset=utf-8",
        ["spotlight.html"] = "text/html; charset=utf-8",
        ["spotlight.css"] = "text/css; charset=utf-8"
    };

    public static string Read(string name) => _files.GetOrAdd(name, static key =>
    {
        using var stream = typeof(ThemeFiles).Assembly.GetManifestResourceStream(key)
            ?? throw new FileNotFoundException(key);
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    });

    /// <summary>The theme, then the extra styles, then the accent colour.</summary>
    public static string Theme(PluginConfiguration options)
    {
        var css = new StringBuilder(Read("abyss.css"));
        void Add(string text) => css.Append('\n').Append(text);

        if (options.JellyfinEnhanced)
        {
            Add(Read("abyss-je.css"));
        }

        if (options.MediaBarEnhanced)
        {
            Add(Read("abyss-mbe.css"));
        }

        if (options.Lite)
        {
            Add(Read("abyss-lite.css"));
        }

        if (HexColor().IsMatch(options.AccentColor ?? string.Empty))
        {
            var rgb = Convert.FromHexString(options.AccentColor![1..]);
            Add(string.Create(
                CultureInfo.InvariantCulture,
                $":root {{ --abyss-accent: {rgb[0]}, {rgb[1]}, {rgb[2]}; --abyss-accent-channel: {rgb[0]} {rgb[1]} {rgb[2]}; }}\n"));
        }

        return css.ToString();
    }

    [GeneratedRegex("^#[0-9a-fA-F]{6}\\z")]
    private static partial Regex HexColor();
}
