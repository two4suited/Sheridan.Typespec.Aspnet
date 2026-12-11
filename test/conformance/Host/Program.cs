// Serves a generated API whose services answer with what the scenario expects. The response a
// scenario expects is read into the generated types and written out again, so Spector judges the
// routes, the binding of requests and the writing of responses. What a service receives is not
// judged, as Spector's own server test does not judge it.
using System.Buffers.Text;
using System.Globalization;
using System.Net;
using System.Reflection;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Spec;

var expectations = JsonSerializer.Deserialize<List<Expectation>>(
    File.ReadAllText(Environment.GetEnvironmentVariable("EXPECTATIONS")!),
    new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddHttpContextAccessor();
builder.Services.AddSpecApi();
// Most scenarios declare no way to sign in, for which a host has to say who calls: here, anyone.
builder.Services.AddAuthentication("Conformance")
    .AddScheme<AuthenticationSchemeOptions, AnyCaller>("Conformance", null);

#if BEARER
Bearer.Accept(builder.Services);
#endif

var assembly = typeof(SpecApiExtensions).Assembly;
foreach (var service in assembly.GetExportedTypes().Where(type =>
    type.IsInterface && type.Name.EndsWith("Service", StringComparison.Ordinal)))
{
    builder.Services.AddScoped(service, provider =>
    {
        var proxy = DispatchProxy.Create(service, typeof(Fake));
        ((Fake)proxy).Setup(
            expectations,
            provider.GetRequiredService<IHttpContextAccessor>(),
            provider.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions);
        return proxy;
    });
}

// A validator of credentials takes any but those the scenarios call invalid.
foreach (var validator in assembly.GetExportedTypes().Where(type =>
    type.IsInterface && type.Name.EndsWith("Validator", StringComparison.Ordinal)))
{
    builder.Services.AddScoped(validator, _ => DispatchProxy.Create(validator, typeof(Validator)));
}

var app = builder.Build();
app.UseSpecApi();
app.MapSpecApi();
app.Run();

public sealed class AnyCaller(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var caller = new ClaimsPrincipal(new ClaimsIdentity("Conformance"));
        return Task.FromResult(
            AuthenticateResult.Success(new AuthenticationTicket(caller, Scheme.Name)));
    }
}

public class Validator : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        Task.FromResult(
            args!.OfType<string>().Any(given => given.Contains("invalid"))
                ? null
                : new ClaimsPrincipal(new ClaimsIdentity("Conformance")));
}

public sealed record Expectation(
    string Method,
    string Path,
    Dictionary<string, string[]> Query,
    Dictionary<string, string> RequestHeaders,
    int Status,
    Dictionary<string, string> Headers,
    string? ContentType,
    string? Body);

public class Fake : DispatchProxy
{
    private List<Expectation> expectations = [];
    private IHttpContextAccessor accessor = null!;
    private JsonSerializerOptions json = null!;

    public void Setup(
        List<Expectation> found, IHttpContextAccessor context, JsonSerializerOptions options) =>
        (expectations, accessor, json) = (found, context, options);

    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        var request = accessor.HttpContext!.Request;
        var path = request.Path.Value!.TrimEnd('/');
        // The query, then the headers, that agree most tell apart scenarios of one route.
        var expected = expectations
            .Where(found => found.Method.Equals(request.Method, StringComparison.OrdinalIgnoreCase)
                && Uri.UnescapeDataString(found.Path).TrimEnd('/') == path)
            .OrderByDescending(found => found.Query.Count(pair =>
                request.Query[pair.Key].SequenceEqual(pair.Value)))
            .ThenByDescending(found => found.RequestHeaders.Count(pair =>
                request.Headers[pair.Key] == pair.Value))
            .FirstOrDefault()
            ?? throw new InvalidOperationException($"No scenario expects {request.Method} {path}.");

