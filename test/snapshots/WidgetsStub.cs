// Created once by Sheridan.Typespec.Aspnet. This file is yours to change.

namespace Demo.Api.Services;

public class WidgetsService : global::Demo.IWidgetsService
{
    public global::System.Threading.Tasks.Task<global::Demo.WidgetsReadResult> ReadAsync(
        string id,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();
}
