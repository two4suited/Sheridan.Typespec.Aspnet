using Acme.Shop;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddAcmeShopApi();
// Replace each stub with your implementation, and add a line for each new service.
builder.Services.AddScoped<global::Acme.Shop.IShopService, global::Acme.Shop.Api.Services.ShopService>();

var app = builder.Build();
// Set EnforceHttps to false behind a proxy that handles HTTPS for this app.
if (!app.Environment.IsDevelopment() && app.Configuration.GetValue("EnforceHttps", true))
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

app.UseAcmeShopApi();
app.MapAcmeShopApi();
app.Run();
