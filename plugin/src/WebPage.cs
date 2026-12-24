using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>Adds the script of the theme to the page of Jellyfin.</summary>
public static partial class WebPage
{
    /// <summary>Whether this address is the page of the web client, with or without a base URL.</summary>
    public static bool IsIndex(string? path) =>
        path is not null
        && (path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase));

    /// <summary>Puts the script before the end of the page, in place of the one the installer had written in the file.</summary>
    public static string AddLoader(string html, string version)
    {
        html = OldTag().Replace(html, string.Empty);
        var end = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        return end < 0
            ? html
            : html.Insert(end, $"<script src=\"../DeeperAbyss/ui/spotlight-loader.js?v={version}\" data-abyss-spotlight></script>");
    }

    [GeneratedRegex(@"<script[^>]*\bdata-abyss-spotlight\b[^>]*></script>", RegexOptions.IgnoreCase)]
    private static partial Regex OldTag();
}
