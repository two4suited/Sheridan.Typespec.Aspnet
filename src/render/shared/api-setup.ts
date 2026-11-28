import { csharpFile } from "./writer.js";

/**
 * The three extensions a host calls (ADR 0033). Everything a later feature needs to register or
 * add to the pipeline goes here, so that the host does not change.
 */
export function renderApiSetup(rootNamespace: string, api: string, hasServices: boolean): string {
  const register = [
    `        global::${rootNamespace}.Serialization.JsonSetup.AddGeneratedJson(services);`,
    ...(hasServices
      ? [
          `        global::${rootNamespace}.Requests.RequestContextSetup.AddRequestContext(services);`,
        ]
      : []),
  ];
  const application = "global::Microsoft.AspNetCore.Builder.WebApplication";
  const services = "global::Microsoft.Extensions.DependencyInjection.IServiceCollection";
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

    /// <summary>Adds the middleware of the API. Call it straight after building the app.</summary>
    public static ${application} Use${api}Api(
        this ${application} app) => app;

    /// <summary>Maps the routes of the API. No routes are generated yet.</summary>
    public static ${application} Map${api}Api(
        this ${application} app) => app;
}`,
  );
}
