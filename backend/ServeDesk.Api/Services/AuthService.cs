using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using ServeDesk.Api.Contracts;
using ServeDesk.Api.Data;
using ServeDesk.Api.Domain;

namespace ServeDesk.Api.Services;

public class JwtSettings
{
    public const string Issuer = "ServeDesk";
    public const string Audience = "ServeDesk";
    public required SymmetricSecurityKey Key { get; init; }
    public TimeSpan Lifetime { get; init; } = TimeSpan.FromHours(12);
}

public class AuthService(AppDbContext db, IPasswordHasher<User> hasher, JwtSettings jwt)
{
    public async Task<LoginResponse?> LoginAsync(LoginRequest r)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Username == r.Username.Trim().ToLower() && u.IsActive);
        if (user is null) return null;
        var check = hasher.VerifyHashedPassword(user, user.PasswordHash, r.Password);
        if (check == PasswordVerificationResult.Failed) return null;
        if (check == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = hasher.HashPassword(user, r.Password);
            await db.SaveChangesAsync();
        }

        var expires = DateTime.UtcNow.Add(jwt.Lifetime);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = JwtSettings.Issuer,
            Audience = JwtSettings.Audience,
            Subject = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Name, user.FullName),
                new Claim(ClaimTypes.Role, user.Role.ToString()),
            ]),
            Expires = expires,
            SigningCredentials = new SigningCredentials(jwt.Key, SecurityAlgorithms.HmacSha256),
        });

        return new LoginResponse(token, expires,
            new UserDto(user.Id, user.Username, user.FullName, user.Role));
    }
}

public static class ClaimsExtensions
{
    public static int UserId(this ClaimsPrincipal user) =>
        int.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new UnauthorizedAccessException());
}

/// <summary>Role groups used in [Authorize(Roles = ...)].</summary>
public static class Roles
{
    public const string Admin = nameof(UserRole.Admin);
    public const string FrontOfHouse = "Admin,Waiter,Cashier";
    public const string Till = "Admin,Cashier";
    public const string Kitchen = "Admin,Kitchen";
    public const string KitchenAndService = "Admin,Kitchen,Waiter,Cashier";
}
