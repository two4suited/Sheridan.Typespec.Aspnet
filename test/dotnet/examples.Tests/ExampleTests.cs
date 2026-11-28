using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Xunit;

namespace Examples.Tests;

public class ExampleTests
{
#if MOCKS
    private static T Case<T>(object union) =>
        Assert.IsType<T>(union.GetType().GetProperty("Value")!.GetValue(union));

    [Fact]
    public async Task ReturnsTheExampleOfTheOperation()
    {
        var result = await new global::Examples.Api.Services.OrdersService()
            .ReadAsync(CancellationToken.None);

        var order = Case<OrdersReadResult.Ok>(result).Body;
        Assert.Equal("A-1", order.Id);
        Assert.Equal(12.5M, order.Total);
        Assert.Equal([1, 2], order.Lines);
        Assert.Equal(Color.DarkRed, order.Color);
        Assert.Equal("huge", order.Size.Value);
        Assert.IsType<Square>(order.Shape);
        Assert.Equal(2026, order.Placed.Year);
        Assert.Null(order.Note);
    }

    [Fact]
    public async Task ReturnsAnExampleOfBodyAndHeaders()
    {
        var result = await new global::Examples.Api.Services.OrdersService()
            .TagAsync(CancellationToken.None);

        var ok = Case<OrdersTagResult.Ok>(result);
        Assert.Equal("wrapped", ok.Body.Code);
        Assert.Equal("v7", ok.Etag);
    }

    [Fact]
    public async Task MakesUpDataThatMeetsSimpleConstraints()
    {
        var result = await new global::Examples.Api.Services.AllService()
            .ReadAsync(CancellationToken.None);

        var body = Case<AllReadResult.Ok>(result).Body;
        Assert.True(body.Long.Length >= 10);
        Assert.True(body.Short.Length <= 2);
        Assert.Equal(5, body.Count);
        Assert.Equal("from-type", body.Tag.Code);
        Assert.Equal("from-property", body.Given);
        Assert.Null(body.Left);
        Assert.Empty(body.Node.Children);
    }

    [Fact]
    public async Task MakesUpDataHoweverDeeplyItIsHeld()
    {
        var result = await new global::Examples.Api.Services.DeepService()
            .ReadAsync(CancellationToken.None);

        var deepest = Case<DeepReadResult.Ok>(result).Body.Next.Next.Single().Next.Next;
        Assert.NotNull(deepest.Animal.Value);
        Assert.NotEmpty(deepest.Name);
    }
#endif
}
