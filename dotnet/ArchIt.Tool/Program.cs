using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ArchIt;

internal static class Program
{
    public static Task<int> Main(string[] args) => ProgramEntry.RunAsync(args);
}

internal static class ProgramEntry
{
    private const string UndoFileName = ".arch-it-undo.json";
    private static readonly string Version = typeof(Program).Assembly.GetName().Version?.ToString(3) ?? "1.2.0";
    private static readonly string[] SpinnerFrames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
    private static readonly Dictionary<string, string> ColorCodes = new()
    {
        ["cyan"] = "38;2;30;144;196",
        ["green"] = "38;2;146;245;7",
        ["yellow"] = "38;2;255;205;86",
        ["red"] = "38;2;248;113;113",
        ["grey"] = "38;2;154;156;154"
    };
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public static async Task<int> RunAsync(string[] args)
    {
        try
        {
            var options = ParseArgs(args);
            if (options.Help)
            {
                PrintHelp(options);
                return 0;
            }

            var workingDirectory = Directory.GetCurrentDirectory();
            var outputPath = Path.GetFullPath(options.OutputPath, workingDirectory);
            if (options.Undo)
            {
                var undoResult = await UndoAsync(outputPath);
                PrintUndoResult(undoResult, options, outputPath);
                return undoResult.Conflicts.Count > 0 ? 1 : 0;
            }

            var timer = Stopwatch.StartNew();
            var plan = await LoadPlanAsync(workingDirectory, outputPath, options);
            var command = options.Validate ? "validate" : "generate";
            var dryRun = options.DryRun || options.Validate;
            var fileResults = plan.Files
                .Select(file => new FileResult(NormalizePath(file.Path), file.Action))
                .ToList();

            if (!dryRun && (plan.Files.Count > 0 || plan.CreatedDirectories.Count > 0))
            {
                Directory.CreateDirectory(outputPath);
                if (File.Exists(plan.HistoryPath))
                {
                    var previousHistory = JsonSerializer.Deserialize<UndoHistory>(
                        await File.ReadAllTextAsync(plan.HistoryPath), JsonOptions);
                    if (previousHistory is null || previousHistory.Tool != "arch-it"
                        || previousHistory.Version != 1 || previousHistory.Files is null
                        || previousHistory.Directories is null)
                    {
                        throw new InvalidDataException($"Refusing to overwrite an unrecognized undo history file: {plan.HistoryPath}");
                    }
                }

                var history = new UndoHistory(
                    "arch-it",
                    1,
                    plan.CreatedDirectories.ToArray(),
                    plan.Files.Select(file => new FileUndo(file.Path, file.Original, file.Generated)).ToArray());
                await File.WriteAllTextAsync(plan.HistoryPath, JsonSerializer.Serialize(history, JsonOptions), new UTF8Encoding(false));

                using var spinner = new ConsoleSpinner(
                    IsAnimationEnabled(options) && plan.Files.Count >= 10,
                    $"Generating {plan.Files.Count} files...");
                foreach (var file in plan.Files)
                {
                    var filePath = ResolveInsideRoot(outputPath, file.Path);
                    Directory.CreateDirectory(Path.GetDirectoryName(filePath)!);
                    await File.WriteAllBytesAsync(filePath, Convert.FromBase64String(file.Generated));
                }
            }

            timer.Stop();
            var result = new BuildResult(
                command,
                Version,
                plan.ProjectName,
                outputPath,
                dryRun,
                true,
                ElapsedMilliseconds(timer),
                new BuildSummary(
                    plan.Files.Count,
                    plan.Files.Count(file => file.Action == "create"),
                    plan.Files.Count(file => file.Action == "overwrite"),
                    0),
                GroupFiles(fileResults),
                fileResults,
                []);
            PrintBuildResult(result, options);
            return 0;
        }
        catch (Exception exception)
        {
            if (args.Contains("--json", StringComparer.Ordinal))
            {
                Console.WriteLine(JsonSerializer.Serialize(new ErrorResult(ErrorCommand(args), Version, exception.Message), JsonOptions));
            }
            else
            {
                var colors = !args.Contains("--no-color", StringComparer.Ordinal)
                    && Environment.GetEnvironmentVariable("NO_COLOR") is null
                    && !Console.IsOutputRedirected;
                Console.Error.WriteLine($"{Paint("✖ Arch-It failed:", "red", colors)} {exception.Message}");
            }
            return 1;
        }
    }

