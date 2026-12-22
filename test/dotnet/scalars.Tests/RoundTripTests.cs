using System.Text.Json;
using System.Text.Json.Serialization;
using Scalars.Serialization;
using Xunit;

namespace Scalars.Tests;

// Exercises the converters that src/render/shared/scalars.ts names on generated properties.
public class RoundTripTests
{
    private static readonly JsonSerializerOptions Options =
        new(JsonSerializerDefaults.Web) { NumberHandling = JsonNumberHandling.Strict };

    private sealed record Box<T>(T Value);

    private static void RoundTrips<T>(T value, string json, JsonConverter? converter = null)
    {
        var options = new JsonSerializerOptions(Options);
        if (converter is not null) options.Converters.Add(converter);
        Assert.Equal($"{{\"value\":{json}}}", JsonSerializer.Serialize(new Box<T>(value), options));
        var read = JsonSerializer.Deserialize<Box<T>>($"{{\"value\":{json}}}", options)!;
        Assert.Equal(value, read.Value);
    }

    private static readonly DateTimeOffset Moment = new(2026, 1, 2, 3, 4, 5, TimeSpan.Zero);

    [Fact]
    public void BuiltInScalars()
    {
        RoundTrips("text", "\"text\"");
        RoundTrips(true, "true");
        RoundTrips<byte[]>([1, 2, 3], "\"AQID\"");
        RoundTrips(sbyte.MinValue, "-128");
        RoundTrips(short.MaxValue, "32767");
        RoundTrips(int.MinValue, "-2147483648");
        RoundTrips(long.MaxValue, "9223372036854775807");
        RoundTrips(byte.MaxValue, "255");
        RoundTrips(ushort.MaxValue, "65535");
        RoundTrips(uint.MaxValue, "4294967295");
        RoundTrips(ulong.MaxValue, "18446744073709551615");
        RoundTrips(1.5f, "1.5");
        RoundTrips(2.25d, "2.25");
        RoundTrips(79228162514264337593543950335m, "79228162514264337593543950335");
        RoundTrips(new DateOnly(2026, 1, 2), "\"2026-01-02\"");
        RoundTrips(new TimeOnly(3, 4, 5), "\"03:04:05\"");
        RoundTrips(new Uri("https://example.com/a"), "\"https://example.com/a\"");
    }

    [Fact]
    public void Encodings()
    {
        var span = TimeSpan.FromSeconds(90);
        RoundTrips(span, "\"PT1M30S\"", new Iso8601DurationConverter());
        RoundTrips(TimeSpan.FromSeconds(1.5), "1.5", new SecondsDurationConverter());
        RoundTrips(span, "90", new WholeSecondsDurationConverter());
        RoundTrips(TimeSpan.FromMilliseconds(1.5), "1.5", new MillisecondsDurationConverter());
        RoundTrips(span, "90000", new WholeMillisecondsDurationConverter());
        RoundTrips(Moment, "\"Fri, 02 Jan 2026 03:04:05 GMT\"", new Rfc7231DateTimeConverter());
        RoundTrips(Moment, "1767323045", new UnixTimestampConverter());
        RoundTrips<byte[]>([251, 255], "\"-_8\"", new Base64UrlConverter());
        RoundTrips(false, "\"false\"", new StringBooleanConverter());
        RoundTrips(true, "\"true\"", new StringBooleanConverter());
        RoundTrips(Moment, "\"2026-01-02T03:04:05Z\"", new UtcDateTimeConverter());
        RoundTrips(Moment, "1767323045", new UnixTimestamp32Converter());
    }

