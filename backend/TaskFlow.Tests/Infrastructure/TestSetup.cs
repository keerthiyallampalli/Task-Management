using System.Runtime.CompilerServices;
using TaskFlow.Api;

namespace TaskFlow.Tests.Infrastructure;

internal static class TestSetup
{
    /// <summary>A developer's own .env (with a real HR account) must never leak into the test runs.</summary>
    [ModuleInitializer]
    internal static void DisableDotEnv() => Environment.SetEnvironmentVariable(DotEnv.DisableVariable, "1");
}
