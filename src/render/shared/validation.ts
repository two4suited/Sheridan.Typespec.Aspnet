import type { ApiModel, Constraints, HeldConstraint, TypeRef } from "../../model/types.js";
import { mapScalar } from "./scalars.js";
import { stringLiteral } from "./writer.js";

/** The names that ECMAScript has for the Unicode categories, by the one .NET knows. */
const categories: Record<string, string[]> = {
  C: ["Other"],
  Cc: ["Control", "cntrl"],
  Cf: ["Format"],
  Cn: ["Unassigned"],
  Co: ["Private_Use"],
  Cs: ["Surrogate"],
  L: ["Letter"],
  Ll: ["Lowercase_Letter"],
  Lm: ["Modifier_Letter"],
  Lo: ["Other_Letter"],
  Lt: ["Titlecase_Letter"],
  Lu: ["Uppercase_Letter"],
  M: ["Mark", "Combining_Mark"],
  Mc: ["Spacing_Mark"],
  Me: ["Enclosing_Mark"],
  Mn: ["Nonspacing_Mark"],
  N: ["Number"],
  Nd: ["Decimal_Number", "digit"],
  Nl: ["Letter_Number"],
  No: ["Other_Number"],
  P: ["Punctuation", "punct"],
  Pc: ["Connector_Punctuation"],
  Pd: ["Dash_Punctuation"],
  Pe: ["Close_Punctuation"],
  Pf: ["Final_Punctuation"],
  Pi: ["Initial_Punctuation"],
  Po: ["Other_Punctuation"],
  Ps: ["Open_Punctuation"],
  S: ["Symbol"],
  Sc: ["Currency_Symbol"],
  Sk: ["Modifier_Symbol"],
  Sm: ["Math_Symbol"],
  So: ["Other_Symbol"],
  Z: ["Separator"],
  Zl: ["Line_Separator"],
  Zp: ["Paragraph_Separator"],
  Zs: ["Space_Separator"],
};
const categoryOf = new Map(
  Object.entries(categories).flatMap(([short, names]) =>
    [short, ...names].map((name): [string, string] => [name, short]),
  ),
);

// The blocks of "Supported named blocks" in the .NET documentation.
const blocks = new Set(
  `IsBasicLatin IsLatin-1Supplement IsLatinExtended-A IsLatinExtended-B IsIPAExtensions
  IsSpacingModifierLetters IsCombiningDiacriticalMarks IsGreek IsGreekandCoptic IsCyrillic
  IsCyrillicSupplement IsArmenian IsHebrew IsArabic IsSyriac IsThaana IsDevanagari IsBengali
  IsGurmukhi IsGujarati IsOriya IsTamil IsTelugu IsKannada IsMalayalam IsSinhala IsThai IsLao
  IsTibetan IsMyanmar IsGeorgian IsHangulJamo IsEthiopic IsCherokee
  IsUnifiedCanadianAboriginalSyllabics IsOgham IsRunic IsTagalog IsHanunoo IsBuhid IsTagbanwa
  IsKhmer IsMongolian IsLimbu IsTaiLe IsKhmerSymbols IsPhoneticExtensions
  IsLatinExtendedAdditional IsGreekExtended IsGeneralPunctuation IsSuperscriptsandSubscripts
  IsCurrencySymbols IsCombiningDiacriticalMarksforSymbols IsCombiningMarksforSymbols
  IsLetterlikeSymbols IsNumberForms IsArrows IsMathematicalOperators IsMiscellaneousTechnical
  IsControlPictures IsOpticalCharacterRecognition IsEnclosedAlphanumerics IsBoxDrawing
  IsBlockElements IsGeometricShapes IsMiscellaneousSymbols IsDingbats
  IsMiscellaneousMathematicalSymbols-A IsSupplementalArrows-A IsBraillePatterns
  IsSupplementalArrows-B IsMiscellaneousMathematicalSymbols-B
  IsSupplementalMathematicalOperators IsMiscellaneousSymbolsandArrows IsCJKRadicalsSupplement
  IsKangxiRadicals IsIdeographicDescriptionCharacters IsCJKSymbolsandPunctuation IsHiragana
  IsKatakana IsBopomofo IsHangulCompatibilityJamo IsKanbun IsBopomofoExtended
  IsKatakanaPhoneticExtensions IsEnclosedCJKLettersandMonths IsCJKCompatibility
  IsCJKUnifiedIdeographsExtensionA IsYijingHexagramSymbols IsCJKUnifiedIdeographs IsYiSyllables
  IsYiRadicals IsHangulSyllables IsHighSurrogates IsHighPrivateUseSurrogates IsLowSurrogates
  IsPrivateUse IsPrivateUseArea IsCJKCompatibilityIdeographs IsAlphabeticPresentationForms
  IsArabicPresentationForms-A IsVariationSelectors IsCombiningHalfMarks IsCJKCompatibilityForms
  IsSmallFormVariants IsArabicPresentationForms-B IsHalfwidthandFullwidthForms
  IsSpecials`.split(/\s+/),
);

