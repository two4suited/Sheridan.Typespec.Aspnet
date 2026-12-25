import type { SeparableService } from "./authentication.js";
import { registrationLine, type Registration } from "./stubs.js";
import { csharpFile, stringLiteral } from "./writer.js";

/**
 * ASP.NET Core's own writer declines a request whose Accept header excludes JSON. This writes the
 * problems of generated endpoints it declines, and leaves all others as they were (ADR 0138). With
 * controllers, it also takes those of generated actions from MVC's writer, which follows the host's
 * output formatters.
 */
function jsonProblemWriter(rootNamespace: string, controllers: boolean): string {
  // What a generated endpoint carries, and no endpoint of the host does.
  const mark = controllers
    ? `global::${rootNamespace}.Requests.BodilessResponsesAttribute`
    : "GeneratedRoute";
  const notMvc = controllers
    ? `
                    // MVC's follows the host's output formatters, which may write XML.
                    && writer.GetType().Assembly != typeof(global::Microsoft.AspNetCore.Mvc.ControllerBase).Assembly`
    : "";
  const declared = controllers
    ? ""
    : `    // Marks each generated endpoint, however its routes are mapped.
    internal sealed class GeneratedRoute;

`;
  return `${declared}    // ASP.NET Core writes a problem only where the request's Accept header allows JSON, and
    // otherwise answers with text or nothing. For a generated endpoint, this writes it as JSON.
    private sealed class JsonProblemWriter : global::Microsoft.AspNetCore.Http.IProblemDetailsWriter
    {
        public bool CanWrite(global::Microsoft.AspNetCore.Http.ProblemDetailsContext context) =>
            IsGenerated(context.HttpContext);

        public global::System.Threading.Tasks.ValueTask WriteAsync(
            global::Microsoft.AspNetCore.Http.ProblemDetailsContext context)
        {
            var http = context.HttpContext;
            var writers = global::Microsoft.Extensions.DependencyInjection.ServiceProviderServiceExtensions
                .GetServices<global::Microsoft.AspNetCore.Http.IProblemDetailsWriter>(http.RequestServices);
            foreach (var writer in writers)
            {
                // Another writer that can write the problem does, one of the host's among them.
                if (writer.GetType() != typeof(JsonProblemWriter)${notMvc}
                    && writer.CanWrite(context))
                {
                    return writer.WriteAsync(context);
                }
            }

            var problem = context.ProblemDetails;
            problem.Status ??= http.Response.StatusCode;
            // Making the result fills in the title and type of the status.
            _ = global::Microsoft.AspNetCore.Http.TypedResults.Problem(problem);
            problem.Extensions["traceId"] =
                global::System.Diagnostics.Activity.Current?.Id ?? http.TraceIdentifier;
            var options = (global::Microsoft.Extensions.Options.IOptions<
                global::Microsoft.AspNetCore.Http.ProblemDetailsOptions>)http.RequestServices.GetService(
                    typeof(global::Microsoft.Extensions.Options.IOptions<
                        global::Microsoft.AspNetCore.Http.ProblemDetailsOptions>))!;
            options.Value.CustomizeProblemDetails?.Invoke(context);
            // The type information of the options, which Native AOT needs in place of reflection.
            var json = global::Microsoft.Extensions.DependencyInjection.ServiceProviderServiceExtensions
                .GetRequiredService<global::Microsoft.Extensions.Options.IOptions<
                    global::Microsoft.AspNetCore.Http.Json.JsonOptions>>(http.RequestServices)
                .Value.SerializerOptions;
            return new global::System.Threading.Tasks.ValueTask(
                global::Microsoft.AspNetCore.Http.HttpResponseJsonExtensions.WriteAsJsonAsync(
                    http.Response,
                    problem,
                    global::${rootNamespace}.Serialization.JsonValues.Info(json, problem.GetType()),
                    contentType: "application/problem+json",
                    cancellationToken: http.RequestAborted));
        }

        internal static bool IsGenerated(global::Microsoft.AspNetCore.Http.HttpContext context)
        {
            // The exception handler sets the endpoint aside, and says which it was.
            var endpoint = global::Microsoft.AspNetCore.Http.EndpointHttpContextExtensions.GetEndpoint(context)
                ?? context.Features.Get<global::Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>()?.Endpoint;
            return endpoint?.Metadata.GetMetadata<${mark}>() is not null;
        }
    }`;
}

