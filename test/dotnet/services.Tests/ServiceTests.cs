using System;
using System.Threading;
using System.Threading.Tasks;
using Xunit;

namespace Services.Tests;

public class ServiceTests
{
    private sealed class Widgets : IWidgetsService
    {
        public Task<WidgetsReadResult> ReadAsync(
            string id, int? limit, Order order, string? ifMatch, DateTimeOffset? since,
            string[]? tags, CancellationToken cancellationToken) =>
            Task.FromResult<WidgetsReadResult>(id switch
            {
                "missing" => new WidgetsReadResult.NotFound(new Problem { Message = "missing" }),
                "busy" => new WidgetsReadResult.Conflict(new Problem { Message = "busy" }),
                _ => new WidgetsReadResult.Ok(new Widget { Id = id, Name = "w" }, "v1"),
            });

        public Task<WidgetsCreateResult> CreateAsync(
            WidgetCreate widget, CancellationToken cancellationToken) =>
            Task.FromResult<WidgetsCreateResult>(
                new WidgetsCreateResult.ClientError(422, new Problem { Message = widget.Name }));

        public Task<WidgetsRemoveResult> RemoveAsync(string id, CancellationToken cancellationToken) =>
            Task.FromResult<WidgetsRemoveResult>(new WidgetsRemoveResult.NoContent());

        public Task<WidgetsSearchResult> SearchAsync(
            string? cancellationToken2, string? @class, WidgetsSearchRequest body,
            CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        [Obsolete]
        public Task<WidgetsOldResult> OldAsync(CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task<WidgetsUpdateResult> UpdateAsync(
            string id, WidgetMergePatchUpdate patch, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }

    // Every case and no other arm: with warnings as errors, a missing case stops the build.
    private static int Status(WidgetsReadResult result) => result switch
    {
        WidgetsReadResult.Ok => 200,
        WidgetsReadResult.NotFound => 404,
#if !MISSING_CASE
        WidgetsReadResult.Conflict => 409,
#endif
    };

    [Theory]
    [InlineData("a", 200)]
    [InlineData("missing", 404)]
    [InlineData("busy", 409)]
    public async Task KeepsStatusesThatShareAPayloadApart(string id, int status)
    {
        IWidgetsService service = new Widgets();

        var result = await service.ReadAsync(
            id, null, Order.Name, null, null, null, CancellationToken.None);

        Assert.Equal(status, Status(result));
    }

    [Fact]
    public async Task CarriesTheStatusOfARange()
    {
        var result = await new Widgets().CreateAsync(
            new WidgetCreate { Name = "n" }, CancellationToken.None);

        var code = result switch
        {
            WidgetsCreateResult.Created => 201,
            WidgetsCreateResult.ClientError error => error.StatusCode,
            WidgetsCreateResult.Default other => other.StatusCode,
        };
        Assert.Equal(422, code);
    }
}
