using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>What the custom CSS of Jellyfin becomes, and what was found in it.</summary>
/// <param name="Css">The new custom CSS.</param>
/// <param name="HadOldInstall">The theme had been installed another way.</param>
/// <param name="Styles">Extra styles that were imported: lite, je, mbe.</param>
public record CustomCssResult(string Css, bool HadOldInstall, IReadOnlySet<string> Styles);

/// <summary>
/// The theme is one line in the custom CSS of Jellyfin. Its address never changes, and the plugin answers it
/// with the theme of its own version. This way the CSS of the user still comes after the theme, and the
/// setting that turns the custom CSS off on a device still works.
/// </summary>
public static partial class CustomCss
{
    // From /web/, wherever Jellyfin is served
    private const string Block = """
        /* DEEPER ABYSS PLUGIN START */
        @import url('../DeeperAbyss/theme.css');
        /* Managed by the plugin. Your own CSS goes below. */
        /* DEEPER ABYSS PLUGIN END */
        """;

    public static CustomCssResult Install(string? css)
    {
        var rest = OwnBlock().Replace(css ?? string.Empty, string.Empty);
        var found = OldImport().Matches(rest).Concat(InstallerBlock().Matches(rest)).Any();
        var styles = OldImport().Matches(rest).Select(m => m.Groups["style"].Value.ToLowerInvariant()).Where(s => s.Length > 0).ToHashSet();
        rest = InstallerBlock().Replace(rest, string.Empty);
        rest = OldImport().Replace(rest, string.Empty);
        rest = AbyssComment().Replace(rest, string.Empty);
        return new CustomCssResult(Block.ReplaceLineEndings("\n") + "\n" + rest, found, styles);
    }

    public static string Remove(string? css) => OwnBlock().Replace(css ?? string.Empty, string.Empty);

    [GeneratedRegex(@"/\* DEEPER ABYSS PLUGIN START \*/.*?/\* DEEPER ABYSS PLUGIN END \*/(?:\r?\n)?", RegexOptions.Singleline)]
    private static partial Regex OwnBlock();

    [GeneratedRegex(@"/\* ABYSS THEME START \*/.*?/\* ABYSS THEME END \*/(?:\r?\n)?", RegexOptions.Singleline)]
    private static partial Regex InstallerBlock();

    // The lines of the guides, for this theme and for the original Abyss, which it contains
    [GeneratedRegex(@"^[ \t]*@import\s+(?:url\(\s*)?[""']?https://cdn\.jsdelivr\.net/gh/(?:valentingbt/(?:deeper-abyss|abyss-jellyfin)|AumGupta/abyss-jellyfin)(?:@[^/""')\s]+)?/(?:abyss|styles/abyss-(?<style>lite|je|mbe))(?:\.min)?\.css[""']?\s*\)?\s*;[ \t]*(?:\r?\n)?", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex OldImport();

    [GeneratedRegex(@"^[ \t]*/\* Customise Abyss: https://aumgupta\.github\.io/abyss-jellyfin/ \*/[ \t]*(?:\r?\n)?", RegexOptions.Multiline)]
    private static partial Regex AbyssComment();
}
