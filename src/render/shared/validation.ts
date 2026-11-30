import type { ApiModel, Constraints, TypeRef } from "../../model/types.js";
import { mapScalar } from "./scalars.js";
import { stringLiteral } from "./writer.js";

// Syntax JavaScript accepts that the .NET engine rejects or reads differently.
const javaScriptOnly = /\\u\{|\[\^?\]|\\[pP]\{[^}]*=/;

/** Rewrites `$` so that, as in JavaScript, it does not match before a final line break. */
export function dotNetPattern(pattern: string): string | undefined {
  if (javaScriptOnly.test(pattern)) return undefined;
  let inClass = false;
  return pattern.replace(/\\[\s\S]|\[|\]|\$/g, (token) => {
    if (token === "[") inClass = true;
    else if (token === "]") inClass = false;
    else if (token === "$" && !inClass) return "(?![\\s\\S])";
    return token;
  });
}

/** What a value holds, for deciding which constraints apply. */
export function holds(model: ApiModel, ref: TypeRef): Holds {
  if (ref.kind === "nullable") return holds(model, ref.type);
  if (ref.kind === "array") return "array";
  let name = ref.kind === "scalar" ? ref.name : undefined;
  if (ref.kind === "named") {
    const type = model.types.get(ref.id)!;
    if (type.kind === "scalar") name = type.builtin;
  }
  const mapped = name === undefined ? undefined : mapScalar(name)?.type;
  if (mapped === "string") return "string";
  return mapped && /^(s?byte|u?short|u?int|u?long|float|double|decimal)$/.test(mapped)
    ? "number"
    : "other";
}

export type Holds = "string" | "number" | "array" | "other";

/** True when a model, or one it holds, has a constraint. */
function constrained(model: ApiModel, ref: TypeRef, seen = new Set<string>()): boolean {
  if (ref.kind === "nullable") return constrained(model, ref.type, seen);
  if (ref.kind === "array") return constrained(model, ref.element, seen);
  if (ref.kind === "record") return constrained(model, ref.value, seen);
  if (ref.kind !== "named" || seen.has(ref.id)) return false;
  seen.add(ref.id);
  const type = model.types.get(ref.id)!;
  if (type.kind === "union") return type.variants.some((v) => constrained(model, v.type, seen));
  if (type.kind !== "model") return false;
  return (
    (type.base !== undefined && constrained(model, { kind: "named", id: type.base }, seen)) ||
    type.properties.some((p) => p.constraints !== undefined || constrained(model, p.type, seen))
  );
}

/** What ASP.NET Core does not look inside, when it holds something to check. */
export function unreached(model: ApiModel, ref: TypeRef): string | undefined {
  if (ref.kind === "nullable") return unreached(model, ref.type);
  if (ref.kind === "array") return unreached(model, ref.element);
  if (ref.kind === "record") {
    return constrained(model, ref.value) ? "constraints of models in a dictionary" : undefined;
  }
  const type = ref.kind === "named" ? model.types.get(ref.id) : undefined;
  return type?.kind === "union" && constrained(model, ref)
    ? "constraints of models in a union"
    : undefined;
}

/** The constraints that `validationAttributes` cannot turn into an attribute. */
export function uncheckedConstraints(
  constraints: Constraints,
  holds: "string" | "number" | "array" | "other",
): string[] {
  const applies: Record<string, string> = {
    minLength: "string",
    maxLength: "string",
    pattern: "string",
    minItems: "array",
    maxItems: "array",
    minValue: "number",
    maxValue: "number",
    minValueExclusive: "number",
    maxValueExclusive: "number",
  };
  return Object.keys(constraints).filter(
    (name) =>
      (Object.hasOwn(applies, name) && applies[name] !== holds) ||
      (name === "pattern" && dotNetPattern(constraints.pattern!) === undefined),
  );
}

/** The validation attributes a property needs, without brackets. */
export function validationAttributes(
  constraints: Constraints,
  holds: "string" | "number" | "array" | "other",
  namespace: string,
): string[] {
  const attribute = (name: string, args: string[]) => `${namespace}.${name}(${args.join(", ")})`;
  const found: string[] = [];
  const bounds = (name: string, min: number | undefined, max: number | undefined) => {
    if (min === undefined && max === undefined) return;
    // Nothing .NET holds is longer than the largest int, so larger limits mean the same.
    const limit = (value: number) => String(Math.min(value, 2147483647));
    found.push(attribute(name, [limit(min ?? 0), limit(max ?? 2147483647)]));
  };

  if (holds === "string") {
    bounds("TextLength", constraints.minLength, constraints.maxLength);
    const pattern = constraints.pattern && dotNetPattern(constraints.pattern);
    if (pattern !== undefined) {
      const message = constraints.patternMessage;
      found.push(
        attribute("Pattern", [
          stringLiteral(pattern),
          ...(message ? [`ErrorMessage = ${stringLiteral(message)}`] : []),
          // The pattern as the spec writes it, when .NET is given another form.
          ...(pattern === constraints.pattern
            ? []
            : [`Source = ${stringLiteral(constraints.pattern!)}`]),
        ]),
      );
    }
    if (constraints.format === "uuid") found.push(attribute("Uuid", []));
    if (constraints.format === "email") {
      found.push(attribute("Email", []));
    }
  }
  if (holds === "array") bounds("ItemCount", constraints.minItems, constraints.maxItems);
  if (holds === "number") {
    const limits = [
      ["Minimum", constraints.minValue],
      ["Maximum", constraints.maxValue],
      ["ExclusiveMinimum", constraints.minValueExclusive],
      ["ExclusiveMaximum", constraints.maxValueExclusive],
    ].flatMap(([name, value]) => (value === undefined ? [] : [`${name} = "${value}"`]));
    if (limits.length > 0) found.push(attribute("NumberRange", limits));
  }
  return found;
}

/** The attributes the generated models use. */
export function renderValidation(rootNamespace: string): string {
  return `// <auto-generated/>
// Generated by Sheridan.Typespec.Aspnet. Do not edit.
#nullable enable

namespace ${rootNamespace}.Validation;

// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections;
using global::System.ComponentModel.DataAnnotations;
using global::System.Globalization;
using global::System.Linq;
using global::System.Numerics;
using global::System.Text.RegularExpressions;
using global::${rootNamespace}.Serialization;

/// <summary>A constraint from the spec. A missing or null value is not judged.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter)]
public abstract class ConstraintAttribute : ValidationAttribute
{
    protected ConstraintAttribute(string message)
        : base(message)
    {
    }

    public sealed override bool IsValid(object? value)
    {
        if (value is IOptionalValue optional)
        {
            value = optional.IsSet ? optional.BoxedValue : null;
        }

        return value is null || Satisfies(value);
    }

    protected abstract bool Satisfies(object value);
}

/// <summary>Length of text in Unicode characters, as JSON Schema counts it.</summary>
public sealed class TextLengthAttribute(int minimum, int maximum)
    : ConstraintAttribute("The {0} field has the wrong length.")
{
    public int Minimum { get; } = minimum;

    public int Maximum { get; } = maximum;

    protected override bool Satisfies(object value)
    {
        if (value is not string text)
        {
            return false;
        }

        var length = text.EnumerateRunes().Count();
        return length >= Minimum && length <= Maximum;
    }
}

/// <summary>A pattern found anywhere in the text, unless it is anchored.</summary>
public sealed class PatternAttribute(string pattern)
    : ConstraintAttribute("The {0} field does not match the pattern.")
{
    // Built when first used. ECMAScript mode keeps \\d and \\w to ASCII, as the spec means them,
    // but cannot read Unicode categories.
    private readonly Lazy<Regex> _pattern = new(() => new Regex(
        pattern,
        RegexOptions.CultureInvariant |
            (pattern.Contains("\\\\p", StringComparison.OrdinalIgnoreCase)
                ? RegexOptions.None
                : RegexOptions.ECMAScript),
        TimeSpan.FromSeconds(1)));

    public string Expression { get; } = pattern;

    /// <summary>The pattern of the spec, when it differs from <see cref="Expression"/>.</summary>
    public string? Source { get; set; }

    protected override bool Satisfies(object value)
    {
        try
        {
            return value is string text && _pattern.Value.IsMatch(text);
        }
        catch (RegexMatchTimeoutException)
        {
            return false;
        }
    }
}

public sealed class UuidAttribute() : ConstraintAttribute("The {0} field is not a UUID.")
{
    protected override bool Satisfies(object value) =>
        value is string text && Guid.TryParseExact(text, "D", out _);
}

/// <summary>An email address, as .NET judges it.</summary>
public sealed class EmailAttribute() : ConstraintAttribute("The {0} field is not an email address.")
{
    private static readonly EmailAddressAttribute Email = new();

    protected override bool Satisfies(object value) => Email.IsValid(value);
}

public sealed class ItemCountAttribute(int minimum, int maximum)
    : ConstraintAttribute("The {0} field has the wrong number of items.")
{
    public int Minimum { get; } = minimum;

    public int Maximum { get; } = maximum;

    protected override bool Satisfies(object value)
    {
        if (value is not IEnumerable items)
        {
            return false;
        }

        var count = items.Cast<object?>().Count();
        return count >= Minimum && count <= Maximum;
    }
}

/// <summary>
/// The number of items of a list a handler declares, as it was sent: separate values, or one that
/// separates them with commas.
/// </summary>
public sealed class SentItemCountAttribute(int minimum, int maximum)
    : ConstraintAttribute("The {0} field has the wrong number of items.")
{
    public int Minimum { get; } = minimum;

    public int Maximum { get; } = maximum;

    /// <summary>True for HTTP dates, each of which holds one comma.</summary>
    public bool Dates { get; set; }

    /// <summary>True when no values mean that the list was not given.</summary>
    public bool OmittedWhenEmpty { get; set; }

    protected override bool Satisfies(object value)
    {
        var count = value switch
        {
            string { Length: 0 } => 0,
            string text when Dates => (text.Count(character => character == ',') + 2) / 2,
            string text => text.Count(character => character == ',') + 1,
            Array items => items.Length,
            _ => -1,
        };
        return (OmittedWhenEmpty && count == 0) || (count >= Minimum && count <= Maximum);
    }
}

/// <summary>Numeric limits, written as text so that large and decimal limits stay exact.</summary>
public sealed class NumberRangeAttribute()
    : ConstraintAttribute("The {0} field is out of range.")
{
    public string? Minimum { get; set; }

    public string? Maximum { get; set; }

    public string? ExclusiveMinimum { get; set; }

    public string? ExclusiveMaximum { get; set; }

    protected override bool Satisfies(object value) =>
        Holds(value, Minimum, order => order >= 0) &&
        Holds(value, Maximum, order => order <= 0) &&
        Holds(value, ExclusiveMinimum, order => order > 0) &&
        Holds(value, ExclusiveMaximum, order => order < 0);

    // Compares in the type of the value: floating point as double, everything else exactly.
    private static bool Holds(object value, string? limit, Func<int, bool> allowed)
    {
        if (limit is null)
        {
            return true;
        }

        var invariant = CultureInfo.InvariantCulture;
        if (value is float single)
        {
            // A float is compared as a float, so that a value equal to the limit is equal.
            return !float.IsNaN(single) &&
                allowed(single.CompareTo(float.Parse(limit, invariant)));
        }

        if (value is double)
        {
            var number = Convert.ToDouble(value, invariant);
            return !double.IsNaN(number) &&
                allowed(number.CompareTo(double.Parse(limit, invariant)));
        }

        var exact = Convert.ToDecimal(value, invariant);
        if (decimal.TryParse(limit, NumberStyles.Float, invariant, out var bound))
        {
            return allowed(exact.CompareTo(bound));
        }

        // A limit beyond decimal's range is above or below every value.
        return allowed(limit.StartsWith('-') ? 1 : -1);
    }
}
`;
}
