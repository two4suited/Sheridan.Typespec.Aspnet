using Acme.Shop;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddAcmeShopApi();
// Replace each stub with your implementation, and add a line for each new service.
builder.Services.AddScoped<global::Acme.Shop.IShopService, global::Acme.Shop.Api.Services.ShopService>();

var app = builder.Build();
app.UseAcmeShopApi();
app.MapAcmeShopApi();
app.Run();
