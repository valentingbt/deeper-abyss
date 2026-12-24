using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.DeeperAbyss;

/// <summary>
/// Adds the script to the page of Jellyfin while it is being sent. No file is changed, so nothing is lost
/// when Jellyfin is updated or its container recreated.
/// </summary>
public class LoaderFilter(ILogger<LoaderFilter> logger) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use(Send);
        next(app);
    };

    private async Task Send(HttpContext context, RequestDelegate next)
    {
        if (!HttpMethods.IsGet(context.Request.Method) || !WebPage.IsIndex(context.Request.Path.Value))
        {
            await next(context).ConfigureAwait(false);
            return;
        }

        // The whole page is needed, as plain text. The browser's copy is compared below, with the script in it:
        // Jellyfin would call it up to date after an update of the plugin.
        var known = context.Request.Headers.IfNoneMatch.ToString();
        foreach (var header in new[] { "Accept-Encoding", "Range", "If-Range", "If-None-Match", "If-Modified-Since" })
        {
            context.Request.Headers.Remove(header);
        }

        var response = context.Response;
        var body = response.Body;
        using var page = new MemoryStream();
        response.Body = page;
        try
        {
            await next(context).ConfigureAwait(false);
        }
        finally
        {
            response.Body = body;
        }

        var bytes = page.ToArray();
        if (response.StatusCode == StatusCodes.Status200OK
            && !response.HasStarted
            && !response.Headers.ContainsKey("Content-Encoding")
            && response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true)
        {
            try
            {
                bytes = Encoding.UTF8.GetBytes(WebPage.AddLoader(Encoding.UTF8.GetString(bytes), Plugin.ShortVersion));
                var tag = $"\"{Convert.ToHexString(SHA256.HashData(bytes))[..16]}\"";
                response.Headers.Remove("Last-Modified");
                response.Headers.Remove("Accept-Ranges");
                response.Headers.ETag = tag;
                response.Headers.CacheControl = "no-cache";
                if (known.Contains(tag, StringComparison.Ordinal))
                {
                    response.StatusCode = StatusCodes.Status304NotModified;
                    response.ContentLength = null;
                    return;
                }

                response.ContentLength = bytes.Length;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Deeper Abyss could not add its script to the page");
            }
        }

        if (bytes.Length > 0)
        {
            await body.WriteAsync(bytes, context.RequestAborted).ConfigureAwait(false);
        }
    }
}