// An escape with what belongs to it, or one character.
const patternToken =
  /\\[pP]\{[^}]*\}|\\x[\da-fA-F]{2}|\\u[\da-fA-F]{4}|\\c[a-zA-Z]|\\[\s\S]|[\s\S]/g;

/**
 * The pattern as the .NET engine reads it, or undefined for one that is not translated. It is
 * written for JavaScript, and these differences are covered:
 *
 * - Outside a class, `$` is rewritten so that it does not match before a final line break.
 * - In a class, `[` is escaped, as .NET would read `-[` as a subtraction.
 * - A Unicode category is given its short name. A block, such as `\p{IsGreek}`, is kept if .NET
 *   documents it. Any other `\p` or `\P` is refused.
 * - Of the escapes of ASCII letters, `\b \B \c \d \D \f \k \n \r \s \S \t \u \v \w \W \x` are
 *   kept, and the others are refused. So are `\c`, `\x` and `\u` without what belongs to them,
 *   `\B` and `\k` in a class, and `\k` without the name of a group of the pattern.
 * - A non-ASCII letter, mark, digit or connector loses its backslash, as do `<` and `'` where
 *   .NET would read a backreference, and `_` in a pattern with `\p` or `\P`.
 * - A group name must be letters, digits and underscores, not start with a digit, and hold no
 *   character outside the Basic Multilingual Plane.
 * - `[]`, `[^]` and a range with `\d`, `\w`, `\s`, `\p` or their negations at an end are refused.
 *   A `-` after a whole range or before the closing `]` is no range.
 *
 * Anything else is kept as written, and is not checked.
 */
