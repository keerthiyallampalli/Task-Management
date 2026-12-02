namespace TaskFlow.Api;

/// <summary>
/// Reads a <c>.env</c> file (KEY=value lines) from the repo root, or any folder above where the API is started, and
/// turns each line into an environment variable, so <c>Bootstrap__AdminPassword=...</c> in .env behaves exactly like
/// setting that variable in the shell. Real environment variables always win over the file. The file is optional.
/// </summary>
public static class DotEnv
{
    public const string DisableVariable = "TASKFLOW_DISABLE_DOTENV";

    /// <returns>The file that was loaded, or null when none was found (or loading is disabled).</returns>
    public static string? Load(string startDirectory)
    {
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable(DisableVariable))) return null;
        for (var dir = new DirectoryInfo(startDirectory); dir != null; dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, ".env");
            if (!File.Exists(path)) continue;
            Apply(File.ReadAllLines(path));
            return path;
        }
        return null;
    }

    public static void Apply(IEnumerable<string> lines)
    {
        foreach (var (key, value) in Parse(lines))
            if (Environment.GetEnvironmentVariable(key) is null) Environment.SetEnvironmentVariable(key, value);
    }

    public static IEnumerable<(string Key, string Value)> Parse(IEnumerable<string> lines)
    {
        foreach (var raw in lines)
        {
            var line = raw.Trim();
            if (line.Length == 0 || line.StartsWith('#')) continue;
            var eq = line.IndexOf('=');
            if (eq <= 0) continue;
            var key = line[..eq].Trim();
            var value = line[(eq + 1)..].Trim();
            if (value.Length >= 2 && (value[0] == '"' || value[0] == '\'') && value[^1] == value[0]) value = value[1..^1];
            if (value.Length == 0) continue; // "KEY=" means not set, so blank template fields are ignored
            yield return (key, value);
        }
    }
}
