using System.ComponentModel.DataAnnotations;

namespace TaskFlow.Core.Dtos;

public record RegisterRequest(
    [Required, EmailAddress] string Email,
    [Required, MinLength(3)] string Username,
    [Required] string FullName,
    [Required, MinLength(6)] string Password);

public record LoginRequest(
    [Required] string EmailOrUsername,
    [Required] string Password);

public record UserDto(int Id, string Email, string Username, string FullName, string Role);

public record AuthResponse(string Token, DateTime ExpiresAt, UserDto User);
