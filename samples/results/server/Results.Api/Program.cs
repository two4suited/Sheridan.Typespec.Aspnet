using Results;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddResultsApi();
// Replace each stub with your implementation, and add a line for each new service.
builder.Services.AddScoped<global::Results.IOutService, global::Results.Api.Services.OutService>();

var app = builder.Build();
app.UseResultsApi();
app.MapResultsApi();
app.Run();
