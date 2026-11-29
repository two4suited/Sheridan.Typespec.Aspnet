#if CONTROLLERS
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace Widgets.Tests;

/// <summary>Actions called on their own, asserting on their results.</summary>
public class HandlerTests
{
    [Fact]
    public async Task ReadsAWidgetThatIsNotThere()
    {
        var controller = new WidgetStoreController(new MemoryStore());

        var response = await controller.ReadAsync("9", default);

        var missing = Assert.IsType<NotFoundObjectResult>(response);
        Assert.Equal("No widget 9.", Assert.IsType<Problem>(missing.Value).Message);
    }

    [Fact]
    public async Task ListsWidgetsUpToTheDefaultLimit()
    {
        var controller = new WidgetStoreController(new MemoryStore());

        var response = await controller.ListAsync(null, default);

        Assert.Empty(Assert.IsType<Widget[]>(Assert.IsType<OkObjectResult>(response).Value));
    }
}
#else
using Microsoft.AspNetCore.Http.HttpResults;
using Xunit;

namespace Widgets.Tests;

/// <summary>Handlers called on their own, asserting on the typed results.</summary>
public class HandlerTests
{
    [Fact]
    public async Task ReadsAWidgetThatIsNotThere()
    {
        var response = await WidgetStoreEndpoints.ReadAsync("9", new MemoryStore(), default);

        var missing = Assert.IsType<NotFound<Problem>>(response.Result);
        Assert.Equal("No widget 9.", missing.Value!.Message);
    }

    [Fact]
    public async Task ListsWidgetsUpToTheDefaultLimit()
    {
        var response = await WidgetStoreEndpoints.ListAsync(null, new MemoryStore(), default);

        Assert.Empty(response.Value!);
    }
}
#endif
