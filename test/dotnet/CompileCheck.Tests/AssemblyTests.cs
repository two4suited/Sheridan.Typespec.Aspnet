using System.Reflection;
using Xunit;

namespace CompileCheck.Tests;

public class AssemblyTests
{
    [Fact]
    public void GeneratedAssemblyLoads()
    {
        var assembly = Assembly.Load("CompileCheck");

        // Fails if any generated type cannot be loaded.
        Assert.NotNull(assembly.GetTypes());
    }
}