export function dotNetPattern(pattern: string): string | undefined {
  const tokens = [...pattern.matchAll(patternToken)];
  const category = /^\\[pP]/;
  // .NET reads a pattern with `\p` in another mode, which knows fewer escapes.
  const strict = /\\p/i.test(pattern);
  const groups = new Set<string>();
  const references: string[] = [];
  let inClass = false;
  // The token that negates the class if it is a "^".
  let negation = -1;
  // Where in a range of a class the next character is: "a" may start one, and "a-" awaits its end.
  let range: "none" | "start" | "end" = "none";
  let result = "";
  for (const [index, match] of tokens.entries()) {
    const token = match[0];
    const rest = pattern.slice(match.index);
    let written = token;
    if (category.test(token)) {
      const name = token.slice(3, -1);
      const known = token[2] === "{" && (blocks.has(name) ? name : categoryOf.get(name));
      if (!known) return undefined;
      written = `${token.slice(0, 2)}{${known}}`;
    } else if (/^\\[a-zA-Z]$/.test(token)) {
      if (!"bBdDfknrsStvwW".includes(token[1]!)) return undefined;
      if (inClass && (token === "\\B" || token === "\\k")) return undefined;
      if (token === "\\k") {
        const name = /^\\k<([^>]*)>/.exec(rest)?.[1];
        if (name === undefined) return undefined;
        references.push(name);
      }
    } else if (/^\\(?![\0-\x7f])[\p{L}\p{M}\p{Nd}\p{Pc}]$/u.test(token)) written = token.slice(1);
    else if (strict && token === "\\_") written = "_";
    else if (!inClass && /^\\(?:<[^>]*>|'[^']*')/.test(rest)) written = token.slice(1);

    if (!inClass) {
      if (token === "[") {
        const next = tokens[index + 1]?.[0] === "^" ? tokens[index + 2] : tokens[index + 1];
        if (next?.[0] === "]") return undefined;
        inClass = true;
        negation = index + 1;
        range = "none";
      } else if (token === "$") written = "(?![\\s\\S])";
      else if (token === "(" && /^\(\?<(?![=!])/.test(rest)) {
        const name = /^\(\?<([\p{L}_][\p{L}\p{Nd}_]*)>/u.exec(rest)?.[1];
        // .NET reads UTF-16 units, so half a surrogate pair is no letter to it.
        if (name === undefined || /[\u{10000}-\u{10ffff}]/u.test(name)) return undefined;
        groups.add(name);
      }
    } else if (token === "]") inClass = false;
    else if (token !== "^" || index !== negation) {
      if (token === "[") written = "\\[";
      const set = /^\\[dDwWsSpP]/.test(token);
      if (range === "end") {
        // JavaScript reads `[a-\d]` as "a", "-" and the digits, which .NET refuses.
        if (set) return undefined;
        range = "none";
      } else if (token === "-" && range === "start") range = "end";
      else range = set ? "none" : "start";
    }
    result += written;
  }
  return references.every((name) => groups.has(name)) ? result : undefined;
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
  return scalarHolds(name);
}

function scalarHolds(builtin: string | undefined): Holds {
  const mapped = builtin === undefined ? undefined : mapScalar(builtin)?.type;
  if (mapped === "string") return "string";
  return mapped && /^(s?byte|u?short|u?int|u?long|float|double|decimal)$/.test(mapped)
    ? "number"
    : "other";
}

export type Holds = "string" | "number" | "array" | "other";

/** True when a value is, or holds, a model. */
export function holdsModel(model: ApiModel, ref: TypeRef, seen = new Set<string>()): boolean {
  if (ref.kind === "nullable") return holdsModel(model, ref.type, seen);
  if (ref.kind === "array") return holdsModel(model, ref.element, seen);
  if (ref.kind === "record") return holdsModel(model, ref.value, seen);
  if (ref.kind !== "named" || seen.has(ref.id)) return false;
  seen.add(ref.id);
  const type = model.types.get(ref.id)!;
  if (type.kind === "union") return type.variants.some((v) => holdsModel(model, v.type, seen));
  return type.kind === "model";
}

/**
 * True when a value is, or holds outside a model, a `float` or `double`, which can be read as NaN
 * or infinity. A model checks its own.
 */
export function holdsFloat(model: ApiModel, ref: TypeRef, seen = new Set<string>()): boolean {
  if (ref.kind === "nullable") return holdsFloat(model, ref.type, seen);
  if (ref.kind === "array") return holdsFloat(model, ref.element, seen);
  if (ref.kind === "record") return holdsFloat(model, ref.value, seen);
  if (ref.kind === "literal") {
    return typeof ref.value === "number" && ref.text === undefined && !Number.isInteger(ref.value);
  }
  const floating = (builtin: string) => /^(float|double)$/.test(mapScalar(builtin)?.type ?? "");
  if (ref.kind === "scalar") return floating(ref.name);
  if (ref.kind !== "named" || seen.has(ref.id)) return false;
  seen.add(ref.id);
  const type = model.types.get(ref.id)!;
  if (type.kind === "scalar") return type.builtin !== undefined && floating(type.builtin);
  return type.kind === "union" && type.variants.some((v) => holdsFloat(model, v.type, seen));
}

/**
 * True when a value holds models where ASP.NET Core's validation does not look: in a dictionary,
 * or in a list that is directly in another. It does look inside models, lists and unions.
 */
function unreached(
  model: ApiModel,
  ref: TypeRef,
  inList = false,
  seen = new Set<string>(),
): boolean {
  if (ref.kind === "nullable") return unreached(model, ref.type, inList, seen);
  if (ref.kind === "record") return holdsModel(model, ref.value);
  if (ref.kind === "array") {
    return inList ? holdsModel(model, ref.element) : unreached(model, ref.element, true, seen);
  }
  // A union may hold itself in a list, which is refused but is still read here.
  if (ref.kind !== "named" || seen.has(ref.id)) return false;
  seen.add(ref.id);
  const type = model.types.get(ref.id)!;
  return type.kind === "union" && type.variants.some((v) => unreached(model, v.type, false, seen));
}

/** The attribute that checks the models ASP.NET Core does not reach, for a value that has any. */
export function modelsWithin(model: ApiModel, ref: TypeRef, namespace: string): string[] {
  return unreached(model, ref) ? [`${namespace}.ModelsWithin()`] : [];
}

/** The limits on what a merge patch holds, in which `null` removes a value from a dictionary. */
export const withoutRemovals = (held: HeldConstraint[]) => held.filter((limit) => !limit.removable);

/**
 * The attributes checking what a list, dictionary or union holds, and the constraints that none
 * can check. `sent` is given for a list a handler declares, which holds the text as it was sent.
 */
export function heldChecks(
  held: HeldConstraint[],
  namespace: string,
  sent?: { trimmed: boolean },
): { attributes: string[]; unchecked: string[] } {
  const attributes = new Set<string>();
  const unchecked = new Set<string>();
  for (const { depth, constraints, builtin, list, union, severalLists, deeper, notNull } of held) {
    if (notNull) {
      attributes.add(`${namespace}.NoNulls(Depth = ${depth})`);
      continue;
    }
    // No depth says where a type holding itself holds its values again.
    if (deeper) {
      for (const name of Object.keys(constraints)) {
        if (name !== "patternMessage") unchecked.add(name);
      }
      continue;
    }
    const kind = list ? "array" : scalarHolds(builtin);
    const lost = new Set(uncheckedConstraints(constraints, kind));
    if (constraints.format !== undefined && kind !== "string") lost.add("format");
    // A count would be applied to the lists of every case.
    if (list && severalLists) {
      for (const name of ["minItems", "maxItems"] as const) {
        if (constraints[name] !== undefined) lost.add(name);
      }
    }
    for (const name of lost) unchecked.add(name);
    const checked: Constraints = Object.fromEntries(
      Object.entries(constraints).filter(([name]) => !lost.has(name)),
    );
    // Numbers of several types may be cases of one union, and text sent has to be read.
    const typed = kind === "number" && (union || sent);
    const properties = [
      `Depth = ${depth}`,
      ...(typed ? [`Of = typeof(${mapScalar(builtin!)!.type})`] : []),
      ...(sent ? ["Sent = true"] : []),
      ...(sent?.trimmed ? ["Trimmed = true"] : []),
    ].join(", ");
    for (const attribute of validationAttributes(checked, kind, namespace)) {
      const separator = attribute.endsWith("()") ? "" : ", ";
      attributes.add(`${attribute.slice(0, -1)}${separator}${properties})`);
    }
  }
  return { attributes: [...attributes], unchecked: [...unchecked] };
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

/** The expression making an attribute written as `Name(arguments, Property = value)`. */
export function construct(attribute: string): string {
  const open = attribute.indexOf("(");
  const type = `${attribute.slice(0, open)}Attribute`;
  const list = attribute.slice(open + 1, -1);
  // Text in a string is not an argument.
  const outside = list.replace(/"(?:\\.|[^"\\])*"/g, (text) => "_".repeat(text.length));
  const named = outside.search(/(?:^|, )[A-Z]\w* = /);
  if (named < 0) return `new ${type}(${list})`;
  const properties = list.slice(named).replace(/^, /, "");
  return `new ${type}(${list.slice(0, named)}) { ${properties} }`;
}

/** The attributes the generated models use. */
export function renderValidation(rootNamespace: string, aot = false): string {
  return `// <auto-generated/>
// Generated by Sheridan.Typespec.Aspnet. Do not edit.
#nullable enable

namespace ${rootNamespace}.Validation;

// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections;
using global::System.Collections.Concurrent;
using global::System.Collections.Generic;
using global::System.ComponentModel.DataAnnotations;
using global::System.Globalization;
using global::System.Linq;
using global::System.Numerics;
using global::System.Reflection;
using global::System.Runtime.CompilerServices;
using global::System.Text.Json.Serialization;
using global::System.Text.RegularExpressions;
using global::${rootNamespace}.Serialization;

/// <summary>
/// A constraint from the spec. A missing or null value is not judged. With a <see cref="Depth"/>,
/// it is one on what a list, dictionary or union holds.
/// </summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter, AllowMultiple = true)]
public abstract class ConstraintAttribute : ValidationAttribute
{
    protected ConstraintAttribute(string message)
        : base(message)
    {
    }

    /// <summary>
    /// How many lists and dictionaries lie between the value and those constrained: 0 for the value
    /// of a union. Negative when the value itself is constrained.
    /// </summary>
    public int Depth { get; set; } = -1;

    /// <summary>The type of the numbers meant, where there may be others.</summary>
    public Type? Of { get; set; }

    /// <summary>True for a list a handler declares, which holds the text as it was sent.</summary>
    public bool Sent { get; set; }

    /// <summary>True when space around the items of such a list is not part of them.</summary>
    public bool Trimmed { get; set; }

    // Each is its own, as TryValidateObject keeps only one attribute of each TypeId.
    public override object TypeId => this;

    public sealed override bool IsValid(object? value)
    {
        if (Depth >= 0)
        {
            return Places(value, "").Count == 0;
        }

        value = Held.Set(value);
        return value is null || Satisfies(value);
    }

    protected sealed override ValidationResult? IsValid(object? value, ValidationContext validationContext)
    {
        var message = Broken(value, validationContext.DisplayName, validationContext.DisplayName);
        return message is null
            ? ValidationResult.Success
            : new ValidationResult(
                message,
                validationContext.MemberName is { } member ? new[] { member } : null);
    }

    /// <summary>
    /// What is wrong with a value, or null. Where it holds the values constrained, those that
    /// break the constraint are told by their places, which start with <paramref name="at"/>.
    /// </summary>
    internal string? Broken(object? value, string name, string at)
    {
        if (Depth < 0)
        {
            return IsValid(value) ? null : FormatErrorMessage(name);
        }

        var places = Places(value, at);
        return places.Count == 0
            ? null
            : places is [var only] && only == name
                ? FormatErrorMessage(name)
                : $"{FormatErrorMessage(name)} At: {Held.Listed(places, ", ")}.";
    }

    private List<string> Places(object? value, string at)
    {
        var places = new List<string>();
        Find(value, Depth, at, places);
        return places;
    }

    private void Find(object? value, int depth, string at, List<string> places)
    {
        value = Held.Value(value);
        if (places.Count > Held.Most)
        {
            return;
        }

        if (value is null)
        {
            if (depth == 0 && RefusesNull)
            {
                places.Add(at);
            }

            return;
        }

        if (depth == 0)
        {
            if (Sent && value is string text && Of is not null)
            {
                // Text that is no such number is refused when the list is read.
                try
                {
                    value = Convert.ChangeType(text, Of, CultureInfo.InvariantCulture);
                }
                catch (Exception error) when (error is FormatException or OverflowException)
                {
                    return;
                }
            }

            if (Judges(value) && !Satisfies(value))
            {
                places.Add(at);
            }
        }
        else if (value is IDictionary entries)
        {
            foreach (DictionaryEntry entry in entries)
            {
                Find(entry.Value, depth - 1, $"{at}[{entry.Key}]", places);
            }
        }
        else if (Sent && value is string list)
        {
            var split = list.Length == 0
                ? Array.Empty<string>()
                : list.Split(',', Trimmed ? StringSplitOptions.TrimEntries : StringSplitOptions.None);
            Find(split, depth, at, places);
        }
        else if (value is IEnumerable items and not string)
        {
            var index = 0;
            foreach (var item in items)
            {
                Find(item, depth - 1, $"{at}[{index++}]", places);
            }
        }
    }

    /// <summary>
    /// True for a value the constraint is about, as a union may hold another in its place.
    /// </summary>
    protected virtual bool Judges(object value) => true;

    /// <summary>True when <c>null</c> among the values breaks the constraint.</summary>
    protected virtual bool RefusesNull => false;

    protected abstract bool Satisfies(object value);
}

/// <summary>
/// Checks the models a value holds where ASP.NET Core's validation does not look: in a dictionary,
/// or in a list that is directly in another.
/// </summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter)]
public sealed class ModelsWithinAttribute : ValidationAttribute
{
    /// <summary>True when the value is itself a model that nothing else checks, as one built from a parameter.</summary>
    public bool Top { get; init; }

    public override bool IsValid(object? value) => Find(value, "").Count == 0;

    /// <summary>What a value breaks, in one message, or null when it breaks nothing.</summary>
    public string? Broken(object? value, string name)
    {
        var found = Find(value, name);
        return found.Count == 0 ? null : Held.Listed(found, " ");
    }

    protected override ValidationResult? IsValid(object? value, ValidationContext validationContext)
    {
        var found = Find(value, validationContext.DisplayName);
        return found.Count == 0
            ? ValidationResult.Success
            : new ValidationResult(
                Held.Listed(found, " "),
                validationContext.MemberName is { } member ? new[] { member } : null);
    }

    private List<string> Find(object? value, string at)
    {
        var found = new List<string>();
        Walk(value, at, beyond: Top, inList: false, found);
        return found;
    }

    // Until it is beyond what ASP.NET Core reaches, a model is left for it to check.
    private static void Walk(object? value, string at, bool beyond, bool inList, List<string> found)
    {
        // A list in a union is reached again.
        inList &= value is not IUnion;
        value = Held.Value(value);
        if (value is null or string or byte[] || found.Count > Held.Most)
        {
            return;
        }

        if (value is IDictionary entries)
        {
            foreach (DictionaryEntry entry in entries)
            {
                Walk(entry.Value, $"{at}[{entry.Key}]", beyond: true, inList: false, found);
            }
        }
        else if (value is IEnumerable items)
        {
            var index = 0;
            foreach (var item in items)
            {
                Walk(item, $"{at}[{index++}]", beyond || inList, inList: true, found);
            }
        }
        else if (beyond && value.GetType().Assembly == typeof(ModelsWithinAttribute).Assembly)
        {
            Check(value, at, found);
        }
    }

    // Found once for each type: a request may hold any number of models, and a pattern is built
    // when its attribute is first used.
    private static readonly ConcurrentDictionary<Type, (PropertyInfo, ValidationAttribute[])[]> Known =
        new();

${
  aot
    ? `    // Under Native AOT the properties of the models are kept for this, by ModelsKept.
    [global::System.Diagnostics.CodeAnalysis.UnconditionalSuppressMessage("Trimming", "IL2070",
        Justification = "The properties of every model are kept by ModelsKept.")]
`
    : ""
}    private static (PropertyInfo, ValidationAttribute[])[] Properties(Type type) =>
        type.GetProperties(BindingFlags.Instance | BindingFlags.Public)
            // Values kept as JSON are checked as the typed values they are read as.
            .Where(property => property.GetIndexParameters().Length == 0 &&
                !property.IsDefined(typeof(JsonExtensionDataAttribute), inherit: true))
            .Select(property => (property, Attribute
                .GetCustomAttributes(property, typeof(ValidationAttribute), inherit: true)
                .Cast<ValidationAttribute>()
                .ToArray()))
            .ToArray();

    private static void Check(object model, string at, List<string> found)
    {${
      aot
        ? `
        ModelsKept.Keep();`
        : ""
    }
        foreach (var (property, attributes) in Known.GetOrAdd(model.GetType(), Properties))
        {
            var value = property.GetValue(model);
            var place = $"{at}.{property.Name}";
            foreach (var attribute in attributes)
            {
                var message = attribute switch
                {
                    // This walk reaches what it would.
                    ModelsWithinAttribute => null,
                    ConstraintAttribute { Depth: >= 0 } held => held.Broken(value, property.Name, place),
                    _ => attribute.IsValid(value)
                        ? null
                        : $"{attribute.FormatErrorMessage(property.Name)} At: {place}.",
                };
                if (message is not null)
                {
                    found.Add(message);
                }
            }

            Walk(value, place, beyond: true, inList: false, found);
        }
    }
}

/// <summary>
/// Judges nothing. A property that carries it has ASP.NET Core's validation know the model.
/// </summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class KnownToValidationAttribute : ValidationAttribute
{
    public override bool IsValid(object? value) => true;
}

/// <summary>How the values that others hold are reached and told of.</summary>
internal static class Held
{
    /// <summary>The most that one message names, as a request may hold any number.</summary>
    public const int Most = 10;

    /// <summary>The value of a merge patch's property, or null when it was not sent.</summary>
    public static object? Set(object? value) =>
        value is IOptionalValue optional ? optional.IsSet ? optional.BoxedValue : null : value;

    /// <summary>The value itself, out of a merge patch's property or a union.</summary>
    public static object? Value(object? value)
    {
        value = Set(value);
        return value is IUnion union ? union.Value : value;
    }

    public static string Listed(List<string> found, string separator) =>
        string.Join(separator, found.Take(Most)) +
        (found.Count > Most ? $"{separator}and more" : "");
}

/// <summary>A list or dictionary holding <c>null</c> where the spec allows none.</summary>
public sealed class NoNullsAttribute() : ConstraintAttribute("The {0} field must not hold null.")
{
    protected override bool RefusesNull => true;

    protected override bool Satisfies(object value) => true;
}

/// <summary>Length of text in Unicode characters, as JSON Schema counts it.</summary>
public sealed class TextLengthAttribute(int minimum, int maximum)
    : ConstraintAttribute("The {0} field has the wrong length.")
{
    public int Minimum { get; } = minimum;

    public int Maximum { get; } = maximum;

    protected override bool Judges(object value) => value is string;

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

    protected override bool Judges(object value) => value is string;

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
        catch (ArgumentException)
        {
            // Not a pattern to .NET, so no value can be judged by it, nor is the caller to blame.
            return true;
        }
    }
}

public sealed class UuidAttribute() : ConstraintAttribute("The {0} field is not a UUID.")
{
    protected override bool Judges(object value) => value is string;

    protected override bool Satisfies(object value) =>
        value is string text && Guid.TryParseExact(text, "D", out _);
}

/// <summary>An email address, as .NET judges it.</summary>
public sealed class EmailAttribute() : ConstraintAttribute("The {0} field is not an email address.")
{
    private static readonly EmailAddressAttribute Email = new();

    protected override bool Judges(object value) => value is string;

    protected override bool Satisfies(object value) => Email.IsValid(value);
}

public sealed class ItemCountAttribute(int minimum, int maximum)
    : ConstraintAttribute("The {0} field has the wrong number of items.")
{
    public int Minimum { get; } = minimum;

    public int Maximum { get; } = maximum;

    protected override bool Judges(object value) => value is IEnumerable and not string;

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

    /// <summary>The character that separates the items of one value, a comma unless set.</summary>
    public char Separator { get; set; } = ',';

    protected override bool Satisfies(object value)
    {
        var count = value switch
        {
            string { Length: 0 } => 0,
            string text when Dates => (text.Count(character => character == ',') + 2) / 2,
            string text => text.Count(character => character == Separator) + 1,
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

    protected override bool Judges(object value) =>
        Of is not null
            ? value.GetType() == Of
            : value is sbyte or byte or short or ushort or int or uint or long or ulong
                or float or double or decimal;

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
