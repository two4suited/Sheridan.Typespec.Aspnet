// The values ASP.NET Core does not bind, cookies and bodies read by hand, are checked while it
// checks the others, so that one problem lists them all.
import type { Binding } from "./binding.js";
import { csharpFile } from "./writer.js";

/** A name for the class holding a handler's checks that none of the names already taken has. */
export function checksClassName(handler: string, taken: Set<string>): string {
  const wanted = `${handler.replace(/Async$/, "")}Checks`;
  let name = wanted;
  for (let number = 2; taken.has(name); number++) name = `${wanted}${number}`;
  taken.add(name);
  return name;
}

/** The class, nested in an endpoint class or controller, that checks an operation's values. */
export function checksClass(rootNamespace: string, name: string, binding: Binding): string[] {
  const task = "global::System.Threading.Tasks.ValueTask";
  const check = `global::System.Func<${task}>`;
  // A controller reaches its context through `this`, as the class does.
  const local = binding.context.startsWith("this.")
    ? []
    : [`            var ${binding.context} = this.HttpContext;`];
  const checks = binding.handChecks.map(({ value, waits }) =>
    waits
      ? [`                async () => ${value},`]
      : [
          "                () =>",
          "                {",
          `                    ${value};`,
          "                    return default;",
          "                },",
        ],
  );
  const cancellation = binding.parameters.find((p) => p.source === "cancellation")!.name;
  return [
    `    public sealed class ${name} : global::${rootNamespace}.Requests.RequestChecks<${name}>`,
    "    {",
    `        protected override ${check}[] Checks(`,
    `            global::System.Threading.CancellationToken ${cancellation})`,
    "        {",
    ...local,
    `            return new ${check}[]`,
    "            {",
    ...checks.flat(),
    "            };",
    "        }",
    "    }",
  ];
}

const resolver = `/// <summary>Has ASP.NET Core's validation run the checks a handler takes.</summary>
internal sealed class RequestChecksResolver : IValidatableInfoResolver
{
    public bool TryGetValidatableTypeInfo(
        Type type, [NotNullWhen(true)] out IValidatableTypeInfo? validatableTypeInfo)
    {
        validatableTypeInfo = null;
        return false;
    }

    public bool TryGetValidatableParameterInfo(
        ParameterInfo parameterInfo,
        [NotNullWhen(true)] out IValidatableParameterInfo? validatableParameterInfo)
    {
        validatableParameterInfo = typeof(RequestChecks).IsAssignableFrom(parameterInfo.ParameterType)
            ? new Parameter()
            : null;
        return validatableParameterInfo is not null;
    }

    private sealed class Parameter : IValidatableParameterInfo
    {
        public Task ValidateAsync(
            object? value, ValidateContext context, CancellationToken cancellationToken) =>
            value is RequestChecks checks ? checks.Run(context, cancellationToken) : Task.CompletedTask;

        public void Validate(object? value, ValidateContext context) =>
            ValidateAsync(value, context, default).GetAwaiter().GetResult();
    }
}`;

const marker = `/// <summary>Names the checks of an action, run by the filter that checks its arguments.</summary>
[AttributeUsage(AttributeTargets.Method)]
public abstract class RunsChecksAttribute : Attribute
{
    internal abstract RequestChecks Create(HttpContext context);
}

/// <inheritdoc />
public sealed class RunsChecksAttribute<TChecks> : RunsChecksAttribute
    where TChecks : RequestChecks<TChecks>, new()
{
    internal override RequestChecks Create(HttpContext context) =>
        new TChecks { HttpContext = context };
}`;

/** The generated base of those classes, and what has them run. */
export function renderRequestChecks(rootNamespace: string, controllers: boolean): string {
  const reflection = controllers
    ? []
    : ["using global::System.Diagnostics.CodeAnalysis;", "using global::System.Reflection;"];
  const usings = [
    "using global::System;",
    ...reflection,
    "using global::System.Threading;",
    "using global::System.Threading.Tasks;",
    "using global::Microsoft.AspNetCore.Http;",
    "using global::Microsoft.Extensions.Validation;",
  ].join("\n");
  return csharpFile(
    `${rootNamespace}.Requests`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
${usings}

/// <summary>
/// The checks of the values of an operation that ASP.NET Core does not bind, such as cookies. They
/// run with its own, so that one problem lists everything a request breaks.
/// </summary>
public abstract class RequestChecks
{
    public HttpContext HttpContext { get; internal set; } = null!;

    /// <summary>Each reads one value, and throws when it breaks a constraint.</summary>
    protected abstract Func<ValueTask>[] Checks(CancellationToken cancellationToken);

    internal async Task Run(ValidateContext found, CancellationToken cancellationToken)
    {
        foreach (var check in Checks(cancellationToken))
        {
            try
            {
                await check();
            }
            catch (RequestInvalidException invalid)
            {
                foreach (var message in invalid.Messages)
                {
                    found.AddValidationError(new ValidationError
                    {
                        Name = invalid.Name,
                        Path = invalid.Name,
                        ErrorMessage = message,
                        Container = null,
                    });
                }
            }
        }
    }
}

/// <summary>Checks a handler takes as a parameter, which ASP.NET Core makes for a request.</summary>
public abstract class RequestChecks<TChecks> : RequestChecks
    where TChecks : RequestChecks<TChecks>, new()
{
    public static ValueTask<TChecks?> BindAsync(HttpContext context) =>
        new(new TChecks { HttpContext = context });
}

${controllers ? marker : resolver}`,
  );
}
