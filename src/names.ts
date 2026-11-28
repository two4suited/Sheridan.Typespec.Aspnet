// Dot-separated C# identifiers.
const identifier = /^[\p{L}\p{Nl}_][\p{L}\p{Nl}\p{Nd}\p{Mn}\p{Mc}\p{Pc}]*$/u;

// Reserved C# keywords. Contextual keywords are valid identifiers.
const keywords = new Set(
  (
    "abstract as base bool break byte case catch char checked class const continue decimal " +
    "default delegate do double else enum event explicit extern false finally fixed float for " +
    "foreach goto if implicit in int interface internal is lock long namespace new null object " +
    "operator out override params private protected public readonly ref return sbyte sealed " +
    "short sizeof stackalloc static string struct switch this throw true try typeof uint ulong " +
    "unchecked unsafe ushort using virtual void volatile while"
  ).split(" "),
);

/** True when `value` is a reserved C# keyword. */
export function isKeyword(value: string): boolean {
  return keywords.has(value);
}

/** True when `value` can be used as a C# namespace, such as "Acme.Widgets". */
export function isNamespaceName(value: string): boolean {
  return value.split(".").every((part) => identifier.test(part) && !keywords.has(part));
}
