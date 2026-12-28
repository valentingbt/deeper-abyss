using Jellyfin.Plugin.DeeperAbyss;
using Xunit;

public class CustomCssTests
{
    private const string Line = "@import url('../DeeperAbyss/theme.css');";
    private const string Mine = ":root { --abyss-radius: 24px; }\n";

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(Mine)]
    public void The_theme_comes_first_and_the_css_of_the_user_is_kept(string? css)
    {
        var result = CustomCss.Install(css);
        Assert.Contains(Line, result.Css);
        Assert.EndsWith("PLUGIN END */\n" + css, result.Css);
        Assert.False(result.HadOldInstall);
    }

    [Fact]
    public void A_second_start_changes_nothing()
    {
        var once = CustomCss.Install(Mine).Css;
        Assert.Equal(once, CustomCss.Install(once).Css);
    }

    [Fact]
    public void Removing_the_plugin_gives_the_css_back() => Assert.Equal(Mine, CustomCss.Remove(CustomCss.Install(Mine).Css));

    [Theory]
    [InlineData("/* ABYSS THEME START */\n@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.1.2/abyss.css');\n/* Options: https://github.com/valentingbt/deeper-abyss#customise */\n/* ABYSS THEME END */\n")]
    [InlineData("/* ABYSS THEME START */\r\n@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.1.2/abyss.css');\r\n/* ABYSS THEME END */\r\n")]
    [InlineData("@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.1.3/abyss.css');\n")]
    [InlineData("@import url(https://cdn.jsdelivr.net/gh/AumGupta/abyss-jellyfin@main/abyss.css);\n")]
    [InlineData("@import \"https://cdn.jsdelivr.net/gh/aumgupta/abyss-jellyfin/abyss.min.css\";\n")]
    public void An_older_installation_is_replaced(string old)
    {
        var result = CustomCss.Install(old + Mine);
        Assert.Equal(CustomCss.Install(Mine).Css, result.Css);
        Assert.True(result.HadOldInstall);
        Assert.Empty(result.Styles);
    }

    [Fact]
    public void The_extra_styles_become_settings()
    {
        var css = string.Concat(new[] { "abyss.css", "styles/abyss-lite.css", "styles/abyss-je.css", "styles/abyss-mbe.css" }
            .Select(f => $"@import url('https://cdn.jsdelivr.net/gh/valentingbt/deeper-abyss@v1.1.3/{f}');\n"));
        var result = CustomCss.Install(css + Mine);
        Assert.Equal(["je", "lite", "mbe"], result.Styles.Order());
        Assert.DoesNotContain("jsdelivr", result.Css);
        Assert.EndsWith(Mine, result.Css);
    }

    [Fact]
    public void Other_imports_stay()
    {
        const string Other = "@import url('https://cdn.jsdelivr.net/gh/someone/else@v1/abyss.css');\n";
        Assert.Contains(Other, CustomCss.Install(Other).Css);
    }
}

public class WebPageTests
{
    private const string Tag = "<script src=\"../DeeperAbyss/ui/spotlight-loader.js?v=1.2.0\" data-abyss-spotlight></script>";

    [Theory]
    [InlineData("/web/", true)]
    [InlineData("/web/index.html", true)]
    [InlineData("/jellyfin/web/", true)]
    [InlineData("/web", false)]
    [InlineData("/web/main.js", false)]
    [InlineData("/DeeperAbyss/ui/spotlight.html", false)]
    [InlineData(null, false)]
    public void Only_the_page_of_jellyfin_is_changed(string? path, bool expected) => Assert.Equal(expected, WebPage.IsIndex(path));

    [Theory]
    [InlineData("<body>x</body></html>")]
    [InlineData("<body>x<script src=\"ui/spotlight-loader.js?v=1.1.2\" data-abyss-spotlight></script></body></html>")]
    [InlineData("<body>x<script data-abyss-spotlight src=\"ui/spotlight-loader.js\"></script></body></html>")]
    public void The_script_is_there_once(string html) => Assert.Equal($"<body>x{Tag}</body></html>", WebPage.AddLoader(html, "1.2.0"));

    [Fact]
    public void A_page_without_an_end_is_left_alone() => Assert.Equal("<p>x", WebPage.AddLoader("<p>x", "1.2.0"));
}

public class ThemeFilesTests
{
    private static readonly string Plain = ThemeFiles.Theme(new PluginConfiguration());

    [Fact]
    public void Without_settings_the_theme_is_served_as_it_is() => Assert.Equal(ThemeFiles.Read("abyss.css"), Plain);

    [Fact]
    public void The_accent_colour_is_written_in_both_forms()
    {
        var css = ThemeFiles.Theme(new PluginConfiguration { AccentColor = "#64A0ff" });
        Assert.StartsWith(Plain, css);
        Assert.Contains("--abyss-accent: 100, 160, 255; --abyss-accent-channel: 100 160 255;", css);
    }

    [Theory]
    [InlineData("red")]
    [InlineData("#fff")]
    [InlineData("#ffffff; } body { display: none")]
    [InlineData("#ffffff\n")]
    [InlineData(null)]
    public void Anything_else_than_a_colour_is_ignored(string? value) =>
        Assert.Equal(Plain, ThemeFiles.Theme(new PluginConfiguration { AccentColor = value! }));

    [Fact]
    public void Each_style_is_added_when_asked_for()
    {
        Assert.Contains(ThemeFiles.Read("abyss-lite.css"), ThemeFiles.Theme(new PluginConfiguration { Lite = true }));
        Assert.Contains(ThemeFiles.Read("abyss-je.css"), ThemeFiles.Theme(new PluginConfiguration { JellyfinEnhanced = true }));
        Assert.Contains(ThemeFiles.Read("abyss-mbe.css"), ThemeFiles.Theme(new PluginConfiguration { MediaBarEnhanced = true }));
    }

    [Fact]
    public void Every_font_the_theme_asks_for_is_in_the_plugin()
    {
        using var reader = new StreamReader(ThemeFiles.OpenFont("google-sans.css"));
        var asked = System.Text.RegularExpressions.Regex.Matches(reader.ReadToEnd(), @"url\('([^']+)'\)").Select(m => m.Groups[1].Value)
            .Concat(System.Text.RegularExpressions.Regex.Matches(Plain, @"url\('fonts/([^']+)'\)").Select(m => m.Groups[1].Value));
        Assert.Equal(ThemeFiles.Fonts.Order(), asked.Distinct().Order());
    }

    [Fact]
    public void Every_file_of_the_page_is_in_the_plugin() => Assert.All(ThemeFiles.Ui.Keys, name => Assert.NotEmpty(ThemeFiles.Read(name)));
}
