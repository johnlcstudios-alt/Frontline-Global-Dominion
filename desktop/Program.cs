using System.Collections.Concurrent;
using System.IO.Compression;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace IronHorizonLauncher;

internal static class Program
{
    public static readonly string LogPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "FrontlineIronHorizon",
        "launcher.log"
    );

    public static void Log(string msg)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(LogPath)!);
            File.AppendAllText(LogPath, $"[{DateTime.Now:HH:mm:ss.fff}] {msg}{Environment.NewLine}");
        }
        catch { }
    }

    [STAThread]
    private static void Main()
    {
        Log("=== FRONTLINE: IRON HORIZON launcher starting ===");
        Application.ThreadException += (_, e) => Log($"ThreadException: {e.Exception}");
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Log($"UnhandledException: {e.ExceptionObject}");
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm());
    }
}

internal sealed class MainForm : Form
{
    private const string VirtualOrigin = "https://frontline.local";
    private readonly WebView2 _webView;
    private readonly ConcurrentDictionary<string, byte[]> _files = new(StringComparer.OrdinalIgnoreCase);
    private bool _isFullscreen;
    private FormWindowState _prevState;
    private FormBorderStyle _prevStyle;

    public MainForm()
    {
        Text = "FRONTLINE: IRON HORIZON — Real-Time Strategy";
        BackColor = Color.FromArgb(10, 16, 24);
        Width = 1440;
        Height = 860;
        MinimumSize = new Size(1024, 640);
        StartPosition = FormStartPosition.CenterScreen;
        KeyPreview = true;

        using (var icoStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("IronHorizon.icon.ico"))
        {
            if (icoStream != null) Icon = new Icon(icoStream);
        }

        LoadEmbeddedAssets("IronHorizon.dist.zip");

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.FromArgb(10, 16, 24),
        };
        Controls.Add(_webView);

        Load += OnLoadAsync;
        KeyDown += OnKeyDown;
    }

    private void LoadEmbeddedAssets(string resourceName)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"Missing embedded resource: {resourceName}");
        using var zip = new ZipArchive(stream, ZipArchiveMode.Read);
        foreach (var entry in zip.Entries)
        {
            if (string.IsNullOrEmpty(entry.Name)) continue;
            using var es = entry.Open();
            using var ms = new MemoryStream();
            es.CopyTo(ms);
            var key = entry.FullName.Replace('\\', '/').TrimStart('/');
            _files[key] = ms.ToArray();
        }
        Program.Log($"Loaded {_files.Count} embedded assets from {resourceName}");
    }

    private async void OnLoadAsync(object? sender, EventArgs e)
    {
        try
        {
            var userData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "FrontlineIronHorizon",
                "WebView2"
            );
            Directory.CreateDirectory(userData);

            var options = new CoreWebView2EnvironmentOptions(
                "--autoplay-policy=no-user-gesture-required --ignore-gpu-blocklist --enable-webgl"
            );
            var env = await CoreWebView2Environment.CreateAsync(null, userData, options);
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;

            // The in-game Fullscreen setting asks the page for fullscreen; mirror it on the desktop window
            core.ContainsFullScreenElementChanged += (_, _) =>
            {
                var on = core.ContainsFullScreenElement;
                try
                {
                    if (InvokeRequired) BeginInvoke(new Action(() => SetFullscreen(on)));
                    else SetFullscreen(on);
                }
                catch (Exception ex) { Program.Log($"Fullscreen change failed: {ex.Message}"); }
            };

            // Capture JS runtime errors into launcher.log for easy diagnostics
            core.WebMessageReceived += (_, args) =>
            {
                Program.Log($"JS: {args.TryGetWebMessageAsString()}");
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"
                window.addEventListener('error', (e) => {
                    window.chrome.webview.postMessage('ERROR: ' + (e.message || '') + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''));
                });
                window.addEventListener('unhandledrejection', (e) => {
                    window.chrome.webview.postMessage('REJECTION: ' + String(e.reason));
                });
            ");

            // Serve embedded dist.zip via native WebView2 resource interception (zero ports/firewall/temp clutter!)
            core.AddWebResourceRequestedFilter($"{VirtualOrigin}/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, args) =>
            {
                try
                {
                    var uri = new Uri(args.Request.Uri);
                    var rel = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');
                    if (string.IsNullOrEmpty(rel)) rel = "index.html";

                    if (_files.TryGetValue(rel, out var data))
                    {
                        var mime = GetMimeType(rel);
                        var headers = $"Content-Type: {mime}\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-cache";
                        var ms = new MemoryStream(data, writable: false);
                        args.Response = core.Environment.CreateWebResourceResponse(ms, 200, "OK", headers);
                        Program.Log($"200 {rel} ({data.Length}b {mime})");
                    }
                    else
                    {
                        var ms = new MemoryStream(Array.Empty<byte>());
                        args.Response = core.Environment.CreateWebResourceResponse(ms, 404, "Not Found", "Content-Type: text/plain");
                        Program.Log($"404 {rel}");
                    }
                }
                catch (Exception ex)
                {
                    Program.Log($"WebResourceRequested exception: {ex.Message}");
                }
            };

            core.NavigationCompleted += async (_, args) =>
            {
                Program.Log($"NavigationCompleted: success={args.IsSuccess}, status={args.WebErrorStatus}");
                await Task.Delay(1200);
                try
                {
                    var state = await core.ExecuteScriptAsync("JSON.stringify({ready: document.readyState, uiLen: (document.getElementById('ui-root')?.innerHTML || '').length, canvas: document.querySelectorAll('canvas').length, uiHead: (document.getElementById('ui-root')?.innerHTML || '').slice(0, 180)})");
                    Program.Log($"DOM_CHECK: {state}");
                }
                catch (Exception ex) { Program.Log($"DOM_CHECK err: {ex.Message}"); }
            };

            core.Navigate($"{VirtualOrigin}/index.html");
        }
        catch (Exception ex)
        {
            Program.Log($"OnLoadAsync FAILED: {ex}");
            MessageBox.Show(
                "Failed to initialize WebView2 runtime.\n\n" + ex.Message,
                "FRONTLINE: IRON HORIZON",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
            Close();
        }
    }

    private void OnKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.F11)
        {
            ToggleFullscreen();
            e.Handled = true;
        }
        else if (e.KeyCode == Keys.F12)
        {
            _webView.CoreWebView2?.OpenDevToolsWindow();
        }
    }

    private void ToggleFullscreen()
    {
        SetFullscreen(!_isFullscreen);
    }

    private void SetFullscreen(bool on)
    {
        if (on == _isFullscreen) return;
        if (on)
        {
            _prevState = WindowState;
            _prevStyle = FormBorderStyle;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
            _isFullscreen = true;
        }
        else
        {
            FormBorderStyle = _prevStyle;
            WindowState = _prevState;
            _isFullscreen = false;
        }
    }

    private static string GetMimeType(string path)
    {
        return Path.GetExtension(path).ToLowerInvariant() switch
        {
            ".html" => "text/html; charset=utf-8",
            ".js" or ".mjs" => "application/javascript; charset=utf-8",
            ".css" => "text/css; charset=utf-8",
            ".json" => "application/json; charset=utf-8",
            ".svg" => "image/svg+xml",
            ".png" => "image/png",
            ".webp" => "image/webp",
            ".ico" => "image/x-icon",
            ".vox" => "application/octet-stream",
            ".wasm" => "application/wasm",
            _ => "application/octet-stream",
        };
    }
}
