from datetime import datetime
from pydantic import model_validator
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr


class SignupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr
    phone_number: str | None = Field(default=None, max_length=20)
    terms_accepted: bool
    terms_version: str = Field(min_length=1, max_length=30)
    privacy_accepted: bool
    privacy_version: str = Field(min_length=1, max_length=30)
    @model_validator(mode="after")
    def validate_signup(self):
        if self.password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Passwords do not match")

        if not self.terms_accepted:
            raise ValueError("Terms of Service acceptance is required")
        if not self.privacy_accepted:
            raise ValueError("Privacy Policy acceptance is required")

        if not self.full_name.strip():
            raise ValueError("Full name cannot be empty")

        if self.phone_number is not None:
            self.phone_number = self.phone_number.strip() or None

        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: SecretStr
    remember_me: bool = False


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    phone_number: str | None
    is_email_verified: bool
    created_at: datetime
    privacy_accepted: bool = False
    privacy_version: str = "1.0"
    privacy_accepted_at: datetime | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=32, max_length=200)
    password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr

    @model_validator(mode="after")
    def passwords_match(self):
        if self.password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Passwords do not match")
        return self


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone_number: str | None = Field(default=None, max_length=20)


class PasswordChangeRequest(BaseModel):
    current_password: SecretStr
    password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr

    @model_validator(mode="after")
    def passwords_match(self):
        if self.password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Passwords do not match")
        return self


class AccountDeleteRequest(BaseModel):
    password: SecretStr
class SignupResponse(BaseModel):
    message: str
    email: EmailStr
    verification_required: bool = True
class ResendVerificationRequest(BaseModel):
    email: EmailStr
