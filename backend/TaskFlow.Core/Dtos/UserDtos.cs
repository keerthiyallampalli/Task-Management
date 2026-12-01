using System.ComponentModel.DataAnnotations;
using TaskFlow.Core.Enums;

namespace TaskFlow.Core.Dtos;

/// <summary>A user as shown on the HR "Users" page.</summary>
public record ManagedUserDto(int Id, string Username, string Email, string FullName, UserRole Role, bool MustChangePassword, DateTime CreatedAt);

public record CreateUserRequest(
    [Required, EmailAddress] string Email,
    [Required, MinLength(3)] string Username,
    [Required, MaxLength(120)] string FullName,
    UserRole Role,
    [Required, MinLength(8, ErrorMessage = "The temporary password must be at least 8 characters.")] string TemporaryPassword);

public record ChangeRoleRequest(UserRole Role);

public record ResetPasswordRequest(
    [Required, MinLength(8, ErrorMessage = "The temporary password must be at least 8 characters.")] string TemporaryPassword);
