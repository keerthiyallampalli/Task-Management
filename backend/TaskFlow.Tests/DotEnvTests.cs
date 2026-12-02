using TaskFlow.Api;

namespace TaskFlow.Tests;

public class DotEnvTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("dotenv").FullName;
    private readonly List<string> _keys = new();

    public void Dispose()
    {
        foreach (var k in _keys) Environment.SetEnvironmentVariable(k, null);
        Environment.SetEnvironmentVariable(DotEnv.DisableVariable, "1");
        Directory.Delete(_dir, true);
    }

    private string Key(string name) { var k = $"TFTEST_{name}_{Guid.NewGuid():N}"; _keys.Add(k); return k; }

    [Fact]
    public void Parse_ReadsKeyValuePairs_IgnoringCommentsBlanksAndEmptyValues()
    {
        var pairs = DotEnv.Parse(new[]
        {
            "# comment", "", "  A__B = hello world ", "QUOTED=\"with spaces\"", "SINGLE='x'", "EMPTY=", "no-equals", "KEY=a=b",
        }).ToDictionary(p => p.Key, p => p.Value);

        Assert.Equal("hello world", pairs["A__B"]);
        Assert.Equal("with spaces", pairs["QUOTED"]);
        Assert.Equal("x", pairs["SINGLE"]);
        Assert.Equal("a=b", pairs["KEY"]);
        Assert.False(pairs.ContainsKey("EMPTY"));
        Assert.Equal(4, pairs.Count);
    }

    [Fact]
    public void Load_SetsVariables_ButARealEnvironmentVariableWins()
    {
        var fresh = Key("FRESH"); var existing = Key("EXISTING");
        Environment.SetEnvironmentVariable(existing, "from-shell");
        File.WriteAllText(Path.Combine(_dir, ".env"), $"{fresh}=from-file\n{existing}=from-file\n");
        Environment.SetEnvironmentVariable(DotEnv.DisableVariable, null);

        var loaded = DotEnv.Load(_dir);

        Assert.EndsWith(".env", loaded);
        Assert.Equal("from-file", Environment.GetEnvironmentVariable(fresh));
        Assert.Equal("from-shell", Environment.GetEnvironmentVariable(existing));
    }

    [Fact]
    public void Load_FindsTheFileInAParentFolder()
    {
        var k = Key("PARENT");
        File.WriteAllText(Path.Combine(_dir, ".env"), $"{k}=1\n");
        var child = Directory.CreateDirectory(Path.Combine(_dir, "backend", "TaskFlow.Api")).FullName;
        Environment.SetEnvironmentVariable(DotEnv.DisableVariable, null);

        Assert.NotNull(DotEnv.Load(child));
        Assert.Equal("1", Environment.GetEnvironmentVariable(k));
    }

    [Fact]
    public void Load_DoesNothing_WhenDisabledOrMissing()
    {
        var k = Key("OFF");
        File.WriteAllText(Path.Combine(_dir, ".env"), $"{k}=1\n");
        Environment.SetEnvironmentVariable(DotEnv.DisableVariable, "1");
        Assert.Null(DotEnv.Load(_dir));
        Assert.Null(Environment.GetEnvironmentVariable(k));
    }
}