    /// <summary>What no property declares, such as a list sent as a whole body.</summary>
    [Fact]
    public void TheSettingsReadAndWriteDurationsAndDatesAsTheSpecDoes()
    {
        var options = new JsonSerializerOptions();
        JsonSetup.Configure(options);

        void Same<T>(T value, string json)
        {
            Assert.Equal(json, JsonSerializer.Serialize(value, options));
            Assert.Equal(value, JsonSerializer.Deserialize<T>(json, options));
        }

        Same<TimeSpan?[]>([TimeSpan.FromSeconds(90), null], "[\"PT1M30S\",null]");
        Same<DateTimeOffset[]>([Moment], "[\"2026-01-02T03:04:05Z\"]");
        Assert.Equal(
            "\"2026-01-02T08:04:05\\u002B05:00\"",
            JsonSerializer.Serialize(Moment.ToOffset(TimeSpan.FromHours(5)), options));
        Assert.Throws<JsonException>(
            () => JsonSerializer.Deserialize<DateTimeOffset[]>("[\"2026-01-02T03:04:05\"]", options));
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<TimeSpan[]>("[\"00:01:30\"]", options));
    }

    private sealed record Dates(
        [property: JsonConverter(typeof(UtcDateTimeConverter))] DateTimeOffset Utc,
        [property: JsonConverter(typeof(OffsetDateTimeConverter))] DateTimeOffset? Local);

    [Fact]
    public void DateOffsetsAreKeptOrConvertedToUtc()
    {
        var local = new DateTimeOffset(2026, 1, 2, 8, 4, 5, TimeSpan.FromHours(5));
        var json = JsonSerializer.Serialize(new Dates(local, local), Options);
        Assert.Equal(
            "{\"utc\":\"2026-01-02T03:04:05Z\",\"local\":\"2026-01-02T08:04:05\\u002B05:00\"}",
            json);
        var read = JsonSerializer.Deserialize<Dates>(json, Options)!;
        Assert.Equal(TimeSpan.Zero, read.Utc.Offset);
        Assert.Equal(TimeSpan.FromHours(5), read.Local!.Value.Offset);
    }

    [Theory]
    [InlineData("2026-01-02T03:04:05.123456789Z", 1234567)]
    [InlineData("2026-01-02T08:04:05.12345678901234567890+05:00", 1234567)]
    [InlineData("2026-01-02T03:04:05.9999999999Z", 9999999)]
    [InlineData("2026-01-02T03:04:05.5Z", 5000000)]
    public void LeavesOutTheDigitsThatDotNetCannotHold(string text, long ticks)
    {
        var json = $"{{\"utc\":\"{text}\",\"local\":\"{text}\"}}";
        var read = JsonSerializer.Deserialize<Dates>(json, Options)!;

        Assert.Equal(Moment.AddTicks(ticks), read.Utc);
        Assert.Equal(Moment.AddTicks(ticks), read.Local);
    }

    private sealed record Quoted(
        [property: JsonNumberHandling(
            JsonNumberHandling.AllowReadingFromString | JsonNumberHandling.WriteAsString)]
        long? Value);

    private sealed record Optional(
        [property: JsonConverter(typeof(Iso8601DurationConverter))] TimeSpan? Value);

    [Fact]
    public void NumbersAsStringsAndNullableValues()
    {
        Assert.Equal("{\"value\":\"7\"}", JsonSerializer.Serialize(new Quoted(7), Options));
        Assert.Equal(7, JsonSerializer.Deserialize<Quoted>("{\"value\":\"7\"}", Options)!.Value);
        Assert.Equal("{\"value\":null}", JsonSerializer.Serialize(new Optional(null), Options));
        Assert.Null(JsonSerializer.Deserialize<Optional>("{\"value\":null}", Options)!.Value);
    }

    public static TheoryData<JsonConverter, Type, string> BadValues => new()
    {
        { new Iso8601DurationConverter(), typeof(TimeSpan), "\"soon\"" },
        { new UtcDateTimeConverter(), typeof(DateTimeOffset), "\"2026-01-02T03:04:05\"" },
        { new OffsetDateTimeConverter(), typeof(DateTimeOffset), "\"2026-01-02\"" },
        { new UtcDateTimeConverter(), typeof(DateTimeOffset), "\"2026-01-02T03:04:05.123456789\"" },
        { new UtcDateTimeConverter(), typeof(DateTimeOffset), "\"2026-01-02T03:04:05.12345678x9Z\"" },
        { new UnixTimestamp32Converter(), typeof(DateTimeOffset), "4102444800" },
        { new StringBooleanConverter(), typeof(bool), "\" TRUE \"" },
        { new Iso8601DurationConverter(), typeof(TimeSpan), "5" },
        { new SecondsDurationConverter(), typeof(TimeSpan), "1e300" },
        { new WholeSecondsDurationConverter(), typeof(TimeSpan), "1.5" },
        { new Rfc7231DateTimeConverter(), typeof(DateTimeOffset), "\"2026-01-02\"" },
        { new UnixTimestampConverter(), typeof(DateTimeOffset), "9223372036854775807" },
        { new UnixTimestampConverter(), typeof(DateTimeOffset), "\"1\"" },
        { new Base64UrlConverter(), typeof(byte[]), "\"!!\"" },
        { new StringBooleanConverter(), typeof(bool), "true" },
    };

    [Theory]
    [MemberData(nameof(BadValues))]
    public void BadValuesAreJsonErrors(JsonConverter converter, Type type, string json)
    {
        var options = new JsonSerializerOptions(Options);
        options.Converters.Add(converter);
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize(json, type, options));
    }
}