        var result = method!.ReturnType.GetGenericArguments()[0];
        var answer = Answer(result, expected);
        return typeof(Task).GetMethod(nameof(Task.FromResult))!
            .MakeGenericMethod(result)
            .Invoke(null, [answer]);
    }

    private object Answer(Type result, Expectation expected)
    {
        var failures = new List<string>();
        // The case named for the status first, then those that take a status.
        var cases = result.GetNestedTypes()
            .Select(type => (type, rank: Rank(type, expected.Status)))
            .Where(found => found.rank < 3)
            .OrderBy(found => found.rank);
        foreach (var (type, _) in cases)
        {
            try
            {
                var constructor = type.GetConstructors().Single();
                var values = constructor.GetParameters()
                    .Select(parameter => Value(parameter, expected))
                    .ToArray();
                var instance = constructor.Invoke(values);
                return result.GetConstructor([type])!.Invoke([instance]);
            }
            catch (Exception exception)
            {
                failures.Add($"{type.Name}: {exception.GetBaseException().Message}");
            }
        }

        throw new InvalidOperationException(
            $"{result.Name} cannot answer {expected.Status}. {string.Join(" ", failures)}");
    }

    private static int Rank(Type type, int status)
    {
        var name = ((HttpStatusCode)status).ToString();
        if (type.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) return 0;
        var takesStatus = type.GetConstructors().Single().GetParameters()
            .Any(parameter => parameter.Name == "StatusCode");
        if (takesStatus) return 1;
        // A case of another status that happens to be named differently.
        return Enum.GetNames<HttpStatusCode>()
            .Contains(type.Name, StringComparer.OrdinalIgnoreCase) ? 3 : 2;
    }

    private object? Value(ParameterInfo parameter, Expectation expected)
    {
        var type = parameter.ParameterType;
        if (parameter.Name == "StatusCode") return expected.Status;
        if (parameter.Name == "Body")
        {
            if (expected.Body is null) return null;
            var bytes = Convert.FromBase64String(expected.Body);
            var isJson = expected.ContentType?.Contains("json") == true;
            if (type == typeof(byte[]) && !isJson) return bytes;
            // Generated only for a spec with files.
            if (type.FullName == "Spec.FileContent")
            {
                var file = Activator.CreateInstance(type, new MemoryStream(bytes))!;
                type.GetProperty("ContentType")!.SetValue(file, expected.ContentType);
                return file;
            }

            var text = System.Text.Encoding.UTF8.GetString(bytes);
            // A stream is given the values or events of the bytes the scenario expects.
            if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(IAsyncEnumerable<>))
            {
                return Stream(type.GetGenericArguments()[0], text, expected.ContentType);
            }

            if (type == typeof(byte[]))
            {
                try
                {
                    return JsonSerializer.Deserialize<byte[]>(text, json);
                }
                catch (JsonException)
                {
                    // Base64url text, which a body of bytes may be.
                    return Base64Url.DecodeFromChars(JsonSerializer.Deserialize<string>(text, json));
                }
            }

            return type == typeof(string) && !isJson
                ? text
                : JsonSerializer.Deserialize(text, type, json);
        }

        var wanted = Plain(parameter.Name!);
        var header = expected.Headers.FirstOrDefault(pair => Plain(pair.Key).EndsWith(wanted));
        if (header.Value is null) return null;
        if (type == typeof(string)) return header.Value;
        if ((Nullable.GetUnderlyingType(type) ?? type) == typeof(DateTimeOffset))
        {
            return long.TryParse(header.Value, out var seconds)
                ? DateTimeOffset.FromUnixTimeSeconds(seconds)
                : DateTimeOffset.Parse(header.Value, CultureInfo.InvariantCulture);
        }

        try
        {
            return JsonSerializer.Deserialize(JsonSerializer.Serialize(header.Value), type, json);
        }
        catch (JsonException)
        {
            return JsonSerializer.Deserialize(header.Value, type, json);
        }
    }

    private static string Plain(string name) => name.Replace("-", "").ToLowerInvariant();

    /// <summary>The values of JSON Lines, or the events of server-sent events, as a sequence.</summary>
    private object Stream(Type item, string text, string? contentType)
    {
        var values = contentType?.Contains("event-stream") == true
            ? Events(item, text)
            : text.Split('\n', StringSplitOptions.RemoveEmptyEntries)
                .Select(line => JsonSerializer.Deserialize(line, item, json)!)
                .ToList();
        return typeof(Fake).GetMethod(nameof(Give), BindingFlags.NonPublic | BindingFlags.Static)!
            .MakeGenericMethod(item)
            .Invoke(null, [values])!;
    }

    private static async IAsyncEnumerable<T> Give<T>(List<object> values)
    {
        foreach (var value in values)
        {
            yield return (T)value;
            await Task.Yield();
        }
    }

    /// <summary>Each event, as the case of the union that its name says.</summary>
    private List<object> Events(Type union, string text)
    {
        var made = new List<object>();
        foreach (var block in text.Split("\n\n", StringSplitOptions.RemoveEmptyEntries))
        {
            string? name = null;
            var data = new List<string>();
            foreach (var line in block.Split('\n'))
            {
                if (line.StartsWith("event:")) name = line["event:".Length..].Trim();
                else if (line.StartsWith("data:")) data.Add(line["data:".Length..].TrimStart());
            }

            var sent = string.Join('\n', data);
            var cases = union.GetNestedTypes();
            // An event with no name is a message, or else the case that holds no data.
            var found = name is not null
                ? cases.First(type => type.Name.Equals(name, StringComparison.OrdinalIgnoreCase))
                : cases.FirstOrDefault(type => type.Name == "Message")
                    ?? cases.First(type => type.GetConstructors().Single().GetParameters().Length == 0);
            var parameters = found.GetConstructors().Single().GetParameters();
            object? value = parameters.Length == 0
                ? null
                : parameters[0].ParameterType == typeof(string)
                    ? sent
                    : JsonSerializer.Deserialize(sent, parameters[0].ParameterType, json);
            var instance = found.GetConstructors().Single().Invoke(parameters.Length == 0 ? [] : [value]);
            made.Add(union.GetConstructor([found])!.Invoke([instance]));
        }

        return made;
    }
}
