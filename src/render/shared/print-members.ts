// What a record with a secret prints (ADR 0197).
import { stringLiteral } from "./writer.js";

export interface Printed {
  name: string;
  secret?: boolean;
  /** Set for a property of a merge patch, which may not have been sent. */
  patch?: boolean;
}

/**
 * The method a record prints its properties with, in place of the compiler's, writing `***` for
 * the value of a secret.
 */
export function printMembers(
  printed: Printed[],
  derived: boolean,
  /** True when other records derive from this one. */
  open: boolean,
): string[] {
  const access = derived ? "protected override" : open ? "protected virtual" : "private";
  const lines = printed.map(({ name, secret, patch }, index) => {
    const label = stringLiteral(`${index ? ", " : ""}${name} = `);
    const there = patch
      ? `${name}.IsSet && (object?)${name}.Value is not null`
      : `(object?)${name} is not null`;
    const value = secret ? `${there} ? "***" : null` : `(object?)${name}`;
    return `        builder.Append(${label}).Append(${value});`;
  });
  return [
    "    // ToString() writes this in place of a secret.",
    `    ${access} bool PrintMembers(global::System.Text.StringBuilder builder)`,
    "    {",
    ...(derived
      ? [
          "        if (base.PrintMembers(builder))",
          "        {",
          '            builder.Append(", ");',
          "        }",
          "",
        ]
      : []),
    "#pragma warning disable CS0612, CS0618 // A property may be deprecated.",
    ...lines,
    "#pragma warning restore CS0612, CS0618",
    "        return true;",
    "    }",
  ];
}
