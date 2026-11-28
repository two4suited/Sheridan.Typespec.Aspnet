// Runs the generated code over HTTP and fails if any answer to the spike questions changes.
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using Generated;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.Services.AddOpenApi();
builder.Services.AddGeneratedApi();
builder.Services.AddScoped<IWidgetsService, Widgets>();
builder.Services.AddScoped<IWidgetEventsService, Events>();
builder.Services.AddScoped<Generated.V1.IGadgetsService, GadgetsV1>();
builder.Services.AddScoped<Generated.V2.IGadgetsService, GadgetsV2>();

await using var app = builder.Build();
app.MapOpenApi();
app.MapGeneratedApi();
app.Urls.Add("http://127.0.0.1:0");
await app.StartAsync();
using var http = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
var failures = 0;

async Task Check(string label, HttpResponseMessage response, int status, string contains = "")
{
    var body = await response.Content.ReadAsStringAsync();
    var ok = (int)response.StatusCode == status && body.Contains(contains);
    if (!ok) failures++;
    Console.WriteLine($"{(ok ? "pass" : "FAIL")}  {label}: {(int)response.StatusCode} {body.Trim()}");
}

StringContent Json(string json) => new(json, Encoding.UTF8, "application/json");

await Check("union case to TypedResults", await http.GetAsync("/widgets/2"), 404, "missing");
await Check("validation in the library", await http.PostAsync(
    "/widgets", Json("""{"name":"toolong","weight":99}""")), 400, "Weight");
await Check("nested validation", await http.PostAsync(
    "/widgets", Json("""{"name":"ok","weight":1,"part":{"code":"abc"}}""")), 400, "Part.Code");
await Check("union body with classifier", await http.PostAsync(
    "/pets", Json("""{"tricks":3}""")), 200, "\"tricks\":3");
await Check("stream in a case", await http.GetAsync("/widgets/1/events"), 200, "\"sequence\":2");
await Check("error before streaming", await http.GetAsync("/widgets/9/events"), 404, "missing");
await Check("version 1", await http.GetAsync("/v1/gadget"), 200, "dial");
await Check("version 2", await http.GetAsync("/v2/gadget"), 200, "red");
await Check("nested Results", await http.GetAsync("/many/7"), 422);

var document = await http.GetStringAsync("/openapi/v1.json");
using var parsed = JsonDocument.Parse(document);
var codes = string.Join(",", parsed.RootElement.GetProperty("paths").GetProperty("/many/{id}")
    .GetProperty("get").GetProperty("responses").EnumerateObject().Select(r => r.Name));
var schemas = parsed.RootElement.GetProperty("components").GetProperty("schemas");
Console.WriteLine($"openapi {parsed.RootElement.GetProperty("openapi")}");
Console.WriteLine($"nested Results statuses: {codes}");
Console.WriteLine($"union schema: {schemas.GetProperty("Pet")}");
if (codes != "200,201,202,204,404,409,422") failures++;
if (!schemas.GetProperty("Pet").TryGetProperty("anyOf", out _)) failures++;

var widget = schemas.GetProperty("Widget").GetProperty("properties");
var weight = widget.GetProperty("weight");
Console.WriteLine($"integer schema: {weight}");
if (weight.GetProperty("type").ToString() != "integer") failures++;
if (!widget.GetProperty("name").TryGetProperty("maxLength", out _)) failures++;

Lookup<int> lookup = new Lookup<int>.Found(5);
var generic = lookup switch
{
    Lookup<int>.Found found => found.Body,
    Lookup<int>.Missing => 0,
    null => -1,
};
Count count = 5;
object? boxed = ((System.Runtime.CompilerServices.IUnion)count).Value;
Console.WriteLine($"generic union: {generic}; value case held as: {boxed?.GetType().Name} in object");
if (generic != 5 || boxed is not int) failures++;

await app.StopAsync();
Console.WriteLine(failures == 0 ? "All checks passed." : $"{failures} check(s) failed.");
return failures == 0 ? 0 : 1;

class Widgets : IWidgetsService
{
    public Task<ReadWidgetResult> ReadAsync(int id, CancellationToken cancellationToken) =>
        Task.FromResult<ReadWidgetResult>(
            new ReadWidgetResult.NotFound(new Error("missing")));
}

class Events : IWidgetEventsService
{
    public Task<WatchWidgetResult> WatchAsync(int id, CancellationToken cancellationToken) =>
        Task.FromResult<WatchWidgetResult>(id == 9
            ? new WatchWidgetResult.NotFound(new Error("missing"))
            : new WatchWidgetResult.Ok(Count(cancellationToken)));

    static async IAsyncEnumerable<WidgetEvent> Count(
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        for (var i = 1; i <= 2; i++)
        {
            await Task.Delay(1, cancellationToken);
            yield return new WidgetEvent(i);
        }
    }
}

class GadgetsV1 : Generated.V1.IGadgetsService
{
    public Task<Generated.V1.Gadget> ReadAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new Generated.V1.Gadget("dial"));
}

class GadgetsV2 : Generated.V2.IGadgetsService
{
    public Task<Generated.V2.Gadget> ReadAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new Generated.V2.Gadget("dial", "red"));
}
