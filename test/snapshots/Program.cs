using Acme.Shop;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddAcmeShopApi();
// Register your implementation of each service interface here.

var app = builder.Build();
app.UseAcmeShopApi();
app.MapAcmeShopApi();
app.Run();
