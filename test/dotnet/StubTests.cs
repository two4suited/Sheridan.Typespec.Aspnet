#nullable enable
// Compiled into each sample's tests, together with the stubs scaffolded for that sample.
using System;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using System.Threading.Tasks;
using Xunit;

namespace Stubs;

public class StubTests
{
    private static readonly MethodInfo[] Methods = typeof(StubTests).Assembly
        .GetTypes()
        .Where(type => type.IsClass && (type.Namespace?.Contains(".Api.Services") ?? false))
        .SelectMany(type => type.GetMethods(
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
        .ToArray();

    // A stub uses none of its arguments, so any will do.
    private static object? Call(MethodInfo method) => method.Invoke(
        Activator.CreateInstance(method.DeclaringType!),
        method.GetParameters()
            .Select(p => p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null)
            .ToArray());

#if MOCKS
    /// <summary>Every stub answers with data that can be written as JSON.</summary>
    [Fact]
    public async Task EveryStubReturnsSampleData()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        // The generated code's namespace differs from sample to sample.
        var setup = Assembly.Load("CompileCheck")
            .GetTypes()
            .Single(type => type.Name == "JsonSetup")
            .GetMethod("Configure")!;
        setup.Invoke(null, [options]);

        foreach (var method in Methods)
        {
            // An operation with no success response has nothing to mock.
            object? task;
            try
            {
                task = Call(method);
            }
            catch (TargetInvocationException exception) when (exception.InnerException is NotImplementedException)
            {
                continue;
            }

            await (Task)task!;
            var union = task.GetType().GetProperty("Result")!.GetValue(task)!;
            var found = union.GetType().GetProperty("Value")!.GetValue(union)!;
            var body = found.GetType().GetProperty("Body");
            if (body is not null)
            {
                var json = JsonSerializer.Serialize(body.GetValue(found), body.PropertyType, options);
                Assert.NotEmpty(json);
            }
        }
    }
#else
    [Fact]
    public void EveryStubSaysItIsNotImplemented()
    {
        Assert.All(Methods, method =>
        {
            var thrown = Assert.Throws<TargetInvocationException>(() => Call(method));
            Assert.IsType<NotImplementedException>(thrown.InnerException);
        });
    }
#endif
}
