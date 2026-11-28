// Types named like the framework types that generated infrastructure uses.
@service
namespace Collisions;

model IServiceCollection {
  a: string;
}

model JsonNumberHandling {
  b: string;
}

model JsonSerializerOptions {
  c: string;
}

model JsonNamingPolicy {
  d: duration;
}

model JsonException {
  @minLength(1) e: string;
}

model Regex {
  @pattern("^a") f: string;
}

model CultureInfo {
  @minValue(1) g: int64;
}

model JsonSetup {
  h: utcDateTime;
}