    private static async Task<BuildPlan> LoadPlanAsync(string workingDirectory, string outputPath, Options options)
    {
        var blueprintPath = Path.GetFullPath(options.BlueprintPath ?? "blueprint.json", workingDirectory);
        if (!File.Exists(blueprintPath))
        {
            throw new FileNotFoundException($"Blueprint file not found: {blueprintPath}");
        }

        JsonDocument document;
        using (var spinner = new ConsoleSpinner(IsAnimationEnabled(options), "Reading blueprint..."))
        {
            document = JsonDocument.Parse(await File.ReadAllTextAsync(blueprintPath));
        }
        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !root.TryGetProperty("structure", out var structure)
                || structure.ValueKind != JsonValueKind.Object)
            {
                throw new InvalidDataException("Blueprint must contain a \"structure\" object.");
            }

            var projectName = root.TryGetProperty("projectName", out var projectNameElement)
                && projectNameElement.ValueKind == JsonValueKind.String
                ? projectNameElement.GetString() ?? "project"
                : "project";
            if (!Directory.Exists(outputPath) && File.Exists(outputPath))
            {
                throw new IOException($"Output path is not a directory: {outputPath}");
            }

            var historyPath = Path.Combine(outputPath, UndoFileName);
            var createdDirectories = new HashSet<string>(OperatingSystem.IsWindows()
                ? StringComparer.OrdinalIgnoreCase
                : StringComparer.Ordinal);
            if (!Directory.Exists(outputPath))
            {
                createdDirectories.Add(".");
            }

            var files = new List<PlannedFile>();
            foreach (var directory in structure.EnumerateObject())
            {
                if (directory.Value.ValueKind != JsonValueKind.Object)
                {
                    throw new InvalidDataException($"Blueprint folder \"{directory.Name}\" must contain a file-to-content object.");
                }

                var folderPath = ResolveInsideRoot(outputPath, directory.Name);
                TrackCreatedDirectories(outputPath, folderPath, createdDirectories);
                foreach (var file in directory.Value.EnumerateObject())
                {
                    if (file.Value.ValueKind != JsonValueKind.String)
                    {
                        throw new InvalidDataException($"Content for \"{Path.Combine(directory.Name, file.Name)}\" must be a string.");
                    }

                    var filePath = ResolveInsideRoot(outputPath, Path.Combine(directory.Name, file.Name));
                    if (filePath.Equals(historyPath, PathComparison))
                    {
                        throw new InvalidDataException($"Blueprint cannot write to the reserved undo history file: {UndoFileName}");
                    }
                    if (Directory.Exists(filePath))
                    {
                        throw new IOException($"Output file path is not a regular file: {filePath}");
                    }

                    TrackCreatedDirectories(outputPath, Path.GetDirectoryName(filePath)!, createdDirectories);
                    var generated = Encoding.UTF8.GetBytes(file.Value.GetString() ?? string.Empty);
                    var original = File.Exists(filePath)
                        ? Convert.ToBase64String(await File.ReadAllBytesAsync(filePath))
                        : null;
                    files.Add(new PlannedFile(
                        Path.GetRelativePath(outputPath, filePath),
                        original,
                        Convert.ToBase64String(generated),
                        original is null ? "create" : "overwrite"));
                }
            }