/**
 * The three extensions a host calls (ADR 0033). Everything a later feature needs to register or
 * add to the pipeline goes here, so that the host does not change.
 */
export function renderApiSetup(
  rootNamespace: string,
  api: string,
  required: Registration[],
  endpoints: {
    calls: string[];
    selector: boolean;
    /** True when the code is written for Native AOT. */
    aot?: boolean;
    /** True when the generated controllers are to be mapped. */
    controllers?: boolean;
    /** True when handlers or actions check values themselves. */
    checks?: boolean;
    /** True when handlers take checks for ASP.NET Core's validation to run. */
    handChecks?: boolean;
    openapi?: boolean;
    /** True when the spec has schemes the generated code sets up. */
    authentication?: boolean;
    /**
     * What the host registers, for the words of a message: "service", or with `service-style:
     * handlers` "handler", and "handler and validator" where the spec has validators too.
     */
    noun?: string;
    /** True when a scheme must be configured before the host can start. */
    configuration?: boolean;
    /** True when operations have policies. */
    authorization?: boolean;
    /** True when operations refuse cross-site requests. */
    crossSite?: boolean;
    /** The services a host can give authentication handlers of their own. */
    separable?: SeparableService[];
  } = {
    calls: [],
    selector: false,
  },
): string {
  const hasServices = required.length > 0;
  const problemWriter = `global::Microsoft.Extensions.DependencyInjection.ServiceDescriptor.Singleton<
                global::Microsoft.AspNetCore.Http.IProblemDetailsWriter, JsonProblemWriter>()`;
  const register = [
    `        global::${rootNamespace}.Serialization.JsonSetup.AddGeneratedJson(services);`,
    ...(hasServices
      ? [
          `        global::${rootNamespace}.Requests.RequestContextSetup.AddRequestContext(services);`,
        ]
      : []),
  ];
  register.push(
    "        global::Microsoft.Extensions.DependencyInjection.ProblemDetailsServiceCollectionExtensions.AddProblemDetails(services);",
    endpoints.controllers
      ? `        if (!global::System.Linq.Enumerable.Any(
            services,
            found => !found.IsKeyedService && found.ImplementationType == typeof(JsonProblemWriter)))
        {
            // First, so that it is asked before MVC's writer, whenever MVC was added.
            services.Insert(0, ${problemWriter});
        }`
      : `        global::Microsoft.Extensions.DependencyInjection.Extensions.ServiceCollectionDescriptorExtensions.TryAddEnumerable(
            services,
            ${problemWriter});`,
  );
  if (endpoints.authentication) {
    register.push(
      `        global::${rootNamespace}.Authentication.AuthenticationSetup.AddGeneratedAuthentication(services);`,
    );
  } else if (endpoints.authorization) {
    // The host registers the scheme. This lets a missing one be told as the app starts.
    register.push(
      "        global::Microsoft.Extensions.DependencyInjection.AuthenticationServiceCollectionExtensions.AddAuthentication(services);",
    );
  }
  if (endpoints.authorization) {
    register.push(
      `        global::${rootNamespace}.Authorization.AuthorizationSetup.AddGeneratedAuthorization(services);`,
    );
  }
  if (endpoints.crossSite) {
    register.push(
      `        global::${rootNamespace}.Requests.CrossSiteRequests.AddOptions(services);`,
    );
  }
  const minimal = endpoints.calls.length > 0;
  if (minimal) {
    // A request that cannot be bound then reaches the middleware, which answers it as a problem.
    register.push(
      "        global::Microsoft.Extensions.DependencyInjection.OptionsServiceCollectionExtensions.Configure<global::Microsoft.AspNetCore.Routing.RouteHandlerOptions>(\n            services, options => options.ThrowOnBadRequest = true);",
    );
  }
  if (endpoints.controllers) {
    register.push(
      `        global::Microsoft.Extensions.DependencyInjection.MvcCoreMvcBuilderExtensions.AddApplicationPart(
            global::Microsoft.Extensions.DependencyInjection.MvcServiceCollectionExtensions.AddControllers(services),
            typeof(${api}ApiExtensions).Assembly);`,
    );
  }
  // MVC adds no check of its own: the generated controllers check as Minimal APIs do.
  const validation = (minimal || endpoints.controllers) && endpoints.checks;
  if (validation) {
    // Called here, in the assembly whose endpoints take the types to be checked.
    // As deep as JSON is read, so that a deep body is judged rather than a fault.
    register.push(
      endpoints.handChecks
        ? `        services.AddValidation(options =>
        {
            options.MaxDepth = 64;
            // Runs the checks of the values ASP.NET Core does not bind.
            options.Resolvers.Insert(0, new global::${rootNamespace}.Requests.RequestChecksResolver());
        });`
        : "        services.AddValidation(options => options.MaxDepth = 64);",
    );
  }
  if (endpoints.openapi) {
    register.push(
      `        global::${rootNamespace}.Documentation.OpenApiSetup.AddGeneratedOpenApi(services);`,
    );
  }
  if (endpoints.selector) {
    register.push(
      `        global::Microsoft.Extensions.DependencyInjection.Extensions.ServiceCollectionDescriptorExtensions.TryAddEnumerable(
            services,
            global::Microsoft.Extensions.DependencyInjection.ServiceDescriptor.Singleton<
                global::Microsoft.AspNetCore.Routing.MatcherPolicy,
                global::${rootNamespace}.Routing.RequestSelector>());`,
    );
  }
  const document = endpoints.openapi
    ? [
        "        // The document describes the API, so only development serves it.",
        "        if (global::Microsoft.Extensions.Hosting.HostEnvironmentEnvExtensions.IsDevelopment(app.Environment))",
        "        {",
        "            global::Microsoft.AspNetCore.Builder.OpenApiEndpointRouteBuilderExtensions.MapOpenApi(app);",
        "        }",
        "",
      ]
    : [];
  const controllers = endpoints.controllers
    ? [
        "        global::Microsoft.AspNetCore.Builder.ControllerEndpointRouteBuilderExtensions.MapControllers(app);",
        ...document,
      ].join("\n") + "\n"
    : "";
  const write = (result: string) =>
    endpoints.controllers
      ? `await WriteProblem(context, ${result});`
      : `await ${result}.ExecuteAsync(context);`;
  const writeProblem = endpoints.controllers
    ? `
    // MVC writes the problems of its actions its own way, leaving out the errors of a value. A
    // generated action's are taken by the writer below before MVC's. Any other endpoint is set
    // aside while a problem is written as for a Minimal API endpoint.
    private static async global::System.Threading.Tasks.Task WriteProblem(
        global::Microsoft.AspNetCore.Http.HttpContext context,
        global::Microsoft.AspNetCore.Http.IResult problem)
    {
        if (JsonProblemWriter.IsGenerated(context))
        {
            await problem.ExecuteAsync(context);
            return;
        }

        var endpoint = global::Microsoft.AspNetCore.Http.EndpointHttpContextExtensions.GetEndpoint(context);
        global::Microsoft.AspNetCore.Http.EndpointHttpContextExtensions.SetEndpoint(context, null);
        try
        {
            await problem.ExecuteAsync(context);
        }
        finally
        {
            global::Microsoft.AspNetCore.Http.EndpointHttpContextExtensions.SetEndpoint(context, endpoint);
        }
    }
`
    : "";
  const mapped = endpoints.calls.length
    ? [
        '        var api = global::Microsoft.AspNetCore.Builder.EndpointRouteBuilderExtensions.MapGroup(app, "");',
        "        ((global::Microsoft.AspNetCore.Builder.IEndpointConventionBuilder)api).Finally(Binding);",
        "        global::Microsoft.AspNetCore.Http.EndpointFilterExtensions.AddEndpointFilter(api, Bound);",
        ...endpoints.calls.map((call) => `        ${call}(api);`),
        ...document,
      ].join("\n") + "\n"
    : controllers;
  const summary = `    /// <summary>
    /// Maps the routes of the API, after checking that every ${endpoints.noun ?? "service"} is registered.
    /// </summary>`;
  const isService = "global::Microsoft.Extensions.DependencyInjection.IServiceProviderIsService";
  const application = "global::Microsoft.AspNetCore.Builder.WebApplication";
  const services = "global::Microsoft.Extensions.DependencyInjection.IServiceCollection";
  const map = hasServices
    ? `${summary}
    /// <exception cref="global::System.InvalidOperationException">A ${endpoints.noun === "handler and validator" ? "handler or validator" : (endpoints.noun ?? "service")} is missing.</exception>
    public static ${application} Map${api}Api(
        this ${application} app)
    {
        RequireServices(app.Services);${
          endpoints.authorization
            ? `\n        global::${rootNamespace}.Authorization.AuthorizationSetup.RequirePolicies(app.Services);`
            : ""
        }${
          endpoints.configuration
            ? `\n        global::${rootNamespace}.Authentication.AuthenticationSetup.RequireConfiguration(app.Services);`
            : ""
        }
${mapped}        return app;
    }

    private static void RequireServices(global::System.IServiceProvider provider)
    {
        // A container that cannot say what it holds is trusted.
        if (provider.GetService(typeof(${isService})) is not ${isService} registered)
        {
            return;
        }

        var missing = new global::System.Collections.Generic.List<string>();
${required
  .map(
    (service) => `        if (!registered.IsService(typeof(${service.contract})))
        {
            missing.Add(${stringLiteral(registrationLine(service))});
        }`,
  )
  .join("\n")}
        if (missing.Count > 0)
        {
            throw new global::System.InvalidOperationException(
                "Register an implementation of each ${endpoints.noun ?? "service"} before building the app:\\n"
                + string.Join("\\n", missing));
        }
    }`
    : `    /// <summary>Maps the routes of the API. No routes are generated yet.</summary>
    public static ${application} Map${api}Api(
        this ${application} app) => app;`;
  const [first] = endpoints.separable ?? [];
  const separate = first
    ? `    /// <summary>
    /// Gives one service of the spec authentication handlers of its own, in place of those it
    /// shares by name with other services. Each is named after the service and the scheme, such as
    /// <c>${first.name}.${first.schemes[0]}</c>, and is yours to configure.
    /// </summary>
    /// <param name="services">The services of the host.</param>
    /// <param name="service">The namespace of the service, as the spec writes it.</param>
    /// <exception cref="global::System.ArgumentException">
    /// No service of that name shares a scheme.
    /// </exception>
    public static ${services} Separate${api}Authentication(
        this ${services} services, string service) =>
        global::${rootNamespace}.Authentication.AuthenticationSetup.Separate(services, service);

`
    : "";
  const usings = validation ? ["global::Microsoft.Extensions.DependencyInjection"] : [];
  return csharpFile(
    rootNamespace,
    `/// <summary>Sets up the generated API in a host.</summary>
public static class ${api}ApiExtensions
{
    /// <summary>Registers what the generated API needs.</summary>
    public static ${services} Add${api}Api(
        this ${services} services)
    {
${register.join("\n")}
        return services;
    }

${separate}    /// <summary>
    /// Adds the middleware of the API. Call it straight after building the app, with only
    /// forwarded headers, the HTTPS middleware and <c>UseCors()</c> before it.
    /// </summary>
    public static ${application} Use${api}Api(
        this ${application} app)
    {
        // Before other middleware, so that they cover all that follows. In development, ASP.NET
        // Core's developer page shows what failed; elsewhere a problem says nothing of it.
        if (!global::Microsoft.Extensions.Hosting.HostEnvironmentEnvExtensions.IsDevelopment(app.Environment))
        {
            global::Microsoft.AspNetCore.Builder.ExceptionHandlerExtensions.UseExceptionHandler(app);
        }

        // Gives an error without a body, such as an unknown route, a problem as its body.
        global::Microsoft.AspNetCore.Builder.StatusCodePagesExtensions.UseStatusCodePages(app);
        global::Microsoft.AspNetCore.Builder.UseExtensions.Use(app, Answer);${
          endpoints.authentication || endpoints.authorization
            ? "\n        global::Microsoft.AspNetCore.Builder.AuthAppBuilderExtensions.UseAuthentication(app);"
            : ""
        }${
          endpoints.authorization
            ? "\n        global::Microsoft.AspNetCore.Builder.AuthorizationAppBuilderExtensions.UseAuthorization(app);"
            : ""
        }
        return app;
    }

${map}

${
  minimal
    ? `    // Runs once a request of the API is bound. What the spec answers without a body keeps none.
    private static global::System.Threading.Tasks.ValueTask<object?> Bound(
        global::Microsoft.AspNetCore.Http.EndpointFilterInvocationContext context,
        global::Microsoft.AspNetCore.Http.EndpointFilterDelegate next)
    {
${
  endpoints.aot
    ? `        // The request delegate generator of Native AOT does not throw for an optional value it
        // cannot read: it sets the status and runs the filters.
        if (context.HttpContext.Response.StatusCode == 400)
        {
            throw Unbound(context);
        }

`
    : ""
}        context.HttpContext.Items[typeof(GeneratedEndpoint)] = true;
        var pages = context.HttpContext.Features.Get<global::Microsoft.AspNetCore.Diagnostics.IStatusCodePagesFeature>();
        if (pages is not null)
        {
            pages.Enabled = false;
        }

        return next(context);
    }

${
  endpoints.aot
    ? `    // Says which value was not read, in the words ASP.NET Core uses when it throws.
    private static global::Microsoft.AspNetCore.Http.BadHttpRequestException Unbound(
        global::Microsoft.AspNetCore.Http.EndpointFilterInvocationContext context)
    {
        var request = context.HttpContext.Request;
        foreach (var metadata in global::Microsoft.AspNetCore.Http.EndpointHttpContextExtensions.GetEndpoint(context.HttpContext)?.Metadata
            ?? global::Microsoft.AspNetCore.Http.EndpointMetadataCollection.Empty)
        {
            if (metadata is not global::Microsoft.AspNetCore.Http.Metadata.IParameterBindingMetadata found
                || !found.HasTryParse
                || !found.IsOptional
                || context.Arguments[found.ParameterInfo.Position] is not null)
            {
                continue;
            }

            foreach (var attribute in found.ParameterInfo.GetCustomAttributes(true))
            {
                var sent = attribute switch
                {
                    global::Microsoft.AspNetCore.Http.Metadata.IFromHeaderMetadata header =>
                        request.Headers[header.Name ?? found.Name].ToString(),
                    global::Microsoft.AspNetCore.Http.Metadata.IFromQueryMetadata query =>
                        request.Query[query.Name ?? found.Name].ToString(),
                    global::Microsoft.AspNetCore.Http.Metadata.IFromRouteMetadata route =>
                        request.RouteValues[route.Name ?? found.Name]?.ToString(),
                    _ => null,
                };
                if (!string.IsNullOrEmpty(sent))
                {
                    return new global::Microsoft.AspNetCore.Http.BadHttpRequestException(
                        $"Failed to bind parameter \\"{found.Name}\\" from the request.");
                }
            }
        }

        return new global::Microsoft.AspNetCore.Http.BadHttpRequestException("The request cannot be read.");
    }

`
    : ""
}    // Marks where an endpoint of the API starts to bind, after any middleware of the host.
    private static void Binding(global::Microsoft.AspNetCore.Builder.EndpointBuilder endpoint)
    {
        if (endpoint.RequestDelegate is not { } bind)
        {
            return;
        }

        endpoint.RequestDelegate = context =>
        {
            context.Items[typeof(BindingStarted)] = true;
            return bind(context);
        };
    }

    // True for a request of the API that failed while its values were bound.
    private static bool FailedToBind(global::Microsoft.AspNetCore.Http.HttpContext context) =>
        context.Items.ContainsKey(typeof(BindingStarted))
        && !context.Items.ContainsKey(typeof(GeneratedEndpoint));

    private sealed class BindingStarted;

    private sealed class GeneratedEndpoint;

`
    : ""
}    // A service stub says it has no implementation yet by throwing, as does reading a request
    // that cannot be read.
    private static async global::System.Threading.Tasks.Task Answer(
        global::Microsoft.AspNetCore.Http.HttpContext context,
        global::Microsoft.AspNetCore.Http.RequestDelegate next)
    {
        try
        {
            await next(context);
        }
        catch (global::System.NotImplementedException exception) when (!context.Response.HasStarted)
        {
            var logs = (global::Microsoft.Extensions.Logging.ILoggerFactory)context.RequestServices
                .GetService(typeof(global::Microsoft.Extensions.Logging.ILoggerFactory))!;
            var logger = logs.CreateLogger("${rootNamespace}");
            global::Microsoft.Extensions.Logging.LoggerExtensions.LogWarning(
                logger, exception, "The operation is not implemented.");
            global::Microsoft.AspNetCore.Http.ResponseExtensions.Clear(context.Response);
            await global::Microsoft.AspNetCore.Http.Results.Problem(statusCode: 501).ExecuteAsync(context);
        }
${
  endpoints.checks
    ? `        catch (global::${rootNamespace}.Requests.RequestInvalidException exception)
            when (!context.Response.HasStarted)
        {
            global::Microsoft.AspNetCore.Http.ResponseExtensions.Clear(context.Response);
            var errors = new global::System.Collections.Generic.Dictionary<string, string[]>
            {
                [exception.Name] = exception.Messages,
            };
            ${write("global::Microsoft.AspNetCore.Http.Results.ValidationProblem(errors)")}
        }
`
    : ""
}${
      minimal
        ? `        catch (global::System.NotSupportedException exception)
            when (!context.Response.HasStarted
                && exception.Source == "System.Text.Json"
                && FailedToBind(context))
        {
            // JSON naming no kind of an abstract model is the sender's mistake too.
            var logs = (global::Microsoft.Extensions.Logging.ILoggerFactory)context.RequestServices
                .GetService(typeof(global::Microsoft.Extensions.Logging.ILoggerFactory))!;
            global::Microsoft.Extensions.Logging.LoggerExtensions.LogDebug(
                logs.CreateLogger("${rootNamespace}"), exception, "The request cannot be read.");
            global::Microsoft.AspNetCore.Http.ResponseExtensions.Clear(context.Response);
            await global::Microsoft.AspNetCore.Http.Results.Problem(
                statusCode: 400, detail: "The body cannot be read.").ExecuteAsync(context);
        }
`
        : ""
    }        catch (global::System.InvalidOperationException exception)
            when (!context.Response.HasStarted
                && exception.Message.Contains(
                    "request content type charset", global::System.StringComparison.Ordinal))
        {
            // ASP.NET Core cannot read JSON in a charset .NET does not know, or one in quotes.
            global::Microsoft.AspNetCore.Http.ResponseExtensions.Clear(context.Response);
            ${
              endpoints.controllers
                ? write(
                    'global::Microsoft.AspNetCore.Http.Results.Problem(\n                statusCode: 415, detail: "The charset of the body is not known.")',
                  )
                : 'await global::Microsoft.AspNetCore.Http.Results.Problem(\n                    statusCode: 415, detail: "The charset of the body is not known.")\n                .ExecuteAsync(context);'
            }
        }
        catch (global::Microsoft.AspNetCore.Http.BadHttpRequestException exception)
            when (!context.Response.HasStarted)
        {
            // The sender's mistake, not a fault to log as an error.
            var logs = (global::Microsoft.Extensions.Logging.ILoggerFactory)context.RequestServices
                .GetService(typeof(global::Microsoft.Extensions.Logging.ILoggerFactory))!;
            global::Microsoft.Extensions.Logging.LoggerExtensions.LogDebug(
                logs.CreateLogger("${rootNamespace}"), exception, "The request cannot be read.");
            global::Microsoft.AspNetCore.Http.ResponseExtensions.Clear(context.Response);
            ${
              endpoints.controllers
                ? write(
                    "global::Microsoft.AspNetCore.Http.Results.Problem(\n                statusCode: exception.StatusCode, detail: Reason(context, exception))",
                  )
                : "await global::Microsoft.AspNetCore.Http.Results.Problem(\n                    statusCode: exception.StatusCode, detail: Reason(context, exception))\n                .ExecuteAsync(context);"
            }
        }
    }
${writeProblem}
${requestReason(rootNamespace, minimal, endpoints.checks === true)}
${jsonProblemWriter(rootNamespace, endpoints.controllers === true)}
}`,
    usings,
  );
}

