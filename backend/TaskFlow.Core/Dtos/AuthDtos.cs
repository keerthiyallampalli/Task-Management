using System.ComponentModel.DataAnnotations;

namespace TaskFlow.Core.Dtos;

public record LoginRequest(
    [Required] string EmailOrUsername,
    [Required] string Password);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, MinLength(8, ErrorMessage = "The new password must be at least 8 characters.")] string NewPassword);

public record UserDto(int Id, string Email, string Username, string FullName, string Role, bool MustChangePassword);

public record AuthResponse(string Token, DateTime ExpiresAt, UserDto User);