            return new BuildPlan(projectName, historyPath, createdDirectories, files);
        }
    }

    private static async Task<UndoResult> UndoAsync(string outputPath)
    {
        var timer = Stopwatch.StartNew();
        var historyPath = Path.Combine(outputPath, UndoFileName);
        if (!File.Exists(historyPath))
        {
            throw new FileNotFoundException($"No Arch-It run to undo in: {outputPath}");
        }

        var history = JsonSerializer.Deserialize<UndoHistory>(await File.ReadAllTextAsync(historyPath), JsonOptions);
        if (history is null || history.Tool != "arch-it" || history.Version != 1
            || history.Files is null || history.Directories is null)
        {
            throw new InvalidDataException($"Invalid Arch-It undo history: {historyPath}");
        }

        var files = new List<UndoFileResult>();
        var conflicts = new List<FileConflict>();
        var restored = 0;
        var removed = 0;
        var unchanged = 0;
        foreach (var operation in history.Files)
        {
            if (operation is null || string.IsNullOrEmpty(operation.Path) || operation.Generated is null)
            {
                throw new InvalidDataException($"Invalid Arch-It undo history entry: {historyPath}");
            }

            var filePath = ResolveInsideRoot(outputPath, operation.Path);
            var generated = Convert.FromBase64String(operation.Generated);
            var original = operation.Original is null ? null : Convert.FromBase64String(operation.Original);
            if (!File.Exists(filePath))
            {
                if (original is not null)
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(filePath)!);
                    await File.WriteAllBytesAsync(filePath, original);
                    restored++;
                    files.Add(new UndoFileResult(NormalizePath(operation.Path), "restored"));
                }
                else
                {
                    unchanged++;
                    files.Add(new UndoFileResult(NormalizePath(operation.Path), "unchanged"));
                }
                continue;
            }

            var current = await File.ReadAllBytesAsync(filePath);
            if (current.SequenceEqual(generated))
            {
                if (original is null)
                {
                    File.Delete(filePath);
                    removed++;
                    files.Add(new UndoFileResult(NormalizePath(operation.Path), "removed"));
                }
                else
                {
                    await File.WriteAllBytesAsync(filePath, original);
                    restored++;
                    files.Add(new UndoFileResult(NormalizePath(operation.Path), "restored"));
                }
            }
            else if (original is not null && current.SequenceEqual(original))
            {
                unchanged++;
                files.Add(new UndoFileResult(NormalizePath(operation.Path), "unchanged"));
            }
            else
            {
                conflicts.Add(new FileConflict(NormalizePath(operation.Path), "modified-after-generation"));
            }
        }

        if (conflicts.Count == 0)
        {
            File.Delete(historyPath);
            foreach (var directory in history.Directories.OrderByDescending(directory => directory.Length))
            {
                var directoryPath = directory == "." ? outputPath : ResolveInsideRoot(outputPath, directory);
                try
                {
                    Directory.Delete(directoryPath);
                }
                catch (IOException) when (Directory.Exists(directoryPath) && Directory.EnumerateFileSystemEntries(directoryPath).Any())
                {
                }
            }
        }

        timer.Stop();
        return new UndoResult(
            "undo",
            Version,
            ElapsedMilliseconds(timer),
            new UndoSummary(restored, removed, unchanged, conflicts.Count),
            files,
            conflicts);
    }

    private static Options ParseArgs(string[] args)
    {
        var options = new Options();
        var commandSelected = false;
        for (var index = 0; index < args.Length; index++)
        {
            var argument = args[index];
            if (argument is "--help" or "-h")
            {
                options.Help = true;
            }
            else if (argument == "--undo")
            {
                options.Undo = true;
            }
            else if (argument is "--dry-run" or "-d")
            {
                options.DryRun = true;
            }
            else if (argument is "--validate" or "validate")
            {
                if (commandSelected)
                {
                    throw new ArgumentException("The validate command can only be specified once.");
                }
                options.Validate = true;
                commandSelected = true;
            }
            else if (argument is "--verbose" or "-v")
            {
                options.Verbose = true;
            }
            else if (argument == "--json")
            {
                options.Json = true;
            }
            else if (argument == "--no-color")
            {
                options.NoColor = true;
            }
            else if (argument is "--blueprint" or "-b")
            {
                options.BlueprintPath = ReadValue(args, ref index, argument);
            }
            else if (argument is "--output" or "-o")
            {
                options.OutputPath = ReadValue(args, ref index, argument);
            }
            else if (argument.StartsWith("-", StringComparison.Ordinal))
            {
                throw new ArgumentException($"Unknown option: {argument}");
            }
            else if (options.BlueprintPath is null)
            {
                options.BlueprintPath = argument;
            }
            else
            {
                throw new ArgumentException("Only one blueprint file can be specified.");
            }
        }

        if (options.Undo && options.BlueprintPath is not null)
        {
            throw new ArgumentException("--undo cannot be combined with a blueprint file.");
        }
        if (options.Undo && (options.DryRun || options.Validate))
        {
            throw new ArgumentException("--undo cannot be combined with --dry-run or --validate.");
        }
        if (options.DryRun && options.Validate)
        {
            throw new ArgumentException("--dry-run cannot be combined with --validate.");
        }
        return options;
    }

    private static string ReadValue(string[] args, ref int index, string option)
    {
        if (++index >= args.Length || args[index].StartsWith("-", StringComparison.Ordinal))
        {
            throw new ArgumentException($"{option} requires a path.");
        }
        return args[index];
    }

    private static void TrackCreatedDirectories(string root, string directory, ISet<string> createdDirectories)
    {
        var current = directory;
        while (!current.Equals(root, PathComparison))
        {
            if (!Directory.Exists(current))
            {
                createdDirectories.Add(Path.GetRelativePath(root, current));
            }
            current = Path.GetDirectoryName(current)
                ?? throw new InvalidDataException($"Invalid output directory path: {directory}");
        }
    }

    private static string ResolveInsideRoot(string root, string relativePath)
    {
        var resolved = Path.GetFullPath(relativePath, root);
        var relative = Path.GetRelativePath(root, resolved);
        if (Path.IsPathRooted(relative)
            || relative == ".."
            || relative.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
            || relative.StartsWith($"..{Path.AltDirectorySeparatorChar}", StringComparison.Ordinal))
        {
            throw new InvalidDataException($"Blueprint path escapes the output directory: {relativePath}");
        }
        return resolved;
    }

    private static List<FileGroup> GroupFiles(IEnumerable<FileResult> files) =>
        files
            .GroupBy(file => Path.GetDirectoryName(file.Path)?.Replace('\\', '/') ?? ".")
            .OrderBy(group => group.Key, StringComparer.Ordinal)
            .Select(group => new FileGroup(group.Key, group.Count()))
            .ToList();

    private static void PrintBuildResult(BuildResult result, Options options)
    {
        if (options.Json)
        {
            Console.WriteLine(JsonSerializer.Serialize(result, JsonOptions));
            return;
        }

        var colors = IsColorEnabled(options);
        Console.WriteLine(Paint($"◆ arch-it v{Version} · {PathLabel(result.OutputDirectory)}", "cyan", colors));
        Console.WriteLine();
        if (result.Command == "validate")
        {
            Console.WriteLine(Paint($"│ ✔ Blueprint valid · {result.Summary.Planned} files planned", "green", colors));
        }
        else if (result.DryRun)
        {
            Console.WriteLine(Paint("│ Preview only; no files or undo state were written.", "yellow", colors));
        }

        var symbol = result.Command == "validate" || result.DryRun ? "·" : "✔";
        foreach (var group in result.Groups)
        {
            Console.WriteLine(Paint($"│ {symbol} {group.Directory.PadRight(18)} →  {group.Count} files", result.DryRun ? "cyan" : "green", colors));
        }
        if (options.Verbose)
        {
            foreach (var file in result.Files)
            {
                var action = result.Command == "validate" || result.DryRun ? "PLAN" : file.Action.ToUpperInvariant();
                Console.WriteLine(Paint($"│ {action.PadRight(10)} {file.Path}", "grey", colors));
            }
        }
        if (result.Files.Count == 0)
        {
            Console.WriteLine(Paint("│ No files are defined in this blueprint.", "grey", colors));
        }

        var status = result.Command == "validate" ? "Validation complete" : result.DryRun ? "Preview complete" : "Done";
        var undoHint = result.Command == "generate" && !result.DryRun && result.Files.Count > 0
            ? " · Run `arch-it --undo` to revert"
            : "";
        Console.WriteLine(Paint($"└ {status} in {result.DurationMs}ms{undoHint}", "grey", colors));
    }

    private static void PrintUndoResult(UndoResult result, Options options, string outputPath)
    {
        if (options.Json)
        {
            Console.WriteLine(JsonSerializer.Serialize(result, JsonOptions));
            return;
        }
        var colors = IsColorEnabled(options);
        Console.WriteLine(Paint($"◆ arch-it v{Version} · {PathLabel(outputPath)} · undo", "cyan", colors));
        Console.WriteLine();
        Console.WriteLine(Paint($"│ ✔ Restored {result.Summary.Restored} · Removed {result.Summary.Removed}", "green", colors));
        if (result.Conflicts.Count > 0)
        {
            Console.WriteLine(Paint($"│ ▲ Conflicts → {result.Conflicts.Count}", "yellow", colors));
        }
        if (options.Verbose)
        {
            foreach (var file in result.Files)
            {
                Console.WriteLine(Paint($"│ {file.Action.ToUpperInvariant().PadRight(10)} {file.Path}", "grey", colors));
            }
            foreach (var conflict in result.Conflicts)
            {
                Console.WriteLine(Paint($"│ CONFLICT   {conflict.Path} · {conflict.Reason}", "yellow", colors));
            }
        }
        var status = result.Conflicts.Count > 0 ? "Undo stopped on conflicts" : "Undo complete";
        Console.WriteLine(Paint($"└ {status} in {result.DurationMs}ms", "grey", colors));
        if (result.Conflicts.Count > 0 && !options.Json)
        {
            Console.Error.WriteLine($"Undo preserved modified files; resolve these conflicts and retry: {string.Join(", ", result.Conflicts.Select(conflict => conflict.Path))}");
        }
    }

    private static void PrintHelp(Options options)
    {
        if (!Console.IsOutputRedirected && Environment.GetEnvironmentVariable("NO_COLOR") is null)
        {
            Console.WriteLine(Paint(GetHelpBanner(GetTerminalColumns()), "cyan", !options.NoColor && !options.Json));
            Console.WriteLine();
        }
        Console.WriteLine("Usage:");
        Console.WriteLine("  arch-it [blueprint.json] [options]");
        Console.WriteLine("  arch-it validate [blueprint.json] [options]");
        Console.WriteLine("  arch-it --undo [--output <directory>]");
        Console.WriteLine();
        Console.WriteLine("Options:");
        Console.WriteLine("  --blueprint, -b <file>  Read a JSON blueprint (default: ./blueprint.json)");
        Console.WriteLine("  --output, -o <directory>  Write to a target directory (default: current directory)");
        Console.WriteLine("  --dry-run, -d           Preview planned files without writing them or undo state");
        Console.WriteLine("  --validate              Validate a blueprint and target paths without writing");
        Console.WriteLine("  validate                Alias for --validate");
        Console.WriteLine("  --verbose, -v           Show each planned, generated, restored, or removed file");
        Console.WriteLine("  --json                  Write one machine-readable result to stdout");
        Console.WriteLine("  --no-color              Disable colors and spinner animation");
        Console.WriteLine("  --undo                  Undo the latest generation run for the output directory");
        Console.WriteLine("  --help, -h              Show this help");
    }

    private static string GetHelpBanner(int columns)
    {
        if (columns < 65)
        {
            return $"◆ arch-it v{Version}";
        }
        return "  +--------------------------+\n  |        ARCH-IT           |\n  |  BLUEPRINT GENERATOR CLI |\n  +--------------------------+";
    }

    private static int GetTerminalColumns()
    {
        try
        {
            return Console.WindowWidth;
        }
        catch (IOException)
        {
            return 0;
        }
        catch (PlatformNotSupportedException)
        {
            return 0;
        }
    }

    private static string ErrorCommand(string[] args) =>
        args.Contains("--undo", StringComparer.Ordinal)
            ? "undo"
            : args.Contains("--validate", StringComparer.Ordinal) || args.Contains("validate", StringComparer.Ordinal)
                ? "validate"
                : "generate";

    private static string PathLabel(string targetPath)
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var relative = Path.GetRelativePath(home, targetPath);
        if (relative == ".")
        {
            return "~";
        }
        if (relative != ".." && !relative.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
            && !Path.IsPathRooted(relative))
        {
            return $"~/{relative.Replace(Path.DirectorySeparatorChar, '/')}";
        }
        return targetPath.Replace(Path.DirectorySeparatorChar, '/');
    }

    private static string NormalizePath(string path) => path.Replace('\\', '/');

    private static long ElapsedMilliseconds(Stopwatch stopwatch) =>
        (long)Math.Round(stopwatch.Elapsed.TotalMilliseconds, MidpointRounding.AwayFromZero);

    private static bool IsColorEnabled(Options options) =>
        !options.Json && !options.NoColor && Environment.GetEnvironmentVariable("NO_COLOR") is null && !Console.IsOutputRedirected;

    private static bool IsAnimationEnabled(Options options) => IsColorEnabled(options);

    private static string Paint(string value, string color, bool enabled) =>
        enabled ? $"\u001b[{ColorCodes[color]}m{value}\u001b[0m" : value;

    private static StringComparison PathComparison =>
        OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

    private sealed class ConsoleSpinner : IDisposable
    {
        private readonly Timer? _timer;
        private readonly object _sync = new();
        private string _message;
        private int _frame;
        private bool _hasDrawn;

        public ConsoleSpinner(bool enabled, string message)
        {
            _message = message;
            if (enabled)
            {
                _timer = new Timer(Draw, null, 0, 80);
            }
        }

        public void Dispose()
        {
            _timer?.Dispose();
            lock (_sync)
            {
                if (_hasDrawn)
                {
                    Console.Write("\r\u001b[2K");
                }
            }
        }

        private void Draw(object? state)
        {
            lock (_sync)
            {
                Console.Write($"\r\u001b[2K{Paint($"{SpinnerFrames[_frame]} {_message}", "cyan", true)}");
                _frame = (_frame + 1) % SpinnerFrames.Length;
                _hasDrawn = true;
            }
        }
    }

    private sealed class Options
    {
        public string? BlueprintPath { get; set; }
        public string OutputPath { get; set; } = ".";
        public bool Undo { get; set; }
        public bool DryRun { get; set; }
        public bool Validate { get; set; }
        public bool Verbose { get; set; }
        public bool Json { get; set; }
        public bool NoColor { get; set; }
        public bool Help { get; set; }
    }

    private sealed record BuildPlan(string ProjectName, string HistoryPath, HashSet<string> CreatedDirectories, List<PlannedFile> Files);
    private sealed record PlannedFile(string Path, string? Original, string Generated, string Action);
    private sealed record FileUndo(string Path, string? Original, string Generated);
    private sealed record UndoHistory(string Tool, int Version, string[] Directories, FileUndo[] Files);
    private sealed record FileResult(string Path, string Action);
    private sealed record UndoFileResult(string Path, string Action);
    private sealed record FileConflict(string Path, string Reason);
    private sealed record FileGroup(string Directory, int Count);
    private sealed record BuildSummary(int Planned, int Created, int Overwritten, int Conflicts);
    private sealed record UndoSummary(int Restored, int Removed, int Unchanged, int Conflicts);
    private sealed record BuildResult(
        string Command,
        string Version,
        string ProjectName,
        string OutputDirectory,
        bool DryRun,
        bool Valid,
        long DurationMs,
        BuildSummary Summary,
        List<FileGroup> Groups,
        List<FileResult> Files,
        List<FileConflict> Conflicts);
    private sealed record UndoResult(
        string Command,
        string Version,
        long DurationMs,
        UndoSummary Summary,
        List<UndoFileResult> Files,
        List<FileConflict> Conflicts);
    private sealed record ErrorResult(string Command, string Version, string Error);
}