/**
 * The C# that says what was wrong with a request that cannot be read, in words that name nothing of
 * the server's. Only what the generated code throws, or ASP.NET Core while it binds a request, is
 * read: a service or middleware may throw the same exception with a message of its own.
 */
function requestReason(rootNamespace: string, minimal: boolean, checks: boolean): string {
  const bound = minimal
    ? `
    // ASP.NET Core's own messages name C# types, so they are said again without them.
    private static string? Bound(global::Microsoft.AspNetCore.Http.HttpContext context, string message)
    {
        if (message.StartsWith("Failed to read parameter", global::System.StringComparison.Ordinal))
        {
            return "The body cannot be read.";
        }

        var required = message.StartsWith("Required parameter", global::System.StringComparison.Ordinal);
        if (required && message.EndsWith("from body.", global::System.StringComparison.Ordinal))
        {
            return "A body is required.";
        }

        // Such as: Failed to bind parameter "int id" from "abc".
        var quoted = message.Split('"');
        if (quoted.Length < 2
            || !required && !message.StartsWith("Failed to bind parameter", global::System.StringComparison.Ordinal))
        {
            return null;
        }

        var name = WireName(context, quoted[1].Substring(quoted[1].LastIndexOf(' ') + 1));
        return required ? $"The value \\"{name}\\" is required." : $"The value \\"{name}\\" is not valid.";
    }

    // The name a value is sent by, which a header or query value need not share with its parameter.
    private static string WireName(global::Microsoft.AspNetCore.Http.HttpContext context, string parameter)
    {
        foreach (var metadata in global::Microsoft.AspNetCore.Http.EndpointHttpContextExtensions.GetEndpoint(context)?.Metadata
            ?? global::Microsoft.AspNetCore.Http.EndpointMetadataCollection.Empty)
        {
            if (metadata is not global::Microsoft.AspNetCore.Http.Metadata.IParameterBindingMetadata found
                || found.Name != parameter)
            {
                continue;
            }

            foreach (var attribute in found.ParameterInfo.GetCustomAttributes(true))
            {
                var name = attribute switch
                {
                    global::Microsoft.AspNetCore.Http.Metadata.IFromHeaderMetadata header => header.Name,
                    global::Microsoft.AspNetCore.Http.Metadata.IFromQueryMetadata query => query.Name,
                    global::Microsoft.AspNetCore.Http.Metadata.IFromRouteMetadata route => route.Name,
                    _ => null,
                };
                if (name is not null)
                {
                    return name;
                }
            }
        }

        return parameter;
    }
`
    : "";
  return `
    private static string? Reason(
        global::Microsoft.AspNetCore.Http.HttpContext context,
        global::Microsoft.AspNetCore.Http.BadHttpRequestException exception)
    {
        // A refused request, such as one from another site, is told no more.
        if (exception.StatusCode is not (400 or 413 or 415))
        {
            return null;
        }

${
  // Without services there is no generated code that reads a request.
  checks
    ? `        var ours = exception is global::${rootNamespace}.Requests.UnreadableRequestException;
`
    : `        var ours = false;
`
}        if (!ours && !${minimal ? "FailedToBind(context)" : "false"})
        {
            return null;
        }

        var reason = ours ? exception.Message : ${minimal ? "Bound(context, exception.Message)" : "null"};
        if (!ours && reason is null)
        {
            return null;
        }

        for (var inner = exception.InnerException; inner is not null; inner = inner.InnerException)
        {
            if (inner is global::System.Text.Json.JsonException json && JsonReason(json) is { } more)
            {
                return reason is null ? more : $"{reason} {more}";
            }
        }

        return reason;
    }

    // Where the JSON went wrong. The exception's own message can name C# types.
    private static string? JsonReason(global::System.Text.Json.JsonException exception)
    {
        var at = exception.Path is { } path && path != "$" ? path : null;
        var missing = exception.Message.IndexOf("missing required properties", global::System.StringComparison.Ordinal);
        var colon = missing < 0 ? -1 : exception.Message.IndexOf(':', missing);
        if (colon >= 0)
        {
            var names = exception.Message.Substring(colon + 1).Trim().TrimEnd('.');
            var end = names.IndexOf(". Path:", global::System.StringComparison.Ordinal);
            names = end < 0 ? names : names.Substring(0, end);
            return at is null ? $"Required properties are missing: {names}." : $"Required properties are missing at {at}: {names}.";
        }

        return at is null ? null : $"The value at {at} cannot be read.";
    }
${bound}`;
}
